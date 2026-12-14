// The storage core's own guarantees (F1-17, F1-18, F1-20, F1-21).
use gus_store::*;
use serde_json::{json, Value};
use std::time::Duration;

fn decl(version: u32) -> Decl {
    serde_json::from_value(json!({
        "version": version,
        "tables": [
            { "name": "meta", "key": "key" },
            { "name": "settings", "key": "id", "indexes": ["aggregateId"], "record": true },
            { "name": "choices", "key": "id", "indexes": ["[contextId+preparationId]", "kind"] },
            { "name": "blobs", "key": "hash" }
        ]
    }))
    .unwrap()
}

fn temp() -> std::path::PathBuf {
    let d = std::env::temp_dir().join(format!("gus-store-test-{}-{}", std::process::id(), rand()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn rand() -> u64 {
    use std::hash::{BuildHasher, Hasher};
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u64(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos() as u64);
    h.finish()
}

fn record(id: &str, value: Value) -> Value {
    json!({ "id": id, "key": id, "value": value, "aggregateId": id, "createdAt": "2026-12-11T00:00:00Z", "updatedAt": "2026-12-11T00:00:00Z",
            "deletedAt": null, "deletedBy": null, "epoch": "e", "vv": { "d": 1 }, "dot": { "deviceId": "d", "counter": 1 } })
}

fn put(table: &str, json: Value) -> WriteOp {
    WriteOp::Put { table: table.into(), json }
}

fn commit(writes: Vec<WriteOp>) -> Commit {
    Commit { writes, ..Default::default() }
}

#[test]
fn a_row_read_and_changed_since_is_stale_and_nothing_is_written() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    s.commit("gus-t", commit(vec![put("settings", record("a", json!(1)))])).unwrap();
    let seen = s.get("gus-t", "settings", "a").unwrap().unwrap();
    // Another writer changes it.
    s.commit("gus-t", commit(vec![put("settings", record("a", json!(2)))])).unwrap();
    let late = Commit { expect_rows: vec![("settings".into(), "a".into(), seen.rev)], writes: vec![put("settings", record("a", json!(3))), put("meta", json!({"key": "x"}))], ..Default::default() };
    assert_eq!(s.commit("gus-t", late).unwrap(), CommitResult::Stale { table: "settings".into(), key: Some("a".into()) });
    assert_eq!(s.get("gus-t", "settings", "a").unwrap().unwrap().json["value"], json!(2));
    assert!(s.get("gus-t", "meta", "x").unwrap().is_none(), "nothing from a stale batch is written");
}

#[test]
fn an_absent_row_must_still_be_absent() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    let assume_absent = || Commit { expect_rows: vec![("settings".into(), "a".into(), 0)], writes: vec![put("settings", record("a", json!(1)))], ..Default::default() };
    assert!(matches!(s.commit("gus-t", assume_absent()).unwrap(), CommitResult::Ok { .. }));
    assert!(matches!(s.commit("gus-t", assume_absent()).unwrap(), CommitResult::Stale { .. }));
}

#[test]
fn membership_read_by_a_query_is_invalidated_by_any_change_to_the_table() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    s.commit("gus-t", commit(vec![put("choices", json!({"id": "1", "contextId": "k", "preparationId": "p", "kind": "x"}))])).unwrap();
    let q = Query::Eq { index: "[contextId+preparationId]".into(), values: vec![json!(["k", "p"])] };
    let found = s.query("gus-t", "choices", &q).unwrap();
    assert_eq!(found.rows.len(), 1);
    // A second choice for the same context appears: "there is exactly one" no longer holds.
    s.commit("gus-t", commit(vec![put("choices", json!({"id": "2", "contextId": "k", "preparationId": "p", "kind": "x"}))])).unwrap();
    let decided = Commit { expect_tables: vec![("choices".into(), found.rev)], writes: vec![put("meta", json!({"key": "resolved"}))], ..Default::default() };
    assert_eq!(s.commit("gus-t", decided).unwrap(), CommitResult::Stale { table: "choices".into(), key: None });
}

#[test]
fn queries_by_index_compound_index_and_prefix() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    s.commit("gus-t", commit(vec![
        put("choices", json!({"id": "1", "contextId": "k", "preparationId": "p", "kind": "apple"})),
        put("choices", json!({"id": "2", "contextId": "k", "preparationId": "q", "kind": "apricot"})),
        put("choices", json!({"id": "3", "contextId": "m", "preparationId": "p", "kind": "pear"})),
    ])).unwrap();
    let keys = |r: Rows| r.rows.into_iter().map(|x| x.key).collect::<Vec<_>>();
    assert_eq!(keys(s.query("gus-t", "choices", &Query::Eq { index: "kind".into(), values: vec![json!("pear"), json!("apple")] }).unwrap()), ["1", "3"]);
    assert_eq!(keys(s.query("gus-t", "choices", &Query::Eq { index: "[contextId+preparationId]".into(), values: vec![json!(["k", "q"])] }).unwrap()), ["2"]);
    assert_eq!(keys(s.query("gus-t", "choices", &Query::Prefix { index: "kind".into(), prefix: "ap".into() }).unwrap()), ["1", "2"]);
    assert!(s.query("gus-t", "choices", &Query::Eq { index: "preparationId".into(), values: vec![json!("p")] }).is_err(), "only declared indexes");
}

#[test]
fn structure_is_enforced() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    let mut no_dot = record("a", json!(1));
    no_dot["dot"] = Value::Null;
    let mut half_deleted = record("b", json!(1));
    half_deleted["deletedAt"] = json!("2026-12-11T00:00:00Z");
    for (row, code) in [(no_dot, "bad-record"), (half_deleted, "bad-record"), (json!({"value": 1}), "bad-row"), (json!({"id": 7}), "bad-row")] {
        assert_eq!(s.commit("gus-t", commit(vec![put("settings", row)])).unwrap_err().code, code);
    }
    assert_eq!(s.commit("gus-t", commit(vec![put("nowhere", json!({"id": "a"}))])).unwrap_err().code, "no-table");
    assert_eq!(s.open("mep", decl(1)).unwrap_err().code, "bad-name");
    assert_eq!(s.drop_db(NOTEBOOK).unwrap_err().code, "protected");
}

#[test]
fn a_newer_notebook_is_refused_before_anything_is_read() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus-t", decl(6)).unwrap();
    s.commit("gus-t", commit(vec![put("meta", json!({"key": "x"}))])).unwrap();
    s.close("gus-t");
    let mut older = Store::new(&dir).unwrap();
    assert_eq!(older.open("gus-t", decl(5)).unwrap_err().code, "newer");
}

#[test]
fn an_upgrade_needs_a_checked_copy_and_is_one_transaction() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus-t", decl(4)).unwrap();
    s.commit("gus-t", commit(vec![put("settings", record("a", json!("old")))])).unwrap();
    s.close("gus-t");

    let info = s.open("gus-t", decl(5)).unwrap();
    assert!(info.upgrade_pending);
    assert_eq!(info.found, 4);
    // Nothing else may be written until it's upgraded.
    assert_eq!(s.commit("gus-t", commit(vec![put("meta", json!({"key": "x"}))])).unwrap_err().code, "upgrade-pending");
    let copy = s.prepare_upgrade("gus-t").unwrap();
    assert!(copy.exists());
    let up = Commit { writes: vec![put("settings", record("a", json!("new")))], set_version: Some(5), ..Default::default() };
    s.commit("gus-t", up).unwrap();
    assert_eq!(s.version("gus-t").unwrap(), 5);
    // The copy is the notebook as it was.
    let mut old = Store::new(&dir).unwrap();
    std::fs::copy(&copy, dir.join("gus-copy.sqlite")).unwrap();
    old.open("gus-copy", decl(5)).unwrap();
    assert_eq!(old.get("gus-copy", "settings", "a").unwrap().unwrap().json["value"], json!("old"));
}

#[test]
fn an_upgrade_that_fails_leaves_the_old_notebook() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus-t", decl(4)).unwrap();
    s.commit("gus-t", commit(vec![put("settings", record("a", json!("old")))])).unwrap();
    s.close("gus-t");
    s.open("gus-t", decl(5)).unwrap();
    s.prepare_upgrade("gus-t").unwrap();
    // The upgrade's batch is refused part-way (a malformed row): nothing changes.
    let bad = Commit { writes: vec![put("settings", record("a", json!("new"))), put("settings", json!({"id": "b"}))], set_version: Some(5), ..Default::default() };
    assert!(s.commit("gus-t", bad).is_err());
    assert_eq!(s.version("gus-t").unwrap(), 4);
    assert_eq!(s.get("gus-t", "settings", "a").unwrap().unwrap().json["value"], json!("old"));
}

#[test]
fn files_are_content_addressed_and_only_orphans_are_swept() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    let kept = s.put_blob(b"kept").unwrap();
    let orphan = s.put_blob(b"orphan").unwrap();
    assert!(kept.created);
    assert!(!s.put_blob(b"kept").unwrap().created, "stored once");
    s.commit("gus-t", commit(vec![put("blobs", json!({"hash": kept.hash, "size": 4}))])).unwrap();
    // Within the grace period nothing goes, so a file written just before its transaction is safe.
    assert!(s.sweep(Duration::from_secs(3600)).unwrap().is_empty());
    std::thread::sleep(Duration::from_millis(20));
    assert_eq!(s.sweep(Duration::from_millis(1)).unwrap(), vec![orphan.hash.clone()]);
    assert_eq!(s.get_blob(&kept.hash).unwrap(), b"kept");
    assert!(s.verify_blob(&kept.hash).unwrap());
    assert_eq!(s.get_blob(&orphan.hash).unwrap_err().code, "missing");
}

#[test]
fn a_staging_database_refers_to_files_too() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus-staging-x", decl(1)).unwrap();
    let b = s.put_blob(b"staged").unwrap();
    s.commit("gus-staging-x", commit(vec![put("blobs", json!({"hash": b.hash, "size": 6}))])).unwrap();
    std::thread::sleep(Duration::from_millis(20));
    assert!(s.sweep(Duration::from_millis(1)).unwrap().is_empty());
}

#[test]
fn recovery_copies_keep_their_media_and_stay_usable_after_a_sweep() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    // The notebook before an upgrade refers to a photo; the upgrade drops the row.
    s.open("gus", decl(1)).unwrap();
    let old = s.put_blob(b"before the upgrade").unwrap();
    s.commit("gus", commit(vec![put("blobs", json!({"hash": old.hash, "size": 18}))])).unwrap();
    s.close("gus");
    s.open("gus", decl(2)).unwrap();
    let copy = s.prepare_upgrade("gus").unwrap();
    assert!(copy.file_name().unwrap().to_string_lossy().starts_with("gus.pre-upgrade-v1-"));
    s.commit("gus", Commit { writes: vec![WriteOp::Delete { table: "blobs".into(), key: old.hash.clone() }], set_version: Some(2), ..Default::default() }).unwrap();

    // A restore: the old notebook becomes gus.before-restore-….sqlite, referring to another photo.
    let restored = s.put_blob(b"before the restore").unwrap();
    s.commit("gus", commit(vec![put("blobs", json!({"hash": restored.hash, "size": 18}))])).unwrap();
    s.open("gus-staging-r", decl(2)).unwrap();
    let recovery = s.adopt("gus-staging-r").unwrap();
    assert!(recovery.starts_with("gus.before-restore-"));
    assert!(s.get("gus", "blobs", &restored.hash).unwrap().is_none(), "the restored notebook doesn't refer to it");

    std::thread::sleep(Duration::from_millis(20));
    assert!(s.sweep(Duration::from_millis(1)).unwrap().is_empty(), "media of recovery copies are kept");

    // Both copies still open and their media are all there.
    for (file, hash) in [(copy.file_name().unwrap().to_string_lossy().to_string(), &old.hash), (recovery.clone(), &restored.hash)] {
        let name = format!("gus-check-{}", rand());
        std::fs::copy(dir.join(&file), dir.join(format!("{name}.sqlite"))).unwrap();
        let mut c = Store::new(&dir).unwrap();
        c.open(&name, decl(2)).unwrap();
        assert!(c.get(&name, "blobs", hash).unwrap().is_some(), "{file} still describes its photo");
        assert!(c.verify_blob(hash).unwrap(), "{file}'s photo is still stored");
        c.close(&name);
        c.drop_db(&name).unwrap();
    }
}

#[test]
fn a_database_that_cant_be_read_stops_the_sweep_and_nothing_is_removed() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus", decl(1)).unwrap();
    let orphan = s.put_blob(b"perhaps referred to").unwrap();
    std::fs::write(dir.join("gus.before-restore-1.sqlite"), b"not a database at all, perhaps half-copied").unwrap();
    std::thread::sleep(Duration::from_millis(20));
    let refused = s.sweep(Duration::from_millis(1)).unwrap_err();
    assert_eq!(refused.code, "cleanup-refused");
    assert!(refused.message.contains("gus.before-restore-1.sqlite"));
    assert!(s.has_blob(&orphan.hash), "nothing was removed");
}

#[test]
fn a_streamed_check_finds_damaged_and_missing_files() {
    let dir = temp();
    let s = Store::new(&dir).unwrap();
    let b = s.put_blob(&vec![7u8; 600_000]).unwrap();
    assert_eq!(s.check_blob(&b.hash).unwrap(), Some((600_000, true)));
    let path = dir.join("media").join(&b.hash[..2]).join(&b.hash);
    let mut bytes = std::fs::read(&path).unwrap();
    bytes[300_000] = 8;
    std::fs::write(&path, bytes).unwrap();
    assert_eq!(s.check_blob(&b.hash).unwrap(), Some((600_000, false)));
    std::fs::remove_file(&path).unwrap();
    assert_eq!(s.check_blob(&b.hash).unwrap(), None);
}

#[test]
fn rows_containing_finds_rows_by_their_stored_text_in_key_order() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    s.commit("gus-t", commit(vec![
        put("settings", record("a", json!({ "lines": [{ "ingredientId": "ing-1" }] }))),
        put("settings", record("b", json!({ "lines": [{ "ingredientId": "ing-10" }] }))),
        put("settings", record("c", json!({ "note": "ing-1" }))),
    ])).unwrap();
    let keys = |r: Rows| r.rows.into_iter().map(|x| x.key).collect::<Vec<_>>();
    // The quoted id: "ing-1" doesn't match "ing-10".
    assert_eq!(keys(s.rows_containing("gus-t", "settings", "\"ing-1\"", 100).unwrap()), ["a", "c"]);
    assert_eq!(keys(s.rows_containing("gus-t", "settings", "\"ing-1\"", 1).unwrap()), ["a"], "at most the limit");
    assert!(s.rows_containing("gus-t", "settings", "\"nothing\"", 100).unwrap().rows.is_empty());
    assert!(s.rows_containing("gus-t", "settings", "", 100).is_err(), "something to look for");
    assert!(s.rows_containing("gus-t", "nope", "x", 100).is_err(), "only declared tables");
}

#[test]
fn page_fields_keeps_absent_fields_absent_and_nulls_null() {
    let mut s = Store::new(temp()).unwrap();
    s.open("gus-t", decl(1)).unwrap();
    s.commit("gus-t", commit(vec![
        put("meta", json!({ "key": "a", "name": "Leeks", "archivedAt": null, "nested": { "x": [1, "two"] }, "content": "long" })),
        put("meta", json!({ "key": "b", "name": "Kale \"curly\" é" })),
    ])).unwrap();
    let fields = ["key".to_string(), "name".into(), "archivedAt".into(), "nested".into()];
    let page = s.page_fields("gus-t", "meta", &fields, None, 10).unwrap();
    assert_eq!(page.rows.iter().map(|r| r.json.clone()).collect::<Vec<_>>(), [
        json!({ "key": "a", "name": "Leeks", "archivedAt": null, "nested": { "x": [1, "two"] } }),
        json!({ "key": "b", "name": "Kale \"curly\" é" }),
    ]);
    assert_eq!(s.page_fields("gus-t", "meta", &fields, Some("a"), 10).unwrap().rows.len(), 1, "after a key");
    assert!(s.page_fields("gus-t", "meta", &["a\"b".to_string()], None, 10).is_err(), "plain field names only");
}

fn text_decl(text: &[&str]) -> Decl {
    serde_json::from_value(json!({ "version": 1, "tables": [{ "name": "entries", "key": "id", "text": text }] })).unwrap()
}

#[test]
fn a_text_index_follows_every_commit_and_finds_rows_best_first() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    s.open("gus-t", text_decl(&["names", "content"])).unwrap();
    s.commit("gus-t", commit(vec![
        put("entries", json!({ "id": "a", "names": "shallot", "content": "sweat the onion" })),
        put("entries", json!({ "id": "b", "names": "onion", "content": "slice the shallot shallot" })),
        put("entries", json!({ "id": "c", "names": "garlic", "content": ["crush", "the", "clove"] })),
    ])).unwrap();
    let keys = |h: TextHits| h.rows.into_iter().map(|x| x.key).collect::<Vec<_>>();
    let hits = s.text_search("gus-t", "entries", "shallot", &[10.0, 1.0], 10).unwrap();
    assert_eq!(hits.total, 2);
    assert_eq!(keys(hits), ["a", "b"], "the weighted field first");
    assert_eq!(keys(s.text_search("gus-t", "entries", "{content} : shallot", &[], 10).unwrap()), ["b"], "a column filter");
    assert_eq!(keys(s.text_search("gus-t", "entries", "\"sh\"*", &[], 10).unwrap()).len(), 2, "a prefix");
    assert_eq!(keys(s.text_search("gus-t", "entries", "clove", &[], 10).unwrap()), ["c"], "a list of strings");
    assert_eq!(s.text_search("gus-t", "entries", "clove", &[], 10).unwrap().rows[0].json, json!({ "id": "c" }), "without the indexed words");
    let one = s.text_search("gus-t", "entries", "shallot", &[], 1).unwrap();
    assert_eq!((one.rows.len(), one.total), (1, 2), "at most the limit, with the total");

    // Changed, deleted, cleared: the index says what the rows say.
    s.commit("gus-t", commit(vec![put("entries", json!({ "id": "a", "names": "leek", "content": "" }))])).unwrap();
    assert_eq!(keys(s.text_search("gus-t", "entries", "shallot", &[], 10).unwrap()), ["b"]);
    assert_eq!(keys(s.text_search("gus-t", "entries", "leek", &[], 10).unwrap()), ["a"]);
    s.commit("gus-t", commit(vec![WriteOp::Delete { table: "entries".into(), key: "b".into() }])).unwrap();
    assert!(keys(s.text_search("gus-t", "entries", "shallot", &[], 10).unwrap()).is_empty());

    // Opened by a build with other text fields: made again from the rows.
    s.close("gus-t");
    s.open("gus-t", text_decl(&["names", "content", "state"])).unwrap();
    assert_eq!(keys(s.text_search("gus-t", "entries", "crush", &[], 10).unwrap()), ["c"]);
    s.commit("gus-t", commit(vec![WriteOp::Clear { table: "entries".into() }])).unwrap();
    assert_eq!(s.text_search("gus-t", "entries", "crush", &[], 10).unwrap().total, 0);

    assert!(s.text_search("gus-t", "entries", "", &[], 10).is_err(), "something to look for");
    assert!(s.text_search("gus-t", "entries", "\"unclosed", &[], 10).is_err(), "a query FTS5 can't read");
    assert!(s.text_search("gus-t", "entries", "x", &[1.0], 10).is_err(), "one weight per field");
}

#[test]
fn a_text_index_missing_rows_is_rebuilt_on_opening() {
    let dir = temp();
    let mut s = Store::new(&dir).unwrap();
    // Rows written by a build with no text index on the table.
    s.open("gus-t", serde_json::from_value(json!({ "version": 1, "tables": [{ "name": "entries", "key": "id" }] })).unwrap()).unwrap();
    s.commit("gus-t", commit(vec![put("entries", json!({ "id": "a", "names": "romesco" }))])).unwrap();
    s.close("gus-t");
    s.open("gus-t", text_decl(&["names"])).unwrap();
    assert_eq!(s.text_search("gus-t", "entries", "romesco", &[], 10).unwrap().total, 1);
}
