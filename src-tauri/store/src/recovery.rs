//! Recovery copies (F2 W3; D165 obligation 1, D163).
//!
//! A recovery copy is a whole notebook kept beside the working one:
//! `gus.pre-upgrade-v<n>-<seconds>.sqlite` before a storage upgrade, and
//! `gus.before-<reason>-<milliseconds>.sqlite` when a restore, an import or a
//! put-back replaced the notebook. They're kept indefinitely: nothing here
//! removes one except `remove_recovery_copy`, which the app calls only when
//! the chef has confirmed removing that copy. Media used only by a removed
//! copy are released at the next cleanup (`sweep`), never at once.
//!
//! The listing says what each copy is for and what removing it would free:
//! its database size, and the media that only it refers to (not those the
//! notebook or any other database still uses). If any database in the folder
//! can't be read, nothing can be said about media: the listing says so, as
//! cleanup does, and cleanup removes nothing.

use crate::{Result, Store, StoreError, NOTEBOOK};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::Duration;

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryCopy {
    /// The file name, as `remove_recovery_copy` takes it.
    pub file: String,
    /// `pre-upgrade`, `restore`, `import` or `put-back`.
    pub reason: String,
    /// When it was made (from its name), in milliseconds since 1970.
    pub made_at_ms: u64,
    /// For a pre-upgrade copy, the storage version it holds.
    pub storage_version: Option<u32>,
    /// The database's size on disk, its journal files included.
    pub database_bytes: u64,
    /// Media only this copy refers to: what removing it would let cleanup free. None if unknown.
    pub reclaimable_files: Option<u64>,
    pub reclaimable_bytes: Option<u64>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryListing {
    pub copies: Vec<RecoveryCopy>,
    /// Why media couldn't be counted (a database that couldn't be read), if so.
    pub media_unknown: Option<String>,
}

/// The reason and time a recovery copy's name records, or None if it isn't one.
pub fn parse_name(file: &str) -> Option<(String, u64, Option<u32>)> {
    let stem = file.strip_suffix(".sqlite")?;
    if stem.contains(['/', '\\']) {
        return None;
    }
    if let Some(rest) = stem.strip_prefix(&format!("{NOTEBOOK}.pre-upgrade-v")) {
        let (version, secs) = rest.split_once('-')?;
        let version: u32 = version.parse().ok()?;
        let secs: u64 = secs.parse().ok()?;
        return Some(("pre-upgrade".into(), secs * 1000, Some(version)));
    }
    let rest = stem.strip_prefix(&format!("{NOTEBOOK}.before-"))?;
    let (reason, ms) = rest.rsplit_once('-')?;
    if !["restore", "import", "put-back"].contains(&reason) || ms.is_empty() || !ms.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some((reason.into(), ms.parse().ok()?, None))
}

fn size_with_journal(dir: &Path, file: &str) -> u64 {
    ["", "-wal", "-shm"].iter().map(|s| fs::metadata(dir.join(format!("{file}{s}"))).map(|m| m.len()).unwrap_or(0)).sum()
}

/// The media hashes a database file refers to (its `blobs` table).
fn hashes_of(path: &Path) -> std::result::Result<HashSet<String>, String> {
    let fail = |e: rusqlite::Error| format!("{} couldn't be read ({e})", path.file_name().unwrap_or_default().to_string_lossy());
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(fail)?;
    conn.busy_timeout(Duration::from_secs(5)).map_err(fail)?;
    let has: i64 = conn.query_row("select count(*) from sqlite_master where name = 't_blobs'", [], |r| r.get(0)).map_err(fail)?;
    let mut out = HashSet::new();
    if has > 0 {
        let mut st = conn.prepare("select k from t_blobs").map_err(fail)?;
        for k in st.query_map([], |r| r.get::<_, String>(0)).map_err(fail)? {
            out.insert(k.map_err(fail)?);
        }
    }
    Ok(out)
}

impl Store {
    /// Every recovery copy in the folder, oldest first, with what removing it would free.
    pub fn recovery_copies(&self) -> Result<RecoveryListing> {
        let mut copies = vec![];
        let mut by_file: HashMap<String, HashSet<String>> = HashMap::new();
        let mut media_unknown = None;
        for path in self.database_files()? {
            let file = path.file_name().unwrap_or_default().to_string_lossy().to_string();
            match hashes_of(&path) {
                Ok(h) => {
                    by_file.insert(file.clone(), h);
                }
                Err(why) => media_unknown = Some(format!("Media can't be counted: {why}.")),
            }
            if let Some((reason, made_at_ms, storage_version)) = parse_name(&file) {
                copies.push(RecoveryCopy { database_bytes: size_with_journal(&self.dir, &file), file, reason, made_at_ms, storage_version, reclaimable_files: None, reclaimable_bytes: None });
            }
        }
        if media_unknown.is_none() {
            for copy in &mut copies {
                let mine = &by_file[&copy.file];
                let elsewhere: HashSet<&String> = by_file.iter().filter(|(f, _)| **f != copy.file).flat_map(|(_, h)| h.iter()).collect();
                let only: Vec<&String> = mine.iter().filter(|h| !elsewhere.contains(h)).collect();
                copy.reclaimable_files = Some(only.len() as u64);
                copy.reclaimable_bytes = Some(only.iter().map(|h| fs::metadata(self.blob_path(h)).map(|m| m.len()).unwrap_or(0)).sum());
            }
        }
        copies.sort_by_key(|c| c.made_at_ms);
        Ok(RecoveryListing { copies, media_unknown })
    }

    /// Removes one recovery copy (the chef confirmed it). Its media stay until the next cleanup.
    pub fn remove_recovery_copy(&mut self, file: &str) -> Result<()> {
        if parse_name(file).is_none() {
            return Err(StoreError::new("bad-name", "Only a recovery copy can be removed here."));
        }
        // While an import waits to be checked, its recovery copy may be needed to put the notebook back (seal.rs).
        self.check_gate(crate::NOTEBOOK, [""])?;
        let stem = file.strip_suffix(".sqlite").unwrap_or(file);
        if !self.dir.join(file).exists() {
            return Err(StoreError::new("not-found", format!("no recovery copy \"{file}\"")));
        }
        self.close(stem);
        for suffix in ["-wal", "-shm", ""] {
            let p = self.dir.join(format!("{file}{suffix}"));
            if p.exists() {
                fs::remove_file(p)?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::parse_name;

    #[test]
    fn recovery_copy_names() {
        assert_eq!(parse_name("gus.before-restore-1765500000000.sqlite"), Some(("restore".into(), 1765500000000, None)));
        assert_eq!(parse_name("gus.before-import-12.sqlite"), Some(("import".into(), 12, None)));
        assert_eq!(parse_name("gus.before-put-back-12.sqlite"), Some(("put-back".into(), 12, None)));
        assert_eq!(parse_name("gus.pre-upgrade-v4-1700000000.sqlite"), Some(("pre-upgrade".into(), 1700000000000, Some(4))));
        for not in ["gus.sqlite", "gus-staging-x.sqlite", "gus.before-other-12.sqlite", "gus.before-restore-.sqlite", "gus.before-restore-12", "../gus.before-restore-12.sqlite"] {
            assert_eq!(parse_name(not), None, "{not}");
        }
    }
}
