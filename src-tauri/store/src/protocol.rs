//! The storage core's messages: one JSON object per operation, named by `op`.
//! The test bridge (bin/cli.rs) and the app's `store` command both use this,
//! so the TypeScript tests exercise exactly what the app runs. Bytes travel
//! as base64 here; the app has raw-byte commands for blobs as well.

use crate::{Commit, Decl, Query, Store, StoreError};
use base64::Engine as _;
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum Msg {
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
    CheckBlobs { hashes: Vec<String>, deep: bool },
    Sweep { #[serde(rename = "graceMs")] grace_ms: u64 },
    WriteBackup { request: crate::backup::WriteRequest },
    ReadBackup { request: crate::backup::ReadRequest },
    Adopt { from: String },
    Installation,
    StartJob { name: String, kind: String },
    ResumeJobs { name: String },
    /// `job`, not `id`: a message's `id` is the bridge's own (bin/cli.rs).
    Job { name: String, job: String },
    CancelJob { name: String, job: String },
    /// Test builds only: this process's peak memory (working set), for measurements.
    #[cfg(feature = "test-hooks")]
    TestPeakMemory,
}

/// Runs one message.
pub fn run(store: &mut Store, msg: Msg) -> Result<Value, StoreError> {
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
        Msg::CheckBlobs { hashes, deep } => to(&store.check_blobs(&hashes, deep)?),
        Msg::Sweep { grace_ms } => json!(store.sweep(Duration::from_millis(grace_ms))?),
        Msg::WriteBackup { request } => crate::backup::write_backup(store, request)?,
        Msg::ReadBackup { request } => crate::backup::read_backup(store, request)?,
        Msg::Adopt { from } => json!({ "recovery": store.adopt(&from)? }),
        Msg::StartJob { name, kind } => to_json(store.start_job(&name, &kind)?)?,
        Msg::ResumeJobs { name } => to_json(store.resume_jobs(&name)?)?,
        Msg::Job { name, job } => to_json(store.job(&name, &job)?)?,
        Msg::CancelJob { name, job } => {
            store.cancel_job(&name, &job)?;
            Value::Null
        }
        #[cfg(feature = "test-hooks")]
        Msg::TestPeakMemory => json!({ "peakBytes": crate::peak_memory() }),
        Msg::Installation => serde_json::to_value(store.installation()?).map_err(|e| StoreError::new("bad-data", e.to_string()))?,
    })
}

fn to<T: serde::Serialize>(v: &T) -> Value {
    serde_json::to_value(v).unwrap_or(Value::Null)
}


/// Parses and runs one message given as JSON.
pub fn handle(store: &mut Store, message: Value) -> Result<Value, StoreError> {
    let msg = serde_json::from_value::<Msg>(message).map_err(|e| StoreError { code: "bad-message", message: e.to_string() })?;
    run(store, msg)
}

fn to_json<T: serde::Serialize>(value: T) -> Result<Value, StoreError> {
    serde_json::to_value(value).map_err(|e| StoreError::new("bad-data", e.to_string()))
}
