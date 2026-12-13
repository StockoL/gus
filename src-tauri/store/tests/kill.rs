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

/// A notebook, then an import switched over it (the old one kept as a
/// recovery copy), as an import whose result didn't verify leaves things.
/// Returns the recovery copy's name and this installation's id.
fn notebook_with_import_copy(dir: &Path) -> (String, String) {
    let (i, _) = run(dir, None, &[json!({ "op": "installation" })]);
    let inst = i[0]["ok"]["installationId"].as_str().unwrap().to_string();
    let staging = |m: Value| json!({ "op": "commit", "name": "gus-staging-import", "commit": { "writes": [ { "op": "put", "table": "meta", "json": m } ] } });
    let (replies, killed) = run(
        dir,
        None,
        &[
            open(),
            put_meta("notebook", json!({ "notebookId": "nb-1", "epoch": "epoch-old", "createdAt": "2026-01-01T00:00:00Z" })),
            put_meta("device", json!({ "deviceId": "device-1", "counter": 5, "installationId": inst })),
            put_meta("which", json!("before the import")),
            json!({ "op": "open", "name": "gus-staging-import", "decl": decl() }),
            staging(json!({ "key": "notebook", "value": { "notebookId": "nb-1", "epoch": "epoch-import", "createdAt": "2026-01-01T00:00:00Z" } })),
            // The imported notebook carried on from the same device and counter, and used counters 6–9.
            staging(json!({ "key": "device", "value": { "deviceId": "device-1", "counter": 9, "installationId": inst } })),
            staging(json!({ "key": "which", "value": "imported" })),
            json!({ "op": "seal", "name": "gus-staging-import" }),
        ],
    );
    assert!(!killed);
    let seal = replies[8]["ok"]["seal"].clone();
    let (replies, killed) = run(dir, None, &[open(), json!({ "op": "adopt", "from": "gus-staging-import", "reason": "import", "seal": seal }), json!({ "op": "settleImport" })]);
    assert!(!killed);
    (replies[1]["ok"]["recovery"].as_str().unwrap().to_string(), inst)
}

#[test]
fn a_put_back_killed_at_any_point_never_leaves_the_earlier_notebook_writable_with_its_old_device_and_counter() {
    for point in [None, Some("put-back:identity"), Some("switch:recorded"), Some("switch:old-moved"), Some("switch:new-moved")] {
        let dir = temp("put-back");
        let (recovery, inst) = notebook_with_import_copy(&dir);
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
            // Ended before the switch: the imported notebook is still in place, unchanged; start-up recovery repeats the put-back.
            assert_eq!(which, json!("imported"), "{point:?}");
            assert_eq!(device["counter"], json!(9));
            let copy = rusqlite::Connection::open(dir.join(&recovery)).unwrap();
            let d: String = copy.query_row("select json from t_meta where k = 'device'", [], |r| r.get(0)).unwrap();
            assert!(!d.contains("device-1"), "the copy already carries a fresh, never-used device");
            let w: String = copy.query_row("select json from t_meta where k = 'which'", [], |r| r.get(0)).unwrap();
            assert!(w.contains("before the import"), "the copy's records are as they were");
            assert_eq!(integrity(&dir, &recovery.trim_end_matches(".sqlite").to_string()), "ok");
        } else {
            assert_eq!(which, json!("before the import"), "{point:?}: the switch finishes on the next start");
            assert_ne!(device["deviceId"], json!("device-1"), "{point:?}: a new device identity");
            assert_eq!(device["counter"], json!(0), "{point:?}");
            assert_eq!(device["installationId"], json!(inst), "{point:?}: this installation's");
            assert_eq!(notebook["notebookId"], json!("nb-1"), "{point:?}: the same notebook");
            assert_eq!(notebook["createdAt"], json!("2026-01-01T00:00:00Z"));
            assert!(notebook["epoch"] != json!("epoch-old") && notebook["epoch"] != json!("epoch-import"), "{point:?}: a new epoch");
            // The imported notebook is kept in turn, as it was.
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

// ─── Sealed import switches (F2 W4 supplementary review B1; seal.rs) ───

fn staging_put(name: &str, key: &str, value: Value) -> Value {
    json!({ "op": "commit", "name": name, "commit": { "writes": [ { "op": "put", "table": "meta", "json": { "key": key, "value": value } } ] } })
}

/// A notebook ("before") and a candidate ("imported", not checkpointed: its
/// rows are still in the write-ahead log), with the candidate's seal.
fn notebook_and_sealed_candidate(dir: &Path) -> Value {
    let s = "gus-staging-import";
    let (replies, killed) = run(
        dir,
        None,
        &[
            open(),
            put_meta("which", json!("before the import")),
            json!({ "op": "open", "name": s, "decl": decl() }),
            staging_put(s, "notebook", json!({ "notebookId": "nb-1", "epoch": "e-1" })),
            staging_put(s, "which", json!("imported")),
            json!({ "op": "seal", "name": s }),
        ],
    );
    assert!(!killed);
    replies[5]["ok"]["seal"].clone()
}

fn adopt_sealed(seal: &Value) -> Value {
    json!({ "op": "adopt", "from": "gus-staging-import", "reason": "import", "seal": seal })
}

fn err_code(reply: &Value) -> String {
    reply["err"]["code"].as_str().unwrap_or("none").to_string()
}

#[test]
fn an_import_candidate_is_switched_in_only_if_it_is_still_exactly_the_state_that_was_sealed() {
    // Sealed with its rows in the log, switched in after the close checkpoints them: the same seal.
    let dir = temp("sealed-ok");
    let seal = notebook_and_sealed_candidate(&dir);
    let (r, _) = run(&dir, None, &[open(), adopt_sealed(&seal), json!({ "op": "seal", "name": "gus" })]);
    assert!(r[1]["ok"]["recovery"].as_str().unwrap().starts_with("gus.before-import-"));
    assert_eq!(r[2]["ok"]["seal"], seal, "the notebook in place has the candidate's seal");
    assert_eq!(meta(&dir, "which").unwrap(), json!("imported"));

    // Changed after sealing (same number of rows, a valid row): refused, notebook untouched, no gate.
    let dir = temp("sealed-changed");
    let seal = notebook_and_sealed_candidate(&dir);
    let (r, _) = run(&dir, None, &[open(), json!({ "op": "open", "name": "gus-staging-import", "decl": decl() }), staging_put("gus-staging-import", "which", json!("imported, then changed")), adopt_sealed(&seal), json!({ "op": "verifying" })]);
    assert_eq!(err_code(&r[3]), "changed");
    assert_eq!(r[4]["ok"], json!(false));
    assert_eq!(meta(&dir, "which").unwrap(), json!("before the import"));

    // Substituted: another database of the same shape copied over the candidate's file.
    let dir = temp("sealed-substituted");
    let seal = notebook_and_sealed_candidate(&dir);
    let other = "gus-staging-other";
    let (_, _) = run(&dir, None, &[json!({ "op": "open", "name": other, "decl": decl() }), staging_put(other, "notebook", json!({ "notebookId": "nb-2", "epoch": "e-1" })), staging_put(other, "which", json!("imported")), json!({ "op": "close", "name": other })]);
    for suffix in ["-wal", "-shm"] {
        let _ = std::fs::remove_file(dir.join(format!("gus-staging-import.sqlite{suffix}")));
    }
    std::fs::copy(dir.join(format!("{other}.sqlite")), dir.join("gus-staging-import.sqlite")).unwrap();
    let (r, _) = run(&dir, None, &[open(), adopt_sealed(&seal)]);
    assert_eq!(err_code(&r[1]), "changed");
    assert_eq!(meta(&dir, "which").unwrap(), json!("before the import"));

    // Damaged bytes in the candidate's file: never switched in.
    let dir = temp("sealed-damaged");
    let seal = notebook_and_sealed_candidate(&dir);
    run(&dir, None, &[json!({ "op": "open", "name": "gus-staging-import", "decl": decl() }), json!({ "op": "close", "name": "gus-staging-import" })]);
    let path = dir.join("gus-staging-import.sqlite");
    let mut bytes = std::fs::read(&path).unwrap();
    let text = String::from_utf8_lossy(&bytes).to_string();
    let at = text.find("imported").expect("the row is in the file once checkpointed");
    bytes[at] = b'X';
    std::fs::write(&path, &bytes).unwrap();
    let (r, _) = run(&dir, None, &[open(), adopt_sealed(&seal), json!({ "op": "verifying" })]);
    assert_ne!(err_code(&r[1]), "none", "a damaged candidate isn't switched in");
    assert_eq!(meta(&dir, "which").unwrap(), json!("before the import"));

    // Without a seal, an import is never switched in.
    let dir = temp("sealed-none");
    notebook_and_sealed_candidate(&dir);
    let (r, _) = run(&dir, None, &[open(), json!({ "op": "adopt", "from": "gus-staging-import", "reason": "import" })]);
    assert_eq!(err_code(&r[1]), "unsealed");
    assert_eq!(meta(&dir, "which").unwrap(), json!("before the import"));
}

#[test]
fn after_a_sealed_switch_only_run_records_are_written_until_the_import_is_settled_even_across_a_restart() {
    let dir = temp("gate");
    let seal = notebook_and_sealed_candidate(&dir);
    run(&dir, None, &[open(), adopt_sealed(&seal)]);
    let run_row = json!({ "op": "commit", "name": "gus", "commit": { "writes": [ { "op": "put", "table": "runs", "json": { "id": "run-1", "state": "committed" } } ] } });
    // A new process: the gate is still there.
    let (r, _) = run(&dir, None, &[open(), json!({ "op": "verifying" }), put_meta("which", json!("written too early")), run_row.clone(), json!({ "op": "seal", "name": "gus" })]);
    assert_eq!(r[1]["ok"], json!(true));
    assert_eq!(err_code(&r[2]), "verifying");
    assert_eq!(err_code(&r[3]), "none", "the import's own run record is written");
    assert_eq!(r[4]["ok"]["seal"], seal, "a run record doesn't change the seal");
    assert_eq!(meta(&dir, "which").unwrap(), json!("imported"));
    // Nor any exceptional operation that would change the notebook or its recovery information.
    let copy = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).find(|n| n.starts_with("gus.before-import-") && n.ends_with(".sqlite")).unwrap();
    let (r, _) = run(&dir, None, &[
        open(),
        json!({ "op": "commit", "name": "gus", "commit": { "setVersion": 2, "writes": [] } }),
        json!({ "op": "open", "name": "gus-staging-restore", "decl": decl() }),
        json!({ "op": "adopt", "from": "gus-staging-restore" }),
        json!({ "op": "removeRecoveryCopy", "file": copy }),
        json!({ "op": "seal", "name": "gus" }),
    ]);
    assert_eq!(err_code(&r[1]), "verifying", "a storage-version change");
    assert_eq!(err_code(&r[3]), "verifying", "a restore switched in");
    assert_eq!(err_code(&r[4]), "verifying", "the recovery copy removed");
    assert!(dir.join(&copy).exists());
    assert_eq!(r[5]["ok"]["seal"], seal, "the notebook in place is still the sealed candidate");
    let (r, _) = run(&dir, None, &[open(), json!({ "op": "settleImport" }), put_meta("which", json!("written after")), json!({ "op": "verifying" })]);
    assert_eq!(err_code(&r[2]), "none");
    assert_eq!(r[3]["ok"], json!(false));
    let (r, _) = run(&dir, None, &[json!({ "op": "verifying" })]);
    assert_eq!(r[0]["ok"], json!(false), "settled for good");
}

#[test]
fn a_sealed_switch_killed_at_any_point_leaves_one_notebook_whole_and_the_gate_standing_once_it_was_recorded() {
    for point in ["seal:checked", "seal:gated", "switch:recorded", "switch:old-moved", "switch:new-moved"] {
        let dir = temp("sealed-kill");
        let seal = notebook_and_sealed_candidate(&dir);
        let (_, killed) = run(&dir, Some(point), &[open(), adopt_sealed(&seal)]);
        assert!(killed, "{point}");
        let which = meta(&dir, "which").unwrap();
        let (r, _) = run(&dir, None, &[open(), json!({ "op": "verifying" }), json!({ "op": "seal", "name": "gus" }), put_meta("which", json!("written too early"))]);
        let gated = point != "seal:checked";
        assert_eq!(r[1]["ok"], json!(gated), "{point}: the gate is recorded before the switch");
        if point.starts_with("switch:") {
            // The recorded switch finishes going forwards: the very candidate that was sealed.
            assert_eq!(which, json!("imported"), "{point}");
            assert_eq!(r[2]["ok"]["seal"], seal, "{point}");
        } else {
            assert_eq!(which, json!("before the import"), "{point}");
        }
        if gated {
            assert_eq!(err_code(&r[3]), "verifying", "{point}: nothing ordinary is written before the run is settled");
        } else {
            // Ended before the gate: no switch, the notebook as it was (the run is recovered as failed).
            assert_eq!(err_code(&r[3]), "none", "{point}");
        }
        assert_eq!(integrity(&dir, "gus"), "ok", "{point}");
    }
}

// ─── Kept-whole rows written one at a time (F2 W4 review 2, option 2) ───

fn keep_whole_setup(dir: &Path) -> Vec<Value> {
    let scratch_decl = json!({ "version": 1, "tables": [ { "name": "mepRows", "key": "k" } ] });
    let staging_decl = json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "legacyRecords", "key": "id", "record": true }, { "name": "importMap", "key": "id", "record": true } ] });
    // Rows with awkward content: nested lists and objects, non-ASCII text, numbers, nulls, a large field.
    let rows: Vec<Value> = (0..7)
        .map(|i| json!({ "id": format!("n{i}"), "text": format!("prép {i} ✓ \"quoted\"\n{}", "x".repeat(i * 3000)), "workplace": i % 2 == 0, "nested": { "a": [1, 2.5, { "b": null }], "c": "é" }, "kitchenId": "k1" }))
        .collect();
    let mut messages = vec![json!({ "op": "open", "name": "gus-staging-mep-k", "decl": scratch_decl }), json!({ "op": "open", "name": "gus-staging-import-k", "decl": staging_decl })];
    for (i, r) in rows.iter().enumerate() {
        messages.push(json!({ "op": "commit", "name": "gus-staging-mep-k", "commit": { "writes": [ { "op": "put", "table": "mepRows", "json": { "k": format!("notes/{i:010}"), "t": "notes", "s": i, "g": null, "row": r } } ] } }));
    }
    messages.push(json!({ "op": "commit", "name": "gus-staging-import-k", "commit": { "writes": [
        { "op": "put", "table": "meta", "json": { "key": "device", "value": { "deviceId": "d1", "counter": 10 } } },
        { "op": "put", "table": "meta", "json": { "key": "notebook", "value": { "notebookId": "nb", "epoch": "e1" } } },
    ] } }));
    let (_, killed) = run(dir, None, &messages);
    assert!(!killed);
    rows
}

fn keep_whole_messages() -> Vec<Value> {
    vec![
        json!({ "op": "open", "name": "gus-staging-mep-k", "decl": { "version": 1, "tables": [ { "name": "mepRows", "key": "k" } ] } }),
        json!({ "op": "open", "name": "gus-staging-import-k", "decl": { "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "legacyRecords", "key": "id", "record": true }, { "name": "importMap", "key": "id", "record": true } ] } }),
        json!({ "op": "mepKeepWhole", "request": {
            "scratch": "gus-staging-mep-k", "staging": "gus-staging-import-k", "runId": "run-1",
            "namespace": "c6f4e2a8-3b1d-4c55-9f0e-7a2d8b6e1c94", "mappedKind": { "kitchens": "kitchens" }, "noKitchen": "none",
            "table": { "table": "notes", "reason": "no-equivalent", "plannedFor": { "otherwise": "F3" },
                       "mark": { "field": "workplace", "whenTrue": "workplace", "whenFalse": "personal", "otherwise": "unknown", "whenAbsent": "unknown" },
                       "links": [ { "field": "kitchenId", "target": "kitchens" } ] },
            "limit": 2000 } }),
    ]
}

fn staging_state(dir: &Path) -> (Vec<Value>, i64, u64) {
    let mut s = Store::new(dir).unwrap();
    s.open("gus-staging-import-k", serde_json::from_value(json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "legacyRecords", "key": "id", "record": true }, { "name": "importMap", "key": "id", "record": true } ] })).unwrap()).unwrap();
    let legacy = s.all("gus-staging-import-k", "legacyRecords").unwrap().rows.into_iter().map(|r| r.json).collect();
    let (maps, _) = s.count("gus-staging-import-k", "importMap").unwrap();
    let counter = s.get("gus-staging-import-k", "meta", "device").unwrap().unwrap().json["value"]["counter"].as_u64().unwrap();
    (legacy, maps, counter)
}

#[test]
fn kept_whole_rows_written_one_at_a_time_are_one_transaction_a_piece_and_preserved_exactly() {
    // Ended part-way through a piece's rows, or after them and before the commit: none of the piece is there.
    for (point, count) in [("keep-whole:row", "3"), ("commit:written", "1")] {
        let dir = temp("keep-whole-kill");
        keep_whole_setup(&dir);
        let (_, killed) = run_with(&dir, &[("GUS_KILL_AT", point), ("GUS_KILL_COUNT", count)], &keep_whole_messages());
        assert!(killed, "{point}");
        let (legacy, maps, counter) = staging_state(&dir);
        assert_eq!((legacy.len(), maps, counter), (0, 0, 10), "{point}: nothing of the piece, the device as it was");
        assert_eq!(integrity(&dir, "gus-staging-import-k"), "ok", "{point}");
    }
    // Uninterrupted: every row kept exactly as it was in the file, with its map entry and a dot each.
    let dir = temp("keep-whole");
    let rows = keep_whole_setup(&dir);
    let (replies, killed) = run(&dir, None, &keep_whole_messages());
    assert!(!killed);
    assert_eq!(replies[2]["ok"]["rows"], json!(7));
    assert_eq!(replies[2]["ok"]["next"], Value::Null);
    let (legacy, maps, counter) = staging_state(&dir);
    assert_eq!((legacy.len(), maps, counter), (7, 7, 24), "two dots a row");
    for r in &rows {
        let kept = legacy.iter().find(|l| l["sourceId"] == r["id"]).unwrap();
        assert_eq!(&kept["data"], r, "the row exactly as it was");
        assert_eq!(kept["links"][0]["resolution"], json!("not in the backup"));
    }
    // Deterministic: the same piece again gives the same ids.
    let ids: Vec<Value> = legacy.iter().map(|l| l["id"].clone()).collect();
    let dir2 = temp("keep-whole-again");
    keep_whole_setup(&dir2);
    run(&dir2, None, &keep_whole_messages());
    let (again, _, _) = staging_state(&dir2);
    assert_eq!(again.iter().map(|l| l["id"].clone()).collect::<Vec<_>>(), ids);
}
