// Kill tests (F1-4, F1-20): the storage core's process is ended abruptly at
// each point of a commit, a file write and a notebook switch, then a fresh
// process opens the folder. Nothing confirmed is lost, nothing half-done is
// seen, and a part-way switch is finished on the next start.
//
// Needs the test build: cargo test -p gus-store --features test-hooks
#![cfg(feature = "test-hooks")]

use gus_store::*;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

fn decl() -> Value {
    json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" } ] })
}

fn temp(label: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("gus-kill-{label}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// Runs the storage core as its own process, sends `messages` one at a time,
/// and returns the replies it gave before it ended, and whether it was killed.
fn run(dir: &Path, kill_at: Option<&str>, messages: &[Value]) -> (Vec<Value>, bool) {
    match kill_at {
        Some(k) => run_with(dir, &[("GUS_KILL_AT", k)], messages),
        None => run_with(dir, &[], messages),
    }
}

fn run_with(dir: &Path, env: &[(&str, &str)], messages: &[Value]) -> (Vec<Value>, bool) {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_gus-store-cli"));
    cmd.arg(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    for (k, v) in env {
        cmd.env(k, v);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console appears
    }
    let mut child = cmd.spawn().unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    let mut replies = vec![];
    for (i, m) in messages.iter().enumerate() {
        let mut m = m.clone();
        m["id"] = json!(i);
        if writeln!(stdin, "{m}").and_then(|_| stdin.flush()).is_err() {
            break;
        }
        let mut line = String::new();
        if out.read_line(&mut line).unwrap_or(0) == 0 {
            break;
        }
        replies.push(serde_json::from_str::<Value>(&line).unwrap());
    }
    drop(stdin);
    let status = child.wait().unwrap();
    (replies, !status.success())
}

fn put_meta(key: &str, value: Value) -> Value {
    json!({ "op": "commit", "name": "gus", "commit": { "writes": [ { "op": "put", "table": "meta", "json": { "key": key, "value": value } } ] } })
}

fn open() -> Value {
    json!({ "op": "open", "name": "gus", "decl": decl() })
}

fn meta(dir: &Path, key: &str) -> Option<Value> {
    let mut s = Store::new(dir).unwrap();
    s.open("gus", serde_json::from_value(decl()).unwrap()).unwrap();
    s.get("gus", "meta", key).unwrap().map(|r| r.json["value"].clone())
}

fn integrity(dir: &Path, name: &str) -> String {
    let c = rusqlite::Connection::open(dir.join(format!("{name}.sqlite"))).unwrap();
    c.query_row("pragma integrity_check", [], |r| r.get(0)).unwrap()
}

#[test]
fn a_confirmed_write_survives_a_kill_at_every_point_of_the_next_commit() {
    for (point, second_kept) in [("commit:prepared", false), ("commit:written", false), ("commit:committed", true)] {
        let dir = temp("commit");
        // The first write is confirmed (it answered); the second is killed part-way.
        let (replies, killed) = run(&dir, Some(point), &[open(), put_meta("first", json!(1))]);
        assert!(killed, "{point}: the first commit reaches the kill point too");
        assert_eq!(replies.len(), 1, "{point}: the first commit never answered");
        assert_eq!(meta(&dir, "first"), Some(json!(1)).filter(|_| point == "commit:committed"), "{point}");

        // Now a confirmed write, then a killed one: the confirmed one is always there.
        let dir = temp("commit2");
        let (replies, killed) = run(&dir, None, &[open(), put_meta("first", json!(1))]);
        assert!(!killed && replies[1]["ok"]["result"] == "ok");
        let (_, killed) = run(&dir, Some(point), &[open(), put_meta("second", json!({ "big": "x".repeat(100_000) }))]);
        assert!(killed, "{point}");
        assert_eq!(meta(&dir, "first"), Some(json!(1)), "{point}: a confirmed write was lost");
        assert_eq!(meta(&dir, "second").is_some(), second_kept, "{point}: the killed commit is all there or not at all");
        assert_eq!(integrity(&dir, "gus"), "ok", "{point}");
    }
}

#[test]
fn a_file_killed_while_being_written_is_never_seen_under_its_name() {
    for point in ["blob:written", "blob:renamed"] {
        let dir = temp("blob");
        let data = base64_of(&vec![7u8; 200_000]);
        let (_, killed) = run(&dir, Some(point), &[json!({ "op": "putBlob", "data": data })]);
        assert!(killed);
        let s = Store::new(&dir).unwrap();
        let hash = hex(&<sha2::Sha256 as sha2::Digest>::digest(vec![7u8; 200_000]));
        if point == "blob:written" {
            assert!(!s.has_blob(&hash), "a file before its rename isn't there");
        } else {
            assert!(s.verify_blob(&hash).unwrap(), "a renamed file is complete");
        }
        // A part-written temporary file is swept later, once old enough.
        s.sweep(std::time::Duration::ZERO).unwrap();
        assert_eq!(std::fs::read_dir(dir.join("media").join("tmp")).unwrap().count(), 0);
    }
}

fn base64_of(bytes: &[u8]) -> String {
    use base64::Engine as _;
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

#[test]
fn a_restore_killed_at_any_step_of_the_switch_is_finished_on_the_next_start() {
    for point in ["switch:recorded", "switch:old-moved", "switch:new-moved"] {
        let dir = temp("switch");
        let staging = json!({ "op": "open", "name": "gus-staging-restore", "decl": decl() });
        let put_staging = json!({ "op": "commit", "name": "gus-staging-restore", "commit": { "writes": [ { "op": "put", "table": "meta", "json": { "key": "which", "value": "restored" } } ] } });
        let (replies, killed) = run(
            &dir,
            Some(point),
            &[open(), put_meta("which", json!("old")), staging, put_staging, json!({ "op": "adopt", "from": "gus-staging-restore" })],
        );
        assert!(killed, "{point}");
        assert_eq!(replies.len(), 4, "{point}: the switch never answered");
        assert!(dir.join("switch.json").exists(), "{point}: the switch is recorded");

        // The next start finishes it: the restored notebook, the old one kept as a recovery copy.
        assert_eq!(meta(&dir, "which"), Some(json!("restored")), "{point}");
        assert!(!dir.join("switch.json").exists());
        assert!(!dir.join("gus-staging-restore.sqlite").exists());
        let copies: Vec<String> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).filter(|n| n.starts_with("gus.before-restore-") && n.ends_with(".sqlite")).collect();
        assert_eq!(copies.len(), 1, "{point}: {copies:?}");
        let old = rusqlite::Connection::open(dir.join(&copies[0])).unwrap();
        let v: String = old.query_row("select json from t_meta where k = 'which'", [], |r| r.get(0)).unwrap();
        assert!(v.contains("\"old\""), "{point}: the recovery copy is the old notebook");
        assert_eq!(integrity(&dir, "gus"), "ok");
    }
}

#[test]
fn a_switch_without_a_kill_reopens_the_notebook_for_every_window() {
    let dir = temp("adopt");
    let (replies, killed) = run(
        &dir,
        None,
        &[
            open(),
            put_meta("which", json!("old")),
            json!({ "op": "open", "name": "gus-staging-x", "decl": decl() }),
            json!({ "op": "commit", "name": "gus-staging-x", "commit": { "writes": [ { "op": "put", "table": "meta", "json": { "key": "which", "value": "new" } } ] } }),
            json!({ "op": "adopt", "from": "gus-staging-x" }),
            json!({ "op": "get", "name": "gus", "table": "meta", "key": "which" }),
            json!({ "op": "adopt", "from": "gus" }),
        ],
    );
    assert!(!killed);
    assert!(replies[4]["ok"]["recovery"].as_str().unwrap().starts_with("gus.before-restore-"));
    assert_eq!(replies[5]["ok"]["json"]["value"], "new", "still open, now on the restored notebook");
    assert_eq!(replies[6]["err"]["code"], "bad-name", "only a staging database can replace the notebook");
}

#[test]
fn the_installation_identity_is_kept_outside_every_database_and_survives_restarts() {
    let dir = temp("identity");
    let (a, _) = run(&dir, None, &[json!({ "op": "installation" })]);
    let (b, _) = run(&dir, None, &[json!({ "op": "installation" })]);
    let id = a[0]["ok"]["installationId"].as_str().unwrap().to_string();
    assert_eq!(id.len(), 36);
    assert_eq!(b[0]["ok"]["installationId"], json!(id), "the same after a restart");
    // Another installation's folder has its own.
    let (c, _) = run(&temp("identity2"), None, &[json!({ "op": "installation" })]);
    assert_ne!(c[0]["ok"]["installationId"], json!(id));
    // It isn't in any database.
    let (_, _) = run(&dir, None, &[open(), put_meta("x", json!(1))]);
    let bytes = std::fs::read(dir.join("gus.sqlite")).unwrap();
    assert!(!String::from_utf8_lossy(&bytes).contains(&id));
}

fn decl_v(version: u32) -> Value {
    json!({ "version": version, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" } ] })
}

/// A version-1 notebook with one confirmed row, then the messages of an upgrade to version 2.
fn upgrade_messages() -> Vec<Value> {
    vec![
        json!({ "op": "open", "name": "gus", "decl": decl_v(2) }),
        json!({ "op": "prepareUpgrade", "name": "gus" }),
        json!({ "op": "commit", "name": "gus", "commit": { "setVersion": 2, "writes": [ { "op": "put", "table": "meta", "json": { "key": "which", "value": "upgraded" } } ] } }),
    ]
}

fn version_and_which(dir: &Path) -> (u32, Value) {
    let c = rusqlite::Connection::open(dir.join("gus.sqlite")).unwrap();
    let v: u32 = c.query_row("pragma user_version", [], |r| r.get(0)).unwrap();
    let which: String = c.query_row("select json from t_meta where k = 'which'", [], |r| r.get(0)).unwrap();
    (v, serde_json::from_str::<Value>(&which).unwrap()["value"].clone())
}

fn old_notebook(label: &str) -> PathBuf {
    let dir = temp(label);
    let (r, killed) = run(&dir, None, &[json!({ "op": "open", "name": "gus", "decl": decl_v(1) }), put_meta("which", json!("old"))]);
    assert!(!killed && r[1]["ok"]["result"] == "ok");
    dir
}

fn pre_upgrade_copies(dir: &Path) -> Vec<String> {
    std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).filter(|n| n.starts_with("gus.pre-upgrade-v1-") && n.ends_with(".sqlite")).collect()
}

#[test]
fn an_upgrade_killed_at_any_point_leaves_the_old_notebook_or_the_new_never_a_mixture() {
    for (point, upgraded) in [("upgrade:copied", false), ("commit:prepared", false), ("commit:written", false), ("commit:committed", true)] {
        let dir = old_notebook("upgrade");
        let (_, killed) = run(&dir, Some(point), &upgrade_messages());
        assert!(killed, "{point}");
        let expected = if upgraded { (2, json!("upgraded")) } else { (1, json!("old")) };
        assert_eq!(version_and_which(&dir), expected, "{point}");
        assert_eq!(integrity(&dir, "gus"), "ok", "{point}");
        // The checked copy was made before the upgrade began, and is kept.
        assert_eq!(pre_upgrade_copies(&dir).len(), 1, "{point}");
        // Starting again finishes the job: an old notebook is upgraded on the next open.
        let (r, killed) = run(&dir, None, &upgrade_messages());
        assert!(!killed);
        if upgraded {
            assert_eq!(r[0]["ok"]["upgradePending"], false, "{point}: nothing left to do");
        } else {
            assert_eq!(r[2]["ok"]["result"], "ok", "{point}");
            assert_eq!(version_and_which(&dir), (2, json!("upgraded")), "{point}");
        }
    }
}

#[test]
fn no_room_for_the_pre_upgrade_copy_refuses_the_upgrade_and_changes_nothing() {
    let dir = old_notebook("upgrade-full");
    let (r, killed) = run_with(&dir, &[("GUS_FAIL_AT", "upgrade:copy")], &upgrade_messages());
    assert!(!killed);
    assert_eq!(r[1]["err"]["code"], "no-space", "simulated full disk");
    assert_eq!(r[2]["err"]["code"], "upgrade-not-prepared", "the upgrade can't begin without the copy");
    assert_eq!(version_and_which(&dir), (1, json!("old")));
    assert!(pre_upgrade_copies(&dir).is_empty());
    assert!(!dir.join("gus.pre-upgrade.tmp").exists(), "no part-made copy left behind");
}

#[test]
fn a_mep_import_without_room_is_refused_before_anything_is_written() {
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/data/mepImport/fixtures/mep-v14-synthetic.zip");
    let dir = temp("mep-room");
    let scratch = json!({ "op": "open", "name": "gus-staging-mep", "decl": { "version": 1, "tables": [ { "name": "mepRows", "key": "k", "indexes": ["t", "g"] }, { "name": "mepMedia", "key": "k" }, { "name": "blobs", "key": "hash" } ] } });
    let read = json!({ "op": "readMepExport", "request": { "path": fixture, "into": "gus-staging-mep", "groupBy": { "lines": "versionId" }, "mediaTable": "media", "mediaFileField": "file", "maxSchema": 14 } });
    let (r, killed) = run_with(&dir, &[("GUS_TEST_DISK_FREE", "1000000")], &[open(), put_meta("which", json!("old")), scratch.clone(), read.clone()]);
    assert!(!killed);
    assert_eq!(r[3]["err"]["code"], "no-room");
    let message = r[3]["err"]["message"].as_str().unwrap();
    assert!(message.contains("MB free, and 1 MB is"), "says how much is needed: {message}");
    assert_eq!(meta(&dir, "which"), Some(json!("old")));
    let c = rusqlite::Connection::open(dir.join("gus-staging-mep.sqlite")).unwrap();
    let rows: i64 = c.query_row("select count(*) from t_mepRows", [], |x| x.get(0)).unwrap();
    assert_eq!(rows, 0, "nothing read");
    drop(c);
    assert!(!dir.join("media").join("tmp").read_dir().map(|mut d| d.next().is_some()).unwrap_or(false), "no temporary files");
    // With room, the same read succeeds.
    let (r, _) = run_with(&dir, &[("GUS_TEST_DISK_FREE", "100000000000")], &[open(), scratch, read]);
    assert!(r[2].get("err").is_none(), "{}", r[2]);
}

#[test]
fn a_mep_read_killed_part_way_leaves_the_notebook_as_it_was_and_its_media_kept_until_the_scratch_database_goes() {
    // A synthetic fixture: 4 photos and data.json (src/data/mepImport/fixtures).
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/data/mepImport/fixtures/mep-v14-synthetic.zip");
    for point in ["mep:rows-written", "mep:media-copied"] {
        let dir = temp("mep");
        let scratch = json!({ "op": "open", "name": "gus-staging-mep", "decl": { "version": 1, "tables": [ { "name": "mepRows", "key": "k", "indexes": ["t", "g"] }, { "name": "mepMedia", "key": "k" }, { "name": "blobs", "key": "hash" } ] } });
        let read = json!({ "op": "readMepExport", "request": { "path": fixture, "into": "gus-staging-mep", "groupBy": { "lines": "versionId" }, "mediaTable": "media", "mediaFileField": "file", "maxSchema": 14 } });
        let (replies, killed) = run(&dir, Some(point), &[open(), put_meta("which", json!("old")), scratch, read]);
        assert!(killed, "{point}");
        assert_eq!(replies.len(), 3, "{point}: the read never answered");

        // The notebook is exactly as it was, and both databases are sound.
        assert_eq!(meta(&dir, "which"), Some(json!("old")), "{point}");
        assert_eq!(integrity(&dir, "gus"), "ok", "{point}");
        assert_eq!(integrity(&dir, "gus-staging-mep"), "ok", "{point}");

        // Media already copied are referenced by the scratch database, so cleanup keeps them while it exists.
        let c = rusqlite::Connection::open(dir.join("gus-staging-mep.sqlite")).unwrap();
        let hashes: Vec<String> = c.prepare("select k from t_blobs").unwrap().query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        drop(c);
        if point == "mep:media-copied" {
            // The fixture's four photos have the same bytes: one file, referenced once.
            assert_eq!(hashes.len(), 1, "{point}: every photo copied and referenced");
        }
        let mut s = Store::new(&dir).unwrap();
        s.sweep(std::time::Duration::ZERO).unwrap();
        for h in &hashes {
            assert!(s.has_blob(h), "{point}: a referenced photo was swept");
        }
        // Recovery drops the scratch database; then cleanup may take them.
        s.drop_db("gus-staging-mep").unwrap();
        s.sweep(std::time::Duration::ZERO).unwrap();
        for h in &hashes {
            assert!(!s.has_blob(h), "{point}: an unreferenced photo stays after cleanup");
        }
    }
}
