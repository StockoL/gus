//! Files the chef chooses (backups). The page never names a file itself: it
//! asks for a native save or open dialog, and only the path the chef picked
//! may then be written or read, once. So a page that went wrong can't read or
//! overwrite anything else on the computer (F1_PLAN §5.3, isolation).

use serde::Deserialize;
use serde_json::Value;
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// Paths the chef chose and the page hasn't used yet.
#[derive(Default)]
pub struct Granted(Mutex<HashSet<PathBuf>>);

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Purpose {
    /// Where to save a new backup.
    SaveBackup,
    /// A backup to check or restore.
    OpenBackup,
    /// A Mep export to import (F2 W2).
    OpenMepExport,
    /// A file to add to the notebook (F2 W2.7).
    AddFile,
}

/// Shows the native dialog; answers the chosen path, or null if the chef cancelled.
#[tauri::command(async)]
pub fn choose_file(app: AppHandle, granted: tauri::State<'_, Granted>, purpose: Purpose, suggested_name: Option<String>) -> Option<String> {
    let chosen = pick(&app, purpose, suggested_name)?;
    granted.0.lock().unwrap_or_else(|p| p.into_inner()).insert(chosen.clone());
    Some(chosen.display().to_string())
}

#[cfg(not(feature = "test-hooks"))]
fn pick(app: &AppHandle, purpose: Purpose, suggested_name: Option<String>) -> Option<PathBuf> {
    native(app, purpose, suggested_name)
}

/// Test builds answer from the queue (test_choose_next) when it has an answer, so browser tests never show a dialog.
#[cfg(feature = "test-hooks")]
fn pick(app: &AppHandle, purpose: Purpose, suggested_name: Option<String>) -> Option<PathBuf> {
    match test::NEXT.lock().unwrap_or_else(|p| p.into_inner()).pop_front() {
        Some(answer) => answer.map(PathBuf::from),
        None => native(app, purpose, suggested_name),
    }
}

fn native(app: &AppHandle, purpose: Purpose, suggested_name: Option<String>) -> Option<PathBuf> {
    let dialog = app.dialog().file();
    let picked = match purpose {
        Purpose::SaveBackup => dialog.add_filter("Gus backup", &["zip"]).set_file_name(suggested_name.unwrap_or_else(|| "gus-backup.zip".into())).blocking_save_file(),
        Purpose::OpenBackup => dialog.add_filter("Gus backup", &["zip"]).blocking_pick_file(),
        Purpose::OpenMepExport => dialog.add_filter("Mep backup", &["zip"]).blocking_pick_file(),
        Purpose::AddFile => dialog.blocking_pick_file(),
    }?;
    picked.into_path().ok()
}

/// A message naming a file (backups, a Mep export, a file to add) may only use a path the chef chose, and each choice works once.
/// Other messages pass untouched.
pub fn check(granted: &Granted, message: &Value) -> Result<(), gus_store::StoreError> {
    let path = match message.get("op").and_then(Value::as_str) {
        Some("writeBackup") => message.pointer("/request/out"),
        Some("readBackup") => message.pointer("/request/path"),
        Some("readMepExport") => message.pointer("/request/path"),
        Some("addFile") => message.pointer("/path"),
        _ => return Ok(()),
    };
    let path = path.and_then(Value::as_str).map(PathBuf::from);
    let mut granted = granted.0.lock().unwrap_or_else(|p| p.into_inner());
    match path {
        Some(p) if granted.remove(&p) => Ok(()),
        _ => Err(gus_store::StoreError { code: "not-chosen", message: "Gus can only use a file you chose.".into() }),
    }
}

#[cfg(feature = "test-hooks")]
pub mod test {
    use std::collections::VecDeque;
    use std::sync::Mutex;

    pub static NEXT: Mutex<VecDeque<Option<String>>> = Mutex::new(VecDeque::new());

    /// Queues the answer the next dialog gives: a path, or null for cancel.
    #[tauri::command]
    pub fn test_choose_next(path: Option<String>) {
        NEXT.lock().unwrap_or_else(|p| p.into_inner()).push_back(path);
    }
}
