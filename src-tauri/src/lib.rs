//! The Gus app shell (F1). It holds no culinary or service rules: those are
//! TypeScript (D160, L-3). Rust here does three things:
//!
//! - runs the storage core (store/) for the page, one message at a time;
//! - tells every window when a commit changed something, so live views re-read;
//! - manages windows: one app, any number of windows, all on one notebook.
//!
//! Where the notebook lives: the app's local data folder, which the operating
//! system keys by identifier, so production (io.github.stockol.notebook),
//! development (.dev) and test (.test) builds can never share data (L-1).

#[cfg(feature = "test-hooks")]
mod hold;
mod clock;
mod closing;
mod files;
mod windows;

use gus_store::{protocol, Store, StoreError};
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// The storage core, shared by every window. One operation at a time: each is
/// short, and the core's revision checks make the order safe.
struct Core(Mutex<Store>);

/// What the page is told after a commit that changed tables.
#[derive(Clone, Serialize)]
struct Changed {
    name: String,
    tables: Vec<String>,
    /// The window that committed: it has already updated itself.
    window: String,
}

fn lock(core: &Core) -> Result<std::sync::MutexGuard<'_, Store>, StoreError> {
    // A panic mid-operation can't leave SQLite half-written (its transaction
    // rolls back), so a poisoned lock is safe to take over.
    Ok(core.0.lock().unwrap_or_else(|p| p.into_inner()))
}

/// Every storage operation except blob bytes: see store/src/protocol.rs.
#[tauri::command(async)]
fn store(app: AppHandle, window: tauri::Window, core: State<'_, Core>, granted: State<'_, files::Granted>, folders: State<'_, files::GrantedFolders>, message: Value) -> Result<Value, StoreError> {
    files::check(&granted, &folders, &message)?;
    #[cfg(feature = "test-hooks")]
    hold::wait_for(&message);
    let op = message.get("op").and_then(Value::as_str).unwrap_or_default().to_string();
    let is_commit = op == "commit";
    let name = message.get("name").and_then(Value::as_str).unwrap_or_default().to_string();
    let replaces = op == "adopt" || op == "putBack";
    if replaces && app.webview_windows().len() > 1 {
        // Another window may hold typing not yet saved; replacing the notebook under it would lose it.
        return Err(StoreError { code: "other-windows", message: "Close Gus’s other windows first: this replaces the notebook they’re showing.".into() });
    }
    let result = protocol::handle(&mut *lock(&core)?, message)?;
    if replaces {
        // The notebook was replaced (a restore or an import): every window starts again on the new one.
        let _ = app.emit("gus:replaced", ());
    }
    if is_commit && result.get("result").and_then(Value::as_str) == Some("ok") {
        let tables: Vec<String> = serde_json::from_value(result.get("tables").cloned().unwrap_or_default()).unwrap_or_default();
        if !tables.is_empty() {
            // Telling the windows is best effort: a window that misses it still reads fresh data next time.
            let _ = app.emit("gus:changed", Changed { name, tables, window: window.label().to_string() });
        }
    }
    Ok(result)
}

/// Stores bytes (the request body, not JSON) as a blob; answers its hash and size.
#[tauri::command(async)]
fn store_put_blob(request: tauri::ipc::Request<'_>, core: State<'_, Core>) -> Result<Value, StoreError> {
    let bytes: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(b) => b.clone(),
        tauri::ipc::InvokeBody::Json(v) => serde_json::from_value(v.clone()).map_err(|e| StoreError { code: "bad-data", message: e.to_string() })?,
    };
    let info = lock(&core)?.put_blob(&bytes)?;
    serde_json::to_value(info).map_err(|e| StoreError { code: "bad-data", message: e.to_string() })
}

/// A blob's bytes, sent raw.
#[tauri::command(async)]
fn store_get_blob(core: State<'_, Core>, hash: String) -> Result<tauri::ipc::Response, StoreError> {
    Ok(tauri::ipc::Response::new(lock(&core)?.get_blob(&hash)?))
}

/// What this installation is: shown in Settings and recorded in test evidence.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct About {
    identifier: String,
    version: String,
    data_folder: String,
    test_hooks: bool,
}

#[tauri::command]
fn about(app: AppHandle, core: State<'_, Core>) -> Result<About, StoreError> {
    // On Android the application id (…notebook.test, …notebook.dev) can differ
    // from Tauri's identifier; the app's private folder is named after it.
    #[cfg(target_os = "android")]
    let identifier = app
        .path()
        .app_local_data_dir()
        .ok()
        .and_then(|dir| dir.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).find(|c| c.starts_with(&app.config().identifier)))
        .unwrap_or_else(|| app.config().identifier.clone());
    #[cfg(not(target_os = "android"))]
    let identifier = app.config().identifier.clone();
    Ok(About {
        identifier,
        version: app.package_info().version.to_string(),
        data_folder: lock(&core)?.dir().display().to_string(),
        test_hooks: cfg!(feature = "test-hooks"),
    })
}

/// Opens another window on the same notebook.
#[tauri::command(async)]
fn new_window(app: AppHandle) -> Result<String, String> {
    windows::open_another(&app)
}

/// The notebook's folder and the installation identity's file: in the app's
/// local data folder, the identity beside the notebook folder rather than in
/// it. Test builds may name a folder instead (GUS_DATA_DIR), holding both.
fn data_folder(app: &AppHandle) -> Result<(PathBuf, PathBuf), Box<dyn std::error::Error>> {
    #[cfg(feature = "test-hooks")]
    if let Ok(dir) = std::env::var("GUS_DATA_DIR") {
        let dir = PathBuf::from(dir);
        return Ok((dir.clone(), dir.join("installation.json")));
    }
    let root = app.path().app_local_data_dir()?;
    // On Android a test package keeps Tauri's identifier and differs only by
    // its application id (…notebook.test), which names its private folder. A
    // build with test hooks refuses any other folder, so it can never open a
    // production or development notebook (L-1).
    #[cfg(all(feature = "test-hooks", target_os = "android"))]
    if !root.to_string_lossy().contains("io.github.stockol.notebook.test") {
        return Err(format!("a test build must be installed as io.github.stockol.notebook.test, not in {}", root.display()).into());
    }
    Ok((root.join("notebook"), root.join("installation.json")))
}

/// The commands the page may call; test builds add the hold for browser tests.
fn handlers() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    #[cfg(feature = "test-hooks")]
    return tauri::generate_handler![store, store_put_blob, store_get_blob, about, new_window, clock::moment, closing::ready_to_close, files::choose_file, files::list_folder, hold::test_hold, hold::test_release, files::test::test_choose_next, windows::test_close_window];
    #[cfg(not(feature = "test-hooks"))]
    return tauri::generate_handler![store, store_put_blob, store_get_blob, about, new_window, clock::moment, closing::ready_to_close, files::choose_file, files::list_folder];
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // A second launch brings the open app forward instead of starting another
    // copy on the same files (desktop; Android has one task already).
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| windows::bring_forward(app)));
    builder
        .plugin(tauri_plugin_dialog::init())
        .manage(files::Granted::default())
        .manage(files::GrantedFolders::default())
        .manage(closing::Closing::default())
        .on_window_event(closing::on_window_event)
        .setup(|app| {
            let (dir, identity) = data_folder(app.handle())?;
            let store = Store::with_identity(&dir, identity).map_err(|e| format!("can't use the notebook folder {}: {e}", dir.display()))?;
            app.manage(Core(Mutex::new(store)));
            windows::open_main(app.handle())?;
            Ok(())
        })
        .invoke_handler(handlers())
        .build(tauri::generate_context!())
        .expect("Gus couldn't start")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                // Waits for any commit still running (it holds the core), then closes the notebook cleanly.
                if let Some(core) = app.try_state::<Core>() {
                    if let Ok(mut store) = lock(&core) {
                        store.close_all();
                    }
                }
            }
        });
}
