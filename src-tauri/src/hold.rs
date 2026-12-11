//! Test builds only (feature `test-hooks`): hold chosen tables, as another
//! window busy with them would, so browser tests can see data arrive late
//! without depending on timing. A message that touches a held table waits
//! until the tables are released; everything else carries on.

use serde_json::Value;
use std::collections::HashSet;
use std::sync::{Condvar, Mutex};

static HELD: Mutex<Option<HashSet<String>>> = Mutex::new(None);
static RELEASED: Condvar = Condvar::new();

/// Every table a storage message reads or writes.
fn tables_of(message: &Value) -> Vec<String> {
    let mut found = Vec::new();
    if let Some(t) = message.get("table").and_then(Value::as_str) {
        found.push(t.to_string());
    }
    if let Some(commit) = message.get("commit") {
        for w in commit.get("writes").and_then(Value::as_array).into_iter().flatten() {
            if let Some(t) = w.get("table").and_then(Value::as_str) {
                found.push(t.to_string());
            }
        }
        for key in ["expectRows", "expectTables"] {
            for e in commit.get(key).and_then(Value::as_array).into_iter().flatten() {
                if let Some(t) = e.get(0).and_then(Value::as_str) {
                    found.push(t.to_string());
                }
            }
        }
    }
    found
}

/// Waits while any table the message touches is held. Call before taking the store.
pub fn wait_for(message: &Value) {
    let tables = tables_of(message);
    let mut held = HELD.lock().unwrap_or_else(|p| p.into_inner());
    while held.as_ref().is_some_and(|h| tables.iter().any(|t| h.contains(t))) {
        held = RELEASED.wait(held).unwrap_or_else(|p| p.into_inner());
    }
}

#[tauri::command]
pub fn test_hold(tables: Vec<String>) {
    *HELD.lock().unwrap_or_else(|p| p.into_inner()) = Some(tables.into_iter().collect());
}

#[tauri::command]
pub fn test_release() {
    *HELD.lock().unwrap_or_else(|p| p.into_inner()) = None;
    RELEASED.notify_all();
}
