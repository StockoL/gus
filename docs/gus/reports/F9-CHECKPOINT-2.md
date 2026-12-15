# F9 checkpoint 2: handover, editing authority, interruption and recovery

*15 Dec 2026, at `8bfc2ef`, on `main` in the Gus worktree (the closing message of the session wrongly said `mep`; `mep` is unchanged at `a99a7c5`). A review boundary (D177 §7, D178 §6; `F9_PLAN.md` §4). Work stops here for review before checkpoint 3.*

## 1. What was built

| Part | Where | What it does |
| --- | --- | --- |
| Editing authority, enforced by the core | `src-tauri/store/src/authority.rs`; `lib.rs` (commit) | A device-local `meta.authority` row: `holder` or `relinquished`, for one notebook id, never in a backup or package. Every commit that writes a record table is refused (`read-only`) unless this device holds this notebook. So a second window or a stale page can't write. A storage upgrade is exempt (the same mechanical change on every device). A notebook with no row (made before F9, staging, tests) is writable as before. |
| Authority across switches (U-2) | `switch.rs` (`carry_authority`, `adopt_with`, `put_back`) | Restore, receipt and put-back carry **this device's current** authority into the incoming notebook before the switch is recorded. Restored or put-back contents never bring authority with them. A new installation has authority over its own new notebook only, so a backup restored there is read-only until authority is taken deliberately. |
| Authority states | `src/data/transfer/authority.ts` | Relinquish (durable **before** the package is written), mark written, mark failed, cancel (only when no package can exist), confirm by code, exceptional recovery (`takeAuthorityHere`, a new branch id, the last confirmed transfer kept), the authority a receipt brings, and the next package's base. Each handover has a **turn**: the package carries it, and a receiver takes only a later turn. |
| Checked receipt (D178 §5) | `src/data/transfer/package.ts` → `receivePackage`; `switch.rs` → `copy_notebook` | <ol><li>The package is staged with every hash checked.</li><li>It is classified; refusals stop here.</li><li>The notebook is **copied** (its commit counter noted). The changes and the authority the receipt brings are applied to the copy, the indexes updated, and the integrity checker run on the copy.</li><li>Only then is the copy switched in by the recorded switch. The switch keeps the notebook as it was (`gus.before-receive-<ms>.sqlite`) and is refused if the notebook changed since step 3.</li></ol>Staging is always removed. Before the switch is recorded, the notebook is untouched, with its authority. After that, the switch completes at the next start, with authority travelling inside the switched-in notebook. A failed check discards the copy, so a failed or unverified notebook is never the one being edited. |
| Agreed replacement (U-2) | `receivePackage(…, { replace })`; `saveAgain(…, { complete })` | A complete package from the same notebook after a restore on one side (another epoch) is refused. The refusal counts the records here that the package doesn't have, and the notebook is replaced only if the chef agrees; it is kept as a recovery copy. A changes-only package in that case asks for a complete one, which the sender can save again under the same handover. |
| Capture store (U-3) | `src/data/transfer/captureStore.ts`; `handover.ts` (`captureTarget`, `sendCapturesOnly`, `settleTransfers`) | Without authority, captures and their media and associations go to a separate database, `gus-captures`. It has its own device identity and is outside the read-only notebook. Associations are kept as intended and are not validated at capture time. A **capture-only package** takes them to the device that edits, without moving authority. When authority returns, or at start once it is held, they are incorporated additively. Each association is assessed against its current target (current, changed, archived, deleted, missing); missing ones are kept back and listed. Rows leave the store only after the notebook commit. |
| Disclosure (U-4) | `src/domain/restriction/restriction.ts` (`checked-transfer`); `handover.ts` | Every record a package would carry is checked for the `checked-transfer` purpose (no restriction recorded counts as unknown). Without the device's confirmation, the whole handover is refused and authority isn't moved; nothing is left out. The confirmation is device storage (`transfer.privateConfirmed`), revocable, and permits nothing else. |
| Desktop file grants | `src-tauri/src/files.rs` | New dialog purposes: save and open a transfer package. A chosen package may be **read** again during the session (to receive after agreeing to a replacement); writing stays one-time, as for backups. |
| Interface | `src/features/settings/TransferSection.tsx`; `App.tsx` (`ReadOnlyNotice`); `CaptureDialog.tsx`; `app/notebook.ts` | Settings → Transfer covers: <ul><li>the state;</li><li>the confirmation, with the plain security statement;</li><li>hand over;</li><li>receive;</li><li>the code to give, from the durable receipt;</li><li>confirm by code;</li><li>save again, or save with the whole notebook;</li><li>cancel (only when no package was written);</li><li>agreed replacement;</li><li>send captures;</li><li>the last incorporation;</li><li>exceptional recovery, with the agreed FPU §5.1 c warning.</li></ul>A read-only notice appears on every screen. Capture says where a capture went. Startup settles transfers. |

Tap counts, common path:
- hand over: 3 taps, plus 1 the first time on a device;
- receive: 3 taps, then Gus starts again and shows the code;
- confirm: typing the 6 characters and 1 tap;
- send captures: 3 taps.

## 2. Evidence

**Independent stores.** `src/app/transfer/handover.test.ts` runs each device as its own storage core, data folder and device storage. A device "restarts" by ending its core process and starting a new one on the folder. Packages pass only as files. In `e2e/transfer.spec.ts` the devices are two installations of the Windows test build, each with its own data folder. They run alternately, because the app is single-instance.

| D178 §6 workflow | Shown by |
| --- | --- |
| Durable relinquishment and restart | S-10 test: after handing over and restarting, the tablet is `relinquished`, record writes are refused by the core, and reading still works. |
| Resending and replay protection | The same package saved again has the same id and head, and is received once. The first copy arriving later is a duplicate. After the desk works, the old package is older and is refused with nothing changed. A package written at an earlier turn is ignored even when its content matches (the unchanged hand-back is accepted because its turn is later). |
| Interrupted receipt and recovery | The core is killed at six points: copied, staged, authority written, switch recorded, old moved, new moved. Each time, after a restart, the notebook is either exactly as it was (still read-only; receiving again completes it) or wholly received with the authority it brings. It is never between. The integrity check passes, and no staging remains. |
| Failed integrity verification | A damaged package is refused (unit and e2e); nothing changes, and the sender stays read-only and can save it again. A failing check on the copy discards the copy, leaving the notebook and its authority untouched. |
| Authority across restore and put-back | Four cases are shown: <ul><li>A relinquished device that restores its own earlier backup and restarts stays relinquished (unit and e2e).</li><li>A holder restoring its own backup stays holder.</li><li>A fresh installation that restores the backup gains nothing until authority is taken deliberately.</li><li>Putting back a copy made while holding doesn't change the current state, either way.</li></ul> |
| Exceptional recovery | Taking authority deliberately starts a branch, keeps the last confirmed transfer, and makes the next package complete. Captures waiting in the store join, with their own times. |
| Capture-only operation and preservation | Captures made while read-only survive a restart and a restore of the notebook. They travel in a capture-only package (authority unmoved), and their associations are assessed: one current, one to a target deleted on the desk, kept. When authority returns they are in the notebook once, the store is empty, and integrity passes. A photo captured while read-only arrives with its original bytes, hash checked. |
| Agreed replacement | After the read-only tablet restored a backup (a new epoch): <ul><li>the desk's changes-only package is refused;</li><li>its complete package is refused as replaceable, with the unshared records counted;</li><li>with agreement, it replaces the notebook, keeping a `before-receive` recovery copy.</li></ul> |
| Disclosure confirmation and refusal | Without confirmation the handover is refused whole and the device keeps editing. The confirmation is per device and revocable. |
| Representative complete and changes-only handover | The S-10 day, run both in unit tests and in the real app at 320, 390 and 1,400 px: <ol><li>hand over;</li><li>read-only consultation, search and working quantities;</li><li>capture while read-only;</li><li>a damaged package refused;</li><li>receive with code;</li><li>captures sent and added;</li><li>confirm by code;</li><li>hand back;</li><li>the capture there once.</li></ol> |

**Whole-workflow measurement** (`tests/fixtures/notebooks/transferScale.test.ts`, on request; it runs the same functions the Transfer page calls; report in `F:\gus-06b\evidence\f9\`):

| 5,000 preparations, optimised core | Seconds |
| --- | --- |
| Hand over: disclosure check over every record, relinquish, write the complete package (7.7 MB) and read it back | 4.9 |
| An empty notebook receives it: staged with every hash checked (2.7), finished and checked (9.0), switched in with a recovery copy | 11.7 |
| Confirm with the code | 0.0 |
| Hand back: disclosure, relinquish, write the changes-only package (1.4 KB) and read it back | 3.9 |
| Receive it: stage (0.1), classify (0.2), copy the notebook and decide (0.5), commit, indexes, integrity check on the copy (3.6), switch with a recovery copy | 4.5 |
| Settle at start | 0.0 |

The whole day's handover, out and back, takes about 25 s of the chef's waiting, against FPU §5.1's "under a minute". The integrity check on the copy is most of a changes-only receipt. Checkpoint 1's core figures (2.0 s to write, 16.7 s and 5.9 s to receive) are not comparable stage for stage: these figures include disclosure, authority and the switch. Report: `transfer-workflow-5000-release.json`. Phones are untested; device work needs its own authorisation.

**Suites.**
- Unit tests: 1,147 passed, 8 skipped (on request: the scale runs) (log `F:\gus-06b\evidence\f9\unit-cp2.log`).
- Rust store tests: all passed.
- Typecheck and guards: passed.
- End-to-end: the whole suite: 228 passed, 191 skipped by width, 1 failed. The failure was the Playwright worker process terminating (Windows 0xC0000409) during a scaling journey at 320 px, not an assertion. It remains **unresolved**, with no corresponding application failure shown; the spec passing when rerun alone doesn't replace it. The transfer journeys were then rerun after the last change: 6 of 6 passed at 320, 390 and 1,400 px.

## 3. Defects found and corrected

- **A restored notebook looked editable in the interface** when the core had synthesised an authority row for a device with no notebook: the row carried an `implicit` flag that the data layer trusted. The core now writes a plain row, and only a missing row counts as implicit.
- **An unchanged hand-back was refused as a duplicate**, so authority couldn't return without an edit. Replay is now judged by handover turn, and content duplicates by vectors.
- **A capture-only package was read twice on receipt**, which the desktop shell's one-time file grant would have refused. It is now staged once.
- **Receive-time recovery copies weren't listed** under Recovery copies, so they couldn't be put back from the interface. They are now listed and named.
- **The receipt message could be lost** to the restart that follows receipt. The code is now shown from the durable authority record instead.
- **Unawaited closes of staging databases** produced unhandled errors when the core was killed mid-receipt. They are now awaited.

## 4. Limitations and carried obligations

- Edit controls stay visible on a read-only device (accepted for the Notebook release). See §6 for refusal before composing.
- Divergence is detected and refused (`diverged`); keeping both branches is checkpoint 3 (U-1, `branchRecords`, schema 13), not built.
- Media-heavy transfer: shown at small scale here (a photo through the capture store; CP1's photo travel). A media-heavy run at scale is retained for F9's final verification.
- Retained:
  - the five F3-C obligations;
  - the search-latency disposition (repeat at the next recorded build);
  - the platform, physical-device, installation and worker-termination obligations.
  No physical-device session or installation change was made.

## 5. Estimate

Unchanged at 2.25 to 3 units. About 1.4 is spent: checkpoint 1 about 0.5, checkpoint 2 about 0.9. Checkpoint 3 (branches and reconciliation) remains.

## 6. Clarifications after review (15 Dec 2026)

**Branch.** All checkpoint 1 and 2 commits are on `main`, checked out in the Gus worktree, which is 86 commits ahead of `origin/main`. `mep` (`a99a7c5`, the preserved Mep branch, checked out in the original worktree) and `gus` (`d0e063c`) are unchanged and contain none of them. It was a reporting error, so nothing was moved.

**Interruption covers the switch and authority, not just records.** Each kill-point case now also checks:
- no switch record is left waiting;
- the notebook identity is the same notebook.

When not received:
- the durable authority (state, handed package, turn) and the identity are exactly as before;
- no recovery copy was made.

When received:
- authority is `holder`, recording the received package's id;
- exactly one new `before-receive` recovery copy exists.

**Captures waiting on a device.** Previously, a waiting capture could only be counted, not opened. Corrected with the smallest change:
- The Inbox lists them under **Kept on this device**.
- Each opens a capture page read from the capture store: words, photos and files opened and recordings played as in the Inbox, and what it was captured about (named from the read-only notebook).
- Only the capture's own editing is offered: its words, or deleting it. Linking, evidence, recipes, uncertainty and workplace status (canonical assimilation) wait until it has joined the notebook.
- After Keep, View goes there.
- A capture deleted before it ever reached the notebook leaves nothing behind on incorporation. A deletion of one already delivered by a capture-only package still travels.
- Shown in unit tests and in the real-app journey (reread and corrected while read-only, then delivered corrected).

**Refusal before composing.**
- On a read-only device, every action dialog that would write to the notebook opens with the read-only explanation and Close instead of its form. The exceptions are the dialogs that write nothing to it: working quantities, and a waiting capture's own edit and delete.
- The formulation editor shows the explanation under its heading instead of the editor.
- The core still refuses any write regardless.

**Disclosure (U-4).**
- The confirmation is device storage, revocable (tested).
- A capture-only package is checked for `checked-transfer` like a handover, and is refused whole without the confirmation (tested).
- Every record's restriction is identical on both devices after a handover, and a capture keeps its restriction through a capture-only package (tested): the confirmation weakens nothing.
- Refusal is always of the whole package. No path leaves restricted records out.
- No omission was found.
