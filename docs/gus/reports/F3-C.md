# F3: corrections and F3-C, evidence and uncertainty

Part of `docs/gus/reports/`. Answers "F3 acceptance decisions" (15 December 2026; D176). One report for the corrections, F3-C, their verification, what remains and the revised estimate. Stopped here for final F3 acceptance; F9 isn't started.

## 1. Summary

- **D176 recorded**: the eleven ordinary decisions and the A-11 wording accepted as requirements, with the clarifications on capture status, Undo and its preconditions.
- **Import identity corrected** (`f3b61a3`). An unfinished import now carries on only for the same folder, matched by its canonical location, which is kept on this device only. A folder with the same name is a new import, and the chef is told. A file changed since it was imported comes in again as a new capture, and the earlier capture is left as it was. A-11 is now implemented as worded.
- **F3-C built** (`3f85b5a`, `4e80b8a`). Uncertainty is recorded by hand on a capture, a recipe, or a line or step of a recipe version. Evidence that disagrees is joined by the chef, shown together, and stays open until resolved. A context resolution records when each version holds. The originals are never changed. Schema 12 adds one table.
- **Two defects found by the new journeys, fixed**:
  - **Dialog close race** (`2126124`). The browser's late `close` event could shut a dialog that had just been opened again, or lose the first characters typed into it. This explains the earlier intermittent keyboard-journey failure.
  - **Phone-bar contrast** (`6fd9e11`). The Capture label had too little contrast on hover in the phone bar.
- **Verification** on recorded build `4e80b8a`: the full suite passed (222 passed, 192 skipped by design, 0 failed, 0 refused, no worker terminations), isolation passed, and unit tests passed (1,111). The search latency at 5,000 missed its 150 ms p95 today (156 and 159 ms). The previous build, measured again under the same conditions, gave 162 ms, so this comes from today's machine conditions, not this change (§6).

## 2. The import correction (D176 §3)

- **Identity.** Listing a chosen folder now also returns its canonical location (`src-tauri/src/files.rs → FolderListing.folder`). Unfinished runs are kept device-locally (`capture.importRuns`, `src/app/capture/importRun.ts`), one per import, each with that location. Choosing a folder looks the run up by location only.
- **Not stored**: the location never goes into a capture, a media record or a backup. A capture's provenance stays the folder's name and the path inside it.
- **A namesake.** A folder with the same name but a different location is offered as a new import. The review says: "This isn't the folder of the unfinished import “X”, only one with the same name. It will be a new import; the other can still be carried on."
- **Resuming or starting again.** Choosing the same folder offers "Carry on importing “X”?". It shows how many files the import already took unchanged, with "Start a new import" beside "Carry on". Each unfinished run has a "Don't carry on" notice.
- **Changed files.** `planImport` (`src/data/captureImport.ts`) compares each file's size and last-changed time with what the run imported. A file that matches is skipped. A file that differs is listed in the review before carrying on, imported again as a new capture, and named in the result: "1 file had changed since it was first imported, so it was imported again as a new capture; the earlier one is as it was". Nothing is overwritten, and nothing watches the folder.
- **Kept**: originals stored first, then the media record and capture in one transaction; restriction `unknown`; folder access limited to the chosen folder.
- **Verified**:
  - unit: a file changed before carrying on (`captureImport.test.ts`);
  - journey: 300 files interrupted, a same-name folder imported as new, one file changed, carried on, the changed note found by search, re-choosing after finishing is a new import (`e2e/capture.spec.ts`);
  - the existing folder-grant and interruption journeys.

## 3. F3-C: evidence and uncertainty (D176 §4)

**What the chef can do.**

- **"Disagrees with…"** on a piece of evidence (capture page). The chef chooses other evidence for the same recipe, with a note of what differs. On the recipe and on each capture, under **Uncertain**, the pieces are shown together in the order they were captured. Each piece keeps its version, line or step, part, outcome, and how it compares with the recipe now. The disagreement is marked *not settled*, and no piece is marked as the right one.
- **"Resolve…"** asks how it was settled:
  - corrected;
  - kept as a separate recipe;
  - both hold, in different contexts (the contexts are required);
  - confirmed as it is;
  - something else.

  Each choice can have a note. **Reopen** keeps the earlier resolution and shows it. Resolving changes nothing else: captures, media, evidence links and outcomes stay exactly as they were. The unit test compares them before and after.
- **"Not sure about…"** on a capture, or on a recipe (the whole recipe, or one line or step of its current version). It records one of eight kinds with an optional note:
  - missing quantity;
  - unclear unit;
  - unclear handwriting;
  - guessed ingredient;
  - instruction not confirmed;
  - yield not known;
  - storage not known;
  - something else.

  The kinds are those listed in GUS §44. Conflicting evidence is the ninth kind, recorded through "Disagrees with…".
- **Reuse.** On a recipe, "missing quantity" and "yield not known" aren't offered, because the recipe already shows a line with no amount and a yield not recorded in its own structure. Recording the same open uncertainty twice returns the existing record.
- **Every action says what it did.** Recording and deleting offer Undo.
- **Never asked for.** Nothing is counted, badged or reminded. Noting an uncertainty doesn't organise a capture: it stays in the Inbox (journey).

**Not built** (D176): automatic conflict detection or comparison, AI, automatic correction, a confidence score, a task workflow, literature, F8.

**Schema decision.** I checked the no-schema-change approach against the requirements and didn't take it. Associations are binary links with one role and one evidence outcome. A disagreement joins two or more pieces and needs a note, a status and a resolution with its history. Fitting that into associations would have overloaded `part` and `outcome` with meanings an earlier build would misread. Schema 12 adds `uncertainties` (additive, no row upgrade) and reuses the existing references:

- `about` is a capture or a recipe (`NavigationalRef`), or a recipe's exact revision and element (`EvidentialRef`, as evidence uses);
- a disagreement's members are existing evidence association ids.

Earlier builds refuse a schema 12 notebook (D136). The backup format, fixtures and version tests are updated.

**Code**:

- data: `src/data/uncertainties.ts`, plus views in `src/data/captureViews.ts` (`uncertaintiesFor`, `otherEvidenceFor`);
- actions: `src/app/capture/uncertain.ts`;
- presentation: `src/ui/compositions/Uncertainties.tsx`, shared by the capture page and `src/features/library/RecipeUncertainties.tsx`;
- integrity: `src/data/integrity.ts`.

## 4. Canonical integrity (D176 §5)

| Requirement | How | Verified by |
| --- | --- | --- |
| Stable identity | `RecordBase`: UUID, own aggregate | backup round trip |
| Provenance | Evidence keeps its capture, revision, element and part; resolving never touches them | "resolved by context… the originals and their provenance stay" |
| Restriction | Strictest of the capture, the recipe and every capture in a disagreement, at recording; tightened on later writes and when a capture is made stricter; never loosened; shown and to be transferred as the stricter of stored and sources now | "as restricted as its strictest capture, and tightens with it" |
| Version and causal history | Version vector and dot per write; earlier resolutions kept on reopen; uncertainty about a line keeps the exact revision, and shows how it compares now | "kept against that version when the recipe changes"; "a correction worked into a new version keeps both pieces" |
| Tombstones | Delete is a tombstone with Undo; deleting a capture tombstones what was noted about it in the same change; a disagreement keeps a deleted piece, shown as deleted | "deleting a capture…", "deleting one is a tombstone" |
| Atomic changes, stale preconditions | One transaction per change; resolve, reopen and note edits carry the dot they were shown at and are refused if it moved | "a stale resolve, edit or reopen is refused" |
| Backup and restore | In `RECORD_TABLES`; format row and table row in `GUS_BACKUP_FORMAT.md` | "round-trips through a backup, resolved and earlier resolutions included"; fixtures restore and pass the deep check |
| Integrity rules | Kinds, statuses, resolution iff resolved, contexts given, references (live or deleted), evidence for the same recipe, two or more pieces | `checkIntegrity` in every F3-C unit test |

**F9 transfer obligations** (recorded in `F3_PLAN.md` §7, not built):

1. Referential closure for disagreements: send the pieces, or say they're absent.
2. Restriction gating by the effective restriction and `canDisclose`.
3. Concurrent resolutions keep both, never silently one.
4. Device-local import run state is never transferred.
5. Uncertainty tombstones travel like any record's.

## 5. Platform (D176 §6)

- **No change made.** The Android manifest still declares neither `RECORD_AUDIO` nor `CAMERA`. This is recorded as a known implementation gap with the Android device gate (D158).
- **Still to verify on hardware**: real Windows microphone permission, dictation, microphone, camera and file choice.
- **Not built**: no speculative permission change and no foreground device session.

## 6. Verification (D176 §7)

**Recorded build** `4e80b8a` from a clean tree: `Gus-Test_0.1.5_x64-setup-4e80b8a.exe`, SHA-256 `5a615a05fa789f38105aa4d39176e69fcd61327eee7d114ebf50a0f0b8c15f7f`. Build log `F:\gus-06b\evidence\f3\build-recorded-4e80b8a.log`.

| Check | Result | Evidence |
| --- | --- | --- |
| Unit (Vitest) | 1,111 passed, 7 skipped | 14 new F3-C tests in `src/app/capture/uncertainties.test.ts`; the import test "a file changed before carrying on"; the D176 Inbox test |
| Full suite on the recorded build | 222 passed, 192 skipped by design, 0 failed, 0 refused, **no worker terminations** this run | `F:\gus-06b\evidence\f3\e2e-full-4e80b8a.log` |
| Includes | The stale-Undo correction (outcome Undo journey), the import correction (300-file journey), disagreement settled by context with the originals kept, uncertainty noted by hand, keyboard-only capture, composition sweep 320–1600 px at 200 % text, axe light and dark | `e2e/capture.spec.ts`, `e2e/composition-sweep.spec.ts` |
| Isolation (test folder only) | 1 passed | `e2e-isolation-4e80b8a.log` |
| Search latency at 5,000 | p50 76, **p95 156**, max 239 ms (just after the suite); again alone: p50 87, **p95 159**, max 252 ms. Over the 150 ms limit | `e2e-latency-4e80b8a.log`, `-2.log` |
| Control: previous build `c843183`, same conditions, now | p50 80, **p95 162**, max 291 ms (it measured p95 125 this morning) | `e2e-latency-c843183-recheck.log` |
| Screenshots | 24, including the disagreement, settled, and a line's uncertainty at 390 and 1400 px | `F:\gus-06b\evidence\f3\shots-4e80b8a\` |
| Install journey | Not run (not authorised) | — |

- **Latency.** Nothing on the search path changed since `c843183`. The only library change renders on a preparation page, and the measurement types into the list with no page open. The older build is as slow today as this one. I read this as the machine's state today, not a regression, but the limit is missed on both, and the measurement should be repeated on a quiet machine before release. I didn't change the limit or the measurement.
- **Worker terminations.** None in this run. The earlier two (0xC0000409) stay unresolved, and the evidence is kept for F10. I haven't re-run anything to turn a failure into a pass.
- **Defects found while verifying, and fixed:**
  - **Dialog close race** (`2126124`). The keyboard journey failed once after Keep, then Capture: the dialog didn't appear. An earlier run lost the first characters typed at the same step. The browser queues the dialog's `close` event, and it arrived after the dialog had been opened again, shutting it. Both the capture dialog and the shared `Dialog` now ignore a `close` event while the dialog is open.
  - **Phone-bar contrast** (`6fd9e11`). axe found the phone bar's Capture label at too low a contrast when a pointer hovers it (dark label on the action colour). Hovering now darkens the circle only; the wrapped bar at large text still fills the place. The axe summary now names the failing elements.
  - **Button overflow.** The composition sweep found the first label ("Uncertain…", one word) too wide at 320 px with 200 % text. It is now "Not sure about…", in the page's own cluster of buttons.
- **Routine verification stayed non-disruptive.** Everything ran hidden, one run at a time, on the test folder only. The preserved notebooks (the four dated folders and `F:\gus-retained-20261215`) were checked present and not touched. No installation changes were made, and nothing was published.

## 7. Remaining limitations

- **Not searchable yet**: uncertainty and resolution notes aren't in the search index (search covers captures, D154). Including them would be a small addition to `searchIndex.ts`.
- **Fixed after creation**: a disagreement's set of pieces can't be changed once recorded. To add a third piece, delete it and record it again with all three (Undo covers the deletion).
- **Not every line moves with its uncertainty**: an uncertainty recorded on the recipe as a whole stays with the version it was recorded against, and shows how that version compares with the recipe now. It doesn't follow a line that was moved or rewritten, unless it was recorded about that line.
- **Not yet built**: concurrent resolution across devices (F9 obligation 3).
- Android permissions gap, physical device checks and the Windows microphone: as in §5.
- **Worker terminations**: still unresolved and kept for F10 (see §6).

## 8. Revised estimate to Notebook adoption

The import correction and F3-C came in at about 0.5 units, the upper end of F3-C's 0.25–0.5.

| Step | Units |
| --- | --- |
| F9 Checked transfer (now including the five obligations in §4) | 2.25–3 |
| F10 Verification and the professional trial (with capture on the devices, the Android permissions and the worker terminations) | 1.5–2 |
| **Remaining** | **about 3.75–5** |

- **Elapsed**: about 4 to 6 weeks of sessions with reviews, before the trial's own length.
- **Louis**: about 7 to 10 hours, plus the trial.

## 9. For final F3 acceptance

1. The import correction (§2), and A-11 as now implemented.
2. F3-C as built (§3), including the schema 12 decision and the recipe page leaving out the two kinds the recipe already shows.
3. The two defects fixed outside F3-C's own scope: the dialog close race and the phone-bar hover contrast.
4. The F9 transfer obligations (§4), before F9 begins.
