# F9 final report: checked transfer, divergence and reconciliation

*15 Dec 2026, at `78de2f5`, on `main` in the Gus worktree (`mep` unchanged at `a99a7c5`; nothing pushed). Checkpoint 3 as authorised by the review of checkpoint 2 (§7–§9), and F9's final verification. Work stops here for final F9 acceptance, before F10.*

## 1. Summary

F9 is built. Checkpoints 1 and 2 (packages, checked handover, editing authority, interruption and recovery) were accepted with clarifications (D178 and the review of checkpoint 2). Checkpoint 3 adds divergence and reconciliation (§2). Final verification adds:
- a media-heavy transfer at 100 photos of 2.5 MB;
- the whole unit, Rust and end-to-end suites (§5).

Nothing in the review's "not authorised" list was done. No branch was reset, deleted, force-updated or rewritten. No preserved notebook, installation or physical device was touched.

## 2. Reconciliation (checkpoint 3)

### 2.1 What was built

| Part | Where | What it does |
| --- | --- | --- |
| Detection | `src/domain/transfer/receipt.ts` | A package whose head is concurrent with this notebook is `diverged` when its base is unknown here or covered, and `needs-complete` otherwise. Only vectors decide. Times, turn numbers, arrival order and which package is newest are never used for a concurrent package. |
| Keeping the other branch (U-1, schema 13) | `src/data/schema.ts` (`branchRecords`); `src/data/transfer/package.ts` → `bringForward` | A diverged receipt leaves every notebook record as it is here. Each record the package adds, replaces or conflicts with is kept as a `branchRecord`: the other branch's whole row exactly as it arrived, with the package, the sender and the device that kept it. A version with the same content is kept as `equivalent`; nothing is asked about it. The receipt is otherwise the checked receipt of checkpoint 2: applied to a copy, checked by the integrity checker, and switched in with a recovery copy. Editing authority moves with the package as before. |
| Durable, in backups, in transfers | `branchRecords` is a record table; `backup.rs` (`more_media`); `mediaStore.ts` (`MORE_MEDIA`, `BLOB_REFERENCES`) | Kept versions survive restart, backup, restore and handover. A kept photo's original bytes travel and are never removed by media cleanup. A handover while versions are outstanding is a complete package (`authority.ts` → `handoverBase`), so the receiver shows the same versions to settle. Incoming kept versions merge with those here: a settled one beats an outstanding one, and the result carries a new change. |
| Review in the chef's terms (§8) | `src/data/transfer/reconcile.ts` → `reconciliationView`; `src/features/settings/ReconcileScreen.tsx` (route `/reconcile`) | Differences are grouped by what they're about: a preparation, dish, menu or capture. Each says: <ul><li>how it stands: new there, changed only there, changed on both, or deleted on one and changed on the other;</li><li>what differs, by field, in culinary words ("words", "name", "resolution");</li><li>every version, with where and when it was changed and whose it is;</li><li>what else is affected: uses, menus, links, uncertainties, and disagreements whose evidence changed;</li><li>that whichever is chosen, the other is kept as history.</li></ul>A notice on every screen ("Reconciliation outstanding: N … Settle…") stays until all are settled; Settings → Transfer says why. There is no branch list, field merging or branch management. |
| Settling | `useVersion`, `keepThisVersion`, `settleSubject`, `bringCapturesAcross` | <ul><li>**Use a version**: its content is written as a new change whose vector covers every version settled, so the choice travels like any edit.</li><li>**Keep this notebook's** (or leave a new one out): the notebook's content stays, as a change covering all versions. Where there is no record here, this writes a tombstone holding the content.</li><li>**A whole subject one way**: refused when "the other device's" would be ambiguous (more than one other version).</li><li>**New captures together** (additive): each with its photos and links.</li></ul>The settled versions stay as `used` or `not-used` history; nothing kept is ever deleted. |
| Preconditions | `reconcile.ts` | Each choice carries a fingerprint of what was shown. If the record or any version has changed since, the choice is refused (`stale`) and nothing changes. All writes of one choice are one transaction. |
| Dependencies | `reconcile.ts` | <ul><li>What a chosen version names that is new or deleted here and has its own version comes with it: a capture's photo, a dish line's dish.</li><li>A version that needs something the chef left out is refused.</li><li>A dish line needs a live dish. A dish isn't deleted while it still has live lines here.</li><li>Derived indexes are updated afterwards.</li></ul> |
| Uncertainties and disagreements | `domain/transfer/reconcile.ts` → `keptResolutions` | When an uncertainty was resolved differently on both devices, the chosen resolution is current. Every other one is kept in `earlierResolutions`, oldest first. A disagreement is shown as affected when a piece of its evidence changed on the other device. |
| Restriction | `domain/transfer/reconcile.ts` → `settledRecord`; `reconcile.ts` | A settled record is as restricted as the strictest version settled. A photo is at least as restricted as the capture that shows it. A kept version's own restriction is at least its version's. Nothing loosens. A handover holding kept workplace or unknown versions needs the `checked-transfer` confirmation (U-4), as for any record. |
| Integrity | `src/data/integrity.ts` | Checks each `branchRecord`: <ul><li>table, key and state are valid;</li><li>the version's id matches;</li><li>it keeps its vector and dot, and its own vector covers them;</li><li>a media version's blob is present;</li><li>its restriction is at least as strict as the version's;</li><li>it is settled exactly when it isn't outstanding.</li></ul> |

**Tap counts**, common path:
- from the notice, Settle… is 1 tap;
- each difference is 1 tap;
- a whole preparation, dish, menu or capture one way is 1 tap;
- all new captures from the other device are 1 tap.

### 2.2 Compatible changes and conflicts

"Nothing is combined automatically" is settled by the specification (F9_PLAN §6), and the review asked that compatible changes be kept distinct from conflicts. So:
- What changed **only here** is the notebook's own, and is never asked about.
- What changed **identically on both** (including deleted on both) is kept as `equivalent`, and not asked about.
- What changed **only there** or is **new there** is shown as such ("Changed only on the other device", "New captures from the other device"). It is brought across with one tap, or a group with one tap. It isn't applied unasked, because the receiving device can't know the chef wants it.
- What changed **on both**, or was **deleted on one and changed on the other**, is a conflict. Both versions are kept until the chef chooses.

### 2.3 The review's §7 cases

| Case | Shown by (`src/app/transfer/reconcile.test.ts` unless named) |
| --- | --- |
| Original identities and provenance | Each kept version equals the sender's row exactly: id, aggregate, vector, dot, epoch, times, restriction, deletion and content. The arrival records the package and sender. |
| Version vectors and causal history | Every settled record's vector covers the notebook's version and every version settled (two-way and three-way). A replay is a duplicate, never a new divergence. After settling, the next package is changes-only and the other device ends identical. |
| Relationship and aggregate integrity | A capture's photo and a dish line's dish come with them. A line or capture needing something left out is refused, changing nothing. Integrity passes after every settlement. |
| Competing deletions and tombstones | Deleted here and changed there: the correction can be brought back. Deleted on both: `equivalent`. Keeping something out writes a tombstone holding its content (`src/domain/transfer/reconcile.test.ts`). |
| Original media and bytes | A new photo from the other branch is kept with its bytes, hash checked, through media cleanup, backup and restore, and the media-heavy run (§3). |
| Restriction preservation | A capture made workplace there keeps the result and its photo workplace. The handover with that kept version is refused without the confirmation, naming it. Domain tests show the strictest rule. |
| Repeated divergence, more than two alternatives | Three devices edit one capture. Two packages arrive and both versions are kept, never overwriting each other. A subject-wide "the other device's" is refused as ambiguous. Choosing one settles all three; the other is `not-used`. |
| Unresolved alternatives across backup, restore and transfer | Outstanding versions survive restart and a backup restored elsewhere (with the kept photo's bytes). A handover before reconciling is complete, and both devices show the same subjects and fingerprints. |
| Uncertainty and disagreement resolutions changed on both | Both resolutions are kept: one current, the other earlier. A disagreement is shown as affected when its evidence's outcome changed on the other device. |
| Exceptional recovery and delayed package arrival | Every scenario starts as S-13: a handover seems lost, editing is taken back, and the package arrives later. An older package from the other device arriving after a newer one is refused as stale, changing nothing. |
| Partial histories | A package based on a state this notebook never had is refused (`needs-complete`), changing nothing. |
| Stale reconciliation decisions and atomic preconditions | A choice made on what was shown is refused once that has changed, and nothing changes. Each choice is one transaction. |
| In the real app (`e2e/transfer.spec.ts`, S-13) | Two installations: <ol><li>the tablet hands over and the desk edits a capture and adds one;</li><li>the tablet takes editing back and edits the same capture;</li><li>the desk's package arrives;</li><li>the notice appears and the screen shows both words;</li><li>the new capture is added and the desk's correction used;</li><li>the notice goes.</li></ol> |

## 3. Transfer completeness

- **Every record table at schema 13** crosses a transfer exactly, `branchRecords` included. Device-local and derived state stays behind. The guard fails if a record table is added without coverage (checkpoint 1, extended).
- **Media.** Packages and backups carry the blobs of media records and of kept media versions. The wholeNotebook fixture now includes a `superseded` kept version.
- **Media-heavy run** (`tests/fixtures/notebooks/transferMedia.test.ts`, optimised core, 100 synthetic photos of 2.5 MB, report `F:\gus-06b\evidence\f9\transfer-media-100x2500kb-release.json`):

| Stage | Seconds | Size |
| --- | --- | --- |
| Hand over the complete package | 0.6 | 256 MB |
| A new device receives it (staged with every hash checked 0.8) | 0.9 | |
| Deep integrity on the receiver, every blob re-hashed | 0.2 | |
| Hand back changes only, carrying only the 10 new photos | 0.1 | 25.6 MB |
| Receive it | 0.3 | |
| Receive two branches, keeping the other branch's photos | 0.3 | 12.8 MB |
| Back up with versions outstanding | 0.6 | 307.3 MB |
| Bring the other branch's photo captures across | 0.2 | |

Every photo arrived with its bytes. The run passed on the optimised core in 36 s with no failures.

## 4. Recovery

Checkpoint 2's kill-point evidence applies unchanged to a diverged receipt. It is the same staged copy, integrity check and recorded switch, so an interrupted diverged receipt leaves the notebook as it was or wholly received with its kept versions. A diverged receipt keeps a `before-receive` recovery copy like any receipt. Kept versions are recovered with the notebook from backups and recovery copies, since they are records.

## 5. Verification

| Check | Result |
| --- | --- |
| Unit tests (whole suite) | 1,168 passed, 9 skipped (on request: the scale and media runs), 87 files (log `F:\gus-06b\evidence\f9\unit-final.log`) |
| Rust storage core tests | 40 passed, 2 ignored (log `F:\gus-06b\evidence\f9\rust-final.log`) |
| Typecheck and guards | Passed; the guards run in the unit suite and passed |
| End-to-end (whole suite, Windows test build at `78de2f5`, 320, 390 and 1,400 px) | 230 passed, 192 skipped by width or on request, 1 failed: a worker termination (below). The three transfer journeys passed at every width: 9 of 9 (log `F:\gus-06b\evidence\f9\e2e-f9-final.log`) |
| Media-heavy transfer | Passed (§3) |

**Worker terminations.** The Playwright worker termination recorded at checkpoint 2 (0xC0000409 during a scaling journey at 320 px) stays **unresolved**, with no corresponding application failure shown. Later passes don't replace it. **It recurred in this run**: the worker terminated (Windows 0xC0000409) during the F3 capture journey "about the record on screen" at 390 px, a different spec from before. The journey wasn't rerun into a pass. Under D165 obligation 5, a further recurrence calls for focused investigation. That investigation (crash dumps, Windows error reporting) changes the machine's configuration, so it isn't done here without authorisation. It is carried as an F10 entry condition.

**Search latency.** The search-latency qualified exception (D177) is retained unchanged. It is repeated at the next recorded build, which is F10's, not here.

## 6. Defects found and corrected in checkpoint 3

- **The damaged-package test passed for the wrong reason.** A longer manifest moved the flipped byte into an unused field of a zip local header. Content is CRC-checked and hash-checked, so nothing unsafe was accepted. The test now damages `data.json`'s bytes. See §7 for the remaining observation.
- **A capture was left before it was saved** in the new journey at 390 px. The journey now waits for the Keep confirmation.
- **Relationship integrity on dishes had no test.** Added (§2.3).

## 7. Outstanding limitations

- **Complete packages while versions are outstanding.** A handover before reconciling is complete, not changes-only, so a large notebook's handover is slower until the chef settles. This is deliberate: the receiver must show the same versions.
- **Records the receiver had and a complete package lacks** are moved into kept versions (physically removed from the table and preserved as `branchRecords`). Nothing is lost, and they're shown to settle. The notebook's tables differ from the sender's only by those settled choices.
- **Zip local headers aren't cross-checked** against the central directory. Content is checked by CRC and hash, so damage there is harmless, but it isn't reported.
- **Media derivatives aren't written into backups or packages**, although `GUS_BACKUP_FORMAT.md` says their blobs travel. No derivative is ever made yet, so nothing is lost today. It must be corrected before any feature makes one.
- **Edit controls stay visible** on a read-only device (accepted at checkpoint 2).
- **Carried obligations, unchanged**:
  - the worker termination (§5);
  - the search exception;
  - the five F3-C obligations;
  - physical-device, platform-permission (including the Android microphone and camera declarations) and installation obligations;
  - F10 verification and the professional trial.
- No physical-device session or installation change was made. Phones are untested.

## 8. Estimate to permanent Notebook adoption

F9 came in within its estimate of 2.25 to 3 units: about 2.4 (checkpoint 1 about 0.5, checkpoint 2 about 0.9, checkpoint 3 and final verification about 1.0). Checkpoint 3's review of differences carried the uncertainty, as expected.

| Step | Units |
| --- | --- |
| F10 Verification and the professional trial (including capture and transfer on the devices) | 1.5–2 |
| **Remaining** | **about 1.5–2** |

- **Elapsed**: about 2 to 3 weeks of sessions with reviews, before the trial's own length.
- **Louis**: about 4 to 6 hours, plus the trial.
- **Risks**:
  - the device checks: permissions differ on the tablet, and a handover between the tablet and Windows has only been shown between two Windows installations;
  - the worker terminations, if F10 must resolve them first;
  - the search margin.
