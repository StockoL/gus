//! Replacing the working notebook with a checked staging database (a restore),
//! by a recorded, recoverable step (qualification 4, F1-20).
//!
//! The steps, each safe to repeat:
//!
//! 1. write `switch.json` (from, to, recovery copy), flushed, then renamed in;
//! 2. move the old notebook to its recovery copy (`gus.before-<reason>-<time>.sqlite`:
//!    restore, import, or put-back);
//! 3. move the staging database to the notebook's name;
//! 4. remove `switch.json`.
//!
//! If the process ends between any two steps, the next `Store::new` reads the
//! record and finishes the switch. It goes forwards, never back: the staging
//! database was checked completely before step 1. The old notebook is kept as
//! the recovery copy, so even a finished switch can be undone by hand.

use crate::{kill_point, valid_name, Result, Store, StoreError, NOTEBOOK};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::Path;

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

    /// Makes the staging database `from` the working notebook. The old notebook
    /// is kept as a recovery copy; its file name is returned. The notebook is
    /// reopened with the declaration it had, so every window carries on.
    pub fn adopt(&mut self, from: &str) -> Result<String> {
        self.adopt_for(from, "restore")
    }

    /// `adopt`, with the reason the recovery copy's name records: `restore` or `import` (F2 W3).
    pub fn adopt_for(&mut self, from: &str, reason: &str) -> Result<String> {
        valid_name(from)?;
        if !from.starts_with("gus-staging-") {
            return Err(StoreError::new("bad-name", "Only a staging database can replace the notebook."));
        }
        if !["restore", "import"].contains(&reason) {
            return Err(StoreError::new("bad-name", "unknown reason for replacing the notebook"));
        }
        if !self.path(from).exists() {
            return Err(StoreError::new("not-found", format!("no staging database \"{from}\"")));
        }
        self.switch_in(from, reason)
    }

    /// Puts a recovery copy back as the notebook (an import whose result
    /// didn't verify after the switch, F2 W2). The notebook it replaces is kept
    /// in turn, as `gus.before-put-back-<time>.sqlite`: nothing is lost.
    pub fn put_back(&mut self, recovery: &str) -> Result<String> {
        let stem = recovery.strip_suffix(".sqlite").unwrap_or(recovery);
        let ok = stem.strip_prefix("gus.before-").and_then(|rest| rest.rsplit_once('-')).is_some_and(|(reason, time)| ["restore", "import", "put-back", "upgrade"].contains(&reason) && !time.is_empty() && time.chars().all(|c| c.is_ascii_digit()));
        if !ok || stem.contains(['/', '\\']) {
            return Err(StoreError::new("bad-name", "Only a recovery copy can be put back."));
        }
        if !self.path(stem).exists() {
            return Err(StoreError::new("not-found", format!("no recovery copy \"{recovery}\"")));
        }
        self.switch_in(stem, "put-back")
    }

    fn switch_in(&mut self, from: &str, reason: &str) -> Result<String> {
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
