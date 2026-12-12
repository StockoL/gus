# F1 corrective completion report

**12 Dec 2026.** For Louis and the independent reviewer. This answers "F1: Independent implementation review outcome", §§2–7. Decisions made under the corrective authorisation are recorded as D163. Nothing in F2 has been started. Nothing has been pushed, launched in production or migrated.

## 1. Summary

| Item | Outcome |
| --- | --- |
| Media memory (defect) | **Resolved.** No media bytes enter the page for metadata, counts, keys, integrity checks (shallow or deep), cleanup, backup, check, restore or the Mep import's recovery copy. A regression test fails if any of them fetches a file. Measured end to end (`gus.exe` and its WebView2 processes) with 1 GB of media: backing up peaked at 1,654 MB before and 284 MB after; checking at 1,825 MB and 326 MB; restoring at 1,772 MB and 318 MB (§5) |
| Recovery copies and cleanup (defect) | **Resolved.** Cleanup counts every database file, recovery copies included, and removes nothing if one can't be read. Regression tests show recovery copies stay usable after a sweep. Retention policy scheduled in F2 |
| Zip64 | **Resolved: genuine Zip64 support**, within the correction. My earlier statement was wrong (F1-REVIEW §2.3, now corrected). Every backup is now read back by the restore parser before it's kept. Real 5.0 GB archive written, read back and restored |
| Coordination | Clarified (§4). Web Locks are shared by an installation's windows: shown by a new journey. No material defect; nothing new built |
| New finding | Adding files *from the page* holds their bodies in WebView2's browser process (about 4.3 GB for 100 × 10 MB in one session), before and after the correction. Not in backup, check or restore. Native file intake scheduled (F2, F3) |
| Estimate | Within the accepted half unit. Zip64 added no material increase |

## 2. Implementation changes

| Commit | What |
| --- | --- |
| `9b9cf05` | Cleanup counts every `*.sqlite` file and refuses (`cleanup-refused`) if one can't be read. Streamed file check (`check_blob`), so `verify_blob` no longer reads a whole file into memory |
| `8e64b5b` | Zip64 in the core's reader. Structural read-back before rename. `too-large` refusal in the in-page reader. Tests: `store/tests/backup.rs`, the over-4 GiB run in `store/tests/measure.rs`, a cross-reader test in `fileBackup.test.ts` |
| `1537135` | `blobs` rows carry metadata only. `getBlob` is explicit and per file. `checkBlobs` is native (stat, or a streamed hash when deep). `count()` is one core call. Integrity, the Mep stage check and the reference writer were changed to match. The Mep recovery copy became `copyNotebook` (records only; media shared). `mediaMemory.test.ts` |
| `608d799`, `141ad37`, `627559c` | Journey: the notebook lock in one window excludes the others. Memory measurement journey (`e2e/memory.spec.ts`). Documents, D163, the F2 schedule |
| `31749b7`, `e1a65f3` | Versions 0.1.2 and 0.1.3, for the session's installers A and B |

Files changed in the implementation: `src-tauri/store/src/{lib,backup,protocol}.rs`; `src/data/store/{database,engine,tauriEngine}.ts`; `src/data/{integrity,mediaStore,schema}.ts`; `src/data/backup/{fileBackup,format,readZip,writeBackup}.ts`; `src/data/mepImport/{commit,stage}.ts`; `src/app/migration/importMepBackup.ts`. No storage schema change, no backup format change and no new dependency.

## 3. The two defects and Zip64

### 3.1 Media memory

**Before.** Every read of `blobs` attached each file's bytes (`database.ts → hydrate`). `count()` and `primaryKeys()` read through `toArray()`. The deep integrity check hashed every file in the page. "Back up now", "Check a saved backup", "Restore", removing unused media and the Mep import each pulled the whole media collection into the WebView.

**Now.**
- A `blobs` row read back never has `blob`. The type says so (`BlobRow.blob?`: given only when writing).
- A transaction's own written rows are held without bytes too, so reads inside and outside a transaction agree.
- `mediaStore.getBlob(db, hash)` is the only way bytes reach the page: one file, one core call.
- `checkIntegrity` reads each file's presence and size from the file system (it now also catches a missing file, which it didn't before). With `deep`, the core hashes each file in 256 KB pieces (`Store::check_blobs`), in batches of 64 files so other windows aren't held up for long.
- `Collection.count()` with no filter asks the core (`count`, with the table's revision as the transaction's assumption). Inside a transaction that has written to the table, it counts its own view.
- Mep import: the recovery copy is `copyNotebook`, which copies the records and the `blobs` rows. The media files are content-addressed and shared, and §3.2 keeps them while the copy exists. It's checked deeply, natively. The stage check hashes natively. `commit.ts` now copies metadata rows only.
- Kept: every integrity check that existed; the deep check still finds a damaged file (`a_streamed_check_finds_damaged_and_missing_files`), and the shallow check now finds a missing one.

**Regression tests** (`src/app/backup/mediaMemory.test.ts`, 7 tests): `engine().getBlob` is spied on. Reads by key, scans, counts, keys and transactions; shallow and deep integrity; garbage collection; back up, check and restore through the app functions; `copyNotebook`, then `replaceWithCandidate` both ways; and a whole Mep import replacing a notebook with media. Each of them makes **no** `getBlob` call. One explicit `getBlob` makes exactly one.

**Scheduled (F2, before real Mep migration):** the page still reads a Mep export whole (Mep's format; `readMepExport`). Reading it natively and streaming each file into the content store is in `F1_PLAN.md` §8.

### 3.2 Recovery copies and cleanup

**Before.** `referenced()` enumerated `list()`. That requires names of the form `gus[a-z0-9-]*`, so `gus.pre-upgrade-v…sqlite` and `gus.before-restore-….sqlite` were left out. A sweep after an upgrade or restore could remove media that only a recovery copy referred to.

**Now.** `Store::database_files()` takes every `*.sqlite` file in the folder: the working notebook, staging databases and recovery copies. Each is opened read-only. If any can't be opened or read, `sweep` returns `cleanup-refused` and removes nothing. A database that can't be read is never treated as having no references. Recovery copies are never deleted by cleanup.

**Regression tests** (`store/tests/store.rs`):
- `recovery_copies_keep_their_media_and_stay_usable_after_a_sweep`: a real pre-upgrade copy and a real before-restore copy, each the only database still referring to its photo. After a zero-grace sweep, each copy opens, still describes its photo, and the photo verifies.
- `a_database_that_cant_be_read_stops_the_sweep_and_nothing_is_removed`: a damaged `gus.before-restore-1.sqlite`; the sweep refuses and names it.

Both fail on the previous code.

**Note.** The app has no automatic native sweep today: `sweep` is reachable only through the engine API. Page-side garbage collection deletes rows of `blobs` in the working notebook only, never files.

**Scheduled (F2, before permanent adoption):** an explicit retention policy for recovery copies. Until then every copy is kept with its media, and nothing is discarded to reclaim space.

### 3.3 Zip64

**The finding was right.** The core's reader was its own parser with `Entry.position: u32`, sizes from the 32-bit fields, and no Zip64 records. The `zip` crate writes Zip64 correctly: the end record and locator when there are more than 65,535 entries or the index starts past 4 GiB, and the extended field for an entry from 4 GiB or an offset past it. A large backup would therefore have been written, and then refused on restore. I had stated in F1-REVIEW §2.3 that the crate also read backups. That was wrong, and the section now says so.

**Delivered: genuine, compatible Zip64 reading** (`store/src/backup.rs`):
- the Zip64 locator before the end record, and the Zip64 end record it points to;
- the extended field in each index entry, read only for the values the entry marks with `0xFFFFFFFF`, in APPNOTE order;
- 64-bit positions and sizes throughout; a 24-byte data descriptor after Zip64 entries.

All of the old strictness stays: entries end to end, nothing between or after, no comment, the index ending exactly where the end records begin. **Refused**: multi-disk archives; Zip64 extensible data; a 32-bit value that disagrees with its Zip64 value; a Zip64 field holding more or fewer values than marked, or appearing twice; an index over 512 MB (a damaged or hostile archive, refused rather than allocated); encryption; compression other than stored and deflate. Media are still hashed while they stream in, under a temporary name until they match.

**Read back before it's kept.** `write_backup` writes `<out>.partial`, flushes and syncs it, then reads it back with the same `read_archive` a restore uses, before renaming it over any earlier backup or reporting success.
- **Structural read-back**: every zip record, the manifest, `data.json` against its hash, size and counts, and each media entry's name, size and stored-size against the manifest. Media bytes aren't re-hashed: they were hashed as they were written.
- **Deep verification** stays separate: "Check a saved backup" restores into a staging database and hashes every file.

The reply carries `readBack: "structural"`; the page refuses a reply without it, and strips it before use. If the read-back fails, the partial file is removed (`backup-unreadable`) and the earlier backup is unchanged.

**In-page reader**: refuses any Zip64 archive as `too-large` ("Restore it in the Gus app"). It's only used for small in-memory backups in tests now (§3.1 removed it from the Mep path).

**Verification:**

| What | How | Result |
| --- | --- | --- |
| Large individual entry (Zip64 sizes) | `forceZip64` test hook: every media entry written as a file over 4 GiB is | Read and restored, hashes verified (`backup.rs`, `fileBackup.test.ts`) |
| Large entry count | 66,000 entries: Zip64 end record and locator, 16-bit count `0xFFFF` | Read back; restored in full in the real run |
| Large aggregate, real | **5,021 MB** archive: one 4,600 MB entry, one 400 MB entry starting past 4 GiB, 66,000 small entries | Written, read back, restored; both large files hash correctly after restore |
| Existing backups | An ordinary backup has no Zip64 records (checked), so older readers still read it; every earlier backup test, both directions between the readers | Pass |
| Damaged and unsupported | 11 Zip64 cases: end record, a second disk, locator elsewhere, extensible data, count, index offset, comment, truncation, trailing bytes, short Zip64 field, Zip64 size vs manifest | Each refused; no partial file left |
| Read-back refuses | A byte of the partial file's index damaged before read-back (test hook), with and without Zip64 | `backup-unreadable`; earlier backup unchanged; no partial file |
| Bounded memory restore | Core process peak working set (§5) | 4 MB for the 5.0 GB archive without small entries |

## 4. Coordination

**Which operations depend on the page lock.** `withLock('notebook-write')` (`platform/locks.ts`) wraps "Check a saved backup", "Restore", page-side garbage collection, the Mep import, and its recovery at start-up. It orders those multi-step operations between windows.

**What the native core enforces, whatever the page does:**
- every message is atomic, and messages are serialised across windows (one `Mutex<Store>`);
- commits apply only if every precondition still holds, so a conflicting decision is made again from fresh reads, never replayed;
- restore is refused while other windows are open (`other-windows`; D161);
- the notebook switch is recorded and finished after a crash;
- upgrades need a checked copy and run as one transaction;
- backups go partial, then read-back, then rename;
- a restore reads only into an empty staging database;
- cleanup is conservative (§3.2).

**What depends on the page:**
- that two windows don't run a Mep import, a backup check and page-side garbage collection at the same time. The core still keeps each step safe: page-side collection reads `runs` in its transaction and refuses while any run is unfinished, and a conflicting commit is retried from fresh reads;
- that a check's staging database isn't used by another window. Each run has its own random name.

**The fallback.** The page-local fallback runs only where `navigator.locks` is missing, which means the Node test environment. A new journey (`e2e/shell.spec.ts`, "the notebook lock held in one window excludes the other windows") shows that both windows have the real API. The lock held in one is unavailable in the other until it's released. Gus's windows share one WebView2 environment, so Web Locks are installation-wide on Windows. On Android there is one window.

**Conclusion.** No material defect, so no new locking was built. A native lease is scheduled with the first feature that needs exclusion outside one WebView environment (background jobs, sync): `F1_PLAN.md` §8.

## 5. End-to-end memory

**Method.** `e2e/memory.spec.ts` runs the test app off-screen. It adds synthetic files through the Testing tools, then starts the app again so the operations begin from a fresh page. A hidden sampler then reads the private bytes (commit) of `gus.exe` and every process under it, all WebView2 processes included, about every 0.3 s while the chef backs up, checks the backup and restores it through the screens. The same script ran on the pre-correction build (the clean clone's `474a928`).

Media added in ten rounds of 100 × 1 MB (1,000 files, 1 GB), with the app started again between rounds (see "Adding files" below). Peak of the whole tree during each step, and its rise over the moment before:

| Step | Before (`474a928`) | After (corrected) |
| --- | --- | --- |
| Back up 1 GB | 1,654 MB (+1,409 MB), 25 s | **284 MB (+40 MB)**, 5 s |
| Check the saved backup (deep) | 1,825 MB (+1,374 MB), 49 s | **326 MB (+78 MB)**, 8 s |
| Restore (deep check, switch, restart) | 1,772 MB (+1,326 MB), 50 s | **318 MB (no rise)**, 9 s |
| Idle, Settings open | 248 MB | 248 MB |

At 100 MB (100 × 1 MB, one round) the rises were 283–322 MB before and 22–26 MB after. Before, memory grew with the media collection, about 1.3–3 times its size; after, it doesn't. The core (`gus.exe`) peaked at 27 MB in every run; the rest is WebView2. The corrected build measured was the test build of `1537135` with the uncommitted documents of that moment (its build id says `+changes`); the code is that of the session builds.

**Adding files (a further finding, not fixed here).** Adding 100 × 10 MB in one session through the Testing tools, which is how a page sends files to the core, grew **WebView2's browser process** (not the page, not the core) to about 4.3 GB. The page was then lost near the end, on **both** builds; all 100 files were stored intact. The process lets the transferred request bodies go only over minutes. This is the path capture and the Mep import's staging use; backup, check and restore don't. Scheduled: files are taken natively (a chosen file opened by the core; Android's content resolver), F2 for the Mep import and F3 for capture (`F1_PLAN.md` §8, D163 (6)). Until then, the Testing tools' 1 GB button is unreliable in one go.

**Core-only measurements** (release build, fresh process each, peak working set):

| Case | Back up and read back | Restore |
| --- | --- | --- |
| 500 MB in 100 × 5 MB files | 7 MB | 5 MB |
| 5.0 GB: 4.6 GB + 0.4 GB files | 6 MB | 4 MB |
| 5.0 GB plus 66,000 small entries | 441 MB | 221 MB |

Memory doesn't grow with file size. It grows with the number of entries (rows, manifest and index held as JSON, about 6.7 KB an entry to write). That is scheduled to be measured on Android and streamed if a real library approaches it (`F1_PLAN.md` §8).

## 6. Regression results

At `e1a65f3`, the session's revision B (logs in the review archive, `results/`):

| Suite | Result |
| --- | --- |
| `npm run typecheck` | Clean |
| Vitest (`npm test`) | **957 passed**, 1 skipped (958). Before the correction: 949 |
| Rust (`npm run test:rust`) | **27 passed**, 2 measurements not run by design. Before: 20 |
| Journeys (`npx playwright test`, the corrected test build) | **143 passed**, 94 skipped. 3 failed: the install check in each project, which refused to start because the test installation's folder was already there (see below) |
| Install check alone (W8.1, recorded A to B) | **Passed**: A installed, B over it, the notebook, identity and record kept, everything removed afterwards |
| Real archive over 4 GiB (release, measurement) | Passed (§3.3) |
| Memory, whole app (measurement) | §5 |

**Preserved:**
- **The test installation's folder after a full journey run.** A full run left a notebook in `io.github.stockol.notebook.test`, created during the first project. The isolation journey is meant to remove it, and didn't. So the install check, which needs the folder absent, must be run on its own, as it was in F1. The folder was moved aside to `io.github.stockol.notebook.test.e2e-20261212`, not deleted. Cause not yet found.
- **Intermittent failures** (F1 and F1-REVIEW): phone-320 "Capture opens a dialog that Escape closes" and phone-390 "resumes where you left off". Neither failed in this run; neither is considered fixed.
- **WebView2 folders left behind** by the install check ("still in use"), reported rather than failed, as before.
- **The first runs of the two-window journeys** failed to start because a measurement was running against another test build: the test app allows one running copy. Rerun on their own: passed. BUILDING.md now says to run measurements on their own.
- **A pre-correction measurement at 1 GB in one round** couldn't run: the page was lost while adding the media (§5, "Adding files"), on both builds.

## 7. Session builds

Recorded test installers, built by `scripts/build.mjs` from clean exports, in `Downloads\Gus-F1-session\` with their records:

| Installer | Version | Revision | sha256 |
| --- | --- | --- | --- |
| A: `Gus-Test_0.1.2_x64-setup-31749b7.exe` | 0.1.2 | `31749b7` | `7985adf1cc2e689b5735889e21d10dae87e66272160c58f6d2ac88fd2aad5d65` |
| B: `Gus-Test_0.1.3_x64-setup-e1a65f3.exe` | 0.1.3 | `e1a65f3` | `95d5a671d7b70f11ae78306311b4e1d45b371a8a2208e5074d246b4e5a6a2d30` |

`DEVICE_CHECKS.md` §14 is revised (versions, revisions, hashes); its steps, synthetic recipe and 25 minutes are unchanged. The earlier pair was moved, not deleted, to `Gus-F1-session\superseded-before-correction\`. The test installation's folder is absent for the session (an empty one, left by an overlapping test launch of mine, was removed with `rmdir`; the kept data from earlier is untouched).

## 8. Remaining limitations and blockers

- **Manual session** (F1-16, G-1, G-2): not run yet. DEVICE_CHECKS §14 is updated for the new builds.
- **Adding files from the page** holds their bodies in WebView2's browser process (§5): a new finding, present before the correction too. It's not in backup, check or restore. Native file intake is scheduled (F2 for the Mep import, F3 for capture).
- **Scheduled, not done** (`F1_PLAN.md` §8):
  - the recovery-copy retention policy (before permanent adoption);
  - Mep export reading without holding it whole (before real Mep migration);
  - a native lease with the first feature that needs one;
  - memory with very many entries on Android.
- **Android file access** through the system picker: still outstanding (F1-REVIEW §2.2).
- **Not tested**: a real full disk during the read-back (simulated full disks are tested); an archive over 4 GiB on Android.
- **Deferred checks**: unchanged (D162); none passed.
- **Intermittent failures**: preserved in §6.
- **Blockers to F2**: the corrective review, and the manual session.
