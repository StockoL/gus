//! Durable background jobs (F1_PLAN §5.7; qualification 3; W11.1–W11.3).
//!
//! TypeScript decides that a job should run; the storage core carries it out,
//! with or without a page. A job's progress is in the notebook itself (the
//! core's own `_jobs` table, never part of a backup), saved after every item,
//! so a job killed at any point resumes where it was on the next start and
//! finishes with the same result as one never interrupted. Nothing assumes it
//! ran continuously. A cancelled job stops within 2 s and leaves its last
//! saved progress, never half an item.
//!
//! Jobs make no culinary judgement. The one kind so far, `verifyMedia`, reads
//! every stored file and checks its bytes still match its name (SHA-256),
//! listing any that are damaged or missing.
//!
//! Each job runs on its own thread with its own SQLite connection, so the
//! notebook's foreground writes carry on throughout (WAL; each progress write
//! is one short transaction).

use crate::{is_hash, kill_point, Result, Store, StoreError};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: String,
    pub kind: String,
    /// running, cancelled or finished.
    pub state: String,
    pub done: i64,
    pub total: i64,
    pub result: Value,
}

pub(crate) const TABLE: &str = "create table if not exists _jobs(id text primary key, kind text not null, state text not null, cursor text, done integer not null, total integer not null, result text not null) without rowid;";

fn read(conn: &Connection, id: &str) -> Result<Option<Job>> {
    Ok(conn
        .query_row("select id, kind, state, done, total, result from _jobs where id = ?1", [id], |r| {
            Ok(Job { id: r.get(0)?, kind: r.get(1)?, state: r.get(2)?, done: r.get(3)?, total: r.get(4)?, result: serde_json::from_str(&r.get::<_, String>(5)?).unwrap_or(Value::Null) })
        })
        .optional()?)
}

impl Store {
    fn jobs_conn(&self, name: &str) -> Result<&Connection> {
        let db = self.dbs.get(name).ok_or_else(|| StoreError::new("not-open", format!("database \"{name}\" isn't open")))?;
        db.conn.execute_batch(TABLE)?;
        Ok(&db.conn)
    }

    /// Starts a job of `kind`, or answers the one of that kind already running.
    pub fn start_job(&mut self, name: &str, kind: &str) -> Result<Job> {
        if kind != "verifyMedia" {
            return Err(StoreError::new("bad-job", format!("no job \"{kind}\"")));
        }
        let conn = self.jobs_conn(name)?;
        let running: Option<String> = conn.query_row("select id from _jobs where kind = ?1 and state = 'running'", [kind], |r| r.get(0)).optional()?;
        let id = match running {
            Some(id) => id,
            None => {
                let id = format!("{kind}-{}", crate::now_millis());
                let has_blobs: bool = conn.query_row("select count(*) from sqlite_master where name = 't_blobs'", [], |r| r.get::<_, i64>(0))? > 0;
                let total: i64 = if has_blobs { conn.query_row("select count(*) from t_blobs", [], |r| r.get(0))? } else { 0 };
                conn.execute("insert into _jobs values(?1, ?2, 'running', null, 0, ?3, ?4)", params![id, kind, total, json!({ "damaged": [], "missing": [] }).to_string()])?;
                id
            }
        };
        kill_point("job:started");
        self.run_job(name, &id)?;
        Ok(read(self.jobs_conn(name)?, &id)?.expect("just written"))
    }

    /// Resumes every job that was running when the app last stopped (call after opening).
    pub fn resume_jobs(&mut self, name: &str) -> Result<Vec<Job>> {
        let conn = self.jobs_conn(name)?;
        let mut st = conn.prepare("select id from _jobs where state = 'running'")?;
        let ids: Vec<String> = st.query_map([], |r| r.get(0))?.collect::<std::result::Result<_, _>>()?;
        drop(st);
        let mut out = vec![];
        for id in ids {
            self.run_job(name, &id)?;
            out.extend(read(self.jobs_conn(name)?, &id)?);
        }
        Ok(out)
    }

    pub fn job(&self, name: &str, id: &str) -> Result<Option<Job>> {
        let db = self.dbs.get(name).ok_or_else(|| StoreError::new("not-open", format!("database \"{name}\" isn't open")))?;
        db.conn.execute_batch(TABLE)?;
        read(&db.conn, id)
    }

    /// Asks a job to stop. It does within 2 s, keeping what it had saved.
    pub fn cancel_job(&mut self, name: &str, id: &str) -> Result<()> {
        if let Some(flag) = self.cancels.get(id) {
            flag.store(true, Ordering::SeqCst);
        }
        // A job not running in this process (it ended with the app) is marked here.
        self.jobs_conn(name)?.execute("update _jobs set state = 'cancelled' where id = ?1 and state = 'running'", [id])?;
        Ok(())
    }

    /// Starts the job's thread, unless it's already running in this process.
    fn run_job(&mut self, name: &str, id: &str) -> Result<()> {
        if self.workers.get(id).is_some_and(|h| !h.is_finished()) {
            return Ok(());
        }
        let cancel = Arc::new(AtomicBool::new(false));
        self.cancels.insert(id.to_string(), cancel.clone());
        let (path, media, job) = (self.path(name), self.dir.join("media"), id.to_string());
        let handle = std::thread::spawn(move || {
            let id = job;
            if let Err(e) = verify_media(&path, &media, &id, &cancel) {
                // Recorded on the job, so the page can say what happened; the job can be started again.
                if let Ok(conn) = Connection::open(&path) {
                    let _ = conn.execute("update _jobs set state = 'failed', result = json_set(result, '$.error', ?2) where id = ?1", params![id, e.to_string()]);
                }
            }
        });
        self.workers.insert(id.to_string(), handle);
        Ok(())
    }

    /// Waits for every job thread of this process to end.
    pub fn wait_for_jobs(&mut self) {
        for (_, h) in self.workers.drain() {
            let _ = h.join();
        }
    }

    /// Stops every job thread (each keeps its saved progress) and waits for them:
    /// before the notebook's file is switched, which an open connection would prevent.
    pub(crate) fn pause_jobs(&mut self) {
        for flag in self.cancels.values() {
            flag.store(true, Ordering::SeqCst);
        }
        self.wait_for_jobs();
    }
}

/// The `verifyMedia` job: every row of `blobs`, in key order, from where it stopped.
fn verify_media(path: &Path, media: &Path, id: &str, cancel: &AtomicBool) -> Result<()> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(Duration::from_secs(5))?;
    conn.execute_batch("pragma synchronous=full;")?;
    loop {
        if cancel.load(Ordering::SeqCst) {
            conn.execute("update _jobs set state = 'cancelled' where id = ?1 and state = 'running'", [id])?;
            return Ok(());
        }
        let (state, cursor): (String, Option<String>) = conn.query_row("select state, cursor from _jobs where id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        if state != "running" {
            return Ok(());
        }
        let next: Option<String> = conn.query_row("select k from t_blobs where k > ?1 order by k limit 1", [cursor.unwrap_or_default()], |r| r.get(0)).optional()?;
        let Some(hash) = next else {
            kill_point("job:finishing");
            conn.execute("update _jobs set state = 'finished' where id = ?1 and state = 'running'", [id])?;
            kill_point("job:finished");
            return Ok(());
        };
        let outcome = check_file(&media_path(media, &hash), &hash, cancel)?;
        let Some(outcome) = outcome else { continue }; // cancelled mid-file: nothing saved for it
        kill_point("job:checked");
        // The item's result and the progress past it, in one transaction: an item is counted once, or not yet.
        let tx = conn.unchecked_transaction()?;
        if let Some(list) = outcome {
            tx.execute(&format!("update _jobs set result = json_insert(result, '$.{list}[#]', ?2) where id = ?1"), params![id, hash])?;
        }
        tx.execute("update _jobs set cursor = ?2, done = done + 1 where id = ?1", params![id, hash])?;
        tx.commit()?;
        kill_point("job:saved");
    }
}

fn media_path(media: &Path, hash: &str) -> PathBuf {
    media.join(&hash[..2.min(hash.len())]).join(hash)
}

/// Some(None): the file is sound. Some(Some(list)): it's damaged or missing. None: cancelled part-way.
fn check_file(path: &Path, hash: &str, cancel: &AtomicBool) -> Result<Option<Option<&'static str>>> {
    if !is_hash(hash) {
        return Ok(Some(Some("damaged")));
    }
    let mut f = match std::fs::File::open(path) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Some(Some("missing"))),
        Err(e) => return Err(e.into()),
    };
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Ok(None);
        }
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(Some(if crate::hex(&hasher.finalize()) == hash { None } else { Some("damaged") }))
}
