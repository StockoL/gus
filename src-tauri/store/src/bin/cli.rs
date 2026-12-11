//! The storage core over standard input and output, one JSON message per line,
//! so the TypeScript tests run against this same code (F1_PLAN §5.1, R-6).
//!
//!   gus-store-cli <folder>
//!   → {"id":1,"op":"get","name":"gus-unit-…","table":"settings","key":"k"}
//!   ← {"id":1,"ok":{…}}   or   {"id":1,"err":{"code":"…","message":"…"}}
//!
//! Bytes travel as base64. It's a test bridge only: the app calls the same
//! functions through Tauri's commands.

use gus_store::{protocol, Store};
use serde_json::{json, Value};
use std::io::{BufRead, Write};

fn main() {
    let dir = std::env::args().nth(1).expect("usage: gus-store-cli <folder>");
    let mut store = Store::new(dir).expect("can't use that folder");
    let stdin = std::io::stdin();
    let mut out = std::io::BufWriter::new(std::io::stdout());
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let parsed: Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(e) => {
                let _ = writeln!(out, "{}", json!({ "id": null, "err": { "code": "bad-message", "message": e.to_string() } }));
                let _ = out.flush();
                continue;
            }
        };
        let id = parsed.get("id").cloned().unwrap_or(Value::Null);
        let reply = match protocol::handle(&mut store, parsed) {
            Ok(v) => json!({ "id": id, "ok": v }),
            Err(e) => json!({ "id": id, "err": e }),
        };
        let _ = writeln!(out, "{reply}");
        let _ = out.flush();
    }
}
