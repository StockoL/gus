//! Binding an import's verification to the notebook that is switched in
//! (F2 W4 supplementary review, B1).
//!
//! Verifying a candidate establishes that it is correct; it doesn't establish
//! that the notebook later in place is that same candidate. A seal does: a
//! SHA-256 digest of every stored row of the database, read through SQLite (so
//! the write-ahead log is included and checkpoints make no difference), with
//! the storage version.
//!
//! - The import seals the candidate before and after verifying it; the two must
//!   be equal, so the verification read exactly the sealed state.
//! - `adopt_sealed` seals the candidate again, inside the core, after closing it
//!   and immediately before the recorded switch, and refuses if it differs: no
//!   change between verification and activation can be switched in.
//! - Before the switch it records a durable gate (`verifying.json`). While the
//!   gate stands the core refuses every write to the notebook except the import's
//!   own run records, so nothing ordinary is written to an unchecked notebook,
//!   however the process ends. The app settles the gate once the run has ended
//!   (verified after the switch, or the notebook put back).
//! - After the switch (and after any restart) the notebook in place is sealed
//!   again and compared with the seal the run recorded.
//!
//! `runs` is left out of the seal: it is the import's own lifecycle record,
//! written after verification (the run is marked committed in the candidate) and
//! after the switch. Nothing else is left out. Media bytes aren't in the seal:
//! the content store is addressed by hash, and the app re-hashes the referenced
//! files after the switch.
//!
//! The seal guards against change by the app, by an interruption or by damage;
//! it is not a defence against someone with the notebook's files and the seal.

use crate::{kill_point, valid_name, Result, Store, StoreError, NOTEBOOK};
use rusqlite::{Connection, OpenFlags};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::time::Duration;

/// The gate's record, in the notebook folder.
pub(crate) const GATE: &str = "verifying.json";

/// The only table the import may write while the gate stands.
pub(crate) const RUNS: &str = "runs";

fn field(h: &mut Sha256, bytes: &[u8]) {
    h.update((bytes.len() as u64).to_le_bytes());
    h.update(bytes);
}

impl Store {
    /// The seal of database `name`: its storage version and every row of every
    /// table but `runs`, in table and key order. Reads through SQLite in one
    /// read transaction, so it sees one consistent state, log included.
    pub fn seal(&self, name: &str) -> Result<String> {
        valid_name(name)?;
        let path = self.path(name);
        if !path.exists() {
            return Err(StoreError::new("not-found", format!("no database \"{name}\"")));
        }
        // Read-write without create: a read-only connection can't always open a database in WAL mode.
        let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        conn.busy_timeout(Duration::from_secs(5))?;
        let tx = conn.unchecked_transaction()?;
        let mut h = Sha256::new();
        field(&mut h, b"gus-seal-1");
        let version: i64 = tx.query_row("pragma user_version", [], |r| r.get(0))?;
        h.update(version.to_le_bytes());
        let tables: Vec<String> = {
            let mut stmt = tx.prepare("select name from sqlite_master where type = 'table' and name like 't!_%' escape '!' order by name")?;
            let names = stmt.query_map([], |r| r.get::<_, String>(0))?.collect::<std::result::Result<Vec<_>, _>>()?;
            names
        };
        for t in tables.iter().filter(|t| t.as_str() != format!("t_{RUNS}")) {
            let mut stmt = tx.prepare(&format!("select k, json from \"{t}\" order by k"))?;
            let mut rows = stmt.query([])?;
            while let Some(row) = rows.next()? {
                let k: String = row.get(0)?;
                let json: String = row.get(1)?;
                field(&mut h, t.as_bytes());
                field(&mut h, k.as_bytes());
                field(&mut h, json.as_bytes());
            }
        }
        drop(tx);
        Ok(crate::hex(&h.finalize()))
    }

    /// Switches in an import's candidate, only if it is still exactly the state
    /// that was verified (`seal`). The gate is recorded, durably, before the
    /// switch is. Refused with `changed` if the candidate differs: the notebook
    /// is then untouched.
    pub fn adopt_sealed(&mut self, from: &str, seal: &str) -> Result<String> {
        valid_name(from)?;
        if !from.starts_with("gus-staging-") {
            return Err(StoreError::new("bad-name", "Only a staging database can replace the notebook."));
        }
        if !self.path(from).exists() {
            return Err(StoreError::new("not-found", format!("no staging database \"{from}\"")));
        }
        // Closing checkpoints it; nothing else in this process can write it while this runs.
        self.close(from);
        if self.seal(from)? != seal {
            return Err(StoreError::new("changed", "The imported notebook changed after it was checked, so it wasn’t switched in. Your notebook is as it was."));
        }
        kill_point("seal:checked");
        self.set_gate(seal)?;
        kill_point("seal:gated");
        self.switch_in(from, "import")
    }

    fn set_gate(&mut self, seal: &str) -> Result<()> {
        let tmp = self.dir.join("verifying.json.tmp");
        let mut f = fs::File::create(&tmp)?;
        f.write_all(serde_json::json!({ "seal": seal, "since": crate::now_millis() }).to_string().as_bytes())?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, self.dir.join(GATE))?;
        self.gated = true;
        Ok(())
    }

    /// Whether the notebook is waiting for its import to be checked after the switch.
    pub fn verifying(&self) -> bool {
        self.gated
    }

    /// The import has ended (verified after the switch, or put back): ordinary writes may begin.
    pub fn settle_import(&mut self) -> Result<()> {
        match fs::remove_file(self.dir.join(GATE)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
        self.gated = false;
        Ok(())
    }

    /// Refuses a write to the notebook while the gate stands, unless it touches only `runs`.
    pub(crate) fn check_gate(&self, name: &str, tables: impl IntoIterator<Item = impl AsRef<str>>) -> Result<()> {
        if self.gated && name == NOTEBOOK && tables.into_iter().any(|t| t.as_ref() != RUNS) {
            return Err(StoreError::new("verifying", "Gus is still checking the notebook an import switched in; nothing can be changed until it has finished."));
        }
        Ok(())
    }
}
