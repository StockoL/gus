//! Windows: the first one, more on request, bringing the app forward on a
//! second launch, and reloading a page whose process died (renderer recovery,
//! F1-9; measured in C2.1 as 10 of 10 recoveries on Windows).

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Test builds only: GUS_QUIET puts windows off-screen and out of the taskbar,
/// so automated runs never take the focus from whoever is using the computer.
fn quiet() -> bool {
    cfg!(feature = "test-hooks") && std::env::var_os("GUS_QUIET").is_some()
}

pub fn open_main(app: &AppHandle) -> Result<(), String> {
    build(app, "main").map(|_| ())
}

pub fn open_another(app: &AppHandle) -> Result<String, String> {
    let mut n = 2;
    while app.get_webview_window(&format!("w{n}")).is_some() {
        n += 1;
    }
    let label = format!("w{n}");
    build(app, &label)?;
    Ok(label)
}

/// A second launch: show the most recent window (or open one if all were closed).
#[cfg(desktop)]
pub fn bring_forward(app: &AppHandle) {
    match app.webview_windows().into_values().next() {
        Some(w) => {
            let _ = w.unminimize();
            let _ = w.show();
            if !quiet() {
                let _ = w.set_focus();
            }
        }
        None => {
            let _ = open_main(app);
        }
    }
}

fn build(app: &AppHandle, label: &str) -> Result<WebviewWindow, String> {
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()));
    #[cfg(desktop)]
    let builder = {
        let q = quiet();
        let b = builder.title("Gus").inner_size(1100.0, 860.0).min_inner_size(360.0, 480.0);
        if q {
            // Created already off-screen, never activated, never in the taskbar: nothing appears.
            // (Shown, not hidden: a hidden WebView2 can be throttled, which tests mustn't measure.)
            b.visible(true).focused(false).skip_taskbar(true).position(-6000.0, 20.0)
        } else {
            b
        }
    };
    let window = builder.build().map_err(|e| e.to_string())?;
    #[cfg(windows)]
    recover_on_failure(&window)?;
    Ok(window)
}

/// When the page's process dies, load the page again: what was saved is in the
/// storage core, and the page re-reads it. At most three times a minute, so a
/// page that dies on load doesn't loop for ever.
#[cfg(windows)]
fn recover_on_failure(window: &WebviewWindow) -> Result<(), String> {
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};
    let recent: Arc<Mutex<Vec<Instant>>> = Arc::default();
    window
        .with_webview(move |w| unsafe {
            let Ok(core) = w.controller().CoreWebView2() else { return };
            let mut token = 0;
            let handler = webview2_com::ProcessFailedEventHandler::create(Box::new(move |sender, _| {
                let mut times = recent.lock().unwrap_or_else(|p| p.into_inner());
                times.retain(|t| t.elapsed() < Duration::from_secs(60));
                if times.len() < 3 {
                    times.push(Instant::now());
                    if let Some(c) = sender {
                        c.Reload()?;
                    }
                }
                Ok(())
            }));
            let _ = core.add_ProcessFailed(&handler, &mut token);
        })
        .map_err(|e| e.to_string())
}

/// Test builds only: closes a window as its close button would (a debugging
/// connection can close the page inside a window, but not the window).
#[cfg(feature = "test-hooks")]
#[tauri::command]
pub fn test_close_window(app: AppHandle, label: String) -> Result<(), String> {
    app.get_webview_window(&label).ok_or_else(|| format!("no window {label}"))?.close().map_err(|e| e.to_string())
}
