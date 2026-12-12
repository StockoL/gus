//! Backups, format 1 (docs/gus/GUS_BACKUP_FORMAT.md), streamed (F1_PLAN §5.3).
//!
//! The mechanical half only. TypeScript decides what a backup holds (which
//! tables, which records point at media, the app and schema versions) and,
//! on restore, applies the row fixes, writes the records and checks
//! integrity. Rust reads and writes the zip, hashes, and moves the bytes, so
//! a backup of any size never passes through the web view.
//!
//! Writing: one consistent snapshot of the tables; `data.json` built from it;
//! the zip written to `<out>.partial`, flushed, then renamed to `<out>`. A
//! failure (a full disk, a damaged media file) removes the partial file and
//! leaves any earlier backup at `<out>` as it was.
//!
//! Reading: the same rules as the TypeScript reader (src/data/backup/readZip.ts):
//! the zip's index first; entries filling the archive end to end with nothing
//! between or after them; no comment; the manifest first, then `data.json`
//! against its hash, size and counts; then each media file, hashed while it
//! streams into the content store, under a temporary name until it matches.

use crate::{hex, is_hash, Result, Store, StoreError};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

const FORMAT: &str = "gus-backup";
const FORMAT_VERSION: u64 = 1;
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
    pub blobs_table: String,
    /// `meta` row value with the notebook's identity, read in the same snapshot.
    pub meta_table: String,
    pub app_version: String,
    pub schema_version: u64,
    pub created_at: String,
    /// Test builds only: report a full disk after this many bytes.
    #[serde(default)]
    pub simulate_full_after: Option<u64>,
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
pub fn write_backup(store: &Store, req: WriteRequest) -> Result<Value> {
    // One consistent snapshot: every table, the blob descriptions and the identity, read together.
    let mut wanted = req.tables.clone();
    for t in [&req.blobs_table, &req.meta_table] {
        if !wanted.contains(t) {
            wanted.push(t.clone());
        }
    }
    let snapshot = store.snapshot(&req.name, &wanted)?;
    let rows = |t: &str| snapshot.iter().find(|(n, _)| n == t).map(|(_, r)| r.as_slice()).unwrap_or(&[]);

    let notebook = rows(&req.meta_table)
        .iter()
        .find(|r| r.get("key").and_then(Value::as_str) == Some("notebook"))
        .and_then(|r| r.get("value").cloned())
        .ok_or_else(|| problem("no-notebook", "the notebook has no identity yet"))?;

    let mut tables = Map::new();
    let mut counts = Map::new();
    for t in &req.tables {
        let r = rows(t);
        counts.insert(t.clone(), json!(r.len()));
        tables.insert(t.clone(), Value::Array(r.to_vec()));
    }
    let data = serde_json::to_vec(&json!({ "notebook": notebook, "tables": tables })).map_err(|e| problem("io", e.to_string()))?;

    // Every blob a record refers to, tombstoned records too (their history travels with them).
    let mut hashes: Vec<String> = rows(&req.media_table).iter().filter_map(|r| r.get(&req.media_field).and_then(Value::as_str).map(String::from)).collect();
    hashes.sort();
    hashes.dedup();
    let described: std::collections::HashMap<&str, &Value> = rows(&req.blobs_table).iter().filter_map(|r| Some((r.get("hash")?.as_str()?, r))).collect();
    let mut media = Vec::new();
    for h in &hashes {
        let row = described
            .get(h.as_str())
            .copied()
            .ok_or_else(|| problem("media-missing", format!("blob {h} is missing: run the integrity check before backing up")))?;
        if !is_hash(h) {
            return Err(problem("bad-hash", h.clone()));
        }
        media.push(json!({ "hash": h, "size": row.get("size").cloned().unwrap_or(json!(0)), "type": row.get("type").cloned().unwrap_or(json!("")) }));
    }

    let manifest = json!({
        "format": FORMAT,
        "backupFormatVersion": FORMAT_VERSION,
        "appVersion": req.app_version,
        "schemaVersion": req.schema_version,
        "kind": "complete",
        "createdAt": req.created_at,
        "notebookId": notebook.get("notebookId").cloned().unwrap_or(Value::Null),
        "epoch": notebook.get("epoch").cloned().unwrap_or(Value::Null),
        "counts": counts,
        "data": { "file": DATA, "sha256": hex(&Sha256::digest(&data)), "size": data.len() },
        "media": media,
        "omitted": [],
    });

    let partial = partial_path(&req.out);
    let limit = if cfg!(feature = "test-hooks") { req.simulate_full_after } else { None };
    let result = (|| -> Result<()> {
        let file = File::create(&partial)?;
        let mut zip = zip::ZipWriter::new(Limited { inner: file, written: 0, limit });
        let deflated = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).compression_level(Some(6));
        let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        zip.start_file(MANIFEST, deflated).map_err(zip_error)?;
        zip.write_all(serde_json::to_string_pretty(&manifest).map_err(|e| problem("io", e.to_string()))?.as_bytes())?;
        zip.start_file(DATA, deflated).map_err(zip_error)?;
        zip.write_all(&data)?;
        for h in &hashes {
            // Photos and recordings are already compressed: stored as they are, checked as they go.
            let size = fs::metadata(store.blob_path(h)).map_err(|_| problem("media-missing", format!("no file for blob {h}")))?.len();
            zip.start_file(format!("{MEDIA}{h}"), stored.large_file(size >= u32::MAX as u64)).map_err(zip_error)?;
            let mut source = Hashing::new(BufReader::new(File::open(store.blob_path(h))?));
            io::copy(&mut source, &mut zip)?;
            if source.finish() != *h {
                return Err(problem("media-damaged", format!("the stored file for blob {h} no longer matches its hash")));
            }
        }
        let mut done = zip.finish().map_err(zip_error)?;
        done.flush()?;
        done.inner.sync_all()?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&partial);
        return Err(e);
    }
    fs::rename(&partial, &req.out)?;
    Ok(manifest)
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

const FILE_SIG: u32 = 0x0403_4b50;
const AFTER_FILE_SIG: u32 = 0x0807_4b50;
const INDEX_SIG: u32 = 0x0201_4b50;
const END_SIG: u32 = 0x0605_4b50;
const FILE_HEADER: u64 = 30;
const INDEX_HEADER: usize = 46;
const END_SIZE: u64 = 22;
const AFTER_FILE_SIZE: u64 = 16;

struct Entry {
    name: String,
    crc: u32,
    flags: u16,
    method: u16,
    packed: u64,
    size: u64,
    position: u32,
}

fn damaged(name: Option<&str>) -> StoreError {
    match name {
        Some(n) => problem("not-a-backup", format!("The backup is damaged ({n}).")),
        None => problem("not-a-backup", "This file isn't a readable backup."),
    }
}

fn u16_at(b: &[u8], i: usize) -> u16 {
    u16::from_le_bytes([b[i], b[i + 1]])
}
fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])
}

fn read_at(f: &mut File, from: u64, len: u64, file_len: u64) -> Result<Vec<u8>> {
    if from.checked_add(len).is_none_or(|end| end > file_len) {
        return Err(damaged(None));
    }
    let mut buf = vec![0; len as usize];
    f.seek(SeekFrom::Start(from))?;
    f.read_exact(&mut buf).map_err(|_| damaged(None))?;
    Ok(buf)
}

fn read_index(f: &mut File, len: u64) -> Result<(Vec<Entry>, u64)> {
    if len < END_SIZE {
        return Err(damaged(None));
    }
    // Gus's backups end with the end record: no comment after it.
    let end = read_at(f, len - END_SIZE, END_SIZE, len)?;
    if u32_at(&end, 0) != END_SIG || u16_at(&end, 20) != 0 {
        return Err(damaged(None));
    }
    let index_size = u32_at(&end, 12) as u64;
    let index_start = (len - END_SIZE).checked_sub(index_size).ok_or_else(|| damaged(None))?;
    if u32_at(&end, 16) as u64 != index_start % (1 << 32) {
        return Err(damaged(None));
    }
    let index = read_at(f, index_start, index_size, len)?;
    let mut entries = Vec::new();
    let mut i = 0usize;
    while i < index.len() {
        if i + INDEX_HEADER > index.len() || u32_at(&index, i) != INDEX_SIG {
            return Err(damaged(None));
        }
        let name_end = i + INDEX_HEADER + u16_at(&index, i + 28) as usize;
        let next = name_end + u16_at(&index, i + 30) as usize + u16_at(&index, i + 32) as usize;
        if next > index.len() {
            return Err(damaged(None));
        }
        entries.push(Entry {
            name: String::from_utf8(index[i + INDEX_HEADER..name_end].to_vec()).map_err(|_| damaged(None))?,
            flags: u16_at(&index, i + 8),
            method: u16_at(&index, i + 10),
            crc: u32_at(&index, i + 16),
            packed: u32_at(&index, i + 20) as u64,
            size: u32_at(&index, i + 24) as u64,
            position: u32_at(&index, i + 42),
        });
        i = next;
    }
    if entries.len() % (1 << 16) != u16_at(&end, 10) as usize {
        return Err(damaged(None));
    }
    Ok((entries, index_start))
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
fn entry_reader<'a>(f: &'a mut File, e: &Entry, start: u64) -> Result<Box<dyn Read + 'a>> {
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
    let (entries, index_start) = read_index(&mut f, len)?;

    let mut manifest: Option<Value> = None;
    let mut data: Option<Value> = None;
    let mut seen: Vec<String> = Vec::new();
    let mut at: u64 = 0;
    for e in &entries {
        if at % (1 << 32) != e.position as u64 || at + FILE_HEADER > index_start {
            return Err(damaged(Some(&e.name)));
        }
        let header = read_at(&mut f, at, FILE_HEADER, len)?;
        if u32_at(&header, 0) != FILE_SIG {
            return Err(damaged(Some(&e.name)));
        }
        let name_start = at + FILE_HEADER;
        let name_len = u16_at(&header, 26) as u64;
        if read_at(&mut f, name_start, name_len, len)? != e.name.as_bytes() {
            return Err(damaged(Some(&e.name)));
        }
        let start = name_start + name_len + u16_at(&header, 28) as u64;
        let end = start + e.packed;
        if end > index_start {
            return Err(damaged(Some(&e.name)));
        }
        at = end;
        if e.flags & 8 != 0 {
            at += AFTER_FILE_SIZE;
            if at > index_start || u32_at(&read_at(&mut f, end, 4, len)?, 0) != AFTER_FILE_SIG {
                return Err(damaged(Some(&e.name)));
            }
        }

        match &manifest {
            None => {
                if e.name != MANIFEST {
                    return Err(problem("missing-manifest", "The backup has no manifest at its start."));
                }
                let bytes = read_small(&mut f, e, start)?;
                manifest = Some(check_manifest(parse(&bytes)?, req.max_schema)?);
            }
            Some(m) if e.name == DATA => {
                let bytes = read_small(&mut f, e, start)?;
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
                let unknown: Vec<&String> = tables.keys().filter(|t| !req.tables.contains(t)).collect();
                if !unknown.is_empty() {
                    return Err(problem("malformed-data", format!("The backup holds tables this Gus doesn't know ({}).", unknown.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", "))));
                }
                for (table, count) in m["counts"].as_object().into_iter().flatten() {
                    if tables.get(table).and_then(Value::as_array).map(|r| r.len() as u64) != count.as_u64() {
                        return Err(problem("count-mismatch", format!("The backup's {table} don't match its manifest.")));
                    }
                }
                data = Some(d);
            }
            Some(m) if e.name.starts_with(MEDIA) => {
                let hash = &e.name[MEDIA.len()..];
                let listed = m["media"].as_array().into_iter().flatten().find(|x| x["hash"].as_str() == Some(hash));
                let Some(listed) = listed else {
                    return Err(problem("unexpected-file", format!("The backup holds a file its manifest doesn't list ({}).", e.name)));
                };
                if !is_hash(hash) || listed["size"].as_u64() != Some(e.size) {
                    return Err(problem("media-hash-mismatch", "A photo or recording in the backup is damaged."));
                }
                let reader = entry_reader(&mut f, e, start)?;
                store.put_blob_checked(reader, hash, e.size).map_err(|err| if err.code == "bad-hash" { problem("media-hash-mismatch", "A photo or recording in the backup is damaged.") } else { err })?;
                seen.push(hash.to_string());
            }
            Some(_) => return Err(problem("unexpected-file", format!("The backup holds a file Gus doesn't know ({}).", e.name))),
        }
    }
    if at != index_start {
        return Err(damaged(None));
    }
    let manifest = manifest.ok_or_else(|| problem("missing-manifest", "This file isn't a Gus backup."))?;
    let data = data.ok_or_else(|| problem("missing-data", "The backup has no records."))?;
    let missing = manifest["media"].as_array().into_iter().flatten().filter(|m| !seen.iter().any(|s| Some(s.as_str()) == m["hash"].as_str())).count();
    if missing > 0 {
        return Err(problem("media-missing", format!("{missing} photo or recording file(s) are missing from the backup.")));
    }
    Ok(json!({ "manifest": manifest, "data": data, "mediaRestored": seen.len() }))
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

fn check_manifest(m: Value, max_schema: u64) -> Result<Value> {
    if m["format"].as_str() != Some(FORMAT) {
        return Err(problem("unknown-format", "This file isn't a Gus backup."));
    }
    if m["backupFormatVersion"].as_u64() != Some(FORMAT_VERSION) {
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
    /// Every row of these tables, read in one transaction.
    pub(crate) fn snapshot(&self, name: &str, tables: &[String]) -> Result<Vec<(String, Vec<Value>)>> {
        let db = self.db(name)?;
        for t in tables {
            Self::table(db, t)?;
        }
        let tx = db.conn.unchecked_transaction()?;
        let mut out = Vec::new();
        for t in tables {
            let rows = Self::rows(&tx, &format!("select k, rev, json from \"t_{t}\" order by k"), vec![])?;
            out.push((t.clone(), rows.into_iter().map(|r| r.json).collect()));
        }
        tx.commit()?;
        Ok(out)
    }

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
