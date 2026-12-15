//! Editing authority (F9 checkpoint 2; FPU §5.1; D151, D178).
//!
//! A notebook's `meta` may hold an `authority` row: this device's authority
//! over that notebook, `{ notebookId, state, … }`. It is device-local: never in
//! a backup or package (both carry only the notebook's identity from `meta`).
//!
//! The core enforces it, so a second window or a stale page can't write:
//! a commit that writes any record table is refused unless this device holds
//! authority over this notebook, meaning the row's state is `holder` and its
//! `notebookId` is the notebook's own. A notebook with no row (one made before
//! F9, a staging database, a test database) is writable, as before.
//!
//! Switching a notebook in (a restore, a receipt, a put-back) carries this
//! device's current row into the incoming database before the switch is
//! recorded, so restoring contents never brings authority with it (D178 U-2).
//! A receipt that has deliberately written the authority it should end with
//! asks the switch to keep it instead.

use crate::{Result, StoreError, WriteOp};
use rusqlite::{Connection, OptionalExtension, Transaction};
use serde_json::{json, Value};

pub(crate) const AUTHORITY: &str = "authority";

fn meta_value(tx: &Transaction, key: &str) -> Result<Option<Value>> {
    let text: Option<String> = tx.query_row("select json from t_meta where k = ?1", [key], |r| r.get(0)).optional()?;
    match text {
        Some(t) => Ok(serde_json::from_str::<Value>(&t).map_err(|e| StoreError::new("damaged", format!("meta {key}: {e}")))?.get("value").cloned()),
        None => Ok(None),
    }
}

/// The value this commit writes for a `meta` key, if it writes one.
fn incoming(writes: &[WriteOp], key: &str) -> Option<Value> {
    writes.iter().rev().find_map(|w| match w {
        WriteOp::Put { table, json } if table == "meta" && json.get("key").and_then(Value::as_str) == Some(key) => json.get("value").cloned(),
        _ => None,
    })
}

/// Whether an authority value lets this device edit the notebook it names.
pub(crate) fn holds(authority: &Value, notebook: Option<&Value>) -> bool {
    let id = authority.get("notebookId").and_then(Value::as_str);
    authority.get("state").and_then(Value::as_str) == Some("holder") && id.is_some() && notebook.and_then(|n| n.get("notebookId")).and_then(Value::as_str) == id
}

/// Refuses a commit that writes records to a notebook this device doesn't hold,
/// judged by the authority (and identity) as they will be after the commit.
pub(crate) fn check_writable(tx: &Transaction, has_meta: bool, writes: &[WriteOp]) -> Result<()> {
    if !has_meta {
        return Ok(());
    }
    let authority = match incoming(writes, AUTHORITY) {
        Some(v) => Some(v),
        None => meta_value(tx, AUTHORITY)?,
    };
    let Some(authority) = authority else { return Ok(()) };
    let notebook = match incoming(writes, "notebook") {
        Some(v) => Some(v),
        None => meta_value(tx, "notebook")?,
    };
    if holds(&authority, notebook.as_ref()) {
        Ok(())
    } else {
        Err(StoreError::new("read-only", "This notebook is read-only on this device: editing authority is on another device, or hasn’t been taken here."))
    }
}

/// This device's authority row (`{ key, value }`) as the notebook in `conn` has it,
/// or, for a notebook from before F9 (no row), the authority it has implicitly:
/// holder of that notebook. A database with no identity yields an authority over
/// nothing, which holds no notebook.
pub(crate) fn current_row(conn: &Connection) -> Result<Value> {
    let has_meta: i64 = conn.query_row("select count(*) from sqlite_master where name = 't_meta'", [], |r| r.get(0))?;
    let read = |key: &str| -> Result<Option<Value>> {
        if has_meta == 0 {
            return Ok(None);
        }
        let text: Option<String> = conn.query_row("select json from t_meta where k = ?1", [key], |r| r.get(0)).optional()?;
        text.map(|t| serde_json::from_str::<Value>(&t).map_err(|e| StoreError::new("damaged", format!("meta {key}: {e}")))).transpose()
    };
    if let Some(row) = read(AUTHORITY)? {
        return Ok(row);
    }
    let notebook_id = read("notebook")?.and_then(|n| n.get("value").and_then(|v| v.get("notebookId")).cloned()).unwrap_or(Value::Null);
    Ok(json!({ "key": AUTHORITY, "value": { "notebookId": notebook_id, "state": "holder", "since": null } }))
}

/// Writes `row` as the authority of the database file `conn`, durably, in one transaction.
pub(crate) fn write_row(conn: &mut Connection, row: &Value) -> Result<()> {
    let has_meta: i64 = conn.query_row("select count(*) from sqlite_master where name = 't_meta'", [], |r| r.get(0))?;
    if has_meta == 0 {
        return Err(StoreError::new("bad-data", "This database has no notebook identity, so it can't become the notebook."));
    }
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let seq: i64 = tx.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?;
    let seq = seq + 1;
    tx.execute("insert into t_meta(k, rev, json) values(?1, ?2, ?3) on conflict(k) do update set rev = ?2, json = ?3", rusqlite::params![AUTHORITY, seq, row.to_string()])?;
    tx.execute("insert into _revs(tbl, rev) values('meta', ?1) on conflict(tbl) do update set rev = ?1", [seq])?;
    tx.execute("update _gus set v = ?1 where k = 'seq'", [seq])?;
    tx.commit()?;
    Ok(())
}

/// Whether the database file in `conn` already has an authority row.
pub(crate) fn has_row(conn: &Connection) -> Result<bool> {
    let has_meta: i64 = conn.query_row("select count(*) from sqlite_master where name = 't_meta'", [], |r| r.get(0))?;
    if has_meta == 0 {
        return Ok(false);
    }
    Ok(conn.query_row("select count(*) from t_meta where k = ?1", [AUTHORITY], |r| r.get::<_, i64>(0))? > 0)
}
