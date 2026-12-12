// Large backups through the storage core (F1_PLAN §6 step 5): 500 MB of media,
// backed up and restored each in a fresh process, with that process's peak
// memory. Earlier measurement through Rust: about 240 MB to back up 500 MB
// (docs/gus/reports/06B-FOLLOWUP-2.md §2). A measurement, not a routine test:
//   cargo test -p gus-store --release --features test-hooks --test measure -- --ignored --nocapture
#![cfg(feature = "test-hooks")]

use gus_store::*;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::Instant;

fn decl() -> Decl {
    serde_json::from_value(json!({ "version": 1, "tables": [
        { "name": "meta", "key": "key" }, { "name": "blobs", "key": "hash" }, { "name": "mediaRecords", "key": "id" } ] })).unwrap()
}

/// One fresh storage-core process: sends the messages and answers the replies.
fn session(dir: &Path, messages: &[Value]) -> Vec<Value> {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_gus-store-cli"));
    cmd.arg(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = cmd.spawn().unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut out = BufReader::new(child.stdout.take().unwrap());
    let replies = messages.iter().map(|m| {
        writeln!(stdin, "{m}").unwrap();
        stdin.flush().unwrap();
        let mut line = String::new();
        out.read_line(&mut line).unwrap();
        serde_json::from_str(&line).unwrap()
    }).collect();
    drop(stdin);
    child.wait().unwrap();
    replies
}

#[test]
#[ignore]
fn back_up_and_restore_500_mb() {
    const FILES: usize = 100;
    const SIZE: usize = 5 << 20;
    let root = std::env::temp_dir().join(format!("gus-measure-{}", std::process::id()));
    let (dir, restored) = (root.join("notebook"), root.join("restored"));
    std::fs::create_dir_all(&restored).unwrap();
    {
        let mut s = Store::new(&dir).unwrap();
        s.open("gus", decl()).unwrap();
        let mut writes = vec![WriteOp::Put { table: "meta".into(), json: json!({ "key": "notebook", "value": { "notebookId": "n", "epoch": "e", "createdAt": "2026-12-12T00:00:00Z" } }) }];
        for i in 0..FILES {
            let mut bytes = vec![0u8; SIZE];
            // Not compressible: like photos.
            let mut x = (i as u64 + 1).wrapping_mul(0x9E37_79B9_7F4A_7C15);
            for b in bytes.iter_mut() {
                x ^= x << 13;
                x ^= x >> 7;
                x ^= x << 17;
                *b = x as u8;
            }
            let info = s.put_blob(&bytes).unwrap();
            writes.push(WriteOp::Put { table: "blobs".into(), json: json!({ "hash": info.hash, "size": SIZE, "type": "image/jpeg" }) });
            writes.push(WriteOp::Put { table: "mediaRecords".into(), json: json!({ "id": format!("m{i}"), "blobHash": info.hash }) });
        }
        s.commit("gus", Commit { writes, ..Default::default() }).unwrap();
        s.close("gus");
    }
    let zip = root.join("big.zip");
    let open = json!({ "id": 0, "op": "open", "name": "gus", "decl": decl() });
    let write = json!({ "id": 1, "op": "writeBackup", "request": { "name": "gus", "out": zip, "tables": ["mediaRecords"], "mediaTable": "mediaRecords", "mediaField": "blobHash",
        "blobsTable": "blobs", "metaTable": "meta", "appVersion": "measure", "schemaVersion": 1, "createdAt": "2026-12-12T00:00:00Z" } });
    let peak = json!({ "id": 2, "op": "testPeakMemory" });

    let idle = session(&dir, &[peak.clone()])[0]["ok"]["peakBytes"].as_u64().unwrap();
    let t = Instant::now();
    let r = session(&dir, &[open, write, peak.clone()]);
    let backup_s = t.elapsed().as_secs_f64();
    assert!(r[1].get("ok").is_some(), "{}", r[1]);
    let backup_peak = r[2]["ok"]["peakBytes"].as_u64().unwrap();

    let read = json!({ "id": 1, "op": "readBackup", "request": { "path": zip, "maxSchema": 1, "tables": ["mediaRecords"] } });
    let t = Instant::now();
    let r = session(&restored, &[read, peak]);
    let restore_s = t.elapsed().as_secs_f64();
    assert_eq!(r[0]["ok"]["mediaRestored"], FILES, "{}", r[0]);
    let restore_peak = r[1]["ok"]["peakBytes"].as_u64().unwrap();

    let mb = |b: u64| b as f64 / 1_000_000.0;
    eprintln!(
        "500 MB ({FILES} x {} MB, incompressible): zip {:.0} MB\n  back up: {backup_s:.1} s, peak working set {:.0} MB\n  restore: {restore_s:.1} s, peak working set {:.0} MB\n  (an idle storage-core process: {:.0} MB)",
        SIZE >> 20, mb(std::fs::metadata(&zip).unwrap().len()), mb(backup_peak), mb(restore_peak), mb(idle)
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// Writes `size` incompressible bytes straight into the content store, hashing
/// as it goes (a 4.6 GB file never in memory). Answers its hash.
fn big_blob(dir: &Path, size: u64, seed: u64) -> String {
    use sha2::{Digest, Sha256};
    let tmp = dir.join("media").join("tmp").join(format!("big-{seed}"));
    std::fs::create_dir_all(tmp.parent().unwrap()).unwrap();
    let mut f = std::io::BufWriter::with_capacity(1 << 20, std::fs::File::create(&tmp).unwrap());
    let mut h = Sha256::new();
    let mut x = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
    let mut buf = vec![0u8; 1 << 20];
    let mut left = size;
    while left > 0 {
        for c in buf.chunks_exact_mut(8) {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            c.copy_from_slice(&x.to_le_bytes());
        }
        let n = left.min(buf.len() as u64) as usize;
        h.update(&buf[..n]);
        f.write_all(&buf[..n]).unwrap();
        left -= n as u64;
    }
    f.flush().unwrap();
    drop(f);
    let hash = hex(&h.finalize());
    let path = dir.join("media").join(&hash[..2]).join(&hash);
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::rename(&tmp, &path).unwrap();
    hash
}

/// A real archive over 4 GiB (F1 correction, §4): one entry over 4 GiB, one that
/// starts past 4 GiB, and 66,000 small ones (more than a 16-bit count holds).
/// Backed up, read back, then restored in a fresh process, with peak memory.
/// About 14 GB of disk; put it on a roomy drive with GUS_MEASURE_DIR:
///   GUS_MEASURE_DIR=F:\somewhere cargo test -p gus-store --release --features test-hooks --test measure over_4_gib -- --ignored --nocapture
#[test]
#[ignore]
fn back_up_and_restore_over_4_gib_and_66000_entries() {
    const LARGE: u64 = 4_600_000_000; // > u32::MAX (4,294,967,295)
    const AFTER: u64 = 400_000_000;
    // GUS_MEASURE_SMALL=0 measures the two large files alone.
    let small: usize = std::env::var("GUS_MEASURE_SMALL").ok().and_then(|n| n.parse().ok()).unwrap_or(66_000);
    let base = std::env::var_os("GUS_MEASURE_DIR").map(std::path::PathBuf::from).unwrap_or_else(std::env::temp_dir);
    let root = base.join(format!("gus-measure-zip64-{}", std::process::id()));
    let (dir, restored) = (root.join("notebook"), root.join("restored"));
    std::fs::create_dir_all(&restored).unwrap();
    let t = Instant::now();
    let (large, after) = {
        let mut s = Store::new(&dir).unwrap();
        s.open("gus", decl()).unwrap();
        let mut writes = vec![WriteOp::Put { table: "meta".into(), json: json!({ "key": "notebook", "value": { "notebookId": "n", "epoch": "e", "createdAt": "2026-12-12T00:00:00Z" } }) }];
        let add = |hash: &str, size: u64, i: usize, writes: &mut Vec<WriteOp>| {
            writes.push(WriteOp::Put { table: "blobs".into(), json: json!({ "hash": hash, "size": size, "type": "video/mp4" }) });
            writes.push(WriteOp::Put { table: "mediaRecords".into(), json: json!({ "id": format!("m{i:06}"), "blobHash": hash }) });
        };
        // Hash order decides zip order; whatever it is, the archive passes 4 GiB
        // before the index, so every later entry's position needs Zip64 too.
        let large = big_blob(&dir, LARGE, 1);
        let after = big_blob(&dir, AFTER, 2);
        add(&large, LARGE, 0, &mut writes);
        add(&after, AFTER, 1, &mut writes);
        for i in 0..small {
            use sha2::{Digest, Sha256};
            let bytes = format!("small {i}").into_bytes();
            let hash = hex(&Sha256::digest(&bytes));
            let path = dir.join("media").join(&hash[..2]).join(&hash);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, &bytes).unwrap();
            add(&hash, bytes.len() as u64, i + 2, &mut writes);
        }
        s.commit("gus", Commit { writes, ..Default::default() }).unwrap();
        s.close("gus");
        (large, after)
    };
    let setup_s = t.elapsed().as_secs_f64();

    let zip = root.join("big.zip");
    let open = json!({ "id": 0, "op": "open", "name": "gus", "decl": decl() });
    let write = json!({ "id": 1, "op": "writeBackup", "request": { "name": "gus", "out": zip, "tables": ["mediaRecords"], "mediaTable": "mediaRecords", "mediaField": "blobHash",
        "blobsTable": "blobs", "metaTable": "meta", "appVersion": "measure", "schemaVersion": 1, "createdAt": "2026-12-12T00:00:00Z" } });
    let peak = json!({ "id": 2, "op": "testPeakMemory" });
    let idle = session(&dir, &[peak.clone()])[0]["ok"]["peakBytes"].as_u64().unwrap();

    let t = Instant::now();
    let r = session(&dir, &[open, write, peak.clone()]);
    let backup_s = t.elapsed().as_secs_f64();
    assert_eq!(r[1]["ok"]["readBack"], "structural", "{}", r[1]);
    let backup_peak = r[2]["ok"]["peakBytes"].as_u64().unwrap();
    let zip_len = std::fs::metadata(&zip).unwrap().len();
    assert!(zip_len > u32::MAX as u64, "the archive is over 4 GiB ({zip_len})");

    let read = json!({ "id": 1, "op": "readBackup", "request": { "path": zip, "maxSchema": 1, "tables": ["mediaRecords"] } });
    let t = Instant::now();
    let r = session(&restored, &[read, peak]);
    let restore_s = t.elapsed().as_secs_f64();
    assert_eq!(r[0]["ok"]["mediaRestored"], small + 2, "{}", r[0].to_string().chars().take(400).collect::<String>());
    let restore_peak = r[1]["ok"]["peakBytes"].as_u64().unwrap();

    // The restored large files hash to their names (streamed).
    let check = Store::new(&restored).unwrap();
    assert_eq!(check.check_blob(&large).unwrap(), Some((LARGE, true)));
    assert_eq!(check.check_blob(&after).unwrap(), Some((AFTER, true)));

    let mb = |b: u64| b as f64 / 1_000_000.0;
    eprintln!(
        "Over 4 GiB: one {:.0} MB entry, one {:.0} MB entry, {small} small entries; zip {:.0} MB (setup {setup_s:.0} s)\n  back up + structural read-back: {backup_s:.1} s, peak working set {:.0} MB\n  restore: {restore_s:.1} s, peak working set {:.0} MB\n  (an idle storage-core process: {:.0} MB)",
        mb(LARGE), mb(AFTER), mb(zip_len), mb(backup_peak), mb(restore_peak), mb(idle)
    );
    let _ = std::fs::remove_dir_all(&root);
}
