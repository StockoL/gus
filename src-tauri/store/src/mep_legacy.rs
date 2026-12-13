//! Building the mechanical part of a Mep import in the core (F2-6, Option A;
//! F2 W4 review): the legacy records of tables kept whole, and import-map
//! records, written straight into staging, so their rows never travel to the
//! page and back.
//!
//! The core still holds **no migration rules**. TypeScript decides everything
//! and sends it as data (`TablePlan`): which tables are kept whole (only those
//! whose rows the frozen Mep code leaves unchanged), each table's reason and
//! planned step, how its restriction is read from the row, which fields refer
//! to which tables, and what each referenced table became in Gus. The core
//! applies that plan row by row, the way `map.ts` does for the tables it keeps
//! itself, and reports back what TypeScript needs to account for every row and
//! field and to check every restriction (`Part`). A test compares the two
//! paths record by record on every historical fixture.
//!
//! Records are stamped as `records.ts → stampNew` stamps them: the staging
//! notebook's epoch, a new dot from its device per record (the device's
//! counter moves on in the same commit), `createdAt`/`updatedAt` now. Each
//! batch is one commit, with the device row's revision as its precondition.
//! Work comes in bounded pieces (`limit` rows a call), so no call holds a
//! table and none runs for long. A kept-whole piece is written row by row into
//! its one transaction (`Store::begin_streamed`), so not even the piece is held
//! (F2 W4 review 2): still one synced commit a piece, all or nothing.

use crate::{Commit, Result, Store, StoreError, WriteOp};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

// ─── Deterministic ids: UUIDv5 as uuidv5.ts makes them ────────────────────

fn sha1(bytes: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476, 0xc3d2_e1f0];
    let mut padded = bytes.to_vec();
    padded.push(0x80);
    while padded.len() % 64 != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&((bytes.len() as u64) * 8).to_be_bytes());
    let mut w = [0u32; 80];
    for chunk in padded.chunks(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[i * 4], chunk[i * 4 + 1], chunk[i * 4 + 2], chunk[i * 4 + 3]]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | (!b & d), 0x5a82_7999),
                20..=39 => (b ^ c ^ d, 0x6ed9_eba1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8f1b_bcdc),
                _ => (b ^ c ^ d, 0xca62_c1d6),
            };
            let temp = a.rotate_left(5).wrapping_add(f).wrapping_add(e).wrapping_add(k).wrapping_add(*wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        for (x, y) in h.iter_mut().zip([a, b, c, d, e]) {
            *x = x.wrapping_add(y);
        }
    }
    let mut out = [0u8; 20];
    for (i, x) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&x.to_be_bytes());
    }
    out
}

/// UUIDv5 (RFC 9562) of `name` in `namespace`.
pub fn uuidv5(name: &str, namespace: &str) -> Result<String> {
    let ns = namespace.replace('-', "");
    if ns.len() != 32 || !ns.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(StoreError::new("bad-request", "the namespace isn't a UUID"));
    }
    let mut input: Vec<u8> = (0..16).map(|i| u8::from_str_radix(&ns[i * 2..i * 2 + 2], 16).unwrap()).collect();
    input.extend_from_slice(name.as_bytes());
    let mut hash = sha1(&input);
    hash[6] = (hash[6] & 0x0f) | 0x50;
    hash[8] = (hash[8] & 0x3f) | 0x80;
    let h = crate::hex(&hash[..16]);
    Ok(format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32]))
}

// ─── The plan TypeScript sends ────────────────────────────────────────────

/// The planned step: `field`'s text value looked up in `values`, else `otherwise` (null: permanent).
#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PlannedRule {
    #[serde(default)]
    pub field: Option<String>,
    #[serde(default)]
    pub values: HashMap<String, String>,
    #[serde(default)]
    pub otherwise: Option<String>,
}

/// The restriction: from `field` when the row has it (true, false, anything else), else `when_absent`.
#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MarkRule {
    pub field: String,
    pub when_true: String,
    pub when_false: String,
    pub otherwise: String,
    pub when_absent: String,
}

/// A field holding the id (or a list of ids) of a row of `target`.
#[derive(Deserialize, Debug, Clone)]
pub struct LinkRule {
    pub field: String,
    pub target: String,
}

/// A field holding a list of `{ <kind_field>, <id_field> }`, the kind naming the target table.
#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ListLinkRule {
    pub field: String,
    pub kind_field: String,
    pub id_field: String,
    pub kinds: HashMap<String, String>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TablePlan {
    pub table: String,
    pub reason: String,
    pub planned_for: PlannedRule,
    pub mark: MarkRule,
    #[serde(default)]
    pub links: Vec<LinkRule>,
    #[serde(default)]
    pub list_links: Option<ListLinkRule>,
    /// A field listing media ids: each with the row's mark and its record's restriction, for the media check.
    #[serde(default)]
    pub media_field: Option<String>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct KeepWholeRequest {
    pub scratch: String,
    pub staging: String,
    pub run_id: String,
    /// The namespace of imported ids (uuidv5.ts).
    pub namespace: String,
    /// Mep table → the Gus kind its rows became, keeping their ids.
    pub mapped_kind: HashMap<String, String>,
    /// Mep's built-in "No kitchen" id.
    pub no_kitchen: String,
    pub table: TablePlan,
    /// The scratch key to carry on after (null: the table's start).
    #[serde(default)]
    pub after: Option<String>,
    pub limit: u32,
}

/// One import-map entry: `[mepTable, mepId, gusKind, gusId, element]`.
pub type MapEntry = (String, String, String, String, Option<Value>);

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ImportMapRequest {
    pub staging: String,
    pub run_id: String,
    pub namespace: String,
    pub rows: Vec<MapEntry>,
}

// ─── What comes back ──────────────────────────────────────────────────────

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct MarkCount {
    /// The row's own mark, as Mep held it.
    pub mep: Value,
    /// The restriction written on its legacy record.
    pub gus: String,
    pub rows: u64,
    /// The first few rows' ids, to name them if the check finds a problem.
    pub ids: Vec<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MediaMark {
    pub media_id: String,
    pub mep: Value,
    pub gus: String,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Part {
    /// Rows kept in this piece.
    pub rows: u64,
    /// Rows by planned step; permanent ones under `permanent`.
    pub planned: BTreeMap<String, u64>,
    pub permanent: u64,
    /// Rows holding each field (present, whatever its value).
    pub fields: BTreeMap<String, u64>,
    /// Rows with a mark of their own, by (mark, restriction written).
    pub marks: Vec<MarkCount>,
    pub media: Vec<MediaMark>,
    /// Where to carry on, or null when the table is done.
    pub next: Option<String>,
}

// ─── Stamping as records.ts → stampNew does ───────────────────────────────

struct Stamper {
    device_id: String,
    counter: u64,
    device: Value,
    device_rev: i64,
    epoch: String,
    at: String,
}

impl Stamper {
    fn read(store: &Store, staging: &str) -> Result<Stamper> {
        let device = store.get(staging, "meta", "device")?.ok_or_else(|| StoreError::new("bad-request", "staging has no device identity"))?;
        let notebook = store.get(staging, "meta", "notebook")?.ok_or_else(|| StoreError::new("bad-request", "staging has no notebook identity"))?;
        let value = device.json.get("value").cloned().unwrap_or(Value::Null);
        let device_id = value.get("deviceId").and_then(Value::as_str).ok_or_else(|| StoreError::new("bad-request", "staging's device has no id"))?.to_string();
        let counter = value.get("counter").and_then(Value::as_u64).ok_or_else(|| StoreError::new("bad-request", "staging's device has no counter"))?;
        let epoch = notebook.json.get("value").and_then(|v| v.get("epoch")).and_then(Value::as_str).ok_or_else(|| StoreError::new("bad-request", "staging's notebook has no epoch"))?.to_string();
        Ok(Stamper { device_id, counter, device: value, device_rev: device.rev, epoch, at: crate::now_iso_ms() })
    }

    fn stamp(&mut self, mut o: Map<String, Value>) -> Value {
        self.counter += 1;
        let id = o.get("id").cloned().unwrap_or(Value::Null);
        o.insert("aggregateId".into(), id);
        o.insert("createdAt".into(), json!(self.at));
        o.insert("updatedAt".into(), json!(self.at));
        o.insert("deletedAt".into(), Value::Null);
        o.insert("deletedBy".into(), Value::Null);
        o.insert("epoch".into(), json!(self.epoch));
        o.insert("vv".into(), json!({ self.device_id.clone(): self.counter }));
        o.insert("dot".into(), json!({ "deviceId": self.device_id, "counter": self.counter }));
        Value::Object(o)
    }

    /// Writes the batch and the device's counter in one commit, if the device row is as it was read.
    fn commit(&mut self, store: &mut Store, staging: &str, mut writes: Vec<WriteOp>) -> Result<()> {
        if writes.is_empty() {
            return Ok(());
        }
        let mut device = self.device.clone();
        device["counter"] = json!(self.counter);
        writes.push(WriteOp::Put { table: "meta".into(), json: json!({ "key": "device", "value": device }) });
        let commit = Commit { expect_rows: vec![("meta".into(), "device".into(), self.device_rev)], writes, ..Default::default() };
        match store.commit(staging, commit)? {
            crate::CommitResult::Ok { seq, .. } => {
                self.device_rev = seq;
                Ok(())
            }
            _ => Err(StoreError::new("stale", "staging's device identity changed while the import was writing")),
        }
    }
}

fn map_row(stamper: &mut Stamper, namespace: &str, run_id: &str, e: &MapEntry) -> Result<Value> {
    let (mep_table, mep_id, gus_kind, gus_id, element) = e;
    let key = match element.as_ref().and_then(|el| el.get("revisionId")).and_then(Value::as_str) {
        Some(revision) => format!("{mep_id}@{revision}"),
        None => mep_id.clone(),
    };
    let mut o = Map::new();
    o.insert("id".into(), json!(uuidv5(&format!("map:{mep_table}:{key}"), namespace)?));
    o.insert("mepTable".into(), json!(mep_table));
    o.insert("mepId".into(), json!(mep_id));
    o.insert("gusKind".into(), json!(gus_kind));
    o.insert("gusId".into(), json!(gus_id));
    o.insert("element".into(), element.clone().unwrap_or(Value::Null));
    o.insert("importRunId".into(), json!(run_id));
    Ok(stamper.stamp(o))
}

impl Store {
    /// The ids of a Mep table in a scratch database (cached until it's dropped).
    fn mep_ids_of(&mut self, scratch: &str, table: &str) -> Result<&HashSet<String>> {
        let cache_key = (scratch.to_string(), table.to_string());
        if !self.mep_ids.contains_key(&cache_key) {
            let prefix = format!("{table}/");
            let mut ids = HashSet::new();
            let mut after = prefix.clone();
            'pages: loop {
                let page = self.page(scratch, "mepRows", Some(&after), 2000)?;
                if page.rows.is_empty() {
                    break;
                }
                for r in &page.rows {
                    if !r.key.starts_with(&prefix) {
                        break 'pages;
                    }
                    if let Some(id) = r.json.get("row").and_then(|row| row.get("id")).and_then(Value::as_str) {
                        ids.insert(id.to_string());
                    }
                    after = r.key.clone();
                }
            }
            self.mep_ids.insert(cache_key.clone(), ids);
        }
        Ok(&self.mep_ids[&cache_key])
    }

    /// Keeps up to `limit` rows of one table whole as legacy records, with their import-map entries (F2-6 Option A).
    pub fn mep_keep_whole(&mut self, req: KeepWholeRequest) -> Result<Part> {
        let plan = &req.table;
        let limit = req.limit.clamp(1, 5000);
        let mut part = Part::default();

        // The referenced tables' ids, to resolve each reference as map.ts → resolve does.
        let mut targets: Vec<String> = plan.links.iter().map(|l| l.target.clone()).collect();
        if let Some(list) = &plan.list_links {
            targets.extend(list.kinds.values().cloned());
        }
        for t in &targets {
            self.mep_ids_of(&req.scratch, t)?;
        }
        let known = |t: &str| self.mep_ids.get(&(req.scratch.clone(), t.to_string()));
        let resolve = |field: &str, mep_table: &str, mep_id: &str| -> Result<Value> {
            let (to, resolution) = if mep_table == "kitchens" && mep_id == req.no_kitchen {
                (Value::Null, "no kitchen")
            } else if !known(mep_table).is_some_and(|ids| ids.contains(mep_id)) {
                (Value::Null, "not in the backup")
            } else if let Some(kind) = req.mapped_kind.get(mep_table) {
                (json!({ "kind": kind, "id": mep_id }), "record")
            } else {
                (json!({ "kind": "legacyRecords", "id": uuidv5(&format!("legacy:{mep_table}:no-equivalent:{mep_id}"), &req.namespace)? }), "legacy")
            };
            Ok(json!({ "field": field, "mepTable": mep_table, "mepId": mep_id, "to": to, "resolution": resolution }))
        };

        // F2 W4 review 2, option 2: each row is read from the scratch database,
        // made into its legacy and import-map records and written into the open
        // staging transaction, one at a time; nothing holds the piece. The piece
        // is still one transaction and one synced commit, as before.
        let mut stamper = Stamper::read(self, &req.staging)?;
        let Some(mut out) = self.begin_streamed(&req.staging, &[("meta".into(), "device".into(), stamper.device_rev)])? else {
            return Err(StoreError::new("stale", "staging's device identity changed while the import was writing"));
        };
        let scratch = self.db(&req.scratch)?;
        Self::table(scratch, "mepRows")?;
        let from = req.after.clone().unwrap_or_else(|| format!("{}/", plan.table));
        let mut read = scratch.conn.prepare_cached("select k, json from \"t_mepRows\" where k > ?1 and k < ?2 order by k limit ?3")?;
        let mut cursor = read.query(rusqlite::params![from, format!("{}0", plan.table), limit])?;
        let mut last: Option<String> = None;
        let mut marks: BTreeMap<(String, String), MarkCount> = BTreeMap::new();
        let mut media: BTreeMap<(String, String, String), Value> = BTreeMap::new();
        while let Some(r) = cursor.next()? {
            let key: String = r.get(0)?;
            let text: String = r.get(1)?;
            let mut entry: Value = serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("row {key}: {e}")))?;
            drop(text);
            let row = entry.get_mut("row").map(Value::take).unwrap_or(Value::Null);
            drop(entry);
            last = Some(key);
            let obj = row.as_object().ok_or_else(|| StoreError::new("bad-data", format!("a {} row isn't an object", plan.table)))?;
            let source_id = obj.get("id").and_then(Value::as_str).ok_or_else(|| StoreError::new("bad-data", format!("a {} row has no text id", plan.table)))?.to_string();
            for name in obj.keys() {
                *part.fields.entry(name.clone()).or_default() += 1;
            }
            let planned = match &plan.planned_for.field {
                Some(f) => obj.get(f).and_then(Value::as_str).and_then(|v| plan.planned_for.values.get(v)).cloned().or_else(|| plan.planned_for.otherwise.clone()),
                None => plan.planned_for.otherwise.clone(),
            };
            match &planned {
                Some(p) => *part.planned.entry(p.clone()).or_default() += 1,
                None => part.permanent += 1,
            }
            let restriction = match obj.get(&plan.mark.field) {
                Some(Value::Bool(true)) => plan.mark.when_true.clone(),
                Some(Value::Bool(false)) => plan.mark.when_false.clone(),
                Some(_) => plan.mark.otherwise.clone(),
                None => plan.mark.when_absent.clone(),
            };
            if let Some(own) = obj.get(&plan.mark.field) {
                let entry = marks.entry((own.to_string(), restriction.clone())).or_insert_with(|| MarkCount { mep: own.clone(), gus: restriction.clone(), ..Default::default() });
                entry.rows += 1;
                if entry.ids.len() < 20 {
                    entry.ids.push(source_id.clone());
                }
            }
            let mut links = vec![];
            for l in &plan.links {
                let ids: Vec<&Value> = match obj.get(&l.field) {
                    Some(Value::Array(a)) => a.iter().collect(),
                    Some(v) => vec![v],
                    None => vec![],
                };
                for id in ids.into_iter().filter_map(Value::as_str).filter(|s| !s.is_empty()) {
                    links.push(resolve(&l.field, &l.target, id)?);
                }
            }
            if let Some(list) = &plan.list_links {
                if let Some(Value::Array(items)) = obj.get(&list.field) {
                    for item in items {
                        let target = item.get(&list.kind_field).map(|k| match k {
                            Value::String(s) => s.clone(),
                            other => other.to_string(),
                        });
                        let target = target.and_then(|k| list.kinds.get(&k));
                        if let (Some(target), Some(id)) = (target, item.get(&list.id_field).and_then(Value::as_str)) {
                            links.push(resolve(&list.field, target, id)?);
                        }
                    }
                }
            }
            if let Some(field) = &plan.media_field {
                if let Some(Value::Array(ids)) = obj.get(field) {
                    let own = obj.get(&plan.mark.field).cloned().unwrap_or(Value::Null);
                    for id in ids.iter().filter_map(Value::as_str) {
                        media.insert((id.to_string(), own.to_string(), restriction.clone()), own.clone());
                    }
                }
            }

            let legacy_id = uuidv5(&format!("legacy:{}:{}:{source_id}", plan.table, plan.reason), &req.namespace)?;
            let mut o = Map::new();
            o.insert("id".into(), json!(legacy_id));
            o.insert("sourceTable".into(), json!(plan.table));
            o.insert("sourceId".into(), json!(source_id));
            o.insert("reason".into(), json!(plan.reason));
            o.insert("temporary".into(), json!(planned.is_some()));
            o.insert("plannedFor".into(), json!(planned));
            o.insert("links".into(), Value::Array(links));
            o.insert("related".into(), Value::Null);
            o.insert("restriction".into(), json!(restriction));
            o.insert("state".into(), json!("unreviewed"));
            o.insert("resolution".into(), json!(""));
            o.insert("importRunId".into(), json!(req.run_id));
            o.insert("data".into(), row); // the row exactly as in the file, moved, not copied
            out.put("legacyRecords", &stamper.stamp(o))?;
            let entry: MapEntry = (plan.table.clone(), source_id, "legacyRecords".into(), legacy_id, None);
            out.put("importMap", &map_row(&mut stamper, &req.namespace, &req.run_id, &entry)?)?;
            part.rows += 1;
            crate::kill_point("keep-whole:row");
        }
        drop(cursor);
        drop(read);
        if part.rows > 0 {
            // The device's counter moves on in the same transaction, as Stamper::commit does.
            let mut device = stamper.device.clone();
            device["counter"] = json!(stamper.counter);
            out.put("meta", &json!({ "key": "device", "value": device }))?;
            stamper.device_rev = out.finish()?;
        }
        part.next = if part.rows == u64::from(limit) { last } else { None };
        part.marks = marks.into_values().collect();
        part.media = media.into_iter().map(|((media_id, _, gus), mep)| MediaMark { media_id, mep, gus }).collect();
        Ok(part)
    }

    /// Writes import-map records from compact entries: the id made as uuidv5.ts makes it, stamped (F2-6 Option A).
    pub fn mep_import_map(&mut self, req: ImportMapRequest) -> Result<u64> {
        let mut stamper = Stamper::read(self, &req.staging)?;
        let mut writes = Vec::with_capacity(req.rows.len());
        for e in &req.rows {
            writes.push(WriteOp::Put { table: "importMap".into(), json: map_row(&mut stamper, &req.namespace, &req.run_id, e)? });
        }
        stamper.commit(self, &req.staging, writes)?;
        Ok(req.rows.len() as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uuidv5_matches_the_typescript_ids() {
        // RFC 9562's example: www.example.com in the DNS namespace.
        assert_eq!(uuidv5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8").unwrap(), "2ed6657d-e927-568b-95e1-2665a8aea6a2");
        // sha1 across block boundaries.
        assert_eq!(crate::hex(&sha1(b"")), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
        assert_eq!(crate::hex(&sha1(&[b'a'; 1000])), "291e9a6c66994949b57ba5e650361e98fc36b1ba");
    }
}
