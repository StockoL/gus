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
//! Large backups (F1 correction): the zip writer adds Zip64 records when an
//! entry or the archive passes 4 GiB, or there are more than 65,535 entries.
//! This reader reads them: the Zip64 end record and its locator, and the Zip64
//! extended field (sizes and offset) in the index. Positions and sizes are
//! 64-bit throughout. Multi-disk archives, Zip64 extensible data, encryption
//! and any compression other than stored and deflate are refused.

use crate::{hex, is_hash, Result, Store, StoreError};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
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
    /// Test builds only: write every media entry with Zip64 sizes, as a file
    /// over 4 GiB is written, so the reader's Zip64 path is tested cheaply.
    #[serde(default)]
    pub force_zip64: bool,
    /// Test builds only: damage the partial file before it's read back.
    #[serde(default)]
    pub damage_before_read_back: bool,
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
    let force_zip64 = cfg!(feature = "test-hooks") && req.force_zip64;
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
        read_archive(&mut f, len, req.schema_version, &req.tables, None).map_err(|e| {
            problem("backup-unreadable", format!("The backup was written but couldn't be read back ({}), so it wasn't kept.", e.message))
        })?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&partial);
        return Err(e);
    }
    fs::rename(&partial, &req.out)?;
    let mut manifest = manifest;
    // Not part of the file: tells the caller what was checked before success was reported.
    manifest["readBack"] = json!("structural");
    Ok(manifest)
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
    let (manifest, data, restored) = read_archive(&mut f, len, req.max_schema, &req.tables, Some(store))?;
    Ok(json!({ "manifest": manifest, "data": data, "mediaRestored": restored }))
}

/// The one parser for backups. With a store, each media file is streamed into
/// it and hashed (a restore). Without one, the read is structural (the read-back
/// after writing): every record of the zip, the manifest, `data.json` against its
/// hash and counts, and each media entry's name and size against the manifest,
/// but the media bytes aren't read again.
fn read_archive(f: &mut File, len: u64, max_schema: u64, known_tables: &[String], store: Option<&Store>) -> Result<(Value, Value, usize)> {
    let (entries, index_start) = read_index(f, len)?;

    let mut manifest: Option<Value> = None;
    let mut data: Option<Value> = None;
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
                let m = check_manifest(parse(&bytes)?, max_schema)?;
                for x in m["media"].as_array().into_iter().flatten() {
                    if let Some(h) = x["hash"].as_str() {
                        listed.insert(h.to_string(), x["size"].as_u64());
                    }
                }
                manifest = Some(m);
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
    let data = data.ok_or_else(|| problem("missing-data", "The backup has no records."))?;
    let missing = listed.keys().filter(|h| !seen.contains(*h)).count();
    if missing > 0 {
        return Err(problem("media-missing", format!("{missing} photo or recording file(s) are missing from the backup.")));
    }
    let restored = seen.len();
    Ok((manifest, data, restored))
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
