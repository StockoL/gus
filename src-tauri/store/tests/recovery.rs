// Recovery-copy retention (F2 W3; D165 obligation 1): every copy is listed
// with what removing it would actually free, copies are kept whatever their
// age or number, only a named copy can be removed, its media go only at the
// next cleanup, and cleanup removes nothing when a reference can't be read.

use gus_store::*;
use std::path::{Path, PathBuf};
use std::time::Duration;

fn temp(label: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("gus-recovery-{label}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    std::fs::create_dir_all(d.join("media").join("tmp")).unwrap();
    d
}

/// A database file whose `blobs` table refers to `hashes` (the shape the core writes).
fn database(dir: &Path, file: &str, hashes: &[&str]) {
    let c = rusqlite::Connection::open(dir.join(file)).unwrap();
    c.execute_batch("create table t_blobs(k text primary key, rev integer, json text)").unwrap();
    for h in hashes {
        c.execute("insert into t_blobs values(?1, 1, '{}')", [h]).unwrap();
    }
}

fn blob(store: &Store, fill: u8, size: usize) -> String {
    store.put_blob(&vec![fill; size]).unwrap().hash
}

#[test]
fn each_copy_says_what_removing_it_would_free_and_only_that_goes_at_the_next_cleanup() {
    let dir = temp("listing");
    let store = Store::new(&dir).unwrap();
    let (a, c, d) = (blob(&store, 1, 1000), blob(&store, 2, 2000), blob(&store, 3, 3000));
    database(&dir, "gus.sqlite", &[&a]);
    database(&dir, "gus.before-restore-1000.sqlite", &[&a, &c]); // shares A with the notebook and C with the next copy
    database(&dir, "gus.before-import-2000.sqlite", &[&c, &d]); // D is only here
    database(&dir, "gus.pre-upgrade-v4-3.sqlite", &[]);

    let mut store = Store::new(&dir).unwrap();
    let listing = store.recovery_copies().unwrap();
    assert_eq!(listing.media_unknown, None);
    let by: Vec<(&str, &str, Option<u64>, Option<u64>)> = listing.copies.iter().map(|c| (c.file.as_str(), c.reason.as_str(), c.reclaimable_files, c.reclaimable_bytes)).collect();
    assert_eq!(
        by,
        vec![
            ("gus.before-restore-1000.sqlite", "restore", Some(0), Some(0)),
            ("gus.before-import-2000.sqlite", "import", Some(1), Some(3000)),
            ("gus.pre-upgrade-v4-3.sqlite", "pre-upgrade", Some(0), Some(0)),
        ]
    );
    assert!(listing.copies.iter().all(|c| c.database_bytes > 0));
    assert_eq!(listing.copies[2].storage_version, Some(4));

    // Kept indefinitely: cleanup and a restart leave every copy, however old.
    assert_eq!(store.sweep(Duration::ZERO).unwrap(), Vec::<String>::new());
    drop(store);
    let mut store = Store::new(&dir).unwrap();
    assert_eq!(store.recovery_copies().unwrap().copies.len(), 3);

    // Only a recovery copy can be removed here.
    for not in ["gus.sqlite", "gus-staging-x.sqlite", "../gus.before-import-2000.sqlite", "gus.before-import-9.sqlite"] {
        assert!(store.remove_recovery_copy(not).is_err(), "{not}");
    }
    assert!(dir.join("gus.sqlite").exists());

    // Removing one frees nothing at once; the next cleanup takes only what was its alone.
    store.remove_recovery_copy("gus.before-import-2000.sqlite").unwrap();
    assert!(!dir.join("gus.before-import-2000.sqlite").exists());
    assert!(store.has_blob(&d));
    assert_eq!(store.sweep(Duration::ZERO).unwrap(), vec![d.clone()]);
    assert!(store.has_blob(&a) && store.has_blob(&c) && !store.has_blob(&d));
    // C is now only in the restore copy: its listing says so.
    let listing = store.recovery_copies().unwrap();
    assert_eq!(listing.copies[0].reclaimable_files, Some(1));
}

#[test]
fn when_a_database_cant_be_read_media_arent_counted_and_cleanup_removes_nothing() {
    let dir = temp("unreadable");
    let store = Store::new(&dir).unwrap();
    let (a, d) = (blob(&store, 1, 1000), blob(&store, 3, 3000));
    database(&dir, "gus.sqlite", &[&a]);
    database(&dir, "gus.before-restore-1000.sqlite", &[&d]);
    std::fs::write(dir.join("gus-staging-broken.sqlite"), b"this is not a database at all, not even close").unwrap();
    let orphan = blob(&store, 9, 500);

    let store = Store::new(&dir).unwrap();
    let listing = store.recovery_copies().unwrap();
    assert!(listing.media_unknown.as_deref().unwrap_or("").contains("gus-staging-broken.sqlite"), "{:?}", listing.media_unknown);
    assert_eq!(listing.copies.len(), 1);
    assert_eq!((listing.copies[0].reclaimable_files, listing.copies[0].reclaimable_bytes), (None, None));

    let refused = store.sweep(Duration::ZERO).unwrap_err();
    assert_eq!(refused.code, "cleanup-refused");
    assert!(store.has_blob(&orphan) && store.has_blob(&d) && store.has_blob(&a), "nothing removed");
}
