// Backups through the storage core: Zip64 records, many entries, the read-back
// before a backup is kept, and the refusals (F1 correction, Â§4 of the review).
#![cfg(feature = "test-hooks")]

use gus_store::backup::{read_backup, write_backup, ReadRequest, WriteRequest};
use gus_store::*;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

fn decl() -> Decl {
    serde_json::from_value(json!({ "version": 1, "tables": [
        { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" }, { "name": "mediaRecords", "key": "id" } ] })).unwrap()
}

fn temp(label: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("gus-backup-test-{label}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// A notebook with `n` small photos. The files are written straight into the
/// content store (no flush each), so 70,000 of them take seconds, not minutes.
fn notebook(dir: &Path, n: usize) -> Store {
    let mut s = Store::new(dir).unwrap();
    s.open("gus", decl()).unwrap();
    let mut writes = vec![WriteOp::Put { table: "meta".into(), json: json!({ "key": "notebook", "value": { "notebookId": "n1", "epoch": "e1" } }) }];
    for i in 0..n {
        let bytes = format!("photo {i}").into_bytes();
        let hash = hex(&Sha256::digest(&bytes));
        let path = dir.join("media").join(&hash[..2]).join(&hash);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &bytes).unwrap();
        writes.push(WriteOp::Put { table: "blobs".into(), json: json!({ "hash": hash, "size": bytes.len(), "type": "image/jpeg" }) });
        writes.push(WriteOp::Put { table: "mediaRecords".into(), json: json!({ "id": format!("m{i}"), "blobHash": hash }) });
    }
    s.commit("gus", Commit { writes, ..Default::default() }).unwrap();
    s
}

fn write(s: &Store, out: &Path, force_zip64: bool, damage: bool) -> Result<serde_json::Value> {
    let req: WriteRequest = serde_json::from_value(json!({
        "name": "gus", "out": out, "tables": ["mediaRecords"], "mediaTable": "mediaRecords", "mediaField": "blobHash",
        "blobsTable": "blobs", "metaTable": "meta", "appVersion": "test", "schemaVersion": 1, "createdAt": "2026-12-12T00:00:00Z",
        "forceZip64": force_zip64, "damageBeforeReadBack": damage }))
    .unwrap();
    write_backup(s, req)
}

fn read(dir: &Path, zip: &Path) -> Result<serde_json::Value> {
    let s = Store::new(dir).unwrap();
    read_backup(&s, ReadRequest { path: zip.to_path_buf(), max_schema: 1, tables: vec!["mediaRecords".into()], into: None, package: false })
}

fn find(bytes: &[u8], sig: u32) -> Option<usize> {
    bytes.windows(4).rposition(|w| w == sig.to_le_bytes())
}

#[test]
fn an_ordinary_backup_has_no_zip64_records_and_restores() {
    let root = temp("plain");
    let s = notebook(&root.join("a"), 3);
    let zip = root.join("b.zip");
    let m = write(&s, &zip, false, false).unwrap();
    assert_eq!(m["readBack"], "structural");
    let bytes = std::fs::read(&zip).unwrap();
    assert!(find(&bytes, 0x0706_4b50).is_none(), "no Zip64 locator in a small backup: older readers still read it");
    let r = read(&root.join("c"), &zip).unwrap();
    assert_eq!(r["mediaRestored"], 3);
    assert_eq!(r["manifest"].get("readBack"), None, "the read-back mark isn't written into the file");
}

/// H closure: `data.json` is streamed from the stored rows, not rebuilt from a
/// whole copy. Every record comes back exactly: nested values, text in any
/// script, fractional quantities, tombstones, in key order.
#[test]
fn every_record_comes_back_exactly_as_stored_from_the_streamed_records() {
    let root = temp("streamed");
    let mut s = notebook(&root.join("a"), 2);
    let extra = vec![
        json!({ "id": "m-a", "blobHash": null, "note": "crÃ¨me brÃ»lÃ©e, èƒ¡éº», \"quoted\"
line", "quantity": { "value": 0.1, "range": [1.5, 2.25] }, "deletedAt": null }),
        json!({ "id": "m-b", "blobHash": null, "deletedAt": "2026-12-14T00:00:00Z", "vv": { "d1": 3 }, "dot": ["d1", 3] }),
    ];
    s.commit("gus", Commit { writes: extra.iter().map(|j| WriteOp::Put { table: "mediaRecords".into(), json: j.clone() }).collect(), ..Default::default() }).unwrap();
    let zip = root.join("b.zip");
    let m = write(&s, &zip, false, false).unwrap();
    assert_eq!(m["counts"]["mediaRecords"], 4);
    let r = read(&root.join("c"), &zip).unwrap();
    let rows = r["data"]["tables"]["mediaRecords"].as_array().unwrap();
    assert_eq!(rows.len(), 4);
    for x in &extra {
        assert!(rows.contains(x), "{x} came back exactly");
    }
    let ids: Vec<&str> = rows.iter().map(|x| x["id"].as_str().unwrap()).collect();
    let mut sorted = ids.clone();
    sorted.sort();
    assert_eq!(ids, sorted, "in key order");
    assert_eq!(r["data"]["notebook"]["notebookId"], "n1");
    // The manifest's hash is the hash of the data.json actually written.
    let data_entry = zip_entry(&zip, "data.json");
    assert_eq!(m["data"]["sha256"], hex(&Sha256::digest(&data_entry)));
    assert_eq!(m["data"]["size"], data_entry.len());
}

/// F2 closure: a bounded restore streams the records into an open staging
/// database, each stored as its exact text in data.json, and returns only the
/// notebook's identity and the counts. A refused archive commits nothing.
#[test]
fn a_staged_restore_stores_every_record_as_its_text_in_the_backup_and_nothing_when_refused() {
    let root = temp("staged");
    let mut s = notebook(&root.join("a"), 2);
    let extra = json!({ "id": "m-z", "blobHash": null, "note": "crème brûlée, 胡麻", "quantity": { "value": 0.1, "range": [1.5, 2.25] }, "b": 1, "a": 2, "deletedAt": null });
    s.commit("gus", Commit { writes: vec![WriteOp::Put { table: "mediaRecords".into(), json: extra }], ..Default::default() }).unwrap();
    let zip = root.join("b.zip");
    write(&s, &zip, false, false).unwrap();
    let data = String::from_utf8(zip_entry(&zip, "data.json")).unwrap();

    let dir = root.join("c");
    let mut t = Store::new(&dir).unwrap();
    t.open("gus-staging-t", decl()).unwrap();
    let req = |path: &Path| ReadRequest { path: path.to_path_buf(), max_schema: 1, tables: vec!["mediaRecords".into()], into: Some("gus-staging-t".into()), package: false };
    let r = read_backup(&t, req(&zip)).unwrap();
    assert_eq!(r["staged"], true);
    assert!(r.get("data").is_none(), "the records aren't returned");
    assert_eq!(r["counts"]["mediaRecords"], 3);
    assert_eq!(r["notebook"]["notebookId"], "n1");
    t.close("gus-staging-t");
    let conn = rusqlite::Connection::open(dir.join("gus-staging-t.sqlite")).unwrap();
    let rows: Vec<String> = conn.prepare("select json from \"t_mediaRecords\" order by k").unwrap().query_map([], |r| r.get(0)).unwrap().map(|x| x.unwrap()).collect();
    assert_eq!(rows.len(), 3);
    for row in &rows {
        assert!(data.contains(row.as_str()), "stored exactly as in data.json: {row}");
    }
    drop(conn);

    // Cut short after data.json: refused, and nothing committed.
    let bytes = std::fs::read(&zip).unwrap();
    let cut = root.join("cut.zip");
    std::fs::write(&cut, &bytes[..bytes.len() - 40]).unwrap();
    let dir2 = root.join("d");
    let mut u = Store::new(&dir2).unwrap();
    u.open("gus-staging-t", decl()).unwrap();
    assert!(read_backup(&u, req(&cut)).is_err());
    u.close("gus-staging-t");
    let conn = rusqlite::Connection::open(dir2.join("gus-staging-t.sqlite")).unwrap();
    let n: i64 = conn.query_row("select count(*) from \"t_mediaRecords\"", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0, "a refused archive leaves staging empty");
}

/// The bytes of one entry of a backup (a test helper: deflate or stored).
fn zip_entry(zip: &Path, name: &str) -> Vec<u8> {
    use std::io::Read;
    let mut archive = zip::ZipArchive::new(std::fs::File::open(zip).unwrap()).unwrap();
    let mut out = Vec::new();
    archive.by_name(name).unwrap().read_to_end(&mut out).unwrap();
    out
}

#[test]
fn zip64_sizes_as_a_file_over_4_gib_has_them_are_read() {
    let root = temp("zip64");
    let s = notebook(&root.join("a"), 4);
    let zip = root.join("b.zip");
    write(&s, &zip, true, false).unwrap();
    let bytes = std::fs::read(&zip).unwrap();
    // Every media entry's index record says "see Zip64" for both sizes.
    let sentinels = bytes.windows(8).filter(|w| *w == [0xff; 8]).count();
    assert!(sentinels >= 4, "Zip64 sizes were written ({sentinels})");
    let r = read(&root.join("c"), &zip).unwrap();
    assert_eq!(r["mediaRestored"], 4);
    let c = Store::new(root.join("c")).unwrap();
    for x in r["manifest"]["media"].as_array().unwrap() {
        assert!(c.verify_blob(x["hash"].as_str().unwrap()).unwrap());
    }
}

#[test]
fn a_backup_that_cant_be_read_back_isnt_kept_and_the_earlier_one_stays() {
    let root = temp("readback");
    let s = notebook(&root.join("a"), 2);
    let zip = root.join("b.zip");
    write(&s, &zip, false, false).unwrap();
    let earlier = std::fs::read(&zip).unwrap();
    let e = write(&s, &zip, false, true).unwrap_err();
    assert_eq!(e.code, "backup-unreadable");
    assert_eq!(std::fs::read(&zip).unwrap(), earlier, "the earlier backup is as it was");
    assert!(!root.join("b.zip.partial").exists(), "the unreadable one is removed");
    // The same with Zip64 records.
    let e = write(&s, &zip, true, true).unwrap_err();
    assert_eq!(e.code, "backup-unreadable");
    assert_eq!(std::fs::read(&zip).unwrap(), earlier);
}

/// Zip64 archives with one thing wrong: each is refused.
#[test]
fn more_than_65535_entries_are_read_back_and_damaged_or_unsupported_zip64_archives_are_refused() {
    let root = temp("refuse");
    let s = notebook(&root.join("a"), 3);
    let (small, big) = (root.join("small.zip"), root.join("big.zip"));
    write(&s, &small, true, false).unwrap();
    let small = std::fs::read(&small).unwrap();

    // More than 65,535 entries: the writer adds the Zip64 end record and locator,
    // and the read-back before the backup was kept read them. (A full restore of
    // this many is in measure.rs: each restored file is flushed, minutes in all.)
    let many = notebook(&root.join("m"), 66_000);
    assert_eq!(write(&many, &big, false, false).unwrap()["readBack"], "structural");
    let big = std::fs::read(&big).unwrap();
    let end = big.len() - 22;
    let (locator, z64) = (end - 20, end - 20 - 56);
    assert_eq!(&big[locator..locator + 4], &0x0706_4b50u32.to_le_bytes(), "a Zip64 locator before the end record");
    assert_eq!(u16::from_le_bytes([big[end + 10], big[end + 11]]), 0xffff, "the 16-bit count says see Zip64");

    let cases: Vec<(&str, Vec<u8>)> = vec![
        ("Zip64 end record's signature", { let mut b = big.clone(); b[z64] ^= 1; b }),
        ("a second disk (multi-disk)", { let mut b = big.clone(); b[locator + 16] = 2; b }),
        ("locator pointing elsewhere", { let mut b = big.clone(); b[locator + 8] ^= 8; b }),
        ("Zip64 record with extensible data", { let mut b = big.clone(); b[z64 + 4] = 45; b }),
        ("Zip64 count disagreeing", { let mut b = big.clone(); b[z64 + 32] ^= 1; b[z64 + 24] ^= 1; b }),
        ("Zip64 index offset wrong", { let mut b = big.clone(); b[z64 + 48] ^= 1; b }),
        ("a comment after the end record", { let mut b = big.clone(); b[end + 20] = 1; b.push(b'x'); b }),
        ("truncated", big[..big.len() - 7].to_vec()),
        ("bytes after the end", { let mut b = big.clone(); b.extend_from_slice(&[0; 9]); b }),
        ("Zip64 field cut short", {
            // The last entry's index record: its extra field length and the field's own length both shortened by 8.
            let mut b = small.clone();
            let at = find(&b, 0x0201_4b50).unwrap();
            let extra_len = u16::from_le_bytes([b[at + 30], b[at + 31]]);
            let name_len = u16::from_le_bytes([b[at + 28], b[at + 29]]) as usize;
            let field = at + 46 + name_len;
            assert_eq!(u16::from_le_bytes([b[field], b[field + 1]]), 1, "the Zip64 field comes first");
            b[at + 30..at + 32].copy_from_slice(&(extra_len - 8).to_le_bytes());
            let flen = u16::from_le_bytes([b[field + 2], b[field + 3]]);
            b[field + 2..field + 4].copy_from_slice(&(flen - 8).to_le_bytes());
            b.drain(field + 4 + flen as usize - 8..field + 4 + flen as usize);
            // The index is 8 bytes shorter: the end record says so, so only the field itself is wrong.
            let e = b.len() - 22;
            let size = u32::from_le_bytes(b[e + 12..e + 16].try_into().unwrap()) - 8;
            b[e + 12..e + 16].copy_from_slice(&size.to_le_bytes());
            b
        }),
        ("Zip64 size disagreeing with the manifest", {
            let mut b = small.clone();
            let at = find(&b, 0x0201_4b50).unwrap();
            let name_len = u16::from_le_bytes([b[at + 28], b[at + 29]]) as usize;
            let field = at + 46 + name_len;
            b[field + 4] ^= 1; // the uncompressed size
            b
        }),
    ];
    for (what, bytes) in cases {
        let zip = root.join("case.zip");
        std::fs::write(&zip, &bytes).unwrap();
        let target = root.join(format!("t-{}", what.len()));
        let e = read(&target, &zip).expect_err(what);
        assert!(["not-a-backup", "media-hash-mismatch", "media-missing"].contains(&e.code), "{what}: {} {}", e.code, e.message);
        // Files from entries before the fault may be in the staging store (orphans, swept later); no partial file is.
        assert_eq!(std::fs::read_dir(target.join("media").join("tmp")).unwrap().count(), 0, "{what}: no partial file left");
        let _ = std::fs::remove_dir_all(&target);
    }
    let _ = std::fs::remove_dir_all(&root);
}
