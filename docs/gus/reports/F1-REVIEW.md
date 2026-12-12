# F1 review: findings, responses and schedule

**For**: Louis and the independent reviewer. **Date**: 12 Dec 2026. **Responds to**: the F1 independent review (D161, D162). **Report reviewed**: `reports/F1.md`, committed in `f64e1aa`.

Nothing here starts F2. Since the report, one small correction was made (§4.1); everything else is investigation of the code as it stands, with proposed resolutions.

## 1. Summary

- **One material defect, proposed as a blocker to F1 acceptance** (§2.1): every backup, backup check and restore loads every media file's bytes into the page's memory. Data is never at risk, because the failure is safe. But a large library might become impossible to back up or restore. It is a contained fix, proposed as the first corrective item before F2 work. It needs your go-ahead, because the review asked for no substantial implementation changes.
- **One latent recovery defect** (§2.5): the orphan-file sweep ignores the pre-upgrade and before-restore copies, so it could remove files only they refer to. Nothing in the app runs the sweep yet, so no file has been at risk. Proposed fix: alongside §2.1.
- **One gap found while preparing the manual session, fixed** (§4.1): the app had no way to open a second window. It now has Ctrl+N and Settings → Open another window.
- Everything else has a scheduled resolution point (§3).

## 2. Responses to the technical findings

### 2.1 Media memory (review §3.1): material; proposed blocker

**What happens.** The data layer gives back a `blobs` row with its bytes attached (`src/data/store/database.ts` → `hydrate`). Every read of that table fetches every file's bytes from the core into the page: `toArray()`, and also `count()` and `primaryKeys()`, which are built on `toArray()`.

| Operation | Where | Effect |
| --- | --- | --- |
| **Back up now** | `app/backup/backup.ts` → `checkIntegrity(db)` before writing | Every media file read into the page. The core then streams the backup, bounded |
| **Check a saved backup**, **Restore** | `checkIntegrity(staging, { deep: true })` | Every media file read into the page and hashed there |
| Mep import | `importMepBackup.ts` (working size; in-memory recovery backup), `mepImport/stage.ts` (deep check), `mepImport/commit.ts` (copies every blob in one array) | Whole media collection in memory, sometimes twice |
| Removing unused media | `mediaStore.ts` → `primaryKeys()` | Every file read just to list their hashes |
| Viewing one photo or document | `mediaStore.getBlob(hash)` | One file: fine |
| The core's backup writer and reader, the stored-file check | Rust | Streamed, bounded (500 MB measured at 8 MB peak) |

**Why it's material.** Data isn't at risk: a backup that fails does so before writing, a refused restore discards its staging copy, and the notebook is untouched. But memory grows with the whole media collection. On a large library, and on Android especially, backup and restore could fail outright, which undermines practical recoverability. The 500 MB measurement in F1.md covered only the core's process, so it didn't show this. That's a limitation of the report.

**Proposed resolution** (about half a unit; tests first):
1. Rows of `blobs` carry metadata only (hash, size, type, date). Bytes come only from `getBlob(hash)`, one file at a time. `count` and `primaryKeys` ask the core without fetching bytes.
2. The integrity check uses metadata. Its deep part hashes each file in the core, streamed, as the stored-file check already does, instead of in the page.
3. The Mep import copies media one file at a time, and its recovery backup becomes a core backup to a file (also §2.4).
4. A test that fails if any of these operations fetches bytes it doesn't need: the engine counts `getBlob` calls, and a backup of a notebook with media must make none.

**Recommendation**: treat this as a blocker to F1 acceptance and fix it first, before the F2 library and migration work, which depends on it.

### 2.2 Android file access (review §3.2)

Recorded as an **outstanding implementation requirement**, not only a verification one. On Android, the system file picker returns `content://` addresses, which the core can't open yet. On the emulator, backup and restore were shown only with a file path through the test hook: that is evidence for the mechanism, not for the chef's workflow.

- **Resolution point**: before Android adoption. The complete backup and restore workflow must work through the system picker.
- **Approach**: the core opens a content address through Android's content resolver as a file descriptor and streams from it. The same pattern was used in the F0 experiment.
- **Same boundary**: import, export and capture use the same native file access when each is built. No path from the page is ever trusted.
- **Doesn't block F2**: physical Android access isn't needed to start.

### 2.3 Backup size and compatibility (review §3.3)

**As built**:
- In the app, backups are written and read only by the core. The Rust `zip` crate (9.9.0) **writes** them, and writes Zip64 records when an archive needs them.
- **Correction (the implementation review found this; my statement here was wrong).** The core does **not** read with the `zip` crate. It reads with its own strict parser in `store/src/backup.rs`, which had 32-bit positions (`Entry.position: u32`), took sizes from the 32-bit fields, and ignored the Zip64 end record, its locator and the Zip64 extended field. A backup over 4 GiB, or with more than 65,535 entries, would have been written but refused on restore as "isn't a readable backup". It was fixed in the F1 correction: see F1-CORRECTIVE.md §3.
- The TypeScript writer and reader are the reference for the format, and are still used only for the Mep import's in-memory pre-migration copy. That reader has **no Zip64**.

**Not verified**: no archive over 4 GiB, or with more than 65,535 entries, has been written and read back on either side. A backup reports success without reading itself back; "Check a saved backup" is a separate step.

**Proposed resolution**, with §2.1:
1. Tests that exercise the Zip64 paths cheaply (large-file records on small entries; more than 65,535 entries), plus one measured run over 4 GiB.
2. After writing, the core re-reads the archive's index and checks every entry's size, so a backup is never reported as saved if Gus couldn't open it.
3. If Zip64 doesn't read back correctly, a clear limit is enforced before writing ("this library is too large for one backup file") instead of producing an unreadable file.
4. The TypeScript reader leaves the Mep import path (§2.4), so no supported restore depends on it.

No existing backup is affected: nobody has adopted Gus, and the format doesn't change.

### 2.4 Mep migration (review §3.4)

Scheduled in F2, with the migration work:
- a native free-space check in the core, instead of the browser's storage estimate;
- space accounted for the source, the staging notebook and the recovery copy;
- native file selection for the Mep backup, and the migration report saved through the save dialog;
- the recovery copy made by the core, to a file;
- complete accounting and preservation of original information (D152) kept.

Existing safeguards stay: a failed or interrupted migration leaves the source and the current notebook as they were, with the existing interruption tests. No real Mep migration happens until authorised.

### 2.5 Upgrade recovery (review §3.5)

**Scope of the pre-upgrade copy**:
- It is a checked SQLite copy of the notebook database (integrity check, version and row counts compared) and covers everything in the database.
- Media and documents are files named by their content's hash. They are never changed in place, and nothing deletes them except the orphan sweep.
- An upgrade runs as one database transaction. It can add files, written before they're referred to, but can't change or remove any.
- So the database copy together with the unchanged files is a complete recovery point for upgrades as they exist.

**Defect found (latent)**: the sweep counts as referenced only the files named by databases with plain names (`gus`, `gus-staging-…`). The copies `gus.pre-upgrade-v…sqlite` and `gus.before-restore-…sqlite` aren't counted (`src-tauri/store/src/lib.rs` → `referenced`), so a sweep could remove a file that only a copy needs. Nothing in the app calls the sweep yet (only tests do), so no file has been at risk.
- **Proposed fix**: count every database in the folder, copies included, read-only, with a test (a copy's file survives a sweep). Small; with §2.1.

**Rule, to keep it true**: an upgrade that must change external assets writes new files and keeps the old ones until its recovery copy is discarded. Nothing is changed in place. A database-only copy is never described as enough for an upgrade that changes files another way.

**Also open**: recovery copies are never removed, so they accumulate. A retention rule (keep until the next successful backup, and tell the chef) is needed before adoption.

### 2.6 Other limitations (review §3.6): resolution points

| Limitation | Status | Resolution or verification point |
| --- | --- | --- |
| Intermittent journey: phone-320 "Capture opens a dialog that Escape closes" | Seen once, not reproduced | Investigated in F2 when the shell is next touched; before Windows adoption |
| **New**: intermittent journey: phone-390 "resumes where you left off" | Seen once on 12 Dec; 15 of 15 passed on repeat | As above |
| W11.4 Android background work | Not measured | D162: before dependent features are accepted |
| Lifecycle G-3, G-4, G-5; W7.3 | Not run | D162 |
| Durable `seen` moment for elapsed time | Not stored; no feature uses it yet | With the first timing feature, before its acceptance |
| Temporary test folders left in `%TEMP%` | Open | F2 test housekeeping |
| Historical build-provenance qualifications (06B, D146) | Unchanged | Kept as recorded; new builds are recorded |
| Unsigned Windows installers | SmartScreen warns | Decide before Windows adoption: accept, or sign (L-4, no spending) |
| Zip64 untested | §2.3 | With §2.1 |
| Android content addresses | §2.2 | Before Android adoption |

## 3. Verification schedule (D162)

Recorded in `GUS_DECISIONS.md` (D162) and `F1_PLAN.md` §7. These don't block F2 and stay outstanding until verified:

| Requirement | Point |
| --- | --- |
| G-3 real sleep | Before applicable release |
| G-4 reboot | Before applicable release |
| G-5 clock change | Before timing-feature acceptance |
| G-6 development beside test | Before permanent adoption; automated where valid |
| G-7 production side by side | Before permanent adoption |
| Production Android signing | Before Android release |
| Physical Android verification | As D158 |
| Sustained physical service reliability | Before professional service use |
| W11.4 Android background work | Before dependent features are accepted |

Stricter existing requirements for dependent features stand. Implementation completion, Windows adoption, Android adoption and professional service adoption stay distinct. Early Apple feasibility stands.

## 4. Other changes and checks since the report

### 4.1 Opening another window (fixed, `41251b8`)

While preparing the manual session, I found the app had no way for the chef to open a second window. The command existed and the tests used it, but nothing in the interface called it, and starting Gus again only brings its window forward. F1-16 and G-2 both need two windows.

**Fix**: Ctrl+N, or Settings → Windows → Open another window (desktop only; tap count: 1 key press, or 2 taps).
**Test**: `e2e/shell.spec.ts` opens a window each way and checks three windows exist. It and the backup and writing journeys pass on the rebuilt test app.

### 4.2 Housekeeping

- **Emulator**: already stopped when checked (no emulator process, no device attached).
- **Clean clone** `F:\gus-f1-14`: kept until the review is complete.
- **Preservation bundle** (L-5): `F:\gus-preservation-20261211`, made 11 Dec 2026.
  - It holds the Git bundle of `F:\gus-06b` at HEAD `16bf6d9` (all branches, including the clean reconstruction's `8e161a3`) and the evidence outside Git: the Android test packages with their records, the desk-session data and seeds, the exact executables tested, and `SHA256SUMS`.
  - Verified again today: every checksum matches.
  - The experiments repository is unchanged since (HEAD `16bf6d9`, clean), and its results files are tracked, so they're in the bundle.
  - Excluded by design: caches, tools and `ref/`.
  - **Not known**: whether an independent copy on another drive has been made (its README says how). Until then, the experiments exist only on drive F.
- **Evidence overwritten (my error)**: making installer A for the session wrote `.builds/Gus-Test_0.1.0_x64-setup.exe` over the `e9aed55` test installer used for the W8.1 check, and its record. Its sha256 (`c4bb90b6…95c0`) stays in F1.md and BUILDING.md, and it can be rebuilt from `e9aed55`. Recorded package names now include the revision, so this can’t recur.
- **Session preparation**: the test installation's earlier data folder was moved aside, not deleted, so the session starts on an empty notebook (DEVICE_CHECKS §14).

## 5. Blockers to F2

1. **§2.1, media memory**: proposed as a blocker to F1 acceptance and the first corrective item, because F2's library and migration work depends on bounded media handling. It needs your go-ahead.
2. **The focused manual session** (F1-16, G-1, G-2), as D161 requires.

Nothing else blocks F2.
