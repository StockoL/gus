// Durable jobs (F1-10, F1-19; W11.1–W11.3), with the media check as the job.
// Needs the test build: cargo test -p gus-store --features test-hooks
#![cfg(feature = "test-hooks")]

use gus_store::*;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

fn decl() -> Decl {
    serde_json::from_value(json!({ "version": 1, "tables": [ { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" } ] })).unwrap()
}

fn temp(label: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("gus-jobs-{label}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// A notebook with `n` stored files of `size` bytes, one damaged and one missing.
fn notebook(label: &str, n: usize, size: usize) -> (PathBuf, Vec<String>) {
    let dir = temp(label);
    let mut s = Store::new(&dir).unwrap();
    s.open("gus", decl()).unwrap();
    let mut hashes = vec![];
    let mut writes = vec![];
    for i in 0..n {
        let mut bytes = vec![(i % 251) as u8; size];
        bytes[..8].copy_from_slice(&(i as u64).to_le_bytes());
        let info = s.put_blob(&bytes).unwrap();
        writes.push(WriteOp::Put { table: "blobs".into(), json: json!({ "hash": info.hash, "size": size }) });
        hashes.push(info.hash);
    }
    s.commit("gus", Commit { writes, ..Default::default() }).unwrap();
    hashes.sort();
    // Damage one file, remove another: the job must find both.
    let path = |h: &str| dir.join("media").join(&h[..2]).join(h);
    std::fs::write(path(&hashes[3]), b"not what it was").unwrap();
    std::fs::remove_file(path(&hashes[7])).unwrap();
    s.close("gus");
    (dir, hashes)
}

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        let target = to.join(e.file_name());
        if e.file_type().unwrap().is_dir() { copy_dir(&e.path(), &target) } else { std::fs::copy(e.path(), target).unwrap(); }
    }
}

/// Runs the storage core as its own process: opens the notebook, sends `first`,
/// then asks after the job until it's finished or the process has been killed.
fn run_job(dir: &Path, env: &[(&str, &str)], first: Value) -> (Option<Value>, bool) {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_gus-store-cli"));
    cmd.arg(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    for (k, v) in env {
        cmd.env(k, v);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = cmd.spawn().unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    let mut ask = |m: Value| -> Option<Value> {
        writeln!(stdin, "{m}").ok()?;
        stdin.flush().ok()?;
        let mut line = String::new();
        if out.read_line(&mut line).ok()? == 0 { return None; }
        serde_json::from_str(&line).ok()
    };
    let mut last = None;
    let id = (|| {
        ask(json!({ "id": 0, "op": "open", "name": "gus", "decl": decl() }))?;
        let r = ask(first)?;
        let job = if r["ok"].is_array() { r["ok"][0].clone() } else { r["ok"].clone() };
        last = Some(job.clone());
        job["id"].as_str().map(str::to_string)
    })();
    if let Some(id) = id {
        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(60) {
            let Some(r) = ask(json!({ "id": 2, "op": "job", "name": "gus", "job": id })) else { break };
            last = Some(r["ok"].clone());
            if r["ok"]["state"] != "running" { break; }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    drop(stdin);
    let killed = !child.wait().unwrap().success();
    (last, killed)
}

fn start() -> Value { json!({ "id": 1, "op": "startJob", "name": "gus", "kind": "verifyMedia" }) }
fn resume() -> Value { json!({ "id": 1, "op": "resumeJobs", "name": "gus" }) }

fn finished(job: &Value) -> (i64, i64, Vec<String>, Vec<String>) {
    let list = |k: &str| { let mut v: Vec<String> = serde_json::from_value(job["result"][k].clone()).unwrap(); v.sort(); v };
    assert_eq!(job["state"], "finished", "{job}");
    (job["done"].as_i64().unwrap(), job["total"].as_i64().unwrap(), list("damaged"), list("missing"))
}

#[test]
fn killed_at_five_points_and_restarted_it_resumes_and_finishes_as_an_uninterrupted_job_would() {
    let (base, hashes) = notebook("w11-1", 40, 4096);
    let clean = temp("w11-1-clean");
    copy_dir(&base, &clean);
    let (job, killed) = run_job(&clean, &[], start());
    assert!(!killed);
    let expected = finished(&job.unwrap());
    assert_eq!(expected, (40, 40, vec![hashes[3].clone()], vec![hashes[7].clone()]));

    for (point, count) in [("job:started", "1"), ("job:checked", "1"), ("job:checked", "17"), ("job:saved", "25"), ("job:finishing", "1"), ("job:finished", "1")] {
        let dir = temp("w11-1-kill");
        copy_dir(&base, &dir);
        let (_, killed) = run_job(&dir, &[("GUS_KILL_AT", point), ("GUS_KILL_COUNT", count)], start());
        assert!(killed, "{point} #{count}");
        // The next start resumes it (or, killed before it was recorded, it's simply started again).
        let (job, killed) = run_job(&dir, &[], resume());
        assert!(!killed);
        let job = match job {
            Some(j) if j.get("id").is_some() => j,
            _ => run_job(&dir, &[], start()).0.unwrap(),
        };
        let job = if job["state"] == "running" { run_job(&dir, &[], resume()).0.unwrap() } else { job };
        assert_eq!(finished(&job), expected, "{point} #{count}: the same result as never interrupted");
    }
}

#[test]
fn cancelled_it_stops_within_two_seconds_leaving_only_whole_items_counted() {
    let (dir, _) = notebook("w11-2", 60, 4 << 20);
    let mut s = Store::new(&dir).unwrap();
    s.open("gus", decl()).unwrap();
    let job = s.start_job("gus", "verifyMedia").unwrap();
    std::thread::sleep(Duration::from_millis(300));
    let asked = Instant::now();
    s.cancel_job("gus", &job.id).unwrap();
    s.wait_for_jobs();
    let took = asked.elapsed();
    assert!(took < Duration::from_secs(2), "stopped in {took:?}");
    let after = s.job("gus", &job.id).unwrap().unwrap();
    assert_eq!(after.state, "cancelled");
    assert!(after.done < 60, "it was stopped part-way ({} of 60)", after.done);
    // What it counted, it finished: the damaged file is listed only if it was reached.
    let reached = after.done > 3;
    assert_eq!(after.result["damaged"].as_array().unwrap().len(), usize::from(reached));
    // Started again later, it runs from the start and finishes.
    let again = s.start_job("gus", "verifyMedia").unwrap();
    assert_ne!(again.id, job.id);
    s.wait_for_jobs();
    assert_eq!(s.job("gus", &again.id).unwrap().unwrap().state, "finished");
}

#[test]
fn the_foreground_keeps_confirming_writes_while_a_job_runs() {
    let (dir, _) = notebook("w11-3", 60, 4 << 20);
    let mut s = Store::new(&dir).unwrap();
    s.open("gus", decl()).unwrap();
    let job = s.start_job("gus", "verifyMedia").unwrap();
    let mut slowest = Duration::ZERO;
    let mut n = 0;
    let started = Instant::now();
    while s.job("gus", &job.id).unwrap().unwrap().state == "running" && started.elapsed() < Duration::from_secs(60) {
        let t = Instant::now();
        let r = s.commit("gus", Commit { writes: vec![WriteOp::Put { table: "meta".into(), json: json!({ "key": format!("order-{n}"), "value": n }) }], ..Default::default() }).unwrap();
        assert!(matches!(r, CommitResult::Ok { .. }));
        slowest = slowest.max(t.elapsed());
        n += 1;
        std::thread::sleep(Duration::from_millis(25));
    }
    s.wait_for_jobs();
    assert!(n > 5, "the job ran long enough to measure ({n} writes)");
    assert!(slowest < Duration::from_millis(500), "slowest confirmed write during the job: {slowest:?}");
    eprintln!("W11.3: {n} confirmed writes during the job, slowest {slowest:?}");
    // Every one is there.
    for i in 0..n {
        assert!(s.get("gus", "meta", &format!("order-{i}")).unwrap().is_some());
    }
}
