//! Files the chef chooses (backups). The page never names a file itself: it
//! asks for a native save or open dialog, and only the path the chef picked
//! may then be written or read, once. So a page that went wrong can't read or
//! overwrite anything else on the computer (F1_PLAN §5.3, isolation).
//!
//! A folder chosen to import (F3.5, A-11) may be listed, and the files inside
//! it added, for as long as the app runs: never anything outside it, never a
//! link out of it, and nothing is ever written there.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// Paths the chef chose and the page hasn't used yet; and transfer packages the
/// chef chose to receive, which may be read again while the app runs (reading a
/// package changes nothing, and receiving one may need a second reading: after
/// the chef agrees to a replacement, F9).
#[derive(Default)]
pub struct Granted(Mutex<HashSet<PathBuf>>, Mutex<HashSet<PathBuf>>);

/// Folders the chef chose to import from, as the file system names them (canonical).
#[derive(Default)]
pub struct GrantedFolders(Mutex<HashSet<PathBuf>>);

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Purpose {
    /// Where to save a new backup.
    SaveBackup,
    /// A backup to check or restore.
    OpenBackup,
    /// A file to add to the notebook (F2 W2.7).
    AddFile,
    /// A folder of notes, photos and files to import as captures (F3.5).
    ImportFolder,
    /// Where to save a transfer package (F9).
    SaveTransfer,
    /// A transfer package to receive (F9).
    OpenTransfer,
}

/// Shows the native dialog; answers the chosen path, or null if the chef cancelled.
#[tauri::command(async)]
pub fn choose_file(app: AppHandle, granted: tauri::State<'_, Granted>, folders: tauri::State<'_, GrantedFolders>, purpose: Purpose, suggested_name: Option<String>) -> Option<String> {
    let chosen = pick(&app, purpose, suggested_name)?;
    if purpose == Purpose::ImportFolder {
        let folder = std::fs::canonicalize(&chosen).ok().filter(|f| f.is_dir())?;
        folders.0.lock().unwrap_or_else(|p| p.into_inner()).insert(folder);
    } else if purpose == Purpose::OpenTransfer {
        granted.1.lock().unwrap_or_else(|p| p.into_inner()).insert(chosen.clone());
    } else {
        granted.0.lock().unwrap_or_else(|p| p.into_inner()).insert(chosen.clone());
    }
    Some(chosen.display().to_string())
}

/// One file found in a chosen folder.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderEntry {
    /// Its full path, for adding it.
    path: String,
    /// Its path inside the chosen folder, with `/` between folders: its provenance.
    relative: String,
    size: u64,
    /// When the file was last changed, in milliseconds since 1970; not when it was captured.
    modified_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderListing {
    /// The folder's canonical location: what identifies it, for carrying on an import (kept on this device only).
    folder: String,
    entries: Vec<FolderEntry>,
    /// Hidden and system files, and links, left out.
    skipped: usize,
    /// True when there were more files than one import takes.
    truncated: bool,
}

/// The most files one listing answers, and how deep it looks.
const MAX_ENTRIES: usize = 20_000;
const MAX_DEPTH: usize = 16;

fn left_out(name: &str) -> bool {
    name.starts_with('.') || name.eq_ignore_ascii_case("thumbs.db") || name.eq_ignore_ascii_case("desktop.ini")
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut FolderListing) -> std::io::Result<()> {
    let mut items: Vec<_> = std::fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
    items.sort_by_key(|e| e.file_name());
    for item in items {
        if out.entries.len() >= MAX_ENTRIES {
            out.truncated = true;
            return Ok(());
        }
        let name = item.file_name().to_string_lossy().into_owned();
        // Never followed: a link could lead out of the chosen folder.
        let meta = match std::fs::symlink_metadata(item.path()) {
            Ok(m) => m,
            Err(_) => {
                out.skipped += 1;
                continue;
            }
        };
        if left_out(&name) || meta.file_type().is_symlink() {
            out.skipped += 1;
        } else if meta.is_dir() {
            if depth < MAX_DEPTH {
                walk(root, &item.path(), depth + 1, out)?;
            } else {
                out.skipped += 1;
            }
        } else if meta.is_file() {
            let path = item.path();
            let relative = path.strip_prefix(root).unwrap_or(&path).components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/");
            let modified_ms = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64);
            out.entries.push(FolderEntry { path: path.display().to_string(), relative, size: meta.len(), modified_ms });
        } else {
            out.skipped += 1;
        }
    }
    Ok(())
}

/// The files in a folder the chef chose to import from, in name order. Reads names and sizes only, no contents.
#[tauri::command(async)]
pub fn list_folder(folders: tauri::State<'_, GrantedFolders>, path: String) -> Result<FolderListing, String> {
    let folder = std::fs::canonicalize(&path).map_err(|_| "That folder isn't there any more.".to_string())?;
    if !folders.0.lock().unwrap_or_else(|p| p.into_inner()).contains(&folder) {
        return Err("Gus can only look in a folder you chose.".into());
    }
    let mut out = FolderListing { folder: folder.display().to_string(), entries: Vec::new(), skipped: 0, truncated: false };
    walk(&folder, &folder, 0, &mut out).map_err(|e| format!("That folder couldn't be read: {e}"))?;
    Ok(out)
}

/// True when `path` is a file inside a folder the chef chose to import from.
fn inside_chosen_folder(folders: &GrantedFolders, path: &Path) -> bool {
    let Ok(file) = std::fs::canonicalize(path) else { return false };
    if !file.is_file() {
        return false;
    }
    folders.0.lock().unwrap_or_else(|p| p.into_inner()).iter().any(|f| file.starts_with(f))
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
        Purpose::AddFile => dialog.blocking_pick_file(),
        Purpose::ImportFolder => dialog.blocking_pick_folder(),
        Purpose::SaveTransfer => dialog.add_filter("Gus transfer package", &["gus-transfer"]).set_file_name(suggested_name.unwrap_or_else(|| "gus.gus-transfer".into())).blocking_save_file(),
        Purpose::OpenTransfer => dialog.add_filter("Gus transfer package", &["gus-transfer"]).blocking_pick_file(),
    }?;
    picked.into_path().ok()
}

/// A message naming a file (backups, a file to add) may only use a path the chef chose, and each choice works once.
/// A file inside a folder chosen for import may be added (read, never written). Other messages pass untouched.
pub fn check(granted: &Granted, folders: &GrantedFolders, message: &Value) -> Result<(), gus_store::StoreError> {
    let path = match message.get("op").and_then(Value::as_str) {
        Some("writeBackup") => message.pointer("/request/out"),
        Some("readBackup") => message.pointer("/request/path"),
        Some("addFile") => message.pointer("/path"),
        _ => return Ok(()),
    };
    let path = path.and_then(Value::as_str).map(PathBuf::from);
    let is_add = message.get("op").and_then(Value::as_str) == Some("addFile");
    if let (true, Some(p)) = (is_add, &path) {
        if inside_chosen_folder(folders, p) {
            return Ok(());
        }
    }
    let reads_package = message.get("op").and_then(Value::as_str) == Some("readBackup") && message.pointer("/request/package").and_then(Value::as_bool) == Some(true);
    if let (true, Some(p)) = (reads_package, &path) {
        if granted.1.lock().unwrap_or_else(|p| p.into_inner()).contains(p) {
            return Ok(());
        }
    }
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
