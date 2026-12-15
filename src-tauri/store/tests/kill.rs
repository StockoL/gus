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
    json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" }, { "name": "runs", "key": "id" } ] })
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

#[test]
fn a_chosen_file_killed_while_being_added_is_never_seen_under_its_name_and_the_original_is_untouched() {
    for point in ["add:written", "add:renamed"] {
        let dir = temp("add");
        let source = dir.with_extension("source.bin");
        let bytes: Vec<u8> = (0..3_000_000u32).map(|i| (i % 251) as u8).collect();
        std::fs::write(&source, &bytes).unwrap();
        let (_, killed) = run(&dir, Some(point), &[json!({ "op": "addFile", "path": source })]);
        assert!(killed, "{point}");
        assert_eq!(std::fs::read(&source).unwrap(), bytes, "{point}: the chosen file is only read");
        let s = Store::new(&dir).unwrap();
        let hash = hex(&<sha2::Sha256 as sha2::Digest>::digest(&bytes));
        if point == "add:written" {
            assert!(!s.has_blob(&hash), "{point}: a file before its rename isn't there");
        } else {
            assert!(s.verify_blob(&hash).unwrap(), "{point}: a renamed file is complete");
        }
        s.sweep(std::time::Duration::ZERO).unwrap();
        assert_eq!(std::fs::read_dir(dir.join("media").join("tmp")).unwrap().count(), 0, "{point}: the part file is swept");
        let _ = std::fs::remove_file(&source);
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

/// A notebook, then a restore switched over it (the old one kept as a
/// recovery copy). Returns the recovery copy's name and this installation's id.
fn notebook_with_restore_copy(dir: &Path) -> (String, String) {
    let (i, _) = run(dir, None, &[json!({ "op": "installation" })]);
    let inst = i[0]["ok"]["installationId"].as_str().unwrap().to_string();
    let staging = |m: Value| json!({ "op": "commit", "name": "gus-staging-restore", "commit": { "writes": [ { "op": "put", "table": "meta", "json": m } ] } });
    let (replies, killed) = run(
        dir,
        None,
        &[
            open(),
            put_meta("notebook", json!({ "notebookId": "nb-1", "epoch": "epoch-old", "createdAt": "2026-01-01T00:00:00Z" })),
            put_meta("device", json!({ "deviceId": "device-1", "counter": 5, "installationId": inst })),
            put_meta("which", json!("before the restore")),
            json!({ "op": "open", "name": "gus-staging-restore", "decl": decl() }),
            staging(json!({ "key": "notebook", "value": { "notebookId": "nb-1", "epoch": "epoch-restored", "createdAt": "2026-01-01T00:00:00Z" } })),
            // The restored notebook carried on from the same device and counter, and used counters 6–9.
            staging(json!({ "key": "device", "value": { "deviceId": "device-1", "counter": 9, "installationId": inst } })),
            staging(json!({ "key": "which", "value": "restored" })),
        ],
    );
    assert!(!killed);
    assert!(replies.iter().all(|r| r.get("ok").is_some()), "{replies:?}");
    let (replies, killed) = run(dir, None, &[open(), json!({ "op": "adopt", "from": "gus-staging-restore" })]);
    assert!(!killed);
    (replies[1]["ok"]["recovery"].as_str().unwrap().to_string(), inst)
}

#[test]
fn a_put_back_killed_at_any_point_never_leaves_the_earlier_notebook_writable_with_its_old_device_and_counter() {
    for point in [None, Some("put-back:identity"), Some("switch:recorded"), Some("switch:old-moved"), Some("switch:new-moved")] {
        let dir = temp("put-back");
        let (recovery, inst) = notebook_with_restore_copy(&dir);
        let (replies, killed) = run(&dir, point, &[open(), json!({ "op": "putBack", "recovery": recovery })]);
        assert_eq!(killed, point.is_some(), "{point:?}");
        if point.is_none() {
            assert!(replies[1]["ok"]["recovery"].as_str().unwrap().starts_with("gus.before-put-back-"));
        }
        // Whatever notebook is in place at the next start, it never has the old device with a counter it may have issued.
        let which = meta(&dir, "which").unwrap();
        let device = meta(&dir, "device").unwrap();
        let notebook = meta(&dir, "notebook").unwrap();
        if point == Some("put-back:identity") {
            // Ended before the switch: the restored notebook is still in place, unchanged; repeating the put-back finishes it.
            assert_eq!(which, json!("restored"), "{point:?}");
            assert_eq!(device["counter"], json!(9));
            let copy = rusqlite::Connection::open(dir.join(&recovery)).unwrap();
            let d: String = copy.query_row("select json from t_meta where k = 'device'", [], |r| r.get(0)).unwrap();
            assert!(!d.contains("device-1"), "the copy already carries a fresh, never-used device");
            let w: String = copy.query_row("select json from t_meta where k = 'which'", [], |r| r.get(0)).unwrap();
            assert!(w.contains("before the restore"), "the copy's records are as they were");
            assert_eq!(integrity(&dir, &recovery.trim_end_matches(".sqlite").to_string()), "ok");
        } else {
            assert_eq!(which, json!("before the restore"), "{point:?}: the switch finishes on the next start");
            assert_ne!(device["deviceId"], json!("device-1"), "{point:?}: a new device identity");
            assert_eq!(device["counter"], json!(0), "{point:?}");
            assert_eq!(device["installationId"], json!(inst), "{point:?}: this installation's");
            assert_eq!(notebook["notebookId"], json!("nb-1"), "{point:?}: the same notebook");
            assert_eq!(notebook["createdAt"], json!("2026-01-01T00:00:00Z"));
            assert!(notebook["epoch"] != json!("epoch-old") && notebook["epoch"] != json!("epoch-restored"), "{point:?}: a new epoch");
            // The restored notebook is kept in turn, as it was.
            let kept: Vec<String> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).filter(|n| n.starts_with("gus.before-put-back-") && n.ends_with(".sqlite")).collect();
            assert_eq!(kept.len(), 1, "{point:?}");
            let set_aside = rusqlite::Connection::open(dir.join(&kept[0])).unwrap();
            let d: String = set_aside.query_row("select json from t_meta where k = 'device'", [], |r| r.get(0)).unwrap();
            assert!(d.contains("device-1") && d.contains("\"counter\":9"), "{point:?}: the set-aside notebook is untouched");
        }
        assert_eq!(integrity(&dir, "gus"), "ok", "{point:?}");
        assert!(!dir.join("switch.json").exists());
    }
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

fn has_table(dir: &Path, table: &str) -> bool {
    let c = rusqlite::Connection::open(dir.join("gus.sqlite")).unwrap();
    c.query_row("select count(*) from sqlite_master where type = 'table' and name = ?1", [format!("t_{table}")], |r| r.get::<_, i64>(0)).unwrap() == 1
}

/// A version-1 notebook with a table version 2 retires (schema v7's retired Mep tables, D168).
fn old_notebook_with_retired_table(label: &str) -> PathBuf {
    let dir = temp(label);
    let decl = json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" }, { "name": "retired", "key": "id" } ] });
    let (r, killed) = run(
        &dir,
        None,
        &[
            json!({ "op": "open", "name": "gus", "decl": decl }),
            json!({ "op": "commit", "name": "gus", "commit": { "writes": [
                { "op": "put", "table": "meta", "json": { "key": "which", "value": "old" } },
                { "op": "put", "table": "retired", "json": { "id": "r1", "kept": true } }
            ] } }),
        ],
    );
    assert!(!killed && r[1]["ok"]["result"] == "ok");
    dir
}

fn retiring_upgrade() -> Vec<Value> {
    vec![
        json!({ "op": "open", "name": "gus", "decl": decl_v(2) }),
        json!({ "op": "prepareUpgrade", "name": "gus" }),
        json!({ "op": "commit", "name": "gus", "commit": { "setVersion": 2, "writes": [
            { "op": "put", "table": "meta", "json": { "key": "which", "value": "upgraded" } },
            { "op": "drop", "table": "retired" }
        ] } }),
    ]
}

#[test]
fn an_upgrade_that_retires_a_table_killed_at_any_point_keeps_the_table_or_finishes_without_it() {
    for (point, upgraded) in [("upgrade:copied", false), ("commit:prepared", false), ("commit:written", false), ("commit:committed", true)] {
        let dir = old_notebook_with_retired_table("upgrade-retire");
        let (_, killed) = run(&dir, Some(point), &retiring_upgrade());
        assert!(killed, "{point}");
        if upgraded {
            assert_eq!(version_and_which(&dir), (2, json!("upgraded")), "{point}");
            assert!(!has_table(&dir, "retired"), "{point}: removed with the upgrade");
        } else {
            assert_eq!(version_and_which(&dir), (1, json!("old")), "{point}");
            assert!(has_table(&dir, "retired"), "{point}: still there, with its row");
        }
        assert_eq!(integrity(&dir, "gus"), "ok", "{point}");
        // The checked copy holds the retired table whatever happened.
        let copy = pre_upgrade_copies(&dir);
        assert_eq!(copy.len(), 1, "{point}");
        let c = rusqlite::Connection::open(dir.join(&copy[0])).unwrap();
        assert_eq!(c.query_row("select count(*) from t_retired", [], |r| r.get::<_, i64>(0)).unwrap(), 1, "{point}");
        drop(c);
        // Starting again finishes the job.
        let (r, killed) = run(&dir, None, &retiring_upgrade());
        assert!(!killed);
        if !upgraded {
            assert_eq!(r[2]["ok"]["result"], "ok", "{point}: {r:?}");
        }
        assert_eq!(version_and_which(&dir), (2, json!("upgraded")), "{point}");
        assert!(!has_table(&dir, "retired"), "{point}");
    }
}

#[test]
fn a_table_is_removed_only_by_an_upgrade_and_never_while_declared() {
    let dir = old_notebook_with_retired_table("retire-refused");
    let declared = json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" }, { "name": "retired", "key": "id" } ] });
    let (r, killed) = run(
        &dir,
        None,
        &[
            json!({ "op": "open", "name": "gus", "decl": declared }),
            json!({ "op": "commit", "name": "gus", "commit": { "writes": [ { "op": "drop", "table": "retired" } ] } }),
            json!({ "op": "open", "name": "gus", "decl": json!({ "version": 2, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" }, { "name": "retired", "key": "id" } ] }) }),
            json!({ "op": "prepareUpgrade", "name": "gus" }),
            json!({ "op": "commit", "name": "gus", "commit": { "setVersion": 2, "writes": [ { "op": "drop", "table": "retired" } ] } }),
        ],
    );
    assert!(!killed);
    assert_eq!(r[1]["err"]["code"], "bad-write", "not outside an upgrade");
    assert_eq!(r[4]["err"]["code"], "bad-write", "not while the new version still declares it");
    assert!(has_table(&dir, "retired"));
    assert_eq!(version_and_which(&dir), (1, json!("old")));
}
