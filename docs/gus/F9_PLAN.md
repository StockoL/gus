# F9 plan: checked transfer of editing authority

*Preparation (DEVELOPMENT.md, "Before a slice"). 15 Dec 2026, at `7c4b074`. Authorised by D177.*

**Status (15 Dec 2026)**: checkpoint 1 accepted (D178); checkpoint 2 accepted with clarifications (review of checkpoint 2); checkpoint 3 and final verification built; stopped for final F9 acceptance (`reports/F9-FINAL.md`).

## 1. Scope

Working between the tablet and Windows without continuity, by the checked handover agreed in `FPU_RECONCILIATION.md` §5.1 (A-8, D151). There is one notebook, and normally one device holds editing authority over it. Authority moves in a package the chef carries by a local route. When there have been two writers, Gus detects it and keeps both branches until the chef reconciles them, record by record.

**In F9**:
- authority state, with read-only mode enforced in the storage core;
- transfer packages (complete, and changes only, by version vectors), with checked receipt applied in one transaction;
- confirmation by a short code or by the next package;
- resending, duplicate, stale and interrupted packages;
- exceptional recovery, which starts a branch;
- the capture store on a device without authority, with capture-only packages and incorporation;
- divergence detection, with both branches kept durably and in backups;
- record-by-record review of differences, including uncertainty and disagreement records;
- content-store cleanup that counts packages in transit (C7).

**Not in F9** (D177 §8):
- automatic synchronisation, cloud folders or any network service (D97, D116);
- further recording on a device without authority beyond captures (O-15 stays as recorded; §6 U-3);
- F2 or F3 refinement, F4 to F8, and F10;
- physical-device sessions and installation changes, which need their own authorisation.

## 2. Requirements and dependencies

| Source | What it requires here |
| --- | --- |
| GUS §73–74, D97, D116, D121 | Local-first; change metadata (ids, dots, version vectors, epochs, tombstones) is the basis of every comparison |
| FPU §5.1 a–e, D151 | The ordinary transfer, interrupted cases, exceptional recovery, divergence and reconciliation, arriving at work without authority |
| FPU §9 S-10, S-12, S-13 | The scenarios, automated here; on devices only when separately authorised |
| D112, D157, restriction domain | Restriction is carried and never loosened; disclosure is decided by `canDisclose` |
| D118, `GUS_BACKUP_FORMAT.md` | Manifest, SHA-256 per file, media by hash, bounded streaming: reused, never forked |
| `feasibility/F9_AUTHORITY_TRANSFER.md` C1–C7 | Per-record vectors joined per aggregate; no tombstone purge; deletion as tombstone; whole replacement means a new epoch and a complete package; derived state rebuilt; device-local state never transferred; cleanup counts packages in transit |
| `F3_PLAN.md` §7, obligations 1–5 | Referential closure for disagreements; restriction gating; concurrent resolutions both kept; `capture.importRuns` never transferred; uncertainty tombstones travel |
| D177 §4–§6 | Complete canonical model at schema 12; device-local state, local import locations and unfinished runs never transferable; derived indexes rebuilt; nothing resolved by timestamp or arrival order; no parallel transfer model for captures or F3-C |

**Depends on**:
- `records.ts` (dots, vectors, epochs, tombstones);
- the Rust store's `commit` (preconditions, kill points), its staging databases and recorded switch (`switch.rs`);
- the backup writer and reader (`backup.rs`);
- the F3 capture records;
- the restriction domain.

## 3. Design in brief

**Notebook vector.** The join of every record's `vv`, tombstones included. Because every package carries every record whose vector the base doesn't cover, and is applied whole or not at all, a store's vector always describes everything it has seen. Comparisons use vectors only, never timestamps or arrival order (D177 §6).

**Package.** A zip in the backup format's structure (manifest, `data.json`, `media/<hash>`), written and read by the same core code, with `format: "gus-transfer"`. A backup reader refuses it, and the transfer reader refuses a backup, so neither can be mistaken for the other. The header holds:
- the package id;
- the notebook id and epoch;
- the sender's installation-scoped device;
- the branch;
- the head vector, and the base vector (absent for a complete package);
- the schema version, counts and hashes.

The two kinds of package:
- A **changes-only** package holds every record (from every record table) whose `vv` isn't covered by the base, with the blobs of the media records it includes.
- A **complete** package holds every record and every referenced blob. It is used when no base is known, after a new epoch (C4), or on request.

**What never travels**:
- `meta` (device, authority, transfer state);
- derived tables, which the receiver rebuilds (C5);
- device storage (working quantities, the kitchen, pending capture, `capture.importRuns`, resume state).

A guard test fails if a record table is added without being covered, or if device-local state is found in a record table.

**Receipt.**
1. The package is read into a staging database by the core, every hash checked.
2. Identity, schema and epoch are checked.
3. The vectors are compared: the receiver's vector V against the head H and the base B.
   - H equals V: a duplicate, ignored.
   - H is below V: a stale package, refused with an explanation.
   - B isn't covered by V: a package that needs changes this device doesn't have, refused; the sender sends a complete one.
   - V is concurrent with H: divergence (checkpoint 3).
4. Otherwise every record is fast-forwarded: put when its incoming `vv` covers the local one, skipped when the local one already covers it.
5. All of it, with taking authority, is one core commit with preconditions.
6. Derived indexes are rebuilt.

**Authority.** Device-local state in the notebook's `meta`:
- `holder`;
- `handed-over` (package id, head, awaiting confirmation);
- `read-only` (as of a package);
- `recovered` (a branch started by exceptional recovery).

The core refuses every write to a notebook that isn't held, so a second window or a stale page can't write. Handing over is one commit: it records the package as written and makes the device read-only, and only after the package file is complete and read back. Authority is never restored without the receiver's code, the next package, or an explicit exceptional recovery.

**Capture store.** A separate database on the same core. It holds captures, their media and their associations, written with this installation's dots, and is used only while the notebook isn't held. A capture-only package carries it, and the capture views of a read-only copy include it. When authority returns, its records are incorporated as new captures, with their own identities and times. Associations are kept even when the target has since changed, been archived or been deleted, and those are listed.

**Divergence.**
1. The other branch's differing records are kept beside the notebook's, durably and in backups (U-1).
2. "Reconciliation outstanding" is shown until every difference is settled.
3. A record changed on one branch only is brought across deliberately, one by one.
4. A record changed on both is kept in both versions until the chef chooses one. Where the domain allows (formulation revisions, drafts), both can be kept.
5. Additive records (captures, associations) can be brought across together.
6. An uncertainty resolved on both branches keeps both resolutions: one current, the other in `earlierResolutions` (obligation 3).
7. Choosing writes a new change whose vector covers both sides, so the choice itself transfers.

## 4. Sequence and checkpoints

The three checkpoints are review boundaries (D177 §7). Work stops at each one for review.

### Checkpoint 1: package integrity, identity and canonical completeness

1. **Domain** (`src/domain/transfer/`): vector join, comparison (equal, before, after, concurrent), coverage, the package header and its checks. Pure, with unit tests.
2. **Core**: the backup writer gains a format, an optional base vector (a row is included unless its `vv` is covered by the base) and the blobs of included media only. The reader accepts the transfer format into staging and refuses a backup offered as a package, and the reverse. Existing backup behaviour is unchanged, and its tests keep passing.
3. **Data** (`src/data/transfer/`):
   - writing a package: the notebook vector, the base, the header, and the payload's disclosure decision (U-4);
   - reading one into staging, with all the checks;
   - the fast-forward apply into a notebook as one commit, with preconditions;
   - rebuilding derived indexes.
4. **Verification** with two independent stores: two line-bridge engines, each in its own folder with its own installation identity.
   - Every record table is populated, including:
     - drafts, revisions, choices, media and blobs;
     - captures, associations (evidential and navigational) and uncertainties, with a resolved, reopened and tombstoned history;
     - restricted records;
     - tombstones of every kind.
   - Every table goes across in complete and changes-only packages. The rows must arrive identical and integrity must pass on the receiver.
   - Device-local state must stay behind, and derived indexes must be rebuilt equal.
   - Damaged, truncated, wrong-notebook, wrong-schema, duplicate, stale and base-not-covered packages must be refused or ignored, with nothing applied.

### Checkpoint 2: checked handover, authority, interruption and recovery

1. Authority state, and read-only mode enforced in the core (the app shows read-only consistently and keeps reading, search and scaling working).
2. Hand over: choose where to save, write, read back, then become read-only awaiting confirmation. Receive: choose the package file, check, apply, take authority, and show the confirmation code. Confirm on the sender by the code or by the next package.
3. Resending the same package; duplicate, stale and replayed packages; packages for another notebook.
4. Kill points across writing, reading, applying and the authority change; recovery at start-up. Successful handover is never reported before the durable steps.
5. Exceptional recovery, with the agreed warning, starting a branch; the last confirmed transfer is shown.
6. The capture store, capture-only packages and incorporation (S-12).
7. Content-store cleanup counts packages in transit (C7).
8. Journeys with two app instances, each with its own data folder (S-10, S-12), at 320, 390 and 1400 px.

### Checkpoint 3: divergence and reconciliation

1. Detection by vectors on receipt.
2. The other branch kept durably and in backups (U-1). Backups taken before reconciling restore both branches.
3. Review of differences: aggregate first, then record.
4. Bringing records across individually; choosing between versions, or keeping both where allowed; additive records together; the outstanding state.
5. Cases to verify:
   - compatible independent changes;
   - competing changes;
   - deletion against edit;
   - repeated and out-of-order packages;
   - partial histories;
   - divergent recovery branches (S-13);
   - uncertainty and disagreement cases, including resolutions changed independently on both branches and disagreements whose pieces changed on the other branch.
6. The F9 report: guarantees, evidence, defects, limitations, the estimate to permanent adoption.

## 5. Acceptance criteria

- Every canonical record at schema 12 (and any later version) crosses a transfer exactly: ids, aggregates, dots, vectors, epochs, tombstones, restrictions, provenance, originals and blobs. Nothing device-local or derived crosses.
- No package is applied in part. A damaged, foreign, stale or replayed package changes nothing, and says why.
- The sender holds no authority from the moment it hands over. Nothing gives authority back except the agreed routes. No success is reported before the durable steps.
- Read-only mode holds in the core, not only in the page.
- Divergence is detected by vectors, never resolved by time or arrival order, and both branches survive restarts, backups and restores until the chef settles each difference.
- Restriction is never loosened by any transfer, incorporation or reconciliation step.
- Unit and journey evidence, with independent stores, for each checkpoint. Routine automated verification stays non-disruptive (hidden windows, test folders only).

## 6. Unresolved material decisions

Each has a recommendation, and none blocks checkpoint 1. They are raised at the checkpoint 1 review, before the behaviour they govern is built.

| # | Decision | Recommendation |
| --- | --- | --- |
| **U-1** | How the other branch is kept durably and in backups when divergence is found | A new record table (schema 13), `branchRecords`: the other branch's version of each differing record, with the branch, the package it came in and its state (outstanding, brought across, set aside). As a record table it is in backups, and it travels if authority moves before reconciliation ends, so a reconciliation can't be lost by a handover. It is never merged into the records it shadows. |
| **U-2** | Authority across whole replacements (restore, put-back, a complete package after a new epoch) | Authority belongs to the installation and the notebook, not to a file. The core carries the authority row into the replacement inside the same transaction that renews identity (as `put_back` does now). A restore on a read-only device leaves it read-only. A complete package from a new epoch is applied as a whole replacement only with the chef's explicit agreement: the receiver's own notebook is kept as a recovery copy, and the changes it has that the package lacks are counted in the warning. |
| **U-3** | What a device without authority records (O-15) | Captures only: captures, their originals, media, restriction changes and associations, as recorded. No uncertainties, outcomes or other records there; they are recorded once the capture reaches the notebook. Revisit in F4–F6 as O-15 says. |
| **U-4** | The disclosure decision for a transfer package | A package is a file the chef carries outside the device, so it gets its own purpose, `checked-transfer`, in `canDisclose` (obligation 2). Restricted (workplace or unknown) material may travel only once the chef has confirmed, on that device, that they may carry it this way, as continuity requires (directive §27). Without that confirmation, handing over is refused as a whole. Nothing is silently left out, because a partial notebook would break completeness and referential closure. |

**Settled by the specification, not reopened**:
- the transport is a file saved to a chosen location and opened on the other device;
- confirmation is a short code or the next package;
- the capture store is separate;
- nothing is combined automatically.

## 7. Estimate

Kept at **2.25 to 3 units** (D177). The feasibility note's parts still stand. Checkpoint 3's review of differences carries most of the uncertainty. Any revision will be reported at a checkpoint.
