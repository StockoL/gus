//! Closing a window without losing typing (F1_PLAN §5.5: "typing is saved on
//! closing; quitting waits for pending commits").
//!
//! When a window is asked to close, it stays open and is told ("gus:closing");
//! its page saves what it holds and answers (`ready_to_close`), and only then
//! is the window destroyed. A page that doesn't answer within LIMIT (hung, or
//! its process died) doesn't keep the window open for ever. When the last
//! window has gone, the app takes the storage core once more, which waits for
//! any commit still running, and closes the notebook cleanly.

use std::collections::HashMap;
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager, Window, WindowEvent};

const LIMIT: Duration = Duration::from_secs(5);

/// Windows waiting for their page to finish saving.
#[derive(Default)]
pub struct Closing(Mutex<HashMap<String, Sender<()>>>);

/// The window event handler: holds a close until the page has saved.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else { return };
    api.prevent_close();
    let label = window.label().to_string();
    let (tx, rx) = channel();
    {
        let closing = window.state::<Closing>();
        let mut waiting = closing.0.lock().unwrap_or_else(|p| p.into_inner());
        if waiting.contains_key(&label) {
            return; // already closing: the first request finishes it
        }
        waiting.insert(label.clone(), tx);
    }
    if window.emit_to(label.as_str(), "gus:closing", ()).is_err() {
        let _ = window.destroy();
        return;
    }
    let window = window.clone();
    std::thread::spawn(move || {
        let _ = rx.recv_timeout(LIMIT);
        window.state::<Closing>().0.lock().unwrap_or_else(|p| p.into_inner()).remove(&label);
        let _ = window.destroy();
    });
}

/// The page has saved what it held: the window may close.
#[tauri::command]
pub fn ready_to_close(window: Window, closing: tauri::State<'_, Closing>) {
    if let Some(tx) = closing.0.lock().unwrap_or_else(|p| p.into_inner()).get(window.label()) {
        let _ = tx.send(());
    }
}
