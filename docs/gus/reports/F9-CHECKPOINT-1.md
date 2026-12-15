# F9 checkpoint 1: package integrity, identity and canonical completeness

*15 Dec 2026, at `af484a3`. A review boundary (D177 §7; `F9_PLAN.md` §4). Work stops here for review.*

## 1. What was built

| Part | Where | What it does |
| --- | --- | --- |
| Vector comparison | `src/domain/versions/versionVector.ts` (`covers`, `joinVersions`); `src/domain/transfer/receipt.ts` | Pure. Classifies a package against the receiving notebook from identities and vectors only. Possible outcomes: adopt, apply, duplicate, stale, needs a complete package, diverged, other notebook, other epoch. It also decides each record: add, replace, keep or conflict. No times, no arrival order. |
| Package writer and reader | `src-tauri/store/src/backup.rs`, `protocol.rs` | The backup code, unchanged for backups, gains a transfer mode. It writes `format: "gus-transfer"`, with the head vector taken in the same snapshot as the records, and an optional base. Every row whose vector the base covers is left out, and with it the media of media records left out. Read back before it is kept. Each reader refuses the other's files. New core call `notebookVector`. |
| Receipt | `src/data/transfer/package.ts` | Stages the package in the core, with every hash checked and media into the content store, then classifies it. **Adopt**: an empty notebook takes a complete package whole, keeping its epoch, finished as a staged restore and switched in by the caller. **Apply**: records brought forward in one commit, with each record about to be written read again inside the commit. Search is derived in the commit, as for any edit, and the "used in" indexes are updated for the formulations and dishes touched. Then the integrity check runs. Every refusal changes nothing. |
| Format document | `GUS_BACKUP_FORMAT.md` §9 | The package format. |

No interface, authority state or read-only mode yet. Those belong to checkpoint 2.

## 2. Evidence

**Independent stores.** `src/app/transfer/transfer.test.ts` runs two storage cores. Each has its own folder, installation identity and content store: the tablet, and the desk. Packages pass between them only as files.

| Guarantee | Shown by |
| --- | --- |
| **Complete model at schema 12** | The sender has records in **every** record table (the test fails if one is empty), including: drafts, revisions, a choice, menus with a section assignment, a source, a setting, list values, captures with a photo, a deleted capture, navigational and evidential associations with an outcome, a disagreement, an uncertainty resolved then reopened, a deleted uncertainty, and workplace-restricted records. The desk's records are **identical**: ids, aggregates, dots, vectors, epochs, tombstones, restriction, provenance. The deep integrity check passes, with every media file hashed. |
| **Identity** | Same notebook id, epoch and creation time. The desk has its own device and installation, counter 0. The tablet's installation id appears nowhere in the package. |
| **Device-local state excluded** | The package holds exactly the record tables and the notebook's identity: no `meta`, no derived table. A folder import's full location on the device is absent; its provenance (`Old notes/cards/stock.txt`) is present (F3-C obligation 4). Working quantities, the kitchen, pending capture and import runs are device storage, outside the database (C6). |
| **Derived state rebuilt** | Derived table counts on the receiver equal the sender's after adoption and after a changes-only receipt, made from the records there. |
| **Changes only, by vectors** | After the desk works, its package holds the new capture and its photo (one blob), the resolved disagreement, the deleted uncertainty's tombstone and the deleted capture. It doesn't hold the unchanged evidence pieces or formulation. The tablet ends with the desk's vector and identical records. The disagreement arrives with its context resolution, both pieces, and restriction `workplace`. Its pieces were already there by the base, so referential closure holds (obligation 1). The tombstone travelled (obligation 5). |
| **Refusals change nothing** | Every case below is refused with nothing changed: <ul><li>a duplicate;</li><li>an older package;</li><li>a package whose base the receiver lacks (X never delivered, Y built on X);</li><li>a damaged package (one byte flipped);</li><li>a truncated package;</li><li>another notebook's package;</li><li>two writers (both sides changed, including the same record);</li><li>a backup offered as a package, and a package offered as a backup.</li></ul> X then Y applies in turn, and X again is refused as older. |

**Measurement** (`tests/fixtures/notebooks/transferScale.test.ts`, on request; reports in `F:\gus-06b\evidence\f9\`):

| 5,000 preparations, optimised core | Seconds |
| --- | --- |
| Write a complete package (7.7 MB) | 2.0 |
| An empty notebook receives it whole | 16.7 |
| Write a changes-only package (1.3 KB) | 0.8 |
| Receive it | 5.9, of which the integrity check is 5.6 |

The first measurement, on the unoptimised core, took 66 s to receive the 1.3 KB package. Reading every record in the page to learn the notebook's vector took 19 s, and full index and search rebuilds took 24 s. The vector is now read in the core, and only what the package changed is derived. "Under a minute" (FPU §5.1) is met on the desk. Phones are untested (device work needs its own authorisation).

**Suites.** Unit tests: 1,128 passed, 8 skipped (on request: the scale runs). Rust store tests: all passed. Typecheck and guards: passed. Log: `F:\gus-06b\evidence\f9\unit-cp1.log`.

## 3. Defects found

None in established behaviour.

The first receipt design was too slow at scale (above), and was corrected before this checkpoint. The checkpoint 1 test was first placed in the data layer, which the boundary guard refused because it imports an app operation; it was moved to `src/app/transfer/`.

## 4. Limitations at this checkpoint

- The integrity check after applying runs on the notebook already changed. If it ever failed, the records would stay applied and the failure would be reported. Checkpoint 2 takes the recovery copy before applying, as restore does, so that failure can be put back.
- Packages from an older schema are refused below schema 12. The row-fix path exists for later versions but isn't exercised yet.
- Adoption, whole notebook into an empty one, needs the caller to switch the staged notebook in. The app's receive step (checkpoint 2) does that by the recorded switch.
- No disclosure decision is made when a package is written (U-4 below).

## 5. Decisions needed before checkpoint 2 and 3 behaviour

These are from `F9_PLAN.md` §6, with recommendations unchanged.

- **U-1** (checkpoint 3): keep the other branch in a new record table, `branchRecords` (schema 13). It would be in backups, travel with authority, and never be merged into the records it shadows.
- **U-2** (checkpoint 2): authority is device-local, carried by the core across restore and put-back. A complete package from a new epoch replaces the receiver only with the chef's explicit agreement, with the receiver's notebook kept as a recovery copy and its unshared changes counted in the warning.
- **U-3** (checkpoint 2): a device without authority records captures only (with originals, media, restriction and associations).
- **U-4** (checkpoint 2): a new disclosure purpose, `checked-transfer`. Restricted material travels only after a once-per-device confirmation that the chef may carry it this way. Without it, handing over is refused whole, never partially.

## 6. Estimate

Unchanged at 2.25 to 3 units. About 0.5 is spent (packages, receipt, measurement).
