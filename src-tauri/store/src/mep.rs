//! Reading a Mep export, bounded (F2 W2; D165 obligation 2).
//!
//! The mechanical half only, as for backups: TypeScript decides what every
//! Mep row means (src/data/mepImport). Rust opens the zip the chef chose,
//! streams `data.json` through a JSON parser one row at a time into a scratch
//! database, streams each photo or recording into the content store (hashed as
//! it goes), and works out the export's logical identity. Nothing holds the
//! export, its text or all of its rows: memory stays the same whatever the
//! export's size, and the page then reads the rows table by table in batches.
//!
//! The scratch database (a `gus-staging-` name, opened by TypeScript with the
//! `mepRows`, `mepMedia` and `blobs` tables) holds, per Mep row:
//!   `{ k: "<table>/<seq>", t: table, s: seq, g: group or null, row }`
//! where `seq` is the row's position in its table (from 0) and `g` is
//! `"<table>:<value>"` of the field TypeScript asked to group that table by
//! (lines by version, say), so related rows are fetched together. A table
//! whose value isn't a list is kept as one entry with `s: -1`.
//!
//! The logical identity (GUS_MIGRATION §8.5) is the SHA-256 of the canonical
//! JSON of `data.tables` (keys sorted at every level, as the TypeScript
//! reference reader's `canonicalJson`), a newline, and the media hashes sorted
//! and joined by newlines. Numbers are written as JavaScript writes them, so
//! for an export Mep wrote (JavaScript's JSON.stringify) the identity is the
//! reference reader's exactly; tests compare the two on every fixture.
//!
//! Refusals use the Mep reader's problems: `not-a-mep-backup`, `damaged`,
//! `unsupported-format`, `newer-schema`, `missing-media`.

use crate::backup::{entry_reader, read_at, read_index, u16_at, u32_at, Entry, FILE_HEADER, FILE_SIG};
use crate::{hex, kill_point, Result, Store, StoreError};
use serde::de::{self, DeserializeSeed, IgnoredAny, MapAccess, SeqAccess, Visitor};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt;
use std::fs::{self, File};
use std::io::{self, BufReader, Read};
use std::path::PathBuf;

const DATA: &str = "data.json";
const ROWS: &str = "mepRows";
const MEDIA: &str = "mepMedia";

fn problem(code: &'static str, message: impl Into<String>) -> StoreError {
    StoreError { code, message: message.into() }
}

fn not_mep() -> StoreError {
    problem("not-a-mep-backup", "This isn't a Mep backup: it couldn't be opened as a .zip file.")
}

fn damaged_data() -> StoreError {
    problem("damaged", "The backup's data.json is damaged and can't be read.")
}

/// What TypeScript asks for.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MepReadRequest {
    /// The export the chef chose.
    pub path: PathBuf,
    /// The scratch database, already opened with the `mepRows` and `mepMedia` tables, empty.
    pub into: String,
    /// Per table, the field whose value groups its rows (TypeScript's choice).
    #[serde(default)]
    pub group_by: HashMap<String, String>,
    /// The table listing media, and the field naming each one's file in the zip.
    pub media_table: String,
    pub media_file_field: String,
    /// The newest Mep schema this Gus reads.
    pub max_schema: u64,
    /// Per table TypeScript checks, the field every row must hold as text (the
    /// reference reader's key check, F2 W4 review B2). The core only says which
    /// tables have a row without it; TypeScript refuses, in its own order and words.
    #[serde(default)]
    pub key_fields: HashMap<String, String>,
}

/// Rows written per SQLite transaction while streaming.
const BATCH: usize = 2_000;

// ─── Writing rows as they're parsed ──────────────────────────────────────

struct Sink<'a> {
    conn: &'a rusqlite::Connection,
    group_by: &'a HashMap<String, String>,
    key_fields: &'a HashMap<String, String>,
    /// Tables with a row that isn't an object holding its key field as text.
    keyless: HashSet<String>,
    pending: usize,
    /// Per table: rows (or -1 for a whole value), in the order met.
    tables: Vec<(String, i64)>,
    /// `data.tables` was an object (the reference reader refuses anything else).
    tables_object: bool,
    error: Option<StoreError>,
}

impl Sink<'_> {
    fn begin(&self) -> Result<()> {
        self.conn.execute_batch("begin immediate")?;
        Ok(())
    }

    fn put(&mut self, table: &str, seq: i64, row: Value) -> Result<()> {
        if seq >= 0 {
            if let Some(field) = self.key_fields.get(table) {
                if row.as_object().and_then(|o| o.get(field)).and_then(Value::as_str).is_none() {
                    self.keyless.insert(table.to_string());
                }
            }
        }
        let group = self.group_by.get(table).and_then(|field| row.get(field)).and_then(Value::as_str).map(|v| format!("{table}:{v}"));
        let key = format!("{table}/{seq:010}");
        let entry = json!({ "k": key, "t": table, "s": seq, "g": group, "row": row });
        self.conn.execute(&format!("insert into \"t_{ROWS}\"(k, rev, json) values(?1, 1, ?2)"), rusqlite::params![key, entry.to_string()])?;
        self.pending += 1;
        if self.pending >= BATCH {
            self.conn.execute_batch("commit; begin immediate")?;
            self.pending = 0;
        }
        Ok(())
    }

    fn fail<E: de::Error>(&mut self, e: StoreError) -> E {
        let message = e.message.clone();
        self.error = Some(e);
        E::custom(message)
    }
}

/// `data.json`'s top level: the format fields kept, `tables` streamed, the rest skipped.
struct Top<'s, 'a> {
    sink: &'s mut Sink<'a>,
    fields: &'s mut BTreeMap<String, Value>,
}

impl<'de> DeserializeSeed<'de> for Top<'_, '_> {
    type Value = ();
    fn deserialize<D: de::Deserializer<'de>>(self, d: D) -> std::result::Result<(), D::Error> {
        d.deserialize_map(self)
    }
}

impl<'de> Visitor<'de> for Top<'_, '_> {
    type Value = ();
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a Mep export object")
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> std::result::Result<(), A::Error> {
        let mut saw_tables = false;
        while let Some(key) = map.next_key::<String>()? {
            match key.as_str() {
                "tables" => {
                    if saw_tables {
                        return Err(self.sink.fail(damaged_data()));
                    }
                    saw_tables = true;
                    map.next_value_seed(Tables { sink: self.sink })?;
                }
                "format" | "formatVersion" | "schemaVersion" | "exportedAt" => {
                    let v: Value = map.next_value()?;
                    self.fields.insert(key, v);
                }
                _ => {
                    map.next_value::<IgnoredAny>()?;
                }
            }
        }
        Ok(())
    }
}

struct Tables<'s, 'a> {
    sink: &'s mut Sink<'a>,
}

impl<'de> DeserializeSeed<'de> for Tables<'_, '_> {
    type Value = ();
    fn deserialize<D: de::Deserializer<'de>>(self, d: D) -> std::result::Result<(), D::Error> {
        d.deserialize_any(self)
    }
}

impl<'de> Visitor<'de> for Tables<'_, '_> {
    type Value = ();
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("the export's tables")
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> std::result::Result<(), A::Error> {
        self.sink.tables_object = true;
        while let Some(name) = map.next_key::<String>()? {
            if self.sink.tables.iter().any(|(t, _)| *t == name) {
                return Err(self.sink.fail(damaged_data()));
            }
            self.sink.tables.push((name.clone(), 0));
            map.next_value_seed(Table { sink: self.sink, name })?;
        }
        Ok(())
    }
    // Anything else: not tables. Recorded as absent; TypeScript refuses it as damaged.
    fn visit_unit<E: de::Error>(self) -> std::result::Result<(), E> {
        Ok(())
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> std::result::Result<(), A::Error> {
        while seq.next_element::<IgnoredAny>()?.is_some() {}
        Ok(())
    }
    fn visit_bool<E: de::Error>(self, _: bool) -> std::result::Result<(), E> {
        Ok(())
    }
    fn visit_i64<E: de::Error>(self, _: i64) -> std::result::Result<(), E> {
        Ok(())
    }
    fn visit_u64<E: de::Error>(self, _: u64) -> std::result::Result<(), E> {
        Ok(())
    }
    fn visit_f64<E: de::Error>(self, _: f64) -> std::result::Result<(), E> {
        Ok(())
    }
    fn visit_str<E: de::Error>(self, _: &str) -> std::result::Result<(), E> {
        Ok(())
    }
}

struct Table<'s, 'a> {
    sink: &'s mut Sink<'a>,
    name: String,
}

impl<'de> DeserializeSeed<'de> for Table<'_, '_> {
    type Value = ();
    fn deserialize<D: de::Deserializer<'de>>(self, d: D) -> std::result::Result<(), D::Error> {
        d.deserialize_any(self)
    }
}

impl Table<'_, '_> {
    /// A table whose value isn't a list: kept whole, as one entry.
    fn whole<E: de::Error>(self, v: Value) -> std::result::Result<(), E> {
        let name = self.name.clone();
        if let Some(t) = self.sink.tables.iter_mut().find(|(t, _)| *t == name) {
            t.1 = -1;
        }
        self.sink.put(&name, -1, v).map_err(|e| self.sink.fail(e))
    }
}

impl<'de> Visitor<'de> for Table<'_, '_> {
    type Value = ();
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a table's rows")
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> std::result::Result<(), A::Error> {
        let mut n: i64 = 0;
        while let Some(row) = seq.next_element::<Value>()? {
            if let Err(e) = self.sink.put(&self.name, n, row) {
                return Err(self.sink.fail(e));
            }
            n += 1;
        }
        let name = self.name.clone();
        if let Some(t) = self.sink.tables.iter_mut().find(|(t, _)| *t == name) {
            t.1 = n;
        }
        Ok(())
    }
    fn visit_map<A: MapAccess<'de>>(self, map: A) -> std::result::Result<(), A::Error> {
        let v = Value::deserialize(de::value::MapAccessDeserializer::new(map))?;
        self.whole(v)
    }
    fn visit_str<E: de::Error>(self, v: &str) -> std::result::Result<(), E> {
        self.whole(Value::String(v.into()))
    }
    fn visit_string<E: de::Error>(self, v: String) -> std::result::Result<(), E> {
        self.whole(Value::String(v))
    }
    fn visit_bool<E: de::Error>(self, v: bool) -> std::result::Result<(), E> {
        self.whole(Value::Bool(v))
    }
    fn visit_i64<E: de::Error>(self, v: i64) -> std::result::Result<(), E> {
        self.whole(json!(v))
    }
    fn visit_u64<E: de::Error>(self, v: u64) -> std::result::Result<(), E> {
        self.whole(json!(v))
    }
    fn visit_f64<E: de::Error>(self, v: f64) -> std::result::Result<(), E> {
        self.whole(json!(v))
    }
    fn visit_unit<E: de::Error>(self) -> std::result::Result<(), E> {
        self.whole(Value::Null)
    }
}

// ─── Canonical JSON, as JavaScript writes it ────────────────────────────

/// A number as JavaScript's Number#toString writes it (ECMA-262 Number::toString).
pub fn js_number(n: &serde_json::Number) -> String {
    if let Some(i) = n.as_i64() {
        return i.to_string();
    }
    if let Some(u) = n.as_u64() {
        return u.to_string();
    }
    let x = n.as_f64().unwrap_or(0.0);
    js_f64(x)
}

pub fn js_f64(x: f64) -> String {
    if x == 0.0 {
        return "0".into();
    }
    if x < 0.0 {
        return format!("-{}", js_f64(-x));
    }
    // Rust's `{:e}` writes the shortest digits that read back exactly, as JavaScript chooses them.
    let e = format!("{x:e}");
    let (mantissa, exp) = e.split_once('e').unwrap_or((&e, "0"));
    let digits: String = mantissa.chars().filter(|c| c.is_ascii_digit()).collect();
    let k = digits.len() as i64;
    let n = exp.parse::<i64>().unwrap_or(0) + 1;
    if k <= n && n <= 21 {
        format!("{digits}{}", "0".repeat((n - k) as usize))
    } else if 0 < n && n <= 21 {
        format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
    } else if -6 < n && n <= 0 {
        format!("0.{}{digits}", "0".repeat((-n) as usize))
    } else {
        let sign = if n - 1 < 0 { '-' } else { '+' };
        let (first, rest) = digits.split_at(1);
        if rest.is_empty() {
            format!("{first}e{sign}{}", (n - 1).abs())
        } else {
            format!("{first}.{rest}e{sign}{}", (n - 1).abs())
        }
    }
}

/// A string as JSON.stringify writes it.
pub fn js_string(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

/// JavaScript sorts keys by UTF-16 code units.
fn utf16_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// The reference reader's `canonicalJson`: keys sorted at every level.
pub fn canonical(v: &Value, out: &mut String) {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&js_number(n)),
        Value::String(s) => js_string(s, out),
        Value::Array(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                canonical(x, out);
            }
            out.push(']');
        }
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort_by(|a, b| utf16_cmp(a, b));
            out.push('{');
            for (i, k) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                js_string(k, out);
                out.push(':');
                canonical(&o[k.as_str()], out);
            }
            out.push('}');
        }
    }
}

// ─── Reading ────────────────────────────────────────────────────────────

/// Where an entry's bytes start: after its local header, which must name it.
fn data_start(f: &mut File, e: &Entry, len: u64) -> Result<u64> {
    let header = read_at(f, e.position, FILE_HEADER, len).map_err(|_| not_mep())?;
    if u32_at(&header, 0) != FILE_SIG {
        return Err(not_mep());
    }
    let name_len = u16_at(&header, 26) as u64;
    if read_at(f, e.position + FILE_HEADER, name_len, len).map_err(|_| not_mep())? != e.name.as_bytes() {
        return Err(not_mep());
    }
    let start = e.position + FILE_HEADER + name_len + u16_at(&header, 28) as u64;
    if start.checked_add(e.packed).is_none_or(|end| end > len) {
        return Err(not_mep());
    }
    Ok(start)
}

/// A reader that counts what passes through it.
struct Counting<R: Read> {
    inner: R,
    read: u64,
}

impl<R: Read> Read for Counting<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.read += n as u64;
        Ok(n)
    }
}

impl Store {
    /// Streams bytes of unknown hash into the content store: written to a
    /// temporary name, hashed as they go, then renamed to their hash. Never
    /// holds the whole file. Returns the hash and size.
    pub(crate) fn put_blob_stream(&self, reader: impl Read) -> Result<(String, u64)> {
        let tmp = self.dir.join("media").join("tmp").join(format!("mep-{}-{}.part", std::process::id(), crate::now_millis()));
        let result = (|| -> Result<(String, u64)> {
            let mut hasher = Sha256::new();
            let mut source = reader;
            let mut out = File::create(&tmp)?;
            let mut buf = vec![0u8; 64 * 1024];
            let mut size = 0u64;
            loop {
                let n = source.read(&mut buf).map_err(|e| if e.kind() == io::ErrorKind::StorageFull { e.into() } else { problem("damaged", "A photo or recording in the backup is damaged.") })?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
                io::Write::write_all(&mut out, &buf[..n])?;
                size += n as u64;
            }
            out.sync_all()?;
            Ok((hex(&hasher.finalize()), size))
        })();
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
        Ok((hash, size))
    }

    /// Reads a Mep export into the scratch database `req.into` (see the file comment).
    pub fn read_mep_export(&mut self, req: MepReadRequest) -> Result<Value> {
        let mut f = File::open(&req.path).map_err(|e| if e.kind() == io::ErrorKind::NotFound { problem("not-found", "The file isn't there.") } else { e.into() })?;
        let len = f.metadata()?.len();
        let (entries, _) = read_index(&mut f, len).map_err(|e| if e.code == "io" { e } else { not_mep() })?;
        let by_name: HashMap<&str, &Entry> = entries.iter().map(|e| (e.name.as_str(), e)).collect();
        let data = *by_name.get(DATA).ok_or_else(|| problem("not-a-mep-backup", "This isn't a Mep backup: it has no data.json."))?;
        self.check_room(data.size, entries.iter().filter(|e| e.name != DATA).map(|e| e.size).sum())?;

        let db = self.db(&req.into)?;
        for t in [ROWS, MEDIA, "blobs"] {
            Self::table(db, t)?;
            let n: i64 = db.conn.query_row(&format!("select count(*) from \"t_{t}\""), [], |r| r.get(0))?;
            if n > 0 {
                return Err(problem("not-empty", "The scratch database must be empty."));
            }
        }

        // 1. data.json, streamed row by row into the scratch database.
        let start = data_start(&mut f, data, len)?;
        let mut fields = BTreeMap::new();
        let (tables, tables_object, data_bytes, keyless) = {
            let conn = &db.conn;
            let mut sink = Sink { conn, group_by: &req.group_by, key_fields: &req.key_fields, keyless: HashSet::new(), pending: 0, tables: vec![], tables_object: false, error: None };
            sink.begin()?;
            let reader = Counting { inner: BufReader::with_capacity(256 * 1024, entry_reader(&mut f, data, start).map_err(|_| damaged_data())?), read: 0 };
            let mut de = serde_json::Deserializer::from_reader(reader);
            let parsed = Top { sink: &mut sink, fields: &mut fields }.deserialize(&mut de).and_then(|_| de.end());
            if let Err(e) = parsed {
                let _ = conn.execute_batch("rollback");
                if let Some(error) = sink.error.take() {
                    return Err(error);
                }
                drop(de);
                // Well-formed JSON that isn't an object isn't a Mep export (the
                // reference reader's answer); JSON that doesn't parse is damaged.
                // Only the top level can be the wrong type (tables and rows take any
                // value), so a type error is checked by reading the rest, streamed.
                if e.classify() == serde_json::error::Category::Data {
                    let start = data_start(&mut f, data, len)?;
                    let reader = BufReader::new(entry_reader(&mut f, data, start).map_err(|_| damaged_data())?);
                    let mut whole = serde_json::Deserializer::from_reader(reader);
                    if IgnoredAny::deserialize(&mut whole).and_then(|_| whole.end()).is_ok() {
                        return Err(problem("not-a-mep-backup", "This isn't a Mep backup."));
                    }
                }
                return Err(if e.is_io() { problem("damaged", "The backup's data.json is damaged and can't be read.") } else { damaged_data() });
            }
            conn.execute_batch("commit")?;
            (sink.tables, sink.tables_object, data.size, sink.keyless)
        };
        kill_point("mep:rows-written");

        // 2. The format, checked as the reference reader checks it.
        if fields.get("format").and_then(Value::as_str) != Some("mep-export") {
            return Err(problem("not-a-mep-backup", "This isn't a Mep backup."));
        }
        if fields.get("formatVersion").and_then(Value::as_f64) != Some(1.0) {
            return Err(problem("unsupported-format", "This Mep backup uses a format Gus doesn't read."));
        }
        let schema = fields.get("schemaVersion").and_then(Value::as_f64);
        match schema {
            Some(v) if v >= 1.0 && v <= req.max_schema as f64 && v.fract() == 0.0 => {}
            _ => {
                let shown = fields.get("schemaVersion").map(|v| match v {
                    Value::Number(n) => js_number(n),
                    Value::String(s) => s.clone(),
                    other => other.to_string(),
                });
                return Err(problem("newer-schema", format!("This Mep backup is from schema {}; Gus reads schemas 1 to {}.", shown.unwrap_or_else(|| "undefined".into()), req.max_schema)));
            }
        }
        if !tables_object {
            return Err(problem("damaged", "The backup has no data in it."));
        }

        // 3. Media: each row's file streamed from the zip into the content store.
        let db = self.db(&req.into)?;
        let mut hashes: Vec<String> = Vec::new();
        let mut media_bytes = 0u64;
        let media_rows: Vec<(String, Value)> = {
            // Only the media table's rows: id and file name, read in order.
            let mut stmt = db.conn.prepare(&format!("select json_extract(json, '$.row') from \"t_{ROWS}\" where json_extract(json, '$.t') = ?1 and json_extract(json, '$.s') >= 0 order by k"))?;
            let rows = stmt.query_map([&req.media_table], |r| r.get::<_, String>(0))?;
            let mut out = Vec::new();
            for r in rows {
                let row: Value = serde_json::from_str(&r?).map_err(|_| damaged_data())?;
                let id = row.get("id").and_then(Value::as_str).unwrap_or("").to_string();
                let file = row.get(&req.media_file_field).and_then(Value::as_str).map(|s| Value::String(s.into())).unwrap_or(Value::Null);
                out.push((id, file));
            }
            out
        };
        let mut media_out: Vec<String> = Vec::new();
        for (id, file) in &media_rows {
            let name = file.as_str().unwrap_or("");
            let entry = by_name.get(name).copied().ok_or_else(|| problem("missing-media", format!("The backup is missing a photo or voice note ({name}).")))?;
            let start = data_start(&mut f, entry, len)?;
            let reader = entry_reader(&mut f, entry, start).map_err(|_| problem("damaged", "A photo or recording in the backup is damaged."))?;
            let (hash, size) = self.put_blob_stream(reader)?;
            // Referenced at once by the scratch database, so cleanup never takes it meanwhile.
            self.db(&req.into)?.conn.execute("insert into \"t_blobs\"(k, rev, json) values(?1, 1, ?2) on conflict(k) do nothing", rusqlite::params![hash, json!({ "hash": hash, "size": size }).to_string()])?;
            if size != entry.size {
                return Err(problem("damaged", "A photo or recording in the backup is damaged."));
            }
            media_bytes += size;
            hashes.push(hash.clone());
            media_out.push(json!({ "id": id, "file": name, "hash": hash, "size": size }).to_string());
        }
        {
            let db = self.db(&req.into)?;
            db.conn.execute_batch("begin immediate")?;
            for (i, text) in media_out.iter().enumerate() {
                let key = format!("{i:010}");
                let mut v: Value = serde_json::from_str(text).map_err(|_| damaged_data())?;
                v["k"] = Value::String(key.clone());
                db.conn.execute(&format!("insert into \"t_{MEDIA}\"(k, rev, json) values(?1, 1, ?2)"), rusqlite::params![key, v.to_string()])?;
            }
            for t in [ROWS, MEDIA] {
                db.conn.execute("insert into _revs(tbl, rev) values(?1, 1) on conflict(tbl) do update set rev = rev + 1", [t])?;
            }
            db.conn.execute_batch("commit")?;
        }
        kill_point("mep:media-copied");

        // 4. The logical identity: canonical data.tables, then the sorted media hashes.
        let logical = self.mep_logical_hash(&req.into, &tables, &mut hashes)?;

        Ok(json!({
            "format": fields.get("format"),
            "formatVersion": fields.get("formatVersion"),
            "schemaVersion": fields.get("schemaVersion"),
            "exportedAt": fields.get("exportedAt").cloned().unwrap_or(Value::Null),
            "logicalHash": logical,
            "tables": tables.iter().map(|(t, n)| if keyless.contains(t) { json!({ "name": t, "count": n, "keyless": true }) } else { json!({ "name": t, "count": n }) }).collect::<Vec<_>>(),
            "media": media_rows.len(),
            "mediaBytes": media_bytes,
            "dataBytes": data_bytes,
        }))
    }

    /// Up to `limit` rows of one table of a scratch database, after row `after`
    /// (its place in the file), each cut down to the named fields: a field the
    /// row lacks is left out (so "absent" and "null" stay apart), and `len:<f>`
    /// gives the length of the list in `f`, or null if it isn't one. Mechanical
    /// only: TypeScript asks for this only for tables no frozen row fix changes
    /// for this export, and applies its own rules to what comes back (F2 W4 review B2).
    pub fn mep_project(&self, scratch: &str, table: &str, fields: &[String], after: Option<i64>, limit: u32) -> Result<Vec<Value>> {
        let db = self.db(scratch)?;
        Self::table(db, ROWS)?;
        let from = match after {
            Some(s) => format!("{table}/{s:010}"),
            None => format!("{table}/"),
        };
        let to = format!("{table}0");
        let mut stmt = db.conn.prepare_cached(&format!("select json from \"t_{ROWS}\" where k > ?1 and k < ?2 order by k limit ?3"))?;
        let rows = stmt.query_map(rusqlite::params![from, to, limit], |r| r.get::<_, String>(0))?;
        let mut out = Vec::new();
        for text in rows {
            let entry: Value = serde_json::from_str(&text?).map_err(|_| damaged_data())?;
            let seq = entry.get("s").and_then(Value::as_i64).unwrap_or(-1);
            if seq < 0 {
                continue; // a table that isn't a list has no rows to project
            }
            let row = entry.get("row").and_then(Value::as_object);
            let mut picked = serde_json::Map::new();
            for f in fields {
                if let Some(list) = f.strip_prefix("len:") {
                    let n = row.and_then(|o| o.get(list)).and_then(Value::as_array).map(|a| json!(a.len())).unwrap_or(Value::Null);
                    picked.insert(f.clone(), n);
                } else if let Some(v) = row.and_then(|o| o.get(f)) {
                    picked.insert(f.clone(), v.clone());
                }
            }
            out.push(json!({ "s": seq, "v": picked }));
        }
        Ok(out)
    }

    fn mep_logical_hash(&self, into: &str, tables: &[(String, i64)], media: &mut [String]) -> Result<String> {
        let db = self.db(into)?;
        let mut hasher = Sha256::new();
        let mut names: Vec<&(String, i64)> = tables.iter().collect();
        names.sort_by(|a, b| utf16_cmp(&a.0, &b.0));
        let mut piece = String::with_capacity(4096);
        hasher.update(b"{");
        let mut whole = db.conn.prepare(&format!("select json from \"t_{ROWS}\" where k >= ?1 and k < ?2 order by k"))?;
        for (i, (name, count)) in names.iter().enumerate() {
            piece.clear();
            if i > 0 {
                piece.push(',');
            }
            js_string(name, &mut piece);
            piece.push(':');
            if *count >= 0 {
                piece.push('[');
            }
            hasher.update(piece.as_bytes());
            // Whole entries, re-read: the row as parsed, canonicalised here.
            let entries = whole.query_map(rusqlite::params![format!("{name}/"), format!("{name}0")], |r| r.get::<_, String>(0))?;
            let mut n = 0;
            for e in entries {
                let entry: Value = serde_json::from_str(&e?).map_err(|_| damaged_data())?;
                piece.clear();
                if n > 0 {
                    piece.push(',');
                }
                canonical(&entry["row"], &mut piece);
                hasher.update(piece.as_bytes());
                n += 1;
            }
            if *count >= 0 {
                hasher.update(b"]");
            }
        }
        hasher.update(b"}\n");
        media.sort();
        hasher.update(media.join("\n").as_bytes());
        Ok(hex(&hasher.finalize()))
    }

    /// Refuses before anything is written when the disk can't hold the import (F2 W2.6):
    /// the scratch rows and their index, the staging notebook (records, legacy, the import
    /// map and indexes), the media copied into the content store (all of them, before
    /// sharing), and a margin for temporary files. Measured on the structured-data fixture
    /// (55 MB of `data.json`): scratch 100 MB, staging about 550 MB, so about 12 times
    /// `data.json`; 14 allows for growth. The notebook as it is becomes the recovery copy
    /// by being renamed, so it needs no second copy; it stays where it is.
    fn check_room(&self, data_bytes: u64, media_bytes: u64) -> Result<()> {
        const MARGIN: u64 = 64 << 20;
        const PER_DATA_BYTE: u64 = 14;
        let needed = data_bytes.saturating_mul(PER_DATA_BYTE).saturating_add(media_bytes).saturating_add(MARGIN);
        let Some(free) = test_disk_free().or_else(|| self.disk_free()) else { return Ok(()) };
        if free >= needed {
            return Ok(());
        }
        let mb = |b: u64| b.div_ceil(1_000_000);
        Err(problem(
            "no-room",
            format!("There isn't enough space on this disk to import this backup: it needs about {} MB free, and {} MB is. Nothing was changed.", mb(needed), mb(free)),
        ))
    }

    /// Bytes free on the disk holding the notebook folder (F2 W2.6), or None where unknown.
    pub fn disk_free(&self) -> Option<u64> {
        disk_free(&self.dir)
    }
}

/// Test builds only: GUS_TEST_DISK_FREE pretends the disk has that many bytes free.
#[cfg(feature = "test-hooks")]
fn test_disk_free() -> Option<u64> {
    std::env::var("GUS_TEST_DISK_FREE").ok().and_then(|v| v.parse().ok())
}
#[cfg(not(feature = "test-hooks"))]
fn test_disk_free() -> Option<u64> {
    None
}

#[cfg(windows)]
fn disk_free(path: &std::path::Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    extern "system" {
        fn GetDiskFreeSpaceExW(dir: *const u16, free_to_caller: *mut u64, total: *mut u64, total_free: *mut u64) -> i32;
    }
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let mut free = 0u64;
    let ok = unsafe { GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
    (ok != 0).then_some(free)
}

#[cfg(unix)]
fn disk_free(path: &std::path::Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    let ok = unsafe { libc::statvfs(c.as_ptr(), &mut s) };
    (ok == 0).then_some(s.f_bavail as u64 * s.f_frsize as u64)
}

#[cfg(not(any(windows, unix)))]
fn disk_free(_: &std::path::Path) -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_are_written_as_javascript_writes_them() {
        let cases: [(f64, &str); 14] = [
            (0.0, "0"),
            (-0.0, "0"),
            (1.0, "1"),
            (0.1, "0.1"),
            (1.5, "1.5"),
            (-2.25, "-2.25"),
            (123456789.125, "123456789.125"),
            (1e21, "1e+21"),
            (1.5e25, "1.5e+25"),
            (1e20, "100000000000000000000"),
            (0.000001, "0.000001"),
            (0.0000001, "1e-7"),
            (1.2345e-9, "1.2345e-9"),
            (0.30000000000000004, "0.30000000000000004"),
        ];
        for (x, want) in cases {
            assert_eq!(js_f64(x), want, "{x}");
        }
    }

    #[test]
    fn canonical_json_sorts_keys_and_escapes_as_json_stringify() {
        let v: Value = serde_json::from_str(r#"{"b":[1,2.5,"x\u0001\n\"é"],"a":{"z":null,"y":true},"A":-0.0}"#).unwrap();
        let mut out = String::new();
        canonical(&v, &mut out);
        assert_eq!(out, r#"{"A":0,"a":{"y":true,"z":null},"b":[1,2.5,"x\u0001\n\"é"]}"#);
    }
}
