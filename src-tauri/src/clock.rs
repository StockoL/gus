//! Clocks (F1-9, W7.1–W7.2): a moment is the wall clock and the time since the
//! device started, counting sleep, with the start's identity. Wall clocks
//! can be changed; time since start can't, but restarts at a reboot. Together
//! they let TypeScript (domain/time/elapsed.ts) tell a right elapsed time from
//! one that can't be known. No rule about what to show is here.

use serde::Serialize;

#[derive(Serialize)]
pub struct Moment {
    /// Milliseconds since 1970 by the wall clock (which the chef or the network may change).
    wall: u64,
    /// Milliseconds since the device started, counting time asleep.
    up: u64,
    /// Which start this is: changes at every reboot.
    boot: String,
}

#[tauri::command(async)]
pub fn moment(app: tauri::AppHandle) -> Moment {
    let wall = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    Moment { wall, up: os::up(), boot: os::boot(&app) }
}

#[cfg(windows)]
mod os {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetTickCount64() -> u64;
    }
    #[link(name = "advapi32")]
    extern "system" {
        fn RegGetValueW(key: isize, sub: *const u16, value: *const u16, flags: u32, kind: *mut u32, data: *mut u32, size: *mut u32) -> i32;
    }

    /// GetTickCount64 counts time asleep and hibernating (QueryUnbiasedInterruptTime wouldn't).
    pub fn up() -> u64 {
        unsafe { GetTickCount64() }
    }

    /// Windows counts its starts in the registry (BootId, read-only for apps).
    pub fn boot(_: &tauri::AppHandle) -> String {
        let wide = |t: &str| t.encode_utf16().chain([0]).collect::<Vec<_>>();
        let (mut data, mut size) = (0u32, 4u32);
        const HKEY_LOCAL_MACHINE: isize = 0x8000_0002u32 as i32 as isize;
        const RRF_RT_REG_DWORD: u32 = 0x10;
        let err = unsafe {
            RegGetValueW(
                HKEY_LOCAL_MACHINE,
                wide(r"SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management\PrefetchParameters").as_ptr(),
                wide("BootId").as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                &mut data,
                &mut size,
            )
        };
        // If it can't be read, every start looks different: elapsed times across starts are then "uncertain", never wrong.
        if err == 0 { format!("w{data}") } else { format!("w?{}", std::process::id()) }
    }
}

#[cfg(target_os = "android")]
mod os {
    use jni::objects::JValue;
    use tauri::Manager;

    /// CLOCK_BOOTTIME counts time asleep (CLOCK_MONOTONIC wouldn't).
    pub fn up() -> u64 {
        let mut t = libc::timespec { tv_sec: 0, tv_nsec: 0 };
        unsafe { libc::clock_gettime(libc::CLOCK_BOOTTIME, &mut t) };
        t.tv_sec as u64 * 1000 + t.tv_nsec as u64 / 1_000_000
    }

    static BOOT: std::sync::OnceLock<String> = std::sync::OnceLock::new();

    /// Android counts its starts (Settings.Global.BOOT_COUNT), read once per process.
    pub fn boot(app: &tauri::AppHandle) -> String {
        BOOT.get_or_init(|| {
            let (tx, rx) = std::sync::mpsc::channel();
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.with_webview(move |w| {
                    w.jni_handle().exec(move |env, activity, _| {
                        let n = (|| -> jni::errors::Result<i32> {
                            let r = env.call_method(activity, "getContentResolver", "()Landroid/content/ContentResolver;", &[])?.l()?;
                            let k = env.new_string("boot_count")?;
                            env.call_static_method("android/provider/Settings$Global", "getInt", "(Landroid/content/ContentResolver;Ljava/lang/String;I)I", &[JValue::Object(&r), JValue::Object(&k), JValue::Int(-1)])?.i()
                        })();
                        if n.is_err() {
                            let _ = env.exception_clear();
                        }
                        let _ = tx.send(n.unwrap_or(-2));
                    })
                });
            }
            match rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap_or(-3) {
                n if n >= 0 => format!("a{n}"),
                // Unknown: every start looks different, so times across starts are "uncertain", never wrong.
                _ => format!("a?{}", std::process::id()),
            }
        })
        .clone()
    }
}

#[cfg(not(any(windows, target_os = "android")))]
mod os {
    /// Other systems aren't delivered (D144): every start looks different, so times across starts are "uncertain".
    pub fn up() -> u64 {
        0
    }
    pub fn boot(_: &tauri::AppHandle) -> String {
        format!("x?{}", std::process::id())
    }
}
