//! The storage core over standard input and output, one JSON message per line,
//! so the TypeScript tests run against this same code (F1_PLAN §5.1, R-6).
//!
//!   gus-store-cli <folder>
//!   → {"id":1,"op":"get","name":"gus-unit-…","table":"settings","key":"k"}
//!   ← {"id":1,"ok":{…}}   or   {"id":1,"err":{"code":"…","message":"…"}}
//!
//! Bytes travel as base64. It's a test bridge only: the app calls the same
//! functions through Tauri's commands.

use base64::Engine as _;
use gus_store::{Commit, Decl, Query, Store, StoreError};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::time::Duration;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Msg {
    Open { name: String, decl: Decl },
    Close { name: String },
    Drop { name: String },
    List,
    Version { name: String },
    Get { name: String, table: String, key: String },
    BulkGet { name: String, table: String, keys: Vec<String> },
    All { name: String, table: String },
    Count { name: String, table: String },
    Rev { name: String, table: String },
    Query { name: String, table: String, query: Query },
    Commit { name: String, commit: Commit },
    PrepareUpgrade { name: String },
    PutBlob { data: String },
    GetBlob { hash: String },
    HasBlob { hash: String },
    VerifyBlob { hash: String },
    Sweep { #[serde(rename = "graceMs")] grace_ms: u64 },
}

fn run(store: &mut Store, msg: Msg) -> Result<Value, StoreError> {
    let b64 = base64::engine::general_purpose::STANDARD;
    Ok(match msg {
        Msg::Open { name, decl } => to(&store.open(&name, decl)?),
        Msg::Close { name } => {
            store.close(&name);
            Value::Null
        }
        Msg::Drop { name } => {
            store.drop_db(&name)?;
            Value::Null
        }
        Msg::List => json!(store.list()?),
        Msg::Version { name } => json!(store.version(&name)?),
        Msg::Get { name, table, key } => to(&store.get(&name, &table, &key)?),
        Msg::BulkGet { name, table, keys } => to(&store.bulk_get(&name, &table, &keys)?),
        Msg::All { name, table } => to(&store.all(&name, &table)?),
        Msg::Count { name, table } => {
            let (n, rev) = store.count(&name, &table)?;
            json!({ "count": n, "rev": rev })
        }
        Msg::Rev { name, table } => json!(store.rev(&name, &table)?),
        Msg::Query { name, table, query } => to(&store.query(&name, &table, &query)?),
        Msg::Commit { name, commit } => to(&store.commit(&name, commit)?),
        Msg::PrepareUpgrade { name } => json!(store.prepare_upgrade(&name)?.file_name().unwrap().to_string_lossy()),
        Msg::PutBlob { data } => {
            let bytes = b64.decode(data).map_err(|e| StoreError { code: "bad-data", message: e.to_string() })?;
            to(&store.put_blob(&bytes)?)
        }
        Msg::GetBlob { hash } => json!(b64.encode(store.get_blob(&hash)?)),
        Msg::HasBlob { hash } => json!(store.has_blob(&hash)),
        Msg::VerifyBlob { hash } => json!(store.verify_blob(&hash)?),
        Msg::Sweep { grace_ms } => json!(store.sweep(Duration::from_millis(grace_ms))?),
    })
}

fn to<T: serde::Serialize>(v: &T) -> Value {
    serde_json::to_value(v).unwrap_or(Value::Null)
}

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
        let reply = match serde_json::from_value::<Msg>(parsed) {
            Ok(msg) => match run(&mut store, msg) {
                Ok(v) => json!({ "id": id, "ok": v }),
                Err(e) => json!({ "id": id, "err": e }),
            },
            Err(e) => json!({ "id": id, "err": { "code": "bad-message", "message": e.to_string() } }),
        };
        let _ = writeln!(out, "{reply}");
        let _ = out.flush();
    }
}
