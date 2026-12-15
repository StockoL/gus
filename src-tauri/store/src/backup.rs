//! Backups, format 1 (docs/gus/GUS_BACKUP_FORMAT.md), streamed (F1_PLAN §5.3).
//!
//! The mechanical half only. TypeScript decides what a backup holds (which
//! tables, which records point at media, the app and schema versions) and,
//! on restore, applies the row fixes, writes the records and checks
//! integrity. Rust reads and writes the zip, hashes, and moves the bytes, so
//! a backup of any size never passes through the web view.
//!
//! Writing: one consistent snapshot of the tables; `data.json` built from it;
//! the zip written to `<out>.partial` and flushed; then read back with the
//! same parser a restore uses (structurally: every record of the zip, the
//! manifest, `data.json` against its hash and counts, and each media entry
//! against the manifest, without re-reading the media bytes); only then
//! renamed to `<out>`. A failure (a full disk, a damaged media file, a zip
//! the reader can't read) removes the partial file and leaves any earlier
//! backup at `<out>` as it was. Deep verification (every media file hashed)
//! is a separate step: restoring into a staging database (backup.ts).
//!
//! Reading: the same rules as the TypeScript reader (src/data/backup/readZip.ts):
//! the zip's index first; entries filling the archive end to end with nothing
//! between or after them; no comment; the manifest first, then `data.json`
//! against its hash, size and counts; then each media file, hashed while it
//! streams into the content store, under a temporary name until it matches.
//!
//! Transfer packages (F9; docs/gus/F9_PLAN.md §3): the same structure and the
//! same code, with `format: "gus-transfer"` and a `transfer` header. A package
//! holds every record whose version vector the receiver's known state (the
//! base) doesn't cover, or every record when there is no base, and the media of
//! the media records it holds. Its head is the join of every record's vector in
//! the same snapshot. A backup reader refuses a package and the reverse, so
//! neither can be taken for the other.
//!
//! Large backups (F1 correction): the zip writer adds Zip64 records when an
//! entry or the archive passes 4 GiB, or there are more than 65,535 entries.
//! This reader reads them: the Zip64 end record and its locator, and the Zip64
//! extended field (sizes and offset) in the index. Positions and sizes are
//! 64-bit throughout. Multi-disk archives, Zip64 extensible data, encryption
//! and any compression other than stored and deflate are refused.

use crate::{hex, is_hash, Result, Store, StoreError};
use serde::de::DeserializeSeed;
use serde::Deserialize;
use serde_json::value::RawValue;
use serde_json::{json, Map, Value};
use std::cell::RefCell;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

const FORMAT: &str = "gus-backup";
const FORMAT_VERSION: u64 = 1;
const PACKAGE_FORMAT: &str = "gus-transfer";
const PACKAGE_FORMAT_VERSION: u64 = 1;
const MANIFEST: &str = "manifest.json";
const DATA: &str = "data.json";
const MEDIA: &str = "media/";

fn problem(code: &'static str, message: impl Into<String>) -> StoreError {
    StoreError { code, message: message.into() }
}

/// What TypeScript asks for when writing a backup.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WriteRequest {
    /// The database to back up.
    pub name: String,
    /// Where the backup goes (a path the person chose).
    pub out: PathBuf,
    /// The canonical tables, in order (schema.ts → RECORD_TABLES).
    pub tables: Vec<String>,
    /// The table whose rows point at media, the field holding the hash, and the table describing each blob.
    pub media_table: String,
    pub media_field: String,
    /// Other rows that keep a media record inside them (F9: a branch record's preserved
    /// version), each a table and a JSON pointer to the hash, as `/version/blobHash`.
    #[serde(default)]
    pub more_media: Vec<MediaPointer>,
    pub blobs_table: String,
    /// `meta` row value with the notebook's identity, read in the same snapshot.
    pub meta_table: String,
    pub app_version: String,
    pub schema_version: u64,
    pub created_at: String,
    /// Test builds only: report a full disk after this many bytes.
    #[serde(default)]
    pub simulate_full_after: Option<u64>,
    /// Test builds only: write every media entry with Zip64 sizes, as a file
    /// over 4 GiB is written, so the reader's Zip64 path is tested cheaply.
    #[serde(default)]
    pub force_zip64: bool,
    /// Test builds only: damage the partial file before it's read back.
    #[serde(default)]
    pub damage_before_read_back: bool,
    /// A transfer package instead of a backup (F9).
    #[serde(default)]
    pub transfer: Option<TransferWrite>,
}

/// A table whose rows may hold a blob hash at a JSON pointer.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaPointer {
    pub table: String,
    pub pointer: String,
}

/// What makes a write a transfer package.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferWrite {
    /// What TypeScript says about the package (its id, the sender, the branch), kept in the manifest as given.
    pub header: Map<String, Value>,
    /// The state the receiver is known to have: records it covers are left out. None: a complete package.
    #[serde(default)]
    pub base: Option<HashMap<String, u64>>,
}

/// A record's version vector, and nothing else of it.
#[derive(Deserialize)]
struct Versioned {
    #[serde(default)]
    vv: HashMap<String, u64>,
}

fn vector_of(text: &str) -> Result<HashMap<String, u64>> {
    serde_json::from_str::<Versioned>(text).map(|v| v.vv).map_err(|e| problem("damaged", e.to_string()))
}

/// The join of every record's vector in `tables`: everything the notebook has seen.
fn join_vectors(tx: &rusqlite::Transaction, tables: &[String]) -> Result<HashMap<String, u64>> {
    let mut head: HashMap<String, u64> = HashMap::new();
    for t in tables {
        for vv in each_row(tx, t, vector_of)? {
            for (device, counter) in vv {
                let at = head.entry(device).or_insert(0);
                *at = (*at).max(counter);
            }
        }
    }
    Ok(head)
}

/// A notebook's vector (F9 receipt): the join of its records' vectors, read in one snapshot.
pub fn notebook_vector(store: &Store, name: &str, tables: &[String]) -> Result<Value> {
    let db = store.db(name)?;
    for t in tables {
        Store::table(db, t)?;
    }
    let tx = db.conn.unchecked_transaction()?;
    let head = join_vectors(&tx, tables)?;
    drop(tx);
    Ok(json!(head))
}

/// Whether `base` has seen everything `vv` has.
fn covered(vv: &HashMap<String, u64>, base: &HashMap<String, u64>) -> bool {
    vv.iter().all(|(device, counter)| base.get(device).copied().unwrap_or(0) >= *counter)
}

/// What TypeScript asks for when reading one.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadRequest {
    pub path: PathBuf,
    /// The newest schema this build reads.
    pub max_schema: u64,
    /// The tables this build knows.
    pub tables: Vec<String>,
    /// Bounded restore (F2 closure): an open, empty staging database to write the
    /// records into as they stream, instead of returning them. Rows are stored as
    /// their text in the backup, byte for byte, in one transaction committed only
    /// once `data.json` has been checked whole. Without it, the records are returned
    /// (the reference path, and small reads).
    #[serde(default)]
    pub into: Option<String>,
    /// Read a transfer package (F9) rather than a backup; each refuses the other.
    #[serde(default)]
    pub package: bool,
}

// ─── Writing ──────────────────────────────────────────────────────────────

/// Counts bytes and, in test builds, can pretend the disk is full.
struct Limited<W: Write> {
    inner: W,
    written: u64,
    limit: Option<u64>,
}

impl<W: Write> Write for Limited<W> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        if let Some(limit) = self.limit {
            if self.written + buf.len() as u64 > limit {
                return Err(io::Error::new(io::ErrorKind::StorageFull, "simulated full disk"));
            }
        }
        let n = self.inner.write(buf)?;
        self.written += n as u64;
        Ok(n)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

impl<W: Write + Seek> Seek for Limited<W> {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.inner.seek(pos)
    }
}

fn zip_error(e: zip::result::ZipError) -> StoreError {
    match e {
        zip::result::ZipError::Io(io) => io.into(),
        other => problem("io", other.to_string()),
    }
}

/// Writes a complete backup. Answers its manifest.
///
/// Bounded (H closure, §4): `data.json` is never held whole. Every table is
/// read in one read transaction, so the backup is one coherent snapshot, and
/// streamed row by row as stored: once to learn its hash, size and counts for
/// the manifest (which comes first in the zip), then again into the zip, in
/// the same transaction, checked to be byte for byte what the first pass saw.
/// Memory doesn't grow with the notebook: only the identity, the media list
/// and one row at a time are held.
pub fn write_backup(store: &Store, req: WriteRequest) -> Result<Value> {
    let db = store.db(&req.name)?;
    for t in req.tables.iter().chain([&req.blobs_table, &req.meta_table]) {
        Store::table(db, t)?;
    }
    // One consistent snapshot: every table, the blob descriptions and the identity, read in this transaction.
    let tx = db.conn.unchecked_transaction()?;

    let notebook = each_row(&tx, &req.meta_table, |text| {
        let row: Value = serde_json::from_str(text).map_err(|e| problem("damaged", e.to_string()))?;
        Ok((row.get("key").and_then(Value::as_str) == Some("notebook")).then(|| row.get("value").cloned()).flatten())
    })?
    .into_iter()
    .flatten()
    .next()
    .ok_or_else(|| problem("no-notebook", "the notebook has no identity yet"))?;
    let notebook_text = serde_json::to_string(&notebook).map_err(|e| problem("io", e.to_string()))?;

    let base = req.transfer.as_ref().and_then(|t| t.base.as_ref());
    // A package's head: everything this notebook has seen, from the same snapshot as its records.
    let head = match &req.transfer {
        Some(_) => Some(join_vectors(&tx, &req.tables)?),
        None => None,
    };

    // Every blob a record refers to, tombstoned records too (their history travels with them);
    // in a changes-only package, the blobs of the media records it holds.
    let mut hashes: Vec<String> = each_row(&tx, &req.media_table, |text| {
        if let Some(base) = base {
            if covered(&vector_of(text)?, base) {
                return Ok(None);
            }
        }
        let row: Value = serde_json::from_str(text).map_err(|e| problem("damaged", e.to_string()))?;
        Ok(row.get(&req.media_field).and_then(Value::as_str).map(String::from))
    })?
    .into_iter()
    .flatten()
    .collect();
    // Media kept inside other rows (a preserved version's photo) travels with them, by the same rule.
    for source in &req.more_media {
        hashes.extend(
            each_row(&tx, &source.table, |text| {
                if let Some(base) = base {
                    if covered(&vector_of(text)?, base) {
                        return Ok(None);
                    }
                }
                let row: Value = serde_json::from_str(text).map_err(|e| problem("damaged", e.to_string()))?;
                Ok(row.pointer(&source.pointer).and_then(Value::as_str).map(String::from))
            })?
            .into_iter()
            .flatten(),
        );
    }
    hashes.sort();
    hashes.dedup();
    let wanted: HashSet<&str> = hashes.iter().map(String::as_str).collect();
    let described: HashMap<String, (Value, Value)> = each_row(&tx, &req.blobs_table, |text| {
        let row: Value = serde_json::from_str(text).map_err(|e| problem("damaged", e.to_string()))?;
        let hash = row.get("hash").and_then(Value::as_str).filter(|h| wanted.contains(h)).map(String::from);
        Ok(hash.map(|h| (h, (row.get("size").cloned().unwrap_or(json!(0)), row.get("type").cloned().unwrap_or(json!(""))))))
    })?
    .into_iter()
    .flatten()
    .collect();
    let mut media = Vec::new();
    for h in &hashes {
        let (size, kind) = described.get(h).ok_or_else(|| problem("media-missing", format!("blob {h} is missing: run the integrity check before backing up")))?;
        if !is_hash(h) {
            return Err(problem("bad-hash", h.clone()));
        }
        media.push(json!({ "hash": h, "size": size, "type": kind }));
    }

    // First pass: hash, size and counts, writing nothing.
    let mut measured = HashCount::new(io::sink());
    let counts = write_data(&tx, &notebook_text, &req.tables, base, &mut measured, true)?;
    let (data_hash, data_size) = measured.finish();

    let mut manifest = json!({
        "format": FORMAT,
        "backupFormatVersion": FORMAT_VERSION,
        "appVersion": req.app_version,
        "schemaVersion": req.schema_version,
        "kind": "complete",
        "createdAt": req.created_at,
        "notebookId": notebook.get("notebookId").cloned().unwrap_or(Value::Null),
        "epoch": notebook.get("epoch").cloned().unwrap_or(Value::Null),
        "counts": counts,
        "data": { "file": DATA, "sha256": data_hash, "size": data_size },
        "media": media,
        "omitted": [],
    });
    if let (Some(transfer), Some(head)) = (&req.transfer, head) {
        let m = manifest.as_object_mut().expect("an object");
        m.remove("backupFormatVersion");
        m.insert("format".into(), json!(PACKAGE_FORMAT));
        m.insert("packageFormatVersion".into(), json!(PACKAGE_FORMAT_VERSION));
        m.insert("kind".into(), json!(if base.is_some() { "changes" } else { "complete" }));
        let mut header = transfer.header.clone();
        header.insert("head".into(), json!(head));
        header.insert("base".into(), base.map_or(Value::Null, |b| json!(b)));
        m.insert("transfer".into(), Value::Object(header));
    }

    let partial = partial_path(&req.out);
    let limit = if cfg!(feature = "test-hooks") { req.simulate_full_after } else { None };
    let force_zip64 = cfg!(feature = "test-hooks") && req.force_zip64;
    let result = (|| -> Result<()> {
        let file = File::create(&partial)?;
        let mut zip = zip::ZipWriter::new(Limited { inner: file, written: 0, limit });
        let deflated = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).compression_level(Some(6));
        let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        zip.start_file(MANIFEST, deflated).map_err(zip_error)?;
        zip.write_all(serde_json::to_string_pretty(&manifest).map_err(|e| problem("io", e.to_string()))?.as_bytes())?;
        zip.start_file(DATA, deflated).map_err(zip_error)?;
        // Second pass, same transaction: the same bytes, checked against the manifest.
        let mut written = HashCount::new(&mut zip);
        write_data(&tx, &notebook_text, &req.tables, base, &mut written, false)?;
        if written.finish() != (data_hash.clone(), data_size) {
            return Err(problem("io", "the records changed while the backup was written"));
        }
        for h in &hashes {
            // Photos and recordings are already compressed: stored as they are, checked as they go.
            let size = fs::metadata(store.blob_path(h)).map_err(|_| problem("media-missing", format!("no file for blob {h}")))?.len();
            zip.start_file(format!("{MEDIA}{h}"), stored.large_file(force_zip64 || size >= u32::MAX as u64)).map_err(zip_error)?;
            let mut source = Hashing::new(BufReader::new(File::open(store.blob_path(h))?));
            io::copy(&mut source, &mut zip)?;
            if source.finish() != *h {
                return Err(problem("media-damaged", format!("the stored file for blob {h} no longer matches its hash")));
            }
        }
        let mut done = zip.finish().map_err(zip_error)?;
        done.flush()?;
        done.inner.sync_all()?;
        drop(done);
        if cfg!(feature = "test-hooks") && req.damage_before_read_back {
            damage_for_test(&partial)?;
        }
        // Read back with the restore's own parser before anything is replaced or reported.
        let mut f = File::open(&partial)?;
        let len = f.metadata()?.len();
        read_archive(&mut f, len, req.schema_version, &req.tables, None, None, req.transfer.is_some()).map_err(|e| {
            problem("backup-unreadable", format!("The backup was written but couldn't be read back ({}), so it wasn't kept.", e.message))
        })?;
        Ok(())
    })();
    // A read transaction: ending it changes nothing.
    drop(tx);
    if let Err(e) = result {
        let _ = fs::remove_file(&partial);
        return Err(e);
    }
    fs::rename(&partial, &req.out)?;
    // Not part of the file: tells the caller what was checked before success was reported.
    manifest["readBack"] = json!("structural");
    Ok(manifest)
}

/// Calls `each` with every row of `table`, as stored, one at a time, in key order.
fn each_row<T>(tx: &rusqlite::Transaction, table: &str, mut each: impl FnMut(&str) -> Result<T>) -> Result<Vec<T>> {
    let mut st = tx.prepare(&format!("select json from \"t_{table}\" order by k"))?;
    let mut rows = st.query([])?;
    let mut out = Vec::new();
    while let Some(row) = rows.next()? {
        out.push(each(row.get_ref(0)?.as_str().map_err(|e| problem("damaged", e.to_string()))?)?);
    }
    Ok(out)
}

/// Writes `data.json` (`{"notebook": …, "tables": {"<table>": [rows…], …}}`)
/// from the transaction, one row at a time, as stored. Answers the counts.
/// `check`: confirm each row is JSON (the first pass), so a damaged row
/// stops the backup with the same error a whole read gave.
/// `base`: leave out every row whose vector it covers (a changes-only package).
fn write_data(tx: &rusqlite::Transaction, notebook: &str, tables: &[String], base: Option<&HashMap<String, u64>>, out: &mut impl Write, check: bool) -> Result<Map<String, Value>> {
    let json_err = |e: serde_json::Error| problem("io", e.to_string());
    out.write_all(b"{\"notebook\":")?;
    out.write_all(notebook.as_bytes())?;
    out.write_all(b",\"tables\":{")?;
    let mut counts = Map::new();
    for (i, t) in tables.iter().enumerate() {
        if i > 0 {
            out.write_all(b",")?;
        }
        serde_json::to_writer(&mut *out, t).map_err(json_err)?;
        out.write_all(b":[")?;
        let mut st = tx.prepare(&format!("select k, json from \"t_{t}\" order by k"))?;
        let mut rows = st.query([])?;
        let mut n = 0u64;
        while let Some(row) = rows.next()? {
            let text = row.get_ref(1)?.as_str().map_err(|e| problem("damaged", e.to_string()))?;
            if check {
                serde_json::from_str::<serde::de::IgnoredAny>(text).map_err(|e| problem("damaged", format!("row {}: {e}", row.get_ref(0).ok().and_then(|k| k.as_str().ok()).unwrap_or("?"))))?;
            }
            if let Some(base) = base {
                if covered(&vector_of(text)?, base) {
                    continue;
                }
            }
            if n > 0 {
                out.write_all(b",")?;
            }
            out.write_all(text.as_bytes())?;
            n += 1;
        }
        out.write_all(b"]")?;
        counts.insert(t.clone(), json!(n));
    }
    out.write_all(b"}}")?;
    Ok(counts)
}

/// A writer that hashes and counts what passes through it.
struct HashCount<W: Write> {
    inner: W,
    hasher: Sha256,
    written: u64,
}

impl<W: Write> HashCount<W> {
    fn new(inner: W) -> Self {
        HashCount { inner, hasher: Sha256::new(), written: 0 }
    }
    /// The SHA-256 (hex) and the number of bytes.
    fn finish(self) -> (String, u64) {
        (hex(&self.hasher.finalize()), self.written)
    }
}

impl<W: Write> Write for HashCount<W> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let n = self.inner.write(buf)?;
        self.hasher.update(&buf[..n]);
        self.written += n as u64;
        Ok(n)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

/// Test builds only: flips one byte of the zip's index, as a bad disk might.
fn damage_for_test(path: &Path) -> Result<()> {
    let mut f = fs::OpenOptions::new().read(true).write(true).open(path)?;
    let len = f.metadata()?.len();
    f.seek(SeekFrom::Start(len - END_SIZE - 10))?;
    f.write_all(&[0xA5])?;
    f.sync_all()?;
    Ok(())
}

fn partial_path(out: &Path) -> PathBuf {
    let mut name = out.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(".partial");
    out.with_file_name(name)
}

/// A reader that hashes what passes through it.
struct Hashing<R: Read> {
    inner: R,
    hasher: Sha256,
    read: u64,
}

impl<R: Read> Hashing<R> {
    fn new(inner: R) -> Self {
        Hashing { inner, hasher: Sha256::new(), read: 0 }
    }
    fn finish(self) -> String {
        hex(&self.hasher.finalize())
    }
}

impl<R: Read> Read for Hashing<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.hasher.update(&buf[..n]);
        self.read += n as u64;
        Ok(n)
    }
}

// ─── Reading ──────────────────────────────────────────────────────────────

pub(crate) const FILE_SIG: u32 = 0x0403_4b50;
const AFTER_FILE_SIG: u32 = 0x0807_4b50;
const INDEX_SIG: u32 = 0x0201_4b50;
const END_SIG: u32 = 0x0605_4b50;
const ZIP64_END_SIG: u32 = 0x0606_4b50;
const ZIP64_LOCATOR_SIG: u32 = 0x0706_4b50;
const ZIP64_FIELD: u16 = 0x0001;
pub(crate) const FILE_HEADER: u64 = 30;
const INDEX_HEADER: usize = 46;
const END_SIZE: u64 = 22;
const ZIP64_END_SIZE: u64 = 56;
const ZIP64_LOCATOR_SIZE: u64 = 20;
const AFTER_FILE_SIZE: u64 = 16;
const AFTER_FILE_SIZE_ZIP64: u64 = 24;
/// "The real value is in the Zip64 records" (APPNOTE 4.4.8, 4.4.9, 4.4.16).
const MORE_32: u32 = u32::MAX;
const MORE_16: u16 = u16::MAX;
/// The index is read whole. About 110 bytes an entry: room for millions of
/// entries; beyond it, a damaged or hostile archive, refused rather than
/// allocated.
const MAX_INDEX: u64 = 512 * 1024 * 1024;

pub(crate) struct Entry {
    pub(crate) name: String,
    crc: u32,
    flags: u16,
    method: u16,
    pub(crate) packed: u64,
    pub(crate) size: u64,
    pub(crate) position: u64,
    /// Its sizes came from the Zip64 field (so a data descriptor after it is the 24-byte kind).
    zip64_sizes: bool,
}

fn damaged(name: Option<&str>) -> StoreError {
    match name {
        Some(n) => problem("not-a-backup", format!("The backup is damaged ({n}).")),
        None => problem("not-a-backup", "This file isn't a readable backup."),
    }
}

pub(crate) fn u16_at(b: &[u8], i: usize) -> u16 {
    u16::from_le_bytes([b[i], b[i + 1]])
}
pub(crate) fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])
}
fn u64_at(b: &[u8], i: usize) -> u64 {
    let mut a = [0u8; 8];
    a.copy_from_slice(&b[i..i + 8]);
    u64::from_le_bytes(a)
}

pub(crate) fn read_at(f: &mut File, from: u64, len: u64, file_len: u64) -> Result<Vec<u8>> {
    if from.checked_add(len).is_none_or(|end| end > file_len) {
        return Err(damaged(None));
    }
    let mut buf = vec![0; len as usize];
    f.seek(SeekFrom::Start(from))?;
    f.read_exact(&mut buf).map_err(|_| damaged(None))?;
    Ok(buf)
}

/// Where the index is and how many entries it holds, from the end record and,
/// when there is one, the Zip64 end record its locator points to. Either way
/// the index must end exactly where the end records begin.
struct Index {
    start: u64,
    size: u64,
    count: u64,
}

fn read_end(f: &mut File, len: u64) -> Result<Index> {
    if len < END_SIZE {
        return Err(damaged(None));
    }
    // Gus's backups end with the end record: no comment after it.
    let end_at = len - END_SIZE;
    let end = read_at(f, end_at, END_SIZE, len)?;
    if u32_at(&end, 0) != END_SIG || u16_at(&end, 20) != 0 || u16_at(&end, 4) != 0 || u16_at(&end, 6) != 0 || u16_at(&end, 8) != u16_at(&end, 10) {
        return Err(damaged(None));
    }
    let (count32, size32, start32) = (u16_at(&end, 10), u32_at(&end, 12), u32_at(&end, 16));

    // A Zip64 locator sits just before the end record when the writer needed one.
    let locator = if end_at >= ZIP64_LOCATOR_SIZE + ZIP64_END_SIZE {
        let l = read_at(f, end_at - ZIP64_LOCATOR_SIZE, ZIP64_LOCATOR_SIZE, len)?;
        (u32_at(&l, 0) == ZIP64_LOCATOR_SIG).then_some(l)
    } else {
        None
    };
    let Some(l) = locator else {
        // No Zip64 records: the 32-bit values are the values, and none may say "see Zip64".
        if size32 == MORE_32 || start32 == MORE_32 {
            return Err(damaged(None));
        }
        let (start, size) = (start32 as u64, size32 as u64);
        if start + size != end_at {
            return Err(damaged(None));
        }
        return Ok(Index { start, size, count: count32 as u64 });
    };

    // One disk only; the Zip64 end record, fixed size (no extensible data), just before the locator.
    let z_at = u64_at(&l, 8);
    if u32_at(&l, 4) != 0 || u32_at(&l, 16) != 1 || z_at.checked_add(ZIP64_END_SIZE) != Some(end_at - ZIP64_LOCATOR_SIZE) {
        return Err(damaged(None));
    }
    let z = read_at(f, z_at, ZIP64_END_SIZE, len)?;
    if u32_at(&z, 0) != ZIP64_END_SIG || u64_at(&z, 4) != ZIP64_END_SIZE - 12 || u32_at(&z, 16) != 0 || u32_at(&z, 20) != 0 || u64_at(&z, 24) != u64_at(&z, 32) {
        return Err(damaged(None));
    }
    let (count, size, start) = (u64_at(&z, 32), u64_at(&z, 40), u64_at(&z, 48));
    // The 32-bit copies must agree with the Zip64 values, or say "see Zip64".
    let agrees32 = |v32: u32, v: u64| v32 == MORE_32 || v32 as u64 == v;
    if !(count32 == MORE_16 || count32 as u64 == count) || !agrees32(size32, size) || !agrees32(start32, start) {
        return Err(damaged(None));
    }
    if start.checked_add(size) != Some(z_at) {
        return Err(damaged(None));
    }
    Ok(Index { start, size, count })
}

pub(crate) fn read_index(f: &mut File, len: u64) -> Result<(Vec<Entry>, u64)> {
    let at = read_end(f, len)?;
    if at.size > MAX_INDEX {
        return Err(problem("not-a-backup", "This backup's index is larger than Gus reads."));
    }
    let index = read_at(f, at.start, at.size, len)?;
    let mut entries = Vec::new();
    let mut i = 0usize;
    while i < index.len() {
        if i + INDEX_HEADER > index.len() || u32_at(&index, i) != INDEX_SIG {
            return Err(damaged(None));
        }
        let name_end = i + INDEX_HEADER + u16_at(&index, i + 28) as usize;
        let extra_end = name_end + u16_at(&index, i + 30) as usize;
        let next = extra_end + u16_at(&index, i + 32) as usize;
        if next > index.len() {
            return Err(damaged(None));
        }
        let name = String::from_utf8(index[i + INDEX_HEADER..name_end].to_vec()).map_err(|_| damaged(None))?;
        let (packed32, size32, position32) = (u32_at(&index, i + 20), u32_at(&index, i + 24), u32_at(&index, i + 42));
        // One disk: the entry's disk number is 0 (never "see Zip64").
        if u16_at(&index, i + 34) != 0 {
            return Err(damaged(Some(&name)));
        }
        let (size, packed, position) = zip64_values(&index[name_end..extra_end], size32, packed32, position32).ok_or_else(|| damaged(Some(&name)))?;
        entries.push(Entry {
            flags: u16_at(&index, i + 8),
            method: u16_at(&index, i + 10),
            crc: u32_at(&index, i + 16),
            packed,
            size,
            position,
            zip64_sizes: size32 == MORE_32 || packed32 == MORE_32,
            name,
        });
        i = next;
    }
    if entries.len() as u64 != at.count {
        return Err(damaged(None));
    }
    Ok((entries, at.start))
}

/// An index entry's real sizes and position: its 32-bit values, except those
/// that say "see Zip64", which are read from the Zip64 extended field in that
/// order (APPNOTE 4.5.3). The extra fields must parse exactly; the Zip64 field
/// must appear at most once and hold exactly the values asked for. `None` if not.
fn zip64_values(extra: &[u8], size32: u32, packed32: u32, position32: u32) -> Option<(u64, u64, u64)> {
    let mut field: Option<&[u8]> = None;
    let mut i = 0usize;
    while i < extra.len() {
        if i + 4 > extra.len() {
            return None;
        }
        let (id, len) = (u16_at(extra, i), u16_at(extra, i + 2) as usize);
        let body = extra.get(i + 4..i + 4 + len)?;
        if id == ZIP64_FIELD {
            if field.is_some() {
                return None;
            }
            field = Some(body);
        }
        i += 4 + len;
    }
    let wanted = [size32, packed32, position32].iter().filter(|&&v| v == MORE_32).count();
    let body = field.unwrap_or(&[]);
    if body.len() != wanted * 8 {
        return None;
    }
    let mut values = body.chunks_exact(8).map(|c| u64_at(c, 0));
    let mut take = |v32: u32| if v32 == MORE_32 { values.next() } else { Some(v32 as u64) };
    Some((take(size32)?, take(packed32)?, take(position32)?))
}

/// Checks an entry's CRC-32 as it's read: an error at the end if the bytes differ
/// (the manifest has no hash of its own, so this is what protects it).
struct Crc<R: Read> {
    inner: R,
    hasher: crc32fast::Hasher,
    expected: u32,
}

impl<R: Read> Read for Crc<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        if n == 0 && !buf.is_empty() {
            if self.hasher.clone().finalize() != self.expected {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "checksum"));
            }
        } else {
            self.hasher.update(&buf[..n]);
        }
        Ok(n)
    }
}

/// A reader over one entry's bytes, unpacked and checked against its CRC-32.
pub(crate) fn entry_reader<'a>(f: &'a mut File, e: &Entry, start: u64) -> Result<Box<dyn Read + 'a>> {
    let unpacked = unpacked_reader(f, e, start)?;
    Ok(Box::new(Crc { inner: unpacked, hasher: crc32fast::Hasher::new(), expected: e.crc }))
}

fn unpacked_reader<'a>(f: &'a mut File, e: &Entry, start: u64) -> Result<Box<dyn Read + 'a>> {
    if e.flags & 1 != 0 {
        return Err(damaged(Some(&e.name))); // encrypted
    }
    f.seek(SeekFrom::Start(start))?;
    let packed = BufReader::new(f).take(e.packed);
    match e.method {
        0 => Ok(Box::new(packed)),
        8 => Ok(Box::new(flate2::read::DeflateDecoder::new(packed))),
        _ => Err(damaged(Some(&e.name))),
    }
}

/// Reads and checks a backup; stores its media in the content store. Answers
/// `{ manifest, data, mediaRestored }` for TypeScript to finish the restore.
pub fn read_backup(store: &Store, req: ReadRequest) -> Result<Value> {
    let mut f = File::open(&req.path).map_err(|e| if e.kind() == io::ErrorKind::NotFound { problem("not-found", "The backup file isn't there.") } else { e.into() })?;
    let len = f.metadata()?.len();
    let (manifest, data, restored) = read_archive(&mut f, len, req.max_schema, &req.tables, Some(store), req.into.as_deref(), req.package)?;
    if req.into.is_some() {
        // Staged: the records are in the staging database; only what describes them comes back.
        return Ok(json!({ "manifest": manifest, "notebook": data["notebook"], "counts": data["counts"], "mediaRestored": restored, "staged": true }));
    }
    Ok(json!({ "manifest": manifest, "data": data, "mediaRestored": restored }))
}

/// The one parser for backups. With a store, each media file is streamed into
/// it and hashed (a restore). Without one, the read is structural (the read-back
/// after writing): every record of the zip, the manifest, `data.json` against its
/// hash and counts, and each media entry's name and size against the manifest,
/// but the media bytes aren't read again.
fn read_archive(f: &mut File, len: u64, max_schema: u64, known_tables: &[String], store: Option<&Store>, into: Option<&str>, package: bool) -> Result<(Value, Value, usize)> {
    let (entries, index_start) = read_index(f, len)?;
    // A bounded restore writes the records in one transaction on the staging database, committed
    // only once the whole archive (media too) has been read and checked: a refusal leaves it empty.
    let staging = match (store, into) {
        (Some(store), Some(name)) => Some((store.db(name)?, name)),
        _ => None,
    };
    let staging_tx = match &staging {
        Some((db, _)) => Some(db.conn.unchecked_transaction()?),
        None => None,
    };

    let mut manifest: Option<Value> = None;
    let mut data: Option<Value> = None;
    let mut data_seen = false;
    // The manifest's media by hash, and those met so far: maps, so 100,000 entries stay quick.
    let mut listed: HashMap<String, Option<u64>> = HashMap::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut at: u64 = 0;
    for e in &entries {
        if at != e.position || at + FILE_HEADER > index_start {
            return Err(damaged(Some(&e.name)));
        }
        let header = read_at(f, at, FILE_HEADER, len)?;
        if u32_at(&header, 0) != FILE_SIG {
            return Err(damaged(Some(&e.name)));
        }
        let name_start = at + FILE_HEADER;
        let name_len = u16_at(&header, 26) as u64;
        if read_at(f, name_start, name_len, len)? != e.name.as_bytes() {
            return Err(damaged(Some(&e.name)));
        }
        let start = name_start + name_len + u16_at(&header, 28) as u64;
        let end = start.checked_add(e.packed).ok_or_else(|| damaged(Some(&e.name)))?;
        if end > index_start {
            return Err(damaged(Some(&e.name)));
        }
        at = end;
        if e.flags & 8 != 0 {
            at += if e.zip64_sizes { AFTER_FILE_SIZE_ZIP64 } else { AFTER_FILE_SIZE };
            if at > index_start || u32_at(&read_at(f, end, 4, len)?, 0) != AFTER_FILE_SIG {
                return Err(damaged(Some(&e.name)));
            }
        }

        match &manifest {
            None => {
                if e.name != MANIFEST {
                    return Err(problem("missing-manifest", "The backup has no manifest at its start."));
                }
                let bytes = read_small(f, e, start)?;
                let m = check_manifest(parse(&bytes)?, max_schema, package)?;
                for x in m["media"].as_array().into_iter().flatten() {
                    if let Some(h) = x["hash"].as_str() {
                        listed.insert(h.to_string(), x["size"].as_u64());
                    }
                }
                manifest = Some(m);
            }
            Some(m) if e.name == DATA && store.is_some() && into.is_some() => {
                // A bounded restore: written into staging as it streams, never held whole.
                data = Some(restore_data_streaming(staging.as_ref().unwrap().0, staging_tx.as_ref().unwrap(), f, e, start, m, known_tables)?);
                data_seen = true;
            }
            Some(m) if e.name == DATA && store.is_none() => {
                // Reading a backup back after writing it: checked as it streams, never held whole.
                check_data_streaming(f, e, start, m, known_tables)?;
                data_seen = true;
            }
            Some(m) if e.name == DATA => {
                let bytes = read_small(f, e, start)?;
                let claimed = &m["data"];
                if claimed["sha256"].as_str() != Some(&hex(&Sha256::digest(&bytes))) || claimed["size"].as_u64() != Some(bytes.len() as u64) {
                    return Err(problem("data-hash-mismatch", "The backup's records don't match its manifest: it may be damaged."));
                }
                let d = parse(&bytes)?;
                let tables = d.get("tables").and_then(Value::as_object);
                if d.get("notebook").and_then(|n| n.get("notebookId")).and_then(Value::as_str).is_none() || tables.is_none() {
                    return Err(problem("malformed-data", "The backup's records are incomplete."));
                }
                let tables = tables.unwrap();
                let unknown: Vec<&String> = tables.keys().filter(|t| !known_tables.contains(t)).collect();
                if !unknown.is_empty() {
                    return Err(problem("malformed-data", format!("The backup holds tables this Gus doesn't know ({}).", unknown.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))));
                }
                for (table, count) in m["counts"].as_object().into_iter().flatten() {
                    if tables.get(table).and_then(Value::as_array).map(|r| r.len() as u64) != count.as_u64() {
                        return Err(problem("count-mismatch", format!("The backup's {table} don't match its manifest.")));
                    }
                }
                data = Some(d);
                data_seen = true;
            }
            Some(_) if e.name.starts_with(MEDIA) => {
                let hash = &e.name[MEDIA.len()..];
                let Some(&size) = listed.get(hash) else {
                    return Err(problem("unexpected-file", format!("The backup holds a file its manifest doesn't list ({}).", e.name)));
                };
                if !is_hash(hash) || size != Some(e.size) || seen.contains(hash) {
                    return Err(problem("media-hash-mismatch", "A photo or recording in the backup is damaged."));
                }
                if let Some(store) = store {
                    let reader = entry_reader(f, e, start)?;
                    store.put_blob_checked(reader, hash, e.size).map_err(|err| if err.code == "bad-hash" { problem("media-hash-mismatch", "A photo or recording in the backup is damaged.") } else { err })?;
                } else if e.method == 0 && e.packed != e.size {
                    // Stored as they are: the packed size must be the size.
                    return Err(damaged(Some(&e.name)));
                }
                seen.insert(hash.to_string());
            }
            Some(_) => return Err(problem("unexpected-file", format!("The backup holds a file Gus doesn't know ({}).", e.name))),
        }
    }
    if at != index_start {
        return Err(damaged(None));
    }
    let manifest = manifest.ok_or_else(|| problem("missing-manifest", "This file isn't a Gus backup."))?;
    if !data_seen {
        return Err(problem("missing-data", "The backup has no records."));
    }
    // Null when only checked (a read-back); a restore has the records.
    let data = data.unwrap_or(Value::Null);
    let missing = listed.keys().filter(|h| !seen.contains(*h)).count();
    if missing > 0 {
        return Err(problem("media-missing", format!("{missing} photo or recording file(s) are missing from the backup.")));
    }
    let restored = seen.len();
    if let Some(tx) = staging_tx {
        crate::kill_point("restore:staged");
        tx.commit()?;
    }
    Ok((manifest, data, restored))
}

/// The same checks a restore makes of `data.json` (its hash and size against
/// the manifest, the notebook's identity, only known tables, each table's
/// count), made while it streams: one record at a time is read and dropped.
fn check_data_streaming(f: &mut File, e: &Entry, start: u64, m: &Value, known_tables: &[String]) -> Result<()> {
    let mut reader = BufReader::new(Hashing::new(entry_reader(f, e, start)?));
    let shape = {
        let mut de = serde_json::Deserializer::from_reader(&mut reader);
        let shape = DataShape::deserialize(&mut de).map_err(|_| problem("malformed-data", "Part of the backup isn't readable."))?;
        de.end().map_err(|_| problem("malformed-data", "Part of the backup isn't readable."))?;
        shape
    };
    // Whatever the parser didn't need (trailing space) still counts for the size and hash, and the CRC.
    io::copy(&mut reader, &mut io::sink()).map_err(|_| damaged(Some(&e.name)))?;
    let hashing = reader.into_inner();
    let read = hashing.read;
    let claimed = &m["data"];
    if read != e.size || claimed["sha256"].as_str() != Some(&hashing.finish()) || claimed["size"].as_u64() != Some(read) {
        return Err(problem("data-hash-mismatch", "The backup's records don't match its manifest: it may be damaged."));
    }
    let Some(tables) = shape.tables.filter(|_| shape.has_notebook_id) else {
        return Err(problem("malformed-data", "The backup's records are incomplete."));
    };
    let unknown: Vec<&String> = tables.iter().map(|(t, _)| t).filter(|t| !known_tables.contains(t)).collect();
    if !unknown.is_empty() {
        return Err(problem("malformed-data", format!("The backup holds tables this Gus doesn't know ({}).", unknown.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))));
    }
    for (table, count) in m["counts"].as_object().into_iter().flatten() {
        if tables.iter().find(|(t, _)| t == table).map(|(_, n)| *n) != count.as_u64() {
            return Err(problem("count-mismatch", format!("The backup's {table} don't match its manifest.")));
        }
    }
    Ok(())
}

/// Restores `data.json` into the open, empty staging database `into` as it
/// streams (F2 closure: bounded restore). One record at a time is parsed,
/// checked as a commit checks it (its key; a record's change metadata) and
/// written as its exact text in the backup; the full-text indexes are kept in
/// step. Rows of tables this build knows but no longer declares (v7's retired
/// tables) are counted and dropped; whether that's allowed is the page's rule.
/// Everything is one transaction, committed only after the same checks as
/// `check_data_streaming` (hash and size, notebook identity, known tables,
/// counts) and every row's, and only once the media after it have been checked too
/// (read_archive commits): any problem rolls it back, leaving staging empty.
/// Returns the notebook's identity and each table's count.
fn restore_data_streaming(db: &crate::Db, tx: &rusqlite::Transaction, f: &mut File, e: &Entry, start: u64, m: &Value, known_tables: &[String]) -> Result<Value> {
    let seq: i64 = tx.query_row("select v from _gus where k = 'seq'", [], |r| r.get(0))?;
    let seq = seq + 1;
    let ctx = Staging { db, tx, seq, known: known_tables, problem: RefCell::new(None), unknown: RefCell::new(vec![]), written: RefCell::new(vec![]) };

    let mut reader = BufReader::new(Hashing::new(entry_reader(f, e, start)?));
    let (notebook, tables) = {
        let mut de = serde_json::Deserializer::from_reader(&mut reader);
        let shape = TopSeed(&ctx).deserialize(&mut de);
        // Unreadable JSON is the file's problem, whatever a row before it was found to hold.
        let shape = shape.map_err(|_| problem("malformed-data", "Part of the backup isn't readable."))?;
        de.end().map_err(|_| problem("malformed-data", "Part of the backup isn't readable."))?;
        shape
    };
    io::copy(&mut reader, &mut io::sink()).map_err(|_| damaged(Some(&e.name)))?;
    let hashing = reader.into_inner();
    let read = hashing.read;
    let claimed = &m["data"];
    if read != e.size || claimed["sha256"].as_str() != Some(&hashing.finish()) || claimed["size"].as_u64() != Some(read) {
        return Err(problem("data-hash-mismatch", "The backup's records don't match its manifest: it may be damaged."));
    }
    let (Some(notebook), Some(tables)) = (notebook.filter(|n| n.get("notebookId").and_then(Value::as_str).is_some()), tables) else {
        return Err(problem("malformed-data", "The backup's records are incomplete."));
    };
    let unknown = ctx.unknown.take();
    if !unknown.is_empty() {
        return Err(problem("malformed-data", format!("The backup holds tables this Gus doesn't know ({}).", unknown.join(", "))));
    }
    for (table, count) in m["counts"].as_object().into_iter().flatten() {
        if tables.iter().find(|(t, _)| t == table).map(|(_, n)| *n) != count.as_u64() {
            return Err(problem("count-mismatch", format!("The backup's {table} don't match its manifest.")));
        }
    }
    // The file is intact; a record in it isn't one Gus can keep (as the reference reader's bulkAdd refuses it).
    if let Some(p) = ctx.problem.take() {
        return Err(if p.code == "malformed-data" { p } else { problem("malformed-data", format!("The backup holds a record Gus can't keep: {}.", p.message)) });
    }
    for t in ctx.written.take() {
        tx.execute("insert into _revs(tbl, rev) values(?1, ?2) on conflict(tbl) do update set rev = ?2", rusqlite::params![t, seq])?;
    }
    tx.execute("update _gus set v = ?1 where k = 'seq'", [seq])?;
    let counts: Map<String, Value> = tables.into_iter().map(|(t, n)| (t, json!(n))).collect();
    Ok(json!({ "notebook": notebook, "counts": counts }))
}

/// What a staged restore writes with, and what it finds on the way.
struct Staging<'a> {
    db: &'a crate::Db,
    tx: &'a rusqlite::Transaction<'a>,
    seq: i64,
    known: &'a [String],
    /// The first problem with a row: reported once the file itself is known to be intact.
    problem: RefCell<Option<StoreError>>,
    unknown: RefCell<Vec<String>>,
    written: RefCell<Vec<String>>,
}

impl Staging<'_> {
    /// One record: checked and written, or dropped (a retired table), or noted (a problem).
    fn put(&self, table: &str, raw: &RawValue) {
        if self.problem.borrow().is_some() {
            return;
        }
        if !self.known.iter().any(|t| t == table) {
            return;
        }
        let Some(t) = self.db.tables.get(table) else { return };
        let result = (|| -> Result<()> {
            let value: Value = serde_json::from_str(raw.get()).map_err(|_| problem("malformed-data", "Part of the backup isn't readable."))?;
            let key = Store::check_row(t, &value)?;
            let added = self.tx.prepare_cached(&format!("insert into \"t_{table}\"(k, rev, json) values(?1, ?2, ?3)"))?.execute(rusqlite::params![key, self.seq, raw.get()]);
            if let Err(err) = added {
                return Err(match err {
                    rusqlite::Error::SqliteFailure(f, _) if f.code == rusqlite::ErrorCode::ConstraintViolation => problem("malformed-data", format!("The backup holds two {table} records with the same key.")),
                    other => other.into(),
                });
            }
            if !t.text.is_empty() {
                Store::text_put(self.tx, t, &key, &Store::text_values(t, &value))?;
            }
            Ok(())
        })();
        match result {
            Ok(()) => {
                let mut w = self.written.borrow_mut();
                if !w.iter().any(|x| x == table) {
                    w.push(table.to_string());
                }
            }
            Err(p) => *self.problem.borrow_mut() = Some(p),
        }
    }
}

/// `data.json` as a staged restore reads it: the notebook kept, each table's records written as they come.
struct TopSeed<'a, 'b>(&'b Staging<'a>);

impl<'de> DeserializeSeed<'de> for TopSeed<'_, '_> {
    type Value = (Option<Value>, Option<Vec<(String, u64)>>);
    fn deserialize<D: serde::Deserializer<'de>>(self, d: D) -> std::result::Result<Self::Value, D::Error> {
        struct Top<'a, 'b>(&'b Staging<'a>);
        impl<'de> serde::de::Visitor<'de> for Top<'_, '_> {
            type Value = (Option<Value>, Option<Vec<(String, u64)>>);
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("a backup's records")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> std::result::Result<Self::Value, A::Error> {
                let (mut notebook, mut tables) = (None, None);
                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "notebook" => notebook = Some(map.next_value::<Value>()?),
                        "tables" => tables = Some(map.next_value_seed(TablesSeed(self.0))?),
                        _ => {
                            map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }
                Ok((notebook, tables))
            }
        }
        d.deserialize_map(Top(self.0))
    }
}

struct TablesSeed<'a, 'b>(&'b Staging<'a>);

impl<'de> DeserializeSeed<'de> for TablesSeed<'_, '_> {
    type Value = Vec<(String, u64)>;
    fn deserialize<D: serde::Deserializer<'de>>(self, d: D) -> std::result::Result<Self::Value, D::Error> {
        struct Tables<'a, 'b>(&'b Staging<'a>);
        impl<'de> serde::de::Visitor<'de> for Tables<'_, '_> {
            type Value = Vec<(String, u64)>;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("tables of records")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> std::result::Result<Self::Value, A::Error> {
                let mut out = Vec::new();
                while let Some(table) = map.next_key::<String>()? {
                    if !self.0.known.iter().any(|t| *t == table) {
                        self.0.unknown.borrow_mut().push(table.clone());
                    }
                    let n = map.next_value_seed(RowsSeed(self.0, &table))?;
                    out.push((table, n));
                }
                Ok(out)
            }
        }
        d.deserialize_map(Tables(self.0))
    }
}

struct RowsSeed<'a, 'b, 'c>(&'b Staging<'a>, &'c str);

impl<'de> DeserializeSeed<'de> for RowsSeed<'_, '_, '_> {
    type Value = u64;
    fn deserialize<D: serde::Deserializer<'de>>(self, d: D) -> std::result::Result<u64, D::Error> {
        struct Rows<'a, 'b, 'c>(&'b Staging<'a>, &'c str);
        impl<'de> serde::de::Visitor<'de> for Rows<'_, '_, '_> {
            type Value = u64;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("an array of records")
            }
            fn visit_seq<A: serde::de::SeqAccess<'de>>(self, mut seq: A) -> std::result::Result<u64, A::Error> {
                let mut n = 0;
                while let Some(raw) = seq.next_element::<Box<RawValue>>()? {
                    self.0.put(self.1, &raw);
                    n += 1;
                }
                Ok(n)
            }
        }
        d.deserialize_seq(Rows(self.0, self.1))
    }
}

/// What `check_data_streaming` keeps of `data.json`: whether the notebook has
/// an id, and each table's name and number of records.
struct DataShape {
    has_notebook_id: bool,
    tables: Option<Vec<(String, u64)>>,
}

impl<'de> Deserialize<'de> for DataShape {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        struct Top;
        impl<'de> serde::de::Visitor<'de> for Top {
            type Value = DataShape;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("a backup's records")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> std::result::Result<DataShape, A::Error> {
                let mut shape = DataShape { has_notebook_id: false, tables: None };
                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "notebook" => shape.has_notebook_id = map.next_value::<Value>()?.get("notebookId").and_then(Value::as_str).is_some(),
                        "tables" => shape.tables = Some(map.next_value::<TableCounts>()?.0),
                        _ => {
                            map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }
                Ok(shape)
            }
        }
        d.deserialize_map(Top)
    }
}

/// Each table's name and how many records its array holds, the records dropped as they're read.
struct TableCounts(Vec<(String, u64)>);

impl<'de> Deserialize<'de> for TableCounts {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        struct Tables;
        impl<'de> serde::de::Visitor<'de> for Tables {
            type Value = TableCounts;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("tables of records")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> std::result::Result<TableCounts, A::Error> {
                let mut out = Vec::new();
                while let Some(table) = map.next_key::<String>()? {
                    out.push((table, map.next_value::<Count>()?.0));
                }
                Ok(TableCounts(out))
            }
        }
        d.deserialize_map(Tables)
    }
}

/// The length of an array of records, without keeping them.
struct Count(u64);

impl<'de> Deserialize<'de> for Count {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        struct Records;
        impl<'de> serde::de::Visitor<'de> for Records {
            type Value = Count;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("an array of records")
            }
            fn visit_seq<A: serde::de::SeqAccess<'de>>(self, mut seq: A) -> std::result::Result<Count, A::Error> {
                let mut n = 0;
                while seq.next_element::<serde::de::IgnoredAny>()?.is_some() {
                    n += 1;
                }
                Ok(Count(n))
            }
        }
        d.deserialize_seq(Records)
    }
}

/// The manifest and data.json are read whole (they're text, and checked as a whole).
fn read_small(f: &mut File, e: &Entry, start: u64) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    entry_reader(f, e, start)?.read_to_end(&mut out).map_err(|_| damaged(Some(&e.name)))?;
    if out.len() as u64 != e.size {
        return Err(damaged(Some(&e.name)));
    }
    Ok(out)
}

fn parse(bytes: &[u8]) -> Result<Value> {
    serde_json::from_slice(bytes).map_err(|_| problem("malformed-data", "Part of the backup isn't readable."))
}

fn check_manifest(m: Value, max_schema: u64, package: bool) -> Result<Value> {
    match (m["format"].as_str(), package) {
        (Some(FORMAT), false) | (Some(PACKAGE_FORMAT), true) => {}
        (Some(PACKAGE_FORMAT), false) => return Err(problem("unknown-format", "This file is a transfer package, not a backup: receive it rather than restoring it.")),
        (Some(FORMAT), true) => return Err(problem("not-a-package", "This file is a backup, not a transfer package.")),
        (_, false) => return Err(problem("unknown-format", "This file isn't a Gus backup.")),
        (_, true) => return Err(problem("not-a-package", "This file isn't a Gus transfer package.")),
    }
    if package {
        if m["packageFormatVersion"].as_u64() != Some(PACKAGE_FORMAT_VERSION) {
            return Err(problem("unsupported-format-version", format!("Transfer package format {} isn't supported by this version of Gus.", m["packageFormatVersion"])));
        }
        let t = &m["transfer"];
        let kind_ok = match m["kind"].as_str() {
            Some("complete") => t["base"].is_null(),
            Some("changes") => t["base"].is_object(),
            _ => false,
        };
        if !t["head"].is_object() || !t["packageId"].is_string() || !kind_ok {
            return Err(problem("malformed-data", "The transfer package's manifest is incomplete."));
        }
    } else if m["backupFormatVersion"].as_u64() != Some(FORMAT_VERSION) {
        return Err(problem("unsupported-format-version", format!("Backup format {} isn't supported by this version of Gus.", m["backupFormatVersion"])));
    }
    match m["schemaVersion"].as_u64() {
        Some(v) if v <= max_schema => {}
        _ => return Err(problem("newer-schema", "This backup was made by a newer version of Gus. Update Gus, then restore it.")),
    }
    if m["data"]["sha256"].as_str().is_none() || !m["media"].is_array() || !m["counts"].is_object() {
        return Err(problem("malformed-data", "The backup's manifest is incomplete."));
    }
    Ok(m)
}

impl Store {
    /// Streams bytes into the content store under a temporary name and keeps
    /// them only if they hash to `hash` and are `size` long. Never holds the
    /// whole file in memory.
    pub(crate) fn put_blob_checked(&self, reader: impl Read, hash: &str, size: u64) -> Result<()> {
        let path = self.blob_path(hash);
        let tmp = self.dir.join("media").join("tmp").join(format!("{hash}.{}.restore", std::process::id()));
        let result = (|| -> Result<()> {
            let mut source = Hashing::new(reader);
            let mut out = File::create(&tmp)?;
            io::copy(&mut source, &mut out).map_err(|e| if e.kind() == io::ErrorKind::StorageFull { e.into() } else { problem("bad-hash", "the bytes are damaged") })?;
            out.sync_all()?;
            if source.read != size || source.finish() != hash {
                return Err(problem("bad-hash", format!("the bytes don't match {hash}")));
            }
            Ok(())
        })();
        if let Err(e) = result {
            let _ = fs::remove_file(&tmp);
            return Err(e);
        }
        if fs::metadata(&path).map(|m| m.len() == size).unwrap_or(false) {
            // Already stored (content-addressed): keep the one there.
            let _ = fs::remove_file(&tmp);
            return Ok(());
        }
        fs::create_dir_all(path.parent().unwrap())?;
        fs::rename(&tmp, &path)?;
        Ok(())
    }
}
