//! Gus's storage core (F1_PLAN §5; D160).
//!
//! It keeps data. It holds **no culinary rules**: TypeScript reads, decides and
//! sends a batch of writes with the assumptions it relied on (preconditions).
//! This module checks those assumptions and applies the batch in one SQLite
//! transaction, or answers "stale" so TypeScript reads again and decides again.
//!
//! What it does enforce is structure (qualification 2): declared tables only,
//! text keys that match the record, the identity fields every record carries,
//! the schema version, refusal of a newer notebook before anything is read,
//! and that only staging databases can be dropped.
//!
//! Files (qualification 4): content-addressed media are written to a temporary
//! name, flushed and renamed into place *before* any transaction refers to
//! them. A file nothing refers to is an orphan and is swept later, after a
//! grace period; a file something refers to is never removed.
//!
//! Every notebook file is `<dir>/<name>.sqlite`; media are `<dir>/media/ab/<hash>`.
//! A restore switches notebooks by a recorded step (switch.rs); the
//! installation's identity is a file of its own, outside every database (identity.rs).

pub mod authority;
pub mod backup;
pub mod identity;
pub mod jobs;
pub mod recovery;
pub mod protocol;
pub mod switch;

use rusqlite::types::Value as SqlValue;
use rusqlite::{params, params_from_iter, Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// The one working notebook in an installation. It can't be dropped (only staging databases can).
pub const NOTEBOOK: &str = "gus";

// ─── Errors ───────────────────────────────────────────────────────────────

/// A refusal with a stable code that TypeScript can act on, and words for a person.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct StoreError {
    pub code: &'static str,
    pub message: String,
}

impl StoreError {
    fn new(code: &'static str, message: impl Into<String>) -> Self {
        StoreError { code, message: message.into() }
    }
}

impl std::fmt::Display for StoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl From<rusqlite::Error> for StoreError {
    fn from(e: rusqlite::Error) -> Self {
        // A full disk is something the chef can act on, so it gets its own code.
        if let rusqlite::Error::SqliteFailure(f, _) = &e {
            if f.code == rusqlite::ErrorCode::DiskFull {
                return StoreError::new("no-space", "There isn't enough storage space.");
            }
        }
        StoreError::new("sqlite", e.to_string())
    }
}

impl From<std::io::Error> for StoreError {
    fn from(e: std::io::Error) -> Self {
        if e.kind() == std::io::ErrorKind::StorageFull {
            return StoreError::new("no-space", "There isn't enough storage space.");
        }
        StoreError::new("io", e.to_string())
    }
}

pub type Result<T> = std::result::Result<T, StoreError>;

// ─── Declarations from TypeScript ─────────────────────────────────────────

/// The schema TypeScript expects: its version and its tables (src/data/schema.ts).
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Decl {
    pub version: u32,
    pub tables: Vec<TableDecl>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TableDecl {
    pub name: String,
    /// The field holding the key, e.g. `id`, `key`, `hash`.
    pub key: String,
    /// Indexed fields: `field`, or `[a+b]` for a compound index.
    #[serde(default)]
    pub indexes: Vec<String>,
    /// Rows are records (RecordBase): the identity fields are checked on every write.
    #[serde(default)]
    pub record: bool,
    /// Text fields kept in a full-text index beside the table (W6): each a
    /// top-level string field, written as words separated by spaces. The index
    /// is kept in step with the rows in every commit and is never authoritative:
    /// it is rebuilt from the rows whenever it doesn't match them. What the
    /// words are, and what a match means, is decided by the caller.
    #[serde(default)]
    pub text: Vec<String>,
}

/// Rows found by `text_search`, best first, with how many match in all.
#[derive(Debug, Clone, Serialize)]
pub struct TextHits {
    pub rows: Vec<Row>,
    pub total: i64,
    /// The table's revision when read.
    pub rev: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Row {
    pub key: String,
    pub rev: i64,
    pub json: Value,
}

/// A record whose change metadata is wrong (`check_records`).
#[derive(Debug, Clone, Serialize)]
pub struct RecordProblem {
    pub id: String,
    pub problem: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Rows {
    pub rows: Vec<Row>,
    /// The table's revision when read: a precondition on it covers membership.
    pub rev: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct OpenInfo {
    /// The version found on disk: 0 for a new notebook.
    pub found: u32,
    pub version: u32,
    /// True when `found` is older than `version`: only an upgrading commit may write.
    #[serde(rename = "upgradePending")]
    pub upgrade_pending: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
pub enum WriteOp {
    Put { table: String, json: Value },
    Delete { table: String, key: String },
    Clear { table: String },
    /// Removes a table the schema has retired. Only in an upgrading commit, and
    /// only for a table the new version no longer declares (schema v7, D168).
    Drop { table: String },
}

/// A batch of writes and the assumptions behind it (qualification 1).
#[derive(Debug, Clone, Deserialize, Default)]
pub struct Commit {
    /// Rows read: (table, key, revision), 0 meaning "was absent".
    #[serde(default, rename = "expectRows")]
    pub expect_rows: Vec<(String, String, i64)>,
    /// Tables scanned or queried: (table, revision). Any change to the table invalidates them.
    #[serde(default, rename = "expectTables")]
    pub expect_tables: Vec<(String, i64)>,
    #[serde(default)]
    pub writes: Vec<WriteOp>,
    /// Only an upgrade sets this, to the declared version.
    #[serde(default, rename = "setVersion")]
    pub set_version: Option<u32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "result", rename_all = "lowercase")]
pub enum CommitResult {
    Ok { seq: i64, tables: Vec<String> },
    /// An assumption no longer holds. Nothing was written.
    Stale { table: String, key: Option<String> },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Query {
    /// Equality on an index: one value per wanted match (an array per value for a compound index).
    Eq { index: String, values: Vec<Value> },
    /// A text index starting with a prefix.
    Prefix { index: String, prefix: String },
}

#[derive(Debug, Clone, Serialize)]
pub struct BlobInfo {
    pub hash: String,
    pub size: u64,
    /// False when the bytes were already stored.
    pub created: bool,
}

// ─── The store ────────────────────────────────────────────────────────────

pub(crate) struct Db {
    conn: Connection,
    decl: Decl,
    tables: HashMap<String, TableDecl>,
    on_disk: u32,
    /// The checked pre-upgrade copy, once made: an upgrade can't begin without it (qualification 5).
    upgrade_copy: Option<PathBuf>,
}

pub struct Store {
    dir: PathBuf,
    dbs: HashMap<String, Db>,
    identity: PathBuf,
    /// Background jobs running in this process (jobs.rs): how to stop each, and its thread.
    cancels: HashMap<String, std::sync::Arc<std::sync::atomic::AtomicBool>>,
    workers: HashMap<String, std::thread::JoinHandle<()>>,
}

/// Test builds only: ends the process abruptly at the named point when
/// GUS_KILL_AT names it, as a crash or power cut would (kill tests, F1-4, F1-20),
/// the GUS_KILL_COUNT-th time it's reached (the first, by default).
#[cfg(feature = "test-hooks")]
pub(crate) fn kill_point(point: &str) {
    static REACHED: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    if std::env::var("GUS_KILL_AT").is_ok_and(|p| p == point) {
        let wanted: u32 = std::env::var("GUS_KILL_COUNT").ok().and_then(|n| n.parse().ok()).unwrap_or(1);
        if REACHED.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1 >= wanted {
            end_now();
        }
    }
}

/// Test builds only: this process's peak working set in bytes (0 where not measured).
#[cfg(feature = "test-hooks")]
pub fn peak_memory() -> u64 {
    memory_counters().0
}

/// Test builds only: (peak working set, private bytes now, peak private bytes), in bytes.
#[cfg(feature = "test-hooks")]
pub fn memory_counters() -> (u64, u64, u64) {
    #[cfg(windows)]
    {
        #[repr(C)]
        #[derive(Default)]
        struct Counters {
            cb: u32,
            page_fault_count: u32,
            peak_working_set_size: usize,
            working_set_size: usize,
            quota_peak_paged_pool_usage: usize,
            quota_paged_pool_usage: usize,
            quota_peak_non_paged_pool_usage: usize,
            quota_non_paged_pool_usage: usize,
            pagefile_usage: usize,
            peak_pagefile_usage: usize,
        }
        extern "system" {
            fn GetCurrentProcess() -> isize;
            fn K32GetProcessMemoryInfo(process: isize, counters: *mut Counters, cb: u32) -> i32;
        }
        let mut c = Counters { cb: std::mem::size_of::<Counters>() as u32, ..Default::default() };
        unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut c, c.cb) };
        (c.peak_working_set_size as u64, c.pagefile_usage as u64, c.peak_pagefile_usage as u64)
    }
    #[cfg(not(windows))]
    (0, 0, 0)
}

/// Ends this process at once: no destructors, no flushing, no clean-up. On
/// Windows TerminateProcess, as Task Manager's End task does (abort() would
/// raise the error-reporting dialog); elsewhere abort().
#[cfg(feature = "test-hooks")]
fn end_now() -> ! {
    #[cfg(windows)]
    {
        extern "system" {
            fn GetCurrentProcess() -> isize;
            fn TerminateProcess(process: isize, code: u32) -> i32;
        }
        unsafe {
            TerminateProcess(GetCurrentProcess(), 99);
        }
    }
    std::process::abort();
}
#[cfg(not(feature = "test-hooks"))]
#[inline(always)]
pub(crate) fn kill_point(_point: &str) {}

/// Test builds only: the named step fails as a full disk would, when
/// GUS_FAIL_AT names it (simulated: a real full disk isn't arranged in tests).
#[cfg(feature = "test-hooks")]
pub(crate) fn fail_point(point: &str) -> Result<()> {
    if std::env::var("GUS_FAIL_AT").is_ok_and(|p| p == point) {
        return Err(StoreError::new("no-space", format!("simulated full disk at {point}")));
    }
    Ok(())
}
#[cfg(not(feature = "test-hooks"))]
#[inline(always)]
pub(crate) fn fail_point(_point: &str) -> Result<()> {
    Ok(())
}

pub(crate) fn valid_name(name: &str) -> Result<()> {
    let ok = name.starts_with("gus") && name.len() <= 120 && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    if ok { Ok(()) } else { Err(StoreError::new("bad-name", format!("Gus only opens its own databases (gus…), not \"{name}\""))) }
}

fn valid_ident(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().next().unwrap().is_ascii_alphabetic() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// `field` or `[a+b]` into its fields, checked so they can go into SQL.
fn index_fields(index: &str) -> Result<Vec<String>> {
    let inner = index.strip_prefix('[').and_then(|s| s.strip_suffix(']'));
    let fields: Vec<String> = match inner {
        Some(i) => i.split('+').map(|s| s.to_string()).collect(),
        None => vec![index.to_string()],
    };
    if fields.iter().all(|f| valid_ident(f)) { Ok(fields) } else { Err(StoreError::new("bad-index", format!("index \"{index}\""))) }
}

fn extract(field: &str) -> String {
    format!("json_extract(json, '$.{field}')")
}

fn sql_value(v: &Value) -> SqlValue {
    match v {
        Value::Null => SqlValue::Null,
        Value::Bool(b) => SqlValue::Integer(*b as i64),
        Value::Number(n) => n.as_i64().map(SqlValue::Integer).unwrap_or_else(|| SqlValue::Real(n.as_f64().unwrap_or(0.0))),
        Value::String(s) => SqlValue::Text(s.clone()),
        other => SqlValue::Text(other.to_string()),
    }
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

pub(crate) fn now_millis() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

/// The time now in UTC, as `2026-12-12T01:02:03Z`.
pub(crate) fn now_iso() -> String {
    iso_at(now_secs())
}

/// `secs` since 1970 in UTC, as `2026-12-12T01:02:03Z`.
fn iso_at(secs: u64) -> String {
    let (days, rem) = ((secs / 86_400) as i64, secs % 86_400);
    // Days since 1970-01-01 to a civil date (H. Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

pub(crate) fn is_hash(h: &str) -> bool {
    h.len() == 64 && h.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
}

impl Store {
    /// A store in `dir`, with the installation identity in `dir/installation.json`.
    pub fn new(dir: impl Into<PathBuf>) -> Result<Store> {
        let dir = dir.into();
        let identity = dir.join("installation.json");
        Self::with_identity(dir, identity)
    }

    /// A store in `dir`, with the installation identity at `identity` (the app
    /// keeps it beside the notebook folder, not in it). Creates the folder, and
    /// finishes a notebook switch that an ended process left part-way.
    pub fn with_identity(dir: impl Into<PathBuf>, identity: impl Into<PathBuf>) -> Result<Store> {
        let dir = dir.into();
        fs::create_dir_all(dir.join("media").join("tmp"))?;
        Self::recover_switch(&dir)?;
        Ok(Store { dir, dbs: HashMap::new(), identity: identity.into(), cancels: HashMap::new(), workers: HashMap::new() })
    }

    /// This installation's identity, created on first use.
    pub fn installation(&self) -> Result<identity::Installation> {
        identity::installation(&self.identity)
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub(crate) fn path(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{name}.sqlite"))
    }

    pub(crate) fn db(&self, name: &str) -> Result<&Db> {
        self.dbs.get(name).ok_or_else(|| StoreError::new("not-open", format!("database \"{name}\" isn't open")))
    }

    fn table<'a>(db: &'a Db, table: &str) -> Result<&'a TableDecl> {
        db.tables.get(table).ok_or_else(|| StoreError::new("no-table", format!("no table \"{table}\"")))
    }

    // ─── Full-text indexes (W6) ─────────────────────────────────────────
    //
    // `x_<table>` is an FTS5 index holding only the words (contentless), one
    // entry per row; `xk_<table>` maps each row's key to its entry. Both are
    // derived from the rows: written in the same transaction as them, never
    // backed up, and rebuilt from them on opening whenever they don't match.

    /// The words of a row's text fields: a string as it is, a list of strings joined, anything else none.
    pub(crate) fn text_values(t: &TableDecl, json: &Value) -> Vec<String> {
        t.text
            .iter()
            .map(|f| match json.get(f) {
                Some(Value::String(s)) => s.clone(),
                Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" "),
                _ => String::new(),
            })
            .collect()
    }

    fn open_text_index(conn: &Connection, t: &TableDecl) -> Result<()> {
        let name = &t.name;
        // A build that declares other text fields than the index has: made again.
        let cols: Vec<String> = {
            let mut st = conn.prepare(&format!("select name from pragma_table_info('x_{name}')"))?;
            let rows = st.query_map([], |r| r.get::<_, String>(0))?;
            rows.collect::<std::result::Result<_, _>>()?
        };
        if !cols.is_empty() && cols != t.text {
            conn.execute_batch(&format!("drop table \"x_{name}\"; drop table if exists \"xk_{name}\";"))?;
        }
        conn.execute_batch(&format!(
            "create virtual table if not exists \"x_{name}\" using fts5({}, content='', contentless_delete=1, prefix='1 2 3', tokenize='unicode61');
             create table if not exists \"xk_{name}\"(k text primary key, r integer not null) without rowid;
             create unique index if not exists \"xkr_{name}\" on \"xk_{name}\"(r);",
            t.text.join(", ")
        ))?;
        let rows: i64 = conn.query_row(&format!("select count(*) from \"t_{name}\""), [], |r| r.get(0))?;
        let entries: i64 = conn.query_row(&format!("select count(*) from \"xk_{name}\""), [], |r| r.get(0))?;
        let missing: i64 = conn.query_row(&format!("select count(*) from \"t_{name}\" t where not exists (select 1 from \"xk_{name}\" m where m.k = t.k)"), [], |r| r.get(0))?;
        if rows != entries || missing > 0 {
            let tx = conn.unchecked_transaction()?;
            tx.execute(&format!("insert into \"x_{name}\"(\"x_{name}\") values('delete-all')"), [])?;
            tx.execute(&format!("delete from \"xk_{name}\""), [])?;
            let mut st = tx.prepare(&format!("select k, json from \"t_{name}\" order by k"))?;
            let all = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<std::result::Result<Vec<_>, _>>()?;
            drop(st);
            for (k, text) in all {
                let json: Value = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("row {k}: {e}")))?;
                Self::text_put(&tx, t, &k, &Self::text_values(t, &json))?;
            }
            tx.commit()?;
        }
        Ok(())
    }

    fn text_delete(conn: &Connection, table: &str, key: &str) -> Result<()> {
        let r: Option<i64> = conn.query_row(&format!("select r from \"xk_{table}\" where k = ?1"), [key], |r| r.get(0)).optional()?;
        if let Some(r) = r {
            conn.execute(&format!("delete from \"x_{table}\" where rowid = ?1"), [r])?;
            conn.execute(&format!("delete from \"xk_{table}\" where k = ?1"), [key])?;
        }
        Ok(())
    }

    pub(crate) fn text_put(conn: &Connection, t: &TableDecl, key: &str, values: &[String]) -> Result<()> {
        Self::text_delete(conn, &t.name, key)?;
        let marks = vec!["?"; values.len()].join(", ");
        conn.execute(&format!("insert into \"x_{}\"({}) values({marks})", t.name, t.text.join(", ")), params_from_iter(values.iter()))?;
        let r = conn.last_insert_rowid();
        conn.execute(&format!("insert into \"xk_{}\"(k, r) values(?1, ?2)", t.name), params![key, r])?;
        Ok(())
    }

    /// The rows whose text fields match `query` (FTS5's query syntax, made by
    /// the caller), best first by BM25 with one weight per text field (or
    /// equal weights), then in index order; at most `limit`, with the number
    /// that match in all. Rows come back without their text fields.
    pub fn text_search(&self, name: &str, table: &str, query: &str, weights: &[f64], limit: u32) -> Result<TextHits> {
        let db = self.db(name)?;
        let t = Self::table(db, table)?;
        if t.text.is_empty() {
            return Err(StoreError::new("bad-request", format!("\"{table}\" has no text index")));
        }
        if query.trim().is_empty() {
            return Err(StoreError::new("bad-request", "text_search needs something to look for"));
        }
        if !(weights.is_empty() || weights.len() == t.text.len()) || weights.iter().any(|w| !w.is_finite()) {
            return Err(StoreError::new("bad-request", "one finite weight per text field"));
        }
        let rank = if weights.is_empty() { String::new() } else { format!(", {}", weights.iter().map(|w| format!("{w:?}")).collect::<Vec<_>>().join(", ")) };
        let bad = |e: rusqlite::Error| StoreError::new("bad-query", e.to_string());
        let tx = db.conn.unchecked_transaction()?;
        // One pass over the matches: ranked, the best `limit` kept, and how many there are in all.
        // CROSS JOIN keeps this order (SQLite never reorders it): from the matches to their rows by
        // key. Left to the planner, a small limit made it scan the whole table instead (W6 profile).
        // The map is read by the index's rowid (xkr_, made with the index).
        let mut st = tx
            .prepare(&format!(
                "with found as materialized (select rowid as r, bm25(\"x_{table}\"{rank}) as score from \"x_{table}\" where \"x_{table}\" match ?1)
                 select t.k, t.rev, t.json, h.total from (select r, score, count(*) over () as total from found order by score, r limit ?2) h
                 cross join \"xk_{table}\" m on m.r = h.r cross join \"t_{table}\" t on t.k = m.k order by h.score, h.r"
            ))
            .map_err(bad)?;
        let mut total = 0;
        let mut rows = vec![];
        let mut found = st.query(params![query, limit.clamp(1, 10_000) as i64]).map_err(bad)?;
        while let Some(r) = found.next().map_err(bad)? {
            let key: String = r.get(0)?;
            let text: String = r.get(2)?;
            total = r.get(3)?;
            let mut json: Value = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("row {key}: {e}")))?;
            // The indexed words are the index's: the caller has the row's own fields.
            if let Value::Object(o) = &mut json {
                for f in &t.text {
                    o.remove(f);
                }
            }
            rows.push(Row { key, rev: r.get(1)?, json });
        }
        drop(found);
        drop(st);
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok(TextHits { rows, total, rev })
    }

    /// Opens (or creates) a database for the declared schema. A database written
    /// by a newer schema is refused here, having read only its version (D136).
    pub fn open(&mut self, name: &str, decl: Decl) -> Result<OpenInfo> {
        valid_name(name)?;
        for t in &decl.tables {
            if !valid_ident(&t.name) || !valid_ident(&t.key) {
                return Err(StoreError::new("bad-table", format!("table \"{}\"", t.name)));
            }
            for i in &t.indexes {
                index_fields(i)?;
            }
            if !t.text.iter().all(|f| valid_ident(f)) {
                return Err(StoreError::new("bad-table", format!("text fields of \"{}\"", t.name)));
            }
        }
        self.dbs.remove(name);
        let conn = Connection::open_with_flags(self.path(name), OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE)?;
        conn.busy_timeout(Duration::from_secs(5))?;
        let found: u32 = conn.query_row("pragma user_version", [], |r| r.get(0))?;
        if found > decl.version {
            return Err(StoreError::new(
                "newer",
                format!("This notebook was written by a newer version of Gus (storage {found}); this version understands up to {}.", decl.version),
            ));
        }
        conn.execute_batch("pragma journal_mode=wal; pragma synchronous=full;")?;
        conn.execute_batch(
            "create table if not exists _gus(k text primary key, v) without rowid;
             create table if not exists _revs(tbl text primary key, rev integer not null) without rowid;
             insert or ignore into _gus values('seq', 0);",
        )?;
        for t in &decl.tables {
            conn.execute_batch(&format!(
                "create table if not exists \"t_{0}\"(k text primary key, rev integer not null, json text not null) without rowid;",
                t.name
            ))?;
            for i in &t.indexes {
                let fields = index_fields(i)?;
                let iname = format!("i_{}_{}", t.name, fields.join("_"));
                let cols: Vec<String> = fields.iter().map(|f| extract(f)).collect();
                conn.execute_batch(&format!("create index if not exists \"{iname}\" on \"t_{}\"({});", t.name, cols.join(", ")))?;
            }
            if !t.text.is_empty() {
                Self::open_text_index(&conn, t)?;
            }
        }
        let on_disk = if found == 0 {
            conn.pragma_update(None, "user_version", decl.version)?;
            decl.version
        } else {
            found
        };
        let tables = decl.tables.iter().map(|t| (t.name.clone(), t.clone())).collect();
        let version = decl.version;
        self.dbs.insert(name.to_string(), Db { conn, decl, tables, on_disk, upgrade_copy: None });
        Ok(OpenInfo { found, version, upgrade_pending: on_disk < version })
    }

    pub fn close(&mut self, name: &str) {
        if let Some(db) = self.dbs.remove(name) {
            let _ = db.conn.execute_batch("pragma wal_checkpoint(truncate);");
        }
    }

    /// Closes every database, checkpointing each (when the app quits).
    pub fn close_all(&mut self) {
        let names: Vec<String> = self.dbs.keys().cloned().collect();
        for n in names {
            self.close(&n);
        }
    }

    /// Deletes a staging or test database. The working notebook can't be dropped.
    pub fn drop_db(&mut self, name: &str) -> Result<()> {
        valid_name(name)?;
        if name == NOTEBOOK {
            return Err(StoreError::new("protected", "The working notebook can't be dropped."));
        }
        self.dbs.remove(name);
        for suffix in ["", "-wal", "-shm"] {
            let p = self.dir.join(format!("{name}.sqlite{suffix}"));
            if p.exists() {
                fs::remove_file(p)?;
            }
        }
        Ok(())
    }

    /// The databases in this store, by name.
    pub fn list(&self) -> Result<Vec<String>> {
        let mut out = vec![];
        for e in fs::read_dir(&self.dir)? {
            let n = e?.file_name().to_string_lossy().to_string();
            if let Some(stem) = n.strip_suffix(".sqlite") {
                if valid_name(stem).is_ok() {
                    out.push(stem.to_string());
                }
            }
        }
        out.sort();
        Ok(out)
    }

    pub fn version(&self, name: &str) -> Result<u32> {
        Ok(self.db(name)?.on_disk)
    }

    // ─── Reads ──────────────────────────────────────────────────────────

    fn table_rev(conn: &Connection, table: &str) -> Result<i64> {
        Ok(conn.query_row("select rev from _revs where tbl = ?1", [table], |r| r.get(0)).optional()?.unwrap_or(0))
    }

    fn rows(conn: &Connection, sql: &str, args: Vec<SqlValue>) -> Result<Vec<Row>> {
        let mut st = conn.prepare_cached(sql)?;
        let it = st.query_map(params_from_iter(args), |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?)))?;
        let mut out = vec![];
        for x in it {
            let (key, rev, text) = x?;
            let json = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("row {key}: {e}")))?;
            out.push(Row { key, rev, json });
        }
        Ok(out)
    }

    pub fn get(&self, name: &str, table: &str, key: &str) -> Result<Option<Row>> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        Ok(Self::rows(&db.conn, &format!("select k, rev, json from \"t_{table}\" where k = ?1"), vec![SqlValue::Text(key.into())])?.pop())
    }

    pub fn bulk_get(&self, name: &str, table: &str, keys: &[String]) -> Result<Vec<Option<Row>>> {
        keys.iter().map(|k| self.get(name, table, k)).collect()
    }

    /// Every row and the table's revision, read together.
    pub fn all(&self, name: &str, table: &str) -> Result<Rows> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        let tx = db.conn.unchecked_transaction()?;
        let rows = Self::rows(&tx, &format!("select k, rev, json from \"t_{table}\" order by k"), vec![])?;
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok(Rows { rows, rev })
    }

    /// Up to `limit` rows with keys after `after`, in key order, with the
    /// table's revision: reading a large table in bounded pieces (F2 W2).
    pub fn page(&self, name: &str, table: &str, after: Option<&str>, limit: u32) -> Result<Rows> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        let tx = db.conn.unchecked_transaction()?;
        let rows = Self::rows(
            &tx,
            &format!("select k, rev, json from \"t_{table}\" where k > ?1 order by k limit ?2"),
            vec![SqlValue::Text(after.unwrap_or("").to_string()), SqlValue::Integer(limit.clamp(1, 10_000) as i64)],
        )?;
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok(Rows { rows, rev })
    }

    pub fn count(&self, name: &str, table: &str) -> Result<(i64, i64)> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        let tx = db.conn.unchecked_transaction()?;
        let n: i64 = tx.query_row(&format!("select count(*) from \"t_{table}\""), [], |r| r.get(0))?;
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok((n, rev))
    }

    pub fn rev(&self, name: &str, table: &str) -> Result<i64> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        Self::table_rev(&db.conn, table)
    }

    /// Rows matching an index query, with the table's revision.
    pub fn query(&self, name: &str, table: &str, q: &Query) -> Result<Rows> {
        let db = self.db(name)?;
        let t = Self::table(db, table)?;
        let index = match q {
            Query::Eq { index, .. } | Query::Prefix { index, .. } => index,
        };
        let declared = index == &t.key || t.indexes.contains(index);
        if !declared {
            return Err(StoreError::new("bad-index", format!("\"{table}\" has no index \"{index}\"")));
        }
        let fields = index_fields(index)?;
        let col = |f: &String| if f == &t.key { "k".to_string() } else { extract(f) };
        let (cond, args) = match q {
            Query::Prefix { prefix, .. } => {
                if fields.len() != 1 {
                    return Err(StoreError::new("bad-query", "a prefix needs a single-field index"));
                }
                (format!("substr({}, 1, length(?1)) = ?1 and typeof({}) = 'text'", col(&fields[0]), col(&fields[0])), vec![SqlValue::Text(prefix.clone())])
            }
            Query::Eq { values, .. } => {
                if values.is_empty() {
                    return Ok(Rows { rows: vec![], rev: Self::table_rev(&db.conn, table)? });
                }
                let mut parts = vec![];
                let mut args = vec![];
                for v in values {
                    let vals: Vec<&Value> = if fields.len() == 1 {
                        vec![v]
                    } else {
                        match v.as_array() {
                            Some(a) if a.len() == fields.len() => a.iter().collect(),
                            _ => return Err(StoreError::new("bad-query", "a compound index needs one value per field")),
                        }
                    };
                    let mut conj = vec![];
                    for (f, x) in fields.iter().zip(vals) {
                        args.push(sql_value(x));
                        conj.push(format!("{} = ?{}", col(f), args.len()));
                    }
                    parts.push(format!("({})", conj.join(" and ")));
                }
                (parts.join(" or "), args)
            }
        };
        let tx = db.conn.unchecked_transaction()?;
        let rows = Self::rows(&tx, &format!("select k, rev, json from \"t_{table}\" where {cond} order by k"), args)?;
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok(Rows { rows, rev })
    }

    // ─── Writes ─────────────────────────────────────────────────────────

    /// Checks the structure of a row before it's written (qualification 2).
    pub(crate) fn check_row(t: &TableDecl, json: &Value) -> Result<String> {
        let obj = json.as_object().ok_or_else(|| StoreError::new("bad-row", format!("a {} row must be an object", t.name)))?;
        let key = obj.get(&t.key).and_then(|k| k.as_str()).ok_or_else(|| StoreError::new("bad-row", format!("a {} row needs a text \"{}\"", t.name, t.key)))?;
        if key.is_empty() {
            return Err(StoreError::new("bad-row", format!("a {} row has an empty key", t.name)));
        }
        if t.record {
            Self::check_record(&t.name, obj)?;
        }
        Ok(key.to_string())
    }

    /// The change metadata every record carries (D121).
    fn check_record(table: &str, o: &Map<String, Value>) -> Result<()> {
        let text = |f: &str| o.get(f).map(|v| v.is_string()).unwrap_or(false);
        let bad = |what: &str| Err(StoreError::new("bad-record", format!("a {table} record {what}")));
        for f in ["id", "aggregateId", "createdAt", "updatedAt", "epoch"] {
            if !text(f) {
                return bad(&format!("needs a text \"{f}\""));
            }
        }
        let dot_ok = |d: &Value| d.get("deviceId").map(|x| x.is_string()).unwrap_or(false) && d.get("counter").map(|x| x.is_u64()).unwrap_or(false);
        if !o.get("dot").map(dot_ok).unwrap_or(false) {
            return bad("needs a dot (device and counter)");
        }
        match o.get("vv").and_then(|v| v.as_object()) {
            Some(vv) if vv.values().all(|c| c.is_u64()) => {}
            _ => return bad("needs a version vector"),
        }
        let deleted = o.get("deletedAt").map(|v| !v.is_null()).unwrap_or(false);
        let by = o.get("deletedBy").map(|v| !v.is_null()).unwrap_or(false);
        if deleted != by || (by && !dot_ok(o.get("deletedBy").unwrap())) {
            return bad("has a deletion without the change that made it, or the reverse");
        }
        Ok(())
    }

    /// `page`, with only the named top-level fields of each row (F2-6): a check
    /// that needs a table's ids and links reads those, not whole rows.
    pub fn page_fields(&self, name: &str, table: &str, fields: &[String], after: Option<&str>, limit: u32) -> Result<Rows> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        if fields.is_empty() || fields.iter().any(|f| f.is_empty() || f.contains('"') || f.contains('\\')) {
            return Err(StoreError::new("bad-request", "page_fields needs plain field names"));
        }
        // SQLite picks each field out of the stored text (`->` gives its JSON, or
        // NULL when the field is absent), so only the fields are parsed here, not
        // whole rows (W5: projecting 5,000 drafts parsed every draft's content).
        // An absent field stays absent; a JSON null stays null.
        let picks = fields.iter().map(|f| format!("json -> '$.\"{f}\"'")).collect::<Vec<_>>().join(", ");
        let tx = db.conn.unchecked_transaction()?;
        let mut rows = vec![];
        {
            let mut st = tx.prepare_cached(&format!("select k, rev, {picks} from \"t_{table}\" where k > ?1 order by k limit ?2"))?;
            let mut it = st.query(params![after.unwrap_or(""), limit.clamp(1, 10_000) as i64])?;
            while let Some(r) = it.next()? {
                let key: String = r.get(0)?;
                let rev: i64 = r.get(1)?;
                let mut picked = Map::new();
                for (i, f) in fields.iter().enumerate() {
                    if let Some(text) = r.get::<_, Option<String>>(i + 2)? {
                        let v = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("row {key}: {e}")))?;
                        picked.insert(f.clone(), v);
                    }
                }
                rows.push(Row { key, rev, json: Value::Object(picked) });
            }
        }
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok(Rows { rows, rev })
    }

    /// The rows whose stored JSON text contains `needle`, in key order, at most
    /// `limit` (W5: what names a record, without sending every revision and
    /// draft across; a quoted id is the usual needle). A superset: text that
    /// merely contains the needle also matches, so the caller confirms each row.
    pub fn rows_containing(&self, name: &str, table: &str, needle: &str, limit: u32) -> Result<Rows> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        if needle.is_empty() {
            return Err(StoreError::new("bad-request", "rows_containing needs something to look for"));
        }
        let tx = db.conn.unchecked_transaction()?;
        let rows = Self::rows(
            &tx,
            &format!("select k, rev, json from \"t_{table}\" where instr(json, ?1) > 0 order by k limit ?2"),
            vec![SqlValue::Text(needle.to_string()), SqlValue::Integer(limit.clamp(1, 10_000) as i64)],
        )?;
        let rev = Self::table_rev(&tx, table)?;
        tx.commit()?;
        Ok(Rows { rows, rev })
    }

    /// Every record's change metadata in one table, checked where it is stored
    /// (integrity.ts; F2-6): only the problems come back, never the rows. The
    /// rules are integrity's (a value counts as present as JavaScript counts
    /// it), in key order, each record's problems in this order.
    pub fn check_records(&self, name: &str, table: &str) -> Result<Vec<RecordProblem>> {
        let db = self.db(name)?;
        Self::table(db, table)?;
        let present = |v: Option<&Value>| match v {
            None | Some(Value::Null) => false,
            Some(Value::Bool(b)) => *b,
            Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
            Some(Value::String(s)) => !s.is_empty(),
            Some(_) => true,
        };
        let mut out = vec![];
        let mut st = db.conn.prepare(&format!("select k, json from \"t_{table}\" order by k"))?;
        let mut rows = st.query([])?;
        while let Some(row) = rows.next()? {
            let key: String = row.get(0)?;
            let text: String = row.get(1)?;
            let r: Value = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("{table} {key}: {e}")))?;
            let id = r.get("id").and_then(Value::as_str).unwrap_or(&key).to_string();
            let mut report = |p: &str| out.push(RecordProblem { id: id.clone(), problem: p.to_string() });
            if !present(r.get("id")) {
                report("no id");
            }
            if !present(r.get("aggregateId")) {
                report("no aggregate");
            }
            if !present(r.get("createdAt")) || !present(r.get("updatedAt")) {
                report("missing timestamps");
            }
            if !present(r.get("epoch")) {
                report("no epoch");
            }
            let dot = r.get("dot");
            let device = dot.and_then(|d| d.get("deviceId"));
            let counter = dot.and_then(|d| d.get("counter")).and_then(Value::as_f64);
            if !present(device) || !counter.is_some_and(|c| c > 0.0) {
                report("no change dot");
            } else {
                let own = device.and_then(Value::as_str).and_then(|d| r.get("vv").and_then(|vv| vv.get(d))).and_then(Value::as_f64);
                if own != counter {
                    report("version vector doesn’t include its own change");
                }
            }
            let (deleted, by) = (present(r.get("deletedAt")), present(r.get("deletedBy")));
            if deleted && !by {
                report("tombstone without the change that deleted it");
            }
            if !deleted && by {
                report("deletedBy on a record that isn’t deleted");
            }
        }
        Ok(out)
    }

    /// Applies the batch if every assumption still holds; otherwise writes nothing.
    pub fn commit(&mut self, name: &str, c: Commit) -> Result<CommitResult> {
        let db = self.dbs.get_mut(name).ok_or_else(|| StoreError::new("not-open", format!("database \"{name}\" isn't open")))?;
        // A notebook waiting for its upgrade takes only the upgrading commit.
        match c.set_version {
            Some(v) if v != db.decl.version || v <= db.on_disk => {
                return Err(StoreError::new("bad-upgrade", format!("can't set storage version {v} (on disk {}, declared {})", db.on_disk, db.decl.version)))
            }
            Some(_) if db.upgrade_copy.as_ref().is_none_or(|p| !p.exists()) => {
                return Err(StoreError::new("upgrade-not-prepared", "The notebook is only upgraded after a checked copy of it has been made."))
            }
            None if db.on_disk < db.decl.version && !c.writes.is_empty() => {
                return Err(StoreError::new("upgrade-pending", "The notebook must be upgraded before anything else is written."))
            }
            _ => {}
        }
        // Check every row before touching the database.
        let mut prepared = vec![];
        let mut retired: Vec<String> = vec![];
        for w in &c.writes {
            match w {
                WriteOp::Put { table, json } => {
                    let t = Self::table(db, table)?;
                    let key = Self::check_row(t, json)?;
                    let text = if t.text.is_empty() { None } else { Some(Self::text_values(t, json)) };
                    prepared.push((table.clone(), Some((key, json.to_string())), false, text));
                }
                WriteOp::Delete { table, key } => {
                    Self::table(db, table)?;
                    prepared.push((table.clone(), Some((key.clone(), String::new())), true, None));
                }
                WriteOp::Clear { table } => {
                    Self::table(db, table)?;
                    prepared.push((table.clone(), None, true, None));
                }
                WriteOp::Drop { table } => {
                    if c.set_version.is_none() {
                        return Err(StoreError::new("bad-write", "A table is only removed by an upgrade."));
                    }
                    if !valid_ident(table) || db.tables.contains_key(table) {
                        return Err(StoreError::new("bad-write", format!("can't remove table \"{table}\": it is still declared")));
                    }
                    retired.push(table.clone());
                }
            }
        }
        kill_point("commit:prepared");
        let writes_records = prepared.iter().any(|(table, ..)| db.tables.get(table).is_some_and(|t| t.record));
        let has_meta = db.tables.contains_key("meta");
        let tx = db.conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        // Editing authority (F9): records are written only by the device that holds the notebook.
        // A storage upgrade is exempt: every device runs the same mechanical upgrade on its copy.
        if writes_records && c.set_version.is_none() {
            crate::authority::check_writable(&tx, has_meta, &c.writes)?;
        }
        for (table, rev) in &c.expect_tables {
            if !db.tables.contains_key(table) {
                return Err(StoreError::new("no-table", format!("no table \"{table}\"")));
            }
            if Self::table_rev(&tx, table)? != *rev {
                return Ok(CommitResult::Stale { table: table.clone(), key: None });
            }
        }
        for (table, key, rev) in &c.expect_rows {
            if !db.tables.contains_key(table) {
                return Err(StoreError::new("no-table", format!("no table \"{table}\"")));
            }
            let now: i64 = tx.query_row(&format!("select rev from \"t_{table}\" where k = ?1"), [key], |r| r.get(0)).optional()?.unwrap_or(0);
            if now != *rev {
                return Ok(CommitResult::Stale { table: table.clone(), key: Some(key.clone()) });
            }
        }
        let seq: i64 = tx.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?;
        let seq = seq + 1;
        let mut touched: Vec<String> = vec![];
        for (table, item, delete, words) in &prepared {
            let indexed = db.tables.get(table).filter(|t| !t.text.is_empty());
            match (item, delete) {
                (Some((key, text)), false) => {
                    tx.execute(&format!("insert into \"t_{table}\"(k, rev, json) values(?1, ?2, ?3) on conflict(k) do update set rev = ?2, json = ?3"), params![key, seq, text])?;
                    if let (Some(t), Some(words)) = (indexed, words) {
                        Self::text_put(&tx, t, key, words)?;
                    }
                }
                (Some((key, _)), true) => {
                    tx.execute(&format!("delete from \"t_{table}\" where k = ?1"), [key])?;
                    if indexed.is_some() {
                        Self::text_delete(&tx, table, key)?;
                    }
                }
                (None, _) => {
                    tx.execute(&format!("delete from \"t_{table}\""), [])?;
                    if indexed.is_some() {
                        tx.execute(&format!("insert into \"x_{table}\"(\"x_{table}\") values('delete-all')"), [])?;
                        tx.execute(&format!("delete from \"xk_{table}\""), [])?;
                    }
                }
            }
            if !touched.contains(table) {
                touched.push(table.clone());
            }
        }
        // Retired tables go in the same transaction as the upgrade that retires them.
        for table in &retired {
            tx.execute(&format!("drop table if exists \"t_{table}\""), [])?;
            tx.execute(&format!("drop table if exists \"x_{table}\""), [])?;
            tx.execute(&format!("drop table if exists \"xk_{table}\""), [])?;
            tx.execute("delete from _revs where tbl = ?1", [table])?;
        }
        if !touched.is_empty() || c.set_version.is_some() {
            for t in &touched {
                tx.execute("insert into _revs(tbl, rev) values(?1, ?2) on conflict(tbl) do update set rev = ?2", params![t, seq])?;
            }
            tx.execute("update _gus set v = ?1 where k = 'seq'", [seq])?;
        }
        if let Some(v) = c.set_version {
            tx.pragma_update(None, "user_version", v)?;
        }
        kill_point("commit:written");
        tx.commit()?;
        kill_point("commit:committed");
        if let Some(v) = c.set_version {
            db.on_disk = v;
        }
        Ok(CommitResult::Ok { seq, tables: touched })
    }

    // ─── Upgrades (qualification 5) ─────────────────────────────────────

    /// Before an upgrade: a complete copy of the notebook, checked, beside it.
    /// Returns its path. Nothing is changed when this fails (no space, say).
    pub fn prepare_upgrade(&mut self, name: &str) -> Result<PathBuf> {
        let db = self.db(name)?;
        if db.on_disk >= db.decl.version {
            return Err(StoreError::new("bad-upgrade", "nothing to upgrade"));
        }
        if let Some(copy) = db.upgrade_copy.as_ref().filter(|p| p.exists()) {
            return Ok(copy.clone());
        }
        let from = db.on_disk;
        let target = self.dir.join(format!("{name}.pre-upgrade-v{from}-{}.sqlite", now_secs()));
        let tmp = self.dir.join(format!("{name}.pre-upgrade.tmp"));
        let _ = fs::remove_file(&tmp);
        if let Err(e) = db.conn.execute("vacuum into ?1", [tmp.to_string_lossy()]).map_err(StoreError::from).and_then(|_| fail_point("upgrade:copy")) {
            let _ = fs::remove_file(&tmp);
            return Err(e);
        }

        // The copy is checked before the upgrade may begin.
        let check = (|| -> Result<()> {
            let copy = Connection::open_with_flags(&tmp, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            let ok: String = copy.query_row("pragma integrity_check", [], |r| r.get(0))?;
            let v: u32 = copy.query_row("pragma user_version", [], |r| r.get(0))?;
            if ok != "ok" || v != from {
                return Err(StoreError::new("backup-failed", format!("the pre-upgrade copy didn't check out ({ok}, version {v})")));
            }
            for t in db.tables.keys() {
                let sql = format!("select count(*) from \"t_{t}\"");
                let a: i64 = db.conn.query_row(&sql, [], |r| r.get(0)).unwrap_or(0);
                let b: i64 = copy.query_row(&sql, [], |r| r.get(0)).unwrap_or(0);
                if a != b {
                    return Err(StoreError::new("backup-failed", format!("the pre-upgrade copy has {b} {t} rows, not {a}")));
                }
            }
            Ok(())
        })();
        if let Err(e) = check {
            let _ = fs::remove_file(&tmp);
            return Err(e);
        }
        fs::rename(&tmp, &target)?;
        kill_point("upgrade:copied");
        if let Some(db) = self.dbs.get_mut(name) {
            db.upgrade_copy = Some(target.clone());
        }
        Ok(target)
    }

    // ─── Files (qualification 4) ────────────────────────────────────────

    pub(crate) fn blob_path(&self, hash: &str) -> PathBuf {
        self.dir.join("media").join(&hash[..2]).join(hash)
    }

    /// Stores bytes under their SHA-256. Written to a temporary name, flushed, then
    /// renamed: a reader never sees part of a file. Safe to repeat.
    pub fn put_blob(&self, bytes: &[u8]) -> Result<BlobInfo> {
        let hash = hex(&Sha256::digest(bytes));
        let path = self.blob_path(&hash);
        if let Ok(m) = fs::metadata(&path) {
            if m.len() == bytes.len() as u64 {
                return Ok(BlobInfo { hash, size: m.len(), created: false });
            }
        }
        fs::create_dir_all(path.parent().unwrap())?;
        let tmp = self.dir.join("media").join("tmp").join(format!("{hash}.{}.part", std::process::id()));
        {
            let mut f = fs::File::create(&tmp)?;
            if let Err(e) = f.write_all(bytes).and_then(|_| f.sync_all()) {
                drop(f);
                let _ = fs::remove_file(&tmp);
                return Err(e.into());
            }
        }
        kill_point("blob:written");
        fs::rename(&tmp, &path)?;
        kill_point("blob:renamed");
        Ok(BlobInfo { hash, size: bytes.len() as u64, created: true })
    }

    /// Streams bytes of unknown hash into the content store (a file the chef
    /// chose, F2 W2.7): written to a temporary name, hashed as they go, then
    /// renamed to their hash. Never holds the whole file. Returns the hash and size.
    pub(crate) fn put_blob_stream(&self, reader: impl std::io::Read) -> Result<(String, u64)> {
        let tmp = self.dir.join("media").join("tmp").join(format!("add-{}-{}.part", std::process::id(), now_millis()));
        let result = (|| -> Result<(String, u64)> {
            let mut hasher = Sha256::new();
            let mut source = reader;
            let mut out = fs::File::create(&tmp)?;
            let mut buf = vec![0u8; 64 * 1024];
            let mut size = 0u64;
            loop {
                let n = source.read(&mut buf).map_err(|e| if e.kind() == std::io::ErrorKind::StorageFull { e.into() } else { StoreError::new("damaged", "The file couldn't be read whole.") })?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
                out.write_all(&buf[..n])?;
                size += n as u64;
            }
            out.sync_all()?;
            Ok((hex(&hasher.finalize()), size))
        })();
        kill_point("add:written");
        let (hash, size) = match result {
            Ok(r) => r,
            Err(e) => {
                let _ = fs::remove_file(&tmp);
                return Err(e);
            }
        };
        let path = self.blob_path(&hash);
        if fs::metadata(&path).map(|m| m.len() == size).unwrap_or(false) {
            let _ = fs::remove_file(&tmp);
        } else {
            fs::create_dir_all(path.parent().unwrap())?;
            fs::rename(&tmp, &path)?;
        }
        kill_point("add:renamed");
        Ok((hash, size))
    }

    pub fn get_blob(&self, hash: &str) -> Result<Vec<u8>> {
        if !is_hash(hash) {
            return Err(StoreError::new("bad-hash", hash.to_string()));
        }
        fs::read(self.blob_path(hash)).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound { StoreError::new("missing", format!("no file {hash}")) } else { e.into() }
        })
    }

    pub fn has_blob(&self, hash: &str) -> bool {
        is_hash(hash) && self.blob_path(hash).exists()
    }

    /// Where a file sent from the page in pieces gathers (F2 W2.7): in media/tmp,
    /// so an abandoned one is swept like any part-written file.
    fn piece_path(&self, token: &str) -> Result<PathBuf> {
        if token.len() < 8 || token.len() > 64 || !token.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err(StoreError::new("bad-name", "not a piece token"));
        }
        Ok(self.dir.join("media").join("tmp").join(format!("page-{token}.part")))
    }

    /// One piece of a file the page sends a piece at a time, at `offset`: the
    /// page never sends (or holds, to send) a whole large file at once.
    pub fn blob_piece(&self, token: &str, offset: u64, bytes: &[u8]) -> Result<()> {
        let path = self.piece_path(token)?;
        fs::create_dir_all(path.parent().unwrap())?;
        let mut f = if offset == 0 { fs::File::create(&path)? } else { fs::OpenOptions::new().append(true).open(&path)? };
        if f.metadata()?.len() != offset {
            return Err(StoreError::new("bad-piece", "a piece arrived out of order"));
        }
        // Durable before the page sends the next: a file is complete on disk when it's finished.
        f.write_all(bytes).and_then(|_| f.sync_all())?;
        Ok(())
    }

    /// The pieces are complete: hashed (streamed), then stored under their hash.
    pub fn blob_finish(&self, token: &str) -> Result<BlobInfo> {
        let path = self.piece_path(token)?;
        let mut f = fs::File::open(&path).map_err(|_| StoreError::new("not-found", "no pieces for that token"))?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 64 * 1024];
        let mut size = 0u64;
        loop {
            let n = std::io::Read::read(&mut f, &mut buf)?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
            size += n as u64;
        }
        drop(f);
        let hash = hex(&hasher.finalize());
        let target = self.blob_path(&hash);
        if fs::metadata(&target).map(|m| m.len() == size).unwrap_or(false) {
            fs::remove_file(&path)?;
            return Ok(BlobInfo { hash, size, created: false });
        }
        fs::create_dir_all(target.parent().unwrap())?;
        fs::rename(&path, &target)?;
        Ok(BlobInfo { hash, size, created: true })
    }

    /// Abandons a file sent in pieces.
    pub fn blob_abort(&self, token: &str) -> Result<()> {
        let path = self.piece_path(token)?;
        if path.exists() {
            fs::remove_file(path)?;
        }
        Ok(())
    }

    /// Reads a file back, streamed in small pieces, and checks its bytes still
    /// match their name. Memory stays the same whatever the file's size.
    pub fn verify_blob(&self, hash: &str) -> Result<bool> {
        Ok(self.check_blob(hash)?.is_some_and(|(_, ok)| ok))
    }

    /// A file's size and whether its bytes hash to its name, streamed; `None`
    /// if there's no file. Used by the deep integrity check (F1 correction).
    pub fn check_blob(&self, hash: &str) -> Result<Option<(u64, bool)>> {
        use std::io::Read;
        if !is_hash(hash) {
            return Err(StoreError::new("bad-hash", hash.to_string()));
        }
        let mut f = match fs::File::open(self.blob_path(hash)) {
            Ok(f) => f,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 256 * 1024];
        let mut size = 0u64;
        loop {
            let n = f.read(&mut buf)?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
            size += n as u64;
        }
        Ok(Some((size, hex(&hasher.finalize()) == hash)))
    }

    /// For each hash: whether its file is there and its size (metadata only, no
    /// bytes read), and with `deep`, whether the bytes still hash to the name,
    /// streamed one file at a time. Integrity checks use this, so no media
    /// bytes pass through the web view (F1 correction).
    pub fn check_blobs(&self, hashes: &[String], deep: bool) -> Result<Vec<BlobCheck>> {
        hashes
            .iter()
            .map(|h| {
                if !is_hash(h) {
                    return Err(StoreError::new("bad-hash", h.clone()));
                }
                if deep {
                    let found = self.check_blob(h)?;
                    Ok(BlobCheck { hash: h.clone(), size: found.map(|f| f.0), intact: found.map(|f| f.1) })
                } else {
                    let size = match fs::metadata(self.blob_path(h)) {
                        Ok(m) => Some(m.len()),
                        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
                        Err(e) => return Err(e.into()),
                    };
                    Ok(BlobCheck { hash: h.clone(), size, intact: None })
                }
            })
            .collect()
    }

    /// Every database file in the folder, whatever its name: the working notebook,
    /// staging databases, and the recovery copies (`gus.pre-upgrade-v….sqlite`,
    /// `gus.before-restore-….sqlite`), whose names `list()` leaves out.
    pub(crate) fn database_files(&self) -> Result<Vec<PathBuf>> {
        let mut out = vec![];
        for e in fs::read_dir(&self.dir)? {
            let p = e?.path();
            if p.is_file() && p.extension().is_some_and(|x| x == "sqlite") {
                out.push(p);
            }
        }
        out.sort();
        Ok(out)
    }

    /// Hashes of the files referred to by any database here (rows of `blobs`),
    /// recovery copies included. If any database can't be read, this fails:
    /// a database that can't be read is never taken to refer to nothing.
    fn referenced(&self) -> Result<HashSet<String>> {
        let mut out = HashSet::new();
        for path in self.database_files()? {
            let refused = |e: rusqlite::Error| {
                StoreError::new("cleanup-refused", format!("Unused media were kept: {} couldn't be read ({e}).", path.file_name().unwrap_or_default().to_string_lossy()))
            };
            let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(refused)?;
            conn.busy_timeout(Duration::from_secs(5)).map_err(refused)?;
            let has: bool = conn.query_row("select count(*) from sqlite_master where name = 't_blobs'", [], |r| r.get::<_, i64>(0)).map_err(refused)? > 0;
            if has {
                let mut st = conn.prepare("select k from t_blobs").map_err(refused)?;
                for k in st.query_map([], |r| r.get::<_, String>(0)).map_err(refused)? {
                    out.insert(k.map_err(refused)?);
                }
            }
        }
        Ok(out)
    }

    /// Removes files that no database refers to and that are older than the grace
    /// period (so a file written just before its transaction is never taken).
    /// Returns what was removed. Removes nothing at all if any database in the
    /// folder can't be read (`cleanup-refused`). Recovery copies themselves are
    /// never deleted here: they're kept indefinitely, with their media, until
    /// the chef removes one (recovery.rs, F2 W3).
    pub fn sweep(&self, grace: Duration) -> Result<Vec<String>> {
        let keep = self.referenced()?;
        let cutoff = SystemTime::now() - grace;
        let old = |p: &Path| fs::metadata(p).and_then(|m| m.modified()).map(|t| t < cutoff).unwrap_or(false);
        let mut removed = vec![];
        let media = self.dir.join("media");
        for sub in fs::read_dir(&media)? {
            let sub = sub?.path();
            if !sub.is_dir() {
                continue;
            }
            let is_tmp = sub.file_name().map(|n| n == "tmp").unwrap_or(false);
            for f in fs::read_dir(&sub)? {
                let p = f?.path();
                let n = p.file_name().unwrap().to_string_lossy().to_string();
                let orphan = is_tmp || (is_hash(&n) && !keep.contains(&n));
                if orphan && old(&p) {
                    fs::remove_file(&p)?;
                    if !is_tmp {
                        removed.push(n);
                    }
                }
            }
        }
        removed.sort();
        Ok(removed)
    }
}

/// One file's check (`check_blobs`): `size` is `None` when there's no file;
/// `intact` is set only by a deep check.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct BlobCheck {
    pub hash: String,
    pub size: Option<u64>,
    pub intact: Option<bool>,
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
