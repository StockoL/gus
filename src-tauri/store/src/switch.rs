//! Replacing the working notebook with a checked staging database (a restore),
//! by a recorded, recoverable step (qualification 4, F1-20).
//!
//! The steps, each safe to repeat:
//!
//! 1. write `switch.json` (from, to, recovery copy), flushed, then renamed in;
//! 2. move the old notebook to its recovery copy (`gus.before-<reason>-<time>.sqlite`:
//!    restore or put-back; `import` names copies made by Mep imports before H);
//! 3. move the staging database to the notebook's name;
//! 4. remove `switch.json`.
//!
//! If the process ends between any two steps, the next `Store::new` reads the
//! record and finishes the switch. It goes forwards, never back: the staging
//! database was checked completely before step 1. The old notebook is kept as
//! the recovery copy, so even a finished switch can be undone by hand.

use crate::{kill_point, valid_name, Result, Store, StoreError, NOTEBOOK};
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::Path;

/// How a staging database is switched in (F9 receipt).
#[derive(Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Adoption {
    /// Refuse unless the notebook's commit counter is still this.
    #[serde(default)]
    pub expect_seq: Option<i64>,
    /// Keep an authority row the staging database already has (a checked receipt).
    #[serde(default)]
    pub keep_authority: bool,
    /// Names the recovery copy (`restore` by default; `receive` for a receipt).
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Switch {
    pub from: String,
    pub to: String,
    pub recovery: String,
}

const RECORD: &str = "switch.json";
const SUFFIXES: [&str; 3] = ["", "-wal", "-shm"];

/// Moves `<a>.sqlite` (and any -wal/-shm beside it) to `<b>.sqlite…`. Does nothing for a file already moved.
fn move_db(dir: &Path, a: &str, b: &str) -> Result<()> {
    for s in SUFFIXES {
        let from = dir.join(format!("{a}{s}"));
        if from.exists() {
            fs::rename(&from, dir.join(format!("{b}{s}")))?;
        }
    }
    Ok(())
}

fn write_record(dir: &Path, switch: &Switch) -> Result<()> {
    let tmp = dir.join("switch.json.tmp");
    let mut f = fs::File::create(&tmp)?;
    f.write_all(serde_json::to_string(switch).map_err(|e| StoreError::new("bad-data", e.to_string()))?.as_bytes())?;
    f.sync_all()?;
    drop(f);
    fs::rename(&tmp, dir.join(RECORD))?;
    Ok(())
}

/// Steps 2–4 for a recorded switch. Repeatable from any point.
fn finish(dir: &Path, s: &Switch) -> Result<()> {
    let to = format!("{}.sqlite", s.to);
    let from = format!("{}.sqlite", s.from);
    let from_there = dir.join(&from).exists();
    if from_there && dir.join(&to).exists() {
        move_db(dir, &to, &s.recovery)?;
        kill_point("switch:old-moved");
    }
    if from_there {
        move_db(dir, &from, &to)?;
        kill_point("switch:new-moved");
    }
    if !dir.join(&to).exists() {
        // Only possible if the files were moved by hand: put the old notebook back rather than leave none.
        move_db(dir, &s.recovery, &to)?;
    }
    fs::remove_file(dir.join(RECORD))?;
    Ok(())
}

impl Store {
    /// Finishes a switch that an ended process left part-way. Called by `Store::new`.
    pub(crate) fn recover_switch(dir: &Path) -> Result<Option<Switch>> {
        let _ = fs::remove_file(dir.join("switch.json.tmp"));
        let text = match fs::read_to_string(dir.join(RECORD)) {
            Ok(t) => t,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        let s: Switch = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("switch record: {e}")))?;
        finish(dir, &s)?;
        Ok(Some(s))
    }

    /// Makes the staging database `from` (a checked restore) the working
    /// notebook. The old notebook is kept as a recovery copy
    /// (`gus.before-restore-<time>.sqlite`); its file name is returned. The
    /// notebook is reopened with the declaration it had, so every window carries on.
    pub fn adopt(&mut self, from: &str) -> Result<String> {
        valid_name(from)?;
        if !from.starts_with("gus-staging-") {
            return Err(StoreError::new("bad-name", "Only a staging database can replace the notebook."));
        }
        if !self.path(from).exists() {
            return Err(StoreError::new("not-found", format!("no staging database \"{from}\"")));
        }
        self.adopt_with(from, Adoption::default())
    }

    /// `adopt`, with what a receipt (F9) needs: refused if the notebook has
    /// changed since `expect_seq` (its commit counter when the staging copy was
    /// made), and either carrying this device's authority into the incoming
    /// notebook (a restore: contents never bring authority, D178 U-2) or keeping
    /// the authority a receipt wrote there after checking it.
    pub fn adopt_with(&mut self, from: &str, how: Adoption) -> Result<String> {
        valid_name(from)?;
        if !from.starts_with("gus-staging-") {
            return Err(StoreError::new("bad-name", "Only a staging database can replace the notebook."));
        }
        if !self.path(from).exists() {
            return Err(StoreError::new("not-found", format!("no staging database \"{from}\"")));
        }
        if let Some(expected) = how.expect_seq {
            if self.notebook_seq()? != expected {
                return Err(StoreError::new("changed", "The notebook changed while the package was being received, so nothing was changed. Receive it again."));
            }
        }
        self.close(from);
        self.carry_authority(from, how.keep_authority)?;
        kill_point("adopt:authority");
        self.switch_in(from, how.reason.as_deref().unwrap_or("restore"))
    }

    /// The working notebook's commit counter (0 when there is none yet).
    pub fn notebook_seq(&self) -> Result<i64> {
        if let Some(db) = self.dbs.get(NOTEBOOK) {
            return Ok(db.conn.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?);
        }
        if !self.path(NOTEBOOK).exists() {
            return Ok(0);
        }
        let conn = rusqlite::Connection::open_with_flags(self.path(NOTEBOOK), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        Ok(conn.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0)).optional()?.unwrap_or(0))
    }

    /// A copy of the working notebook as a staging database (F9 receipt): the
    /// changes are applied and checked there, and switched in only if the
    /// notebook hasn't changed since. Answers the notebook's commit counter at the copy.
    pub fn copy_notebook(&mut self, to: &str) -> Result<i64> {
        valid_name(to)?;
        if !to.starts_with("gus-staging-") {
            return Err(StoreError::new("bad-name", "A copy of the notebook is only made as a staging database."));
        }
        if self.path(to).exists() {
            return Err(StoreError::new("exists", format!("\"{to}\" already exists")));
        }
        let db = self.db(NOTEBOOK)?;
        let before: i64 = db.conn.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?;
        let target = self.path(to);
        if let Err(e) = db.conn.execute("vacuum into ?1", [target.to_string_lossy()]).map_err(StoreError::from) {
            let _ = fs::remove_file(&target);
            return Err(e);
        }
        let after: i64 = db.conn.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?;
        if before != after {
            let _ = fs::remove_file(&target);
            return Err(StoreError::new("changed", "The notebook changed while it was being copied. Try again."));
        }
        kill_point("receive:copied");
        Ok(before)
    }

    /// Writes this device's current authority into the incoming database, unless
    /// `keep` and the incoming database already has its own (written by a receipt).
    fn carry_authority(&self, stem: &str, keep: bool) -> Result<()> {
        let mut incoming = rusqlite::Connection::open_with_flags(self.path(stem), rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        incoming.busy_timeout(std::time::Duration::from_secs(5))?;
        incoming.execute_batch("pragma synchronous=full;")?;
        if keep && crate::authority::has_row(&incoming)? {
            return Ok(());
        }
        let row = match self.dbs.get(NOTEBOOK) {
            Some(db) => crate::authority::current_row(&db.conn)?,
            None if self.path(NOTEBOOK).exists() => crate::authority::current_row(&rusqlite::Connection::open_with_flags(self.path(NOTEBOOK), rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?)?,
            None => serde_json::json!({ "key": crate::authority::AUTHORITY, "value": { "notebookId": null, "state": "holder", "since": null } }),
        };
        crate::authority::write_row(&mut incoming, &row)?;
        incoming.execute_batch("pragma wal_checkpoint(truncate);")?;
        Ok(())
    }

    /// Puts a recovery copy back as the notebook (made for the Mep import's
    /// recovery in F2 W2; kept as Gus's own way back to a recovery copy). The
    /// notebook it replaces is kept in turn, as `gus.before-put-back-<time>.sqlite`:
    /// nothing is lost. Copies named for an import (`before-import`) were made by
    /// Mep imports before H and are still accepted. A pre-upgrade copy
    /// (`pre-upgrade-v<n>-<seconds>`) is accepted too (H, D169): put back, it
    /// is the notebook as it was before a storage upgrade, which the next open
    /// upgrades again (or an older build opens as it was).
    pub fn put_back(&mut self, recovery: &str) -> Result<String> {
        let stem = recovery.strip_suffix(".sqlite").unwrap_or(recovery);
        let digits = |t: &str| !t.is_empty() && t.chars().all(|c| c.is_ascii_digit());
        let before = stem.strip_prefix("gus.before-").and_then(|rest| rest.rsplit_once('-')).is_some_and(|(reason, time)| ["restore", "import", "put-back", "upgrade", "receive"].contains(&reason) && digits(time));
        let pre_upgrade = stem.strip_prefix("gus.pre-upgrade-v").and_then(|rest| rest.split_once('-')).is_some_and(|(version, time)| digits(version) && digits(time));
        let ok = before || pre_upgrade;
        if !ok || stem.contains(['/', '\\']) {
            return Err(StoreError::new("bad-name", "Only a recovery copy can be put back."));
        }
        if !self.path(stem).exists() {
            return Err(StoreError::new("not-found", format!("no recovery copy \"{recovery}\"")));
        }
        self.close(stem);
        self.fresh_identity(stem)?;
        kill_point("put-back:identity");
        // The copy's authority is history: this device's authority now goes with it (D178 U-2).
        self.carry_authority(stem, false)?;
        self.switch_in(stem, "put-back")
    }

    /// Before a copy is put back: a new epoch for the notebook and a new
    /// device identity for this installation, written into the copy itself
    /// and made durable before the switch is recorded (F2 W4 review, D121).
    ///
    /// The copy holds this device's counter as it was then; the notebook it
    /// replaces may have issued the counters after it. Writing the identity
    /// here, not after the switch, means there is no moment, however the
    /// process ends, at which the put-back notebook is in place and writable
    /// with the old device and counter. If the process ends after this but
    /// before the switch, the copy is still the notebook as it was (only its
    /// epoch and device are new, never used), and repeating the put-back
    /// writes another fresh identity. The notebook id, the installation id,
    /// every record and its provenance are left as they were.
    fn fresh_identity(&self, stem: &str) -> Result<()> {
        let installation = self.installation()?.installation_id;
        let mut conn = rusqlite::Connection::open_with_flags(self.path(stem), rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.execute_batch("pragma synchronous=full;")?;
        let has_meta: i64 = conn.query_row("select count(*) from sqlite_master where name = 't_meta'", [], |r| r.get(0))?;
        if has_meta == 0 {
            return Err(StoreError::new("bad-data", "This copy has no notebook identity to renew, so it can't be put back."));
        }
        let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let seq: i64 = tx.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?;
        let seq = seq + 1;
        let put = |key: &str, json: serde_json::Value| tx.execute("insert into t_meta(k, rev, json) values(?1, ?2, ?3) on conflict(k) do update set rev = ?2, json = ?3", rusqlite::params![key, seq, json.to_string()]);
        let notebook: Option<String> = tx.query_row("select json from t_meta where k = 'notebook'", [], |r| r.get(0)).optional()?;
        if let Some(text) = notebook {
            let mut row: serde_json::Value = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("notebook identity: {e}")))?;
            row["value"]["epoch"] = serde_json::Value::String(crate::identity::uuid()?);
            put("notebook", row)?;
        }
        put("device", serde_json::json!({ "key": "device", "value": { "deviceId": crate::identity::uuid()?, "counter": 0, "installationId": installation } }))?;
        tx.execute("insert into _revs(tbl, rev) values('meta', ?1) on conflict(tbl) do update set rev = ?1", [seq])?;
        tx.execute("update _gus set v = ?1 where k = 'seq'", [seq])?;
        tx.commit()?;
        conn.execute_batch("pragma wal_checkpoint(truncate);")?;
        Ok(())
    }

    pub(crate) fn switch_in(&mut self, from: &str, reason: &str) -> Result<String> {
        let decl = self.dbs.get(NOTEBOOK).map(|d| d.decl.clone());
        // A job reading the old notebook keeps its progress there (in the recovery copy); none follows to the new one.
        self.pause_jobs();
        self.close(from);
        self.close(NOTEBOOK);
        let s = Switch { from: from.into(), to: NOTEBOOK.into(), recovery: format!("{NOTEBOOK}.before-{reason}-{}.sqlite", crate::now_millis()) };
        write_record(&self.dir, &s)?;
        kill_point("switch:recorded");
        finish(&self.dir, &s)?;
        if let Some(decl) = decl {
            self.open(NOTEBOOK, decl)?;
        }
        Ok(s.recovery)
    }
}
