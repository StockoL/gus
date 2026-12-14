# F9 feasibility: checked transfer of editing authority

> *D168 (14 Dec 2026): the Mep import is removed. References below to `importMepBackup.ts` and to a replacing Mep import describe the code when this note was written; whole-notebook replacements are now restore and put-back. The constraints and estimate stand (`F2_PLAN.md` §11.4).*

*F2 W0.4 (F2-21). 12 December 2026, at `4815afd`.* A note, not a design, and not authorisation to implement F9. It answers one question: do the foundations built in S0 to F2 support the authority-transfer model agreed in `FPU_RECONCILIATION.md` §5.1 (D151), and what must F2 accommodate so that F9 isn't made harder? Everything here was read from the code, with file references, and checked by running the tests named.

## 1. Answer

**Yes, with five constraints and one defect, now corrected.** The model needs four things the foundations already provide: an installation identity that is never copied, uniquely named changes (dots) with version vectors, epochs that mark whole-notebook replacements, and a recorded, recoverable switch. What F9 must add (authority state, packages, a capture store, divergence review) can be built on them without changing the record format. The material risks are about **whole-notebook replacements** (restore, a replacing Mep import, putting a recovery copy back): they can't be expressed as changes, so F9 must treat them as a new base, and the epoch is the signal for that.

## 2. What the model needs, and what exists

| Model needs (§5.1) | Exists | Where | State |
| --- | --- | --- | --- |
| A device identity per installation, never copied by restore or file copy | Yes | `src/data/records.ts → ensureNotebook` (device belongs to `installationId`, kept by the core outside every database); `restoreBackup.ts` never writes the backup's device | Implemented and verified (F1-8) |
| Every change uniquely named: a dot (device, counter) | Yes | `records.ts → nextDot, stampNew, updateRecord, tombstone`; integrity requires a dot and an epoch on every record (`integrity.ts`) | Implemented and verified. **Defect found and corrected** (§3.1) |
| Version vectors to compare states and detect divergence | Per record | `RecordBase.vv` | Implemented; see constraint C1 |
| Epochs to mark a replaced notebook | Yes | `NotebookMeta.epoch`; a restore (`backup.ts`, `newEpoch: true`) and a replacing Mep import (`importMepBackup.ts`) start a new one; now also putting a recovery copy back (§3.1) | Implemented and verified |
| Deletion as a change that travels | Yes | `records.ts → tombstone` (`deletedAt`, `deletedBy`, vector moved on); revival is a new change in the same history (`updateRecord`, `revive`) | Implemented and verified |
| Applying a package in one step, or not at all, with recovery | Yes | Staging databases and the core's recorded switch (`src-tauri/store/src/switch.rs → adopt_for, put_back, switch_in`); kill tests at every point (`kill.rs`, `importMepBackup.test.ts`) | Implemented and verified (F1-6, F1-20, F2 W2) |
| Transfer packages with a manifest and hashes (D118) | In part | Backup format v1 (`GUS_BACKUP_FORMAT.md`; `writeBackup.ts`, `backup.rs`): streamed zip, manifest, SHA-256 per file, media by hash, bounded | A full-state package is a backup in all but name; a changes-only package is absent |
| Read-only devices that keep capturing | No | The store has no read-only mode; Mep's handover lock was never carried over | Specified, absent |
| Capture store separate from the read-only copy | No | Captures themselves are F3 | Specified, absent; the core already handles several named databases (`valid_name`, staging), so a separate capture database is feasible |
| Divergence detection and preserving both branches | No | | Specified, absent; not yet designed |
| Record-by-record review of differences | No | | Specified, absent; not yet designed |

## 3. Deletion and causal history across transfer

| Kind | Behaviour now | Across a transfer |
| --- | --- | --- |
| **Tombstones** | A deleted record stays, with `deletedAt`, `deletedBy` (the dot of the deletion) and its vector moved on. Nothing purges them. | Travel as ordinary changes; a deletion on one branch and an edit on the other are a both-branches difference (§5.1 d.4), visible by their vectors. **Constraint C2**: never purge a tombstone that a device which may still hold the record hasn't seen; with no purge at all today, this holds by default. |
| **Archived records** | Archiving is a field change (`archivedAt`, `archived`) through `updateRecord`: a change like any other. | Travel as changes. Per-kind archive semantics (W5.7) must stay field changes, never removals or moves to another table, so that they transfer and compare. |
| **Hard removals** | Only derived index rows (`ingredientUses`, `preparationUses`, rebuilt) and synthetic test media in test builds (`testTools.ts → removeSyntheticMedia`, unreachable in production). | Nothing a chef can do removes a record without a tombstone. **Constraint C3** for W5.8: destructive deletion must remain a tombstone at the record level (with its media released by cleanup only later), or it can't be told apart from "never received". |
| **Recovery copies** | Whole-notebook files on one device (`gus.before-<reason>-<time>.sqlite`), kept indefinitely, never part of a backup or package. | Local history, not shared history. Putting one back is a whole-notebook replacement (constraint C4). |
| **Whole-notebook replacements** (restore, replacing Mep import, put-back) | The notebook keeps its `notebookId`; a new epoch starts; records that aren't in the new state simply aren't there (no tombstones for them). | **Can't be sent as changes**: a delta would silently omit the removals. **Constraint C4**: F9 treats a new epoch since the last transfer as a new base: the package is full-state, and the receiver either recognises it as a deliberate replacement (and keeps its own state as a branch or recovery copy) or refuses it. The epoch makes this detectable; nothing more is needed in the record format. |
| **Imports** | A Mep import into an empty notebook adds records with new dots (`stage.ts → stampNew`), same epoch; a replacing import starts a new epoch. | The first is ordinary additive change; the second falls under C4. Import runs (`runs`) are device-local (not a record table), as they should be. |

### 3.1 Defect found and corrected: putting a recovery copy back rewound the device counter

`switch.rs → put_back` swaps the copy in whole, including its `meta.device` row. The copy's counter is the device's counter *when the copy was made*; the notebook it replaced (kept in turn as `gus.before-put-back-…`) had used the counters after it. New changes would then reuse dots already used for different changes, breaking D121's uniqueness, which F9's divergence detection depends on. The only path that puts a copy back today is recovery from a failed import (`importMepBackup.ts → recoverRun`), and the set-aside notebook never leaves the device, so nothing was harmed.

**First correction** (commit `3c68687`): after a put-back, `records.ts → afterPutBack` started a new epoch and gave this installation a new device identity.

**Interruption boundary (W4 review, corrected):** that correction ran as separate awaited steps after the switch: put back, reopen, renew the identity, record the outcome. If the process ended after the physical put-back but before the identity was renewed, the earlier notebook was in place and writable with the old device and counter, and start-up recovery saw its run as `committing` ("the switch didn't happen") and renewed nothing. The required invariant (an earlier notebook state never becomes writable with a writer identity and counter able to reuse issued dots) did not hold at that boundary.

Now the storage core renews the identity **inside the copy, durably, before the switch is recorded** (`switch.rs → put_back → fresh_identity`): one SQLite transaction gives the notebook row a new epoch and writes a new device (`counter: 0`, this installation's id), then the switch is recorded and finished as before. There is no point at which the put-back notebook is in place with the old identity: if the process ends after the identity write and before the switch, the imported notebook is still in place and recovery repeats the put-back (writing another fresh, never-used identity); from the switch record on, the next start finishes the switch with the identity already renewed. The notebook id, its `createdAt`, the installation id, every record and its dots, and the set-aside notebook are untouched. `afterPutBack` is removed. Recovery also now records truthfully that a put-back happened when it finds the run as `committing` with a put-back copy made since the run started.

Evidence: `store/tests/kill.rs → a_put_back_killed_at_any_point_never_leaves_the_earlier_notebook_writable_with_its_old_device_and_counter` (no kill, and kills at `put-back:identity`, `switch:recorded`, `switch:old-moved`, `switch:new-moved`; it fails with the identity write removed), and `importMepBackup.test.ts → a put-back the app ends straight after…` (through the app's recovery: same notebook id, new epoch distinct from both earlier epochs, device `counter: 0` with this installation's id, run recorded as put back).

## 4. Constraints F2 (and F3) must accommodate

| # | Constraint | Applies to | Why |
| --- | --- | --- | --- |
| **C1** | Vectors are kept **per record**, though `RecordBase.vv` is documented as the aggregate's. An aggregate's state is the join of its members' vectors (tombstoned members included). New multi-record aggregates (menus, menu dishes and assignments share `aggregateId` = the menu) must keep `aggregateId` stable and never move a record between aggregates. | W5 (menus), F9 | Divergence is detected per aggregate |
| **C2** | No tombstone purge without a "seen by every device" rule. | Any cleanup | Purging would make a deletion look like a record never received |
| **C3** | Destructive deletion (W5.8) stays a tombstone; archive stays a field change. | W5.7, W5.8 | Both must travel and compare |
| **C4** | Every whole-notebook replacement starts a new epoch; putting a copy back also gives a new device identity, written by the core into the copy before the switch (`switch.rs → put_back`), so no interruption can leave it in place without one. | Restore, import, recovery-copy features | F9 uses the epoch to know a delta is impossible |
| **C5** | **Derived state is rebuilt, never transferred**: indexes now, the **search index in W6**. After applying a package (or a restore, or an import), every derived structure is rebuilt or updated from records; nothing in search may be the only copy of anything. | W6 | A package carries records only |
| **C6** | **Device-local state stays out of record tables.** `settings` is a record table and would travel; a device preference (for example the current kitchen: the import offers Mep's `place` as this device's kitchen, and it must stay a device preference) must be kept per device, not as a notebook setting. | W5, F3 | A transfer must not change another device's preferences |
| **C7** | Content-store cleanup must count packages in transit (outgoing and received but unapplied) as references, as it already counts recovery copies and refuses when a database can't be read. | F9 | Otherwise a package's media could be released |

None of these changes F2's scope: C1, C3 and C5 are properties to keep while building W5 and W6, C4 and C6 are already true of everything F2 builds, and C2 and C7 belong to F9.

**W4 review (accepted in principle).** C1 to C7 are accepted in principle, C4 subject to the recovery identity clarification above (now corrected at the interruption boundary). Carried into W5 and W6 (recorded in `F2_PLAN.md` W5.10 and W6.6): stable aggregate membership (C1), tombstones rather than unrecorded destructive removal and archiving as a recorded field change (C3), derived and rebuildable search state (C5), device-local preferences outside transferred records (C6). C2 and C7 stay with F9. **For F9's detailed design, not now:** establish that changes-only package selection is correct across divergent and partially received histories (a receiver that has some of a sender's changes, two devices that both changed since their last exchange, an interrupted transfer).

## 5. Material risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Changes-only packages need a reliable "since the last transfer" | A missed change is silent loss on the receiver | Compute by vectors (every record's dot is newer than the last confirmed vector), not by timestamps; the per-record dot makes this exact |
| Whole replacements on the authority holder (C4) | A receiver could apply a delta to the wrong base | Epoch check refuses; full-state package for a new base |
| Divergence review across large aggregates (a formulation with many revisions) | Review becomes unreadable | Review at aggregate level first, then records; revisions are append-only, so both branches' revisions can usually be kept side by side (D133-like) |
| The capture store's associations to records changed or deleted on the other branch | Lost context | §5.1 e already requires keeping and listing them; tombstones (C2) make "deleted" distinguishable from "unknown" |
| Read-only enforcement only in the page | A second window or a stale page writes anyway | Enforce in the core (refuse writes to the notebook while read-only), as preconditions already are |
| "Under a minute" transfers with large media | Slow daily practice | Packages carry only new blobs by hash; measured in F9 with the 06B large library |

## 6. Revised F9 estimate

`FPU_RECONCILIATION.md` §8 gave F9 **1.5–2 units + 0.5 verification**, before any design. With the foundations confirmed and the gaps named:

| Part | Units |
| --- | --- |
| Authority state and core-enforced read-only mode | 0.2–0.3 |
| Packages: full-state (reusing the backup format) and changes-only by vectors; receive, check, apply by the recorded switch; repeated and stale packages | 0.5–0.7 |
| Confirmation, exceptional recovery, branch start | 0.15–0.25 |
| Capture store on a read-only device, capture-only packages, incorporation | 0.3–0.4 (depends on F3's captures) |
| Divergence detection and preserving both branches | 0.2–0.3 |
| Record-by-record review of differences | 0.3–0.5 |
| **Implementation** | **1.65–2.45** |
| Verification (kill points, repeated and stale packages, divergence journeys, timing with a large library) | 0.5 |

**Revised: about 1.75–2.5 units + 0.5 verification** (was 1.5–2 + 0.5): the lower end rises a little for whole-replacement handling (C4) and the capture store's own database; the upper end by 0.5 for the review of differences, which is still undesigned. Provisional (±50 %), as every figure in §8. **Effect on the Notebook release**: about 12.25–15.5 units in all (F2_PLAN §7 said 12–15).
