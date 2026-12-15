# F10 stage A: automated verification of the release candidate

*15 Dec 2026, on `main` in the Gus worktree. Authorised by D180 §5. Non-disruptive throughout: hidden windows, test identities, temporary folders, synthetic data. Nothing was pushed, and no production build was run.*

## 1. The release candidate

**Revision `23f1df2`, version 0.2.0**. The version moved from 0.1.5 so that installing over an earlier test installer is an update. The candidate was recorded after the one correction stage A needed (§4), and all three installers were built from it with the tree clean:

| Kind | Installer | Installer sha256 | Program (built) sha256 | Test hooks |
| --- | --- | --- | --- | --- |
| Production | `Gus_0.2.0_x64-setup-23f1df2.exe` | `d6b2a470…ae71ffe` | `da011586…a7ff1dc` | **none found** (required) |
| Test | `Gus-Test_0.2.0_x64-setup-23f1df2.exe` | `08e39bfe…c6279f9687` | `2acf1304…2d032838` | present (required) |
| Development | `Gus-Development_0.2.0_x64-setup-23f1df2.exe` | `f2ea5a01…0934d228f1` | `5f1f92cf…928f47d2` | none |

- Records (`.json`, with tools, commands, lock files and the packaged program's hash) are beside each in `.builds\`.
- Unsigned, as M-3 accepts.
- The production installer was built and inspected (its bytes read), **never run** (stage C).
- An earlier attempt at `b6aa039` was stopped before the correction was made. Another at `23f1df2` was refused by the build's own provenance guard, because a document was edited during the build. Neither produced a record.

## 2. Results

Every run used the recorded test program of the candidate (`.builds\src-23f1df2-20261215172733\target\release\gus.exe`, sha256 `2acf1304…2d032838`) through `GUS_APP`, one at a time, hidden. Logs are in `F:\gus-06b\evidence\f10\stage-a\`.

| Check | Result | Log |
| --- | --- | --- |
| Type check; architecture guards | Passed; 37 of 37 | (in the session) |
| Unit tests (Vitest, real storage core through the CLI bridge) | **1,172 passed**, 9 skipped, 87 files | `unit-23f1df2.log` |
| Storage core (Rust, `gus-store`, test hooks) | **40 passed**, 2 ignored | `rust-23f1df2.log` |
| End-to-end suite, all projects | **231 passed**, 192 skipped (projects a journey doesn't apply to), 0 failed, 0 refused. No worker ended abnormally in this run | `e2e-full-23f1df2.log` |
| Isolation (desk-1400) | Passed | (in the suite) |
| Search latency after the suite (D177 method and 150 ms threshold, unchanged) | p50 59 ms, **p95 138 ms**, max 153 ms | `e2e-latency-23f1df2.log` |
| Search latency alone | p50 67 ms, **p95 130 ms**, max 160 ms | `e2e-latency-23f1df2-alone.log` |
| Installation journey: `Gus-Test_0.1.5_x64-setup-4e80b8a.exe` (schema 12) updated in place by the candidate's test installer (schema 13), then uninstalled | **Passed**: the notebook and its identity kept through the update; nothing installed remains | `e2e-install-23f1df2.log` |

- **Latency was measured with nothing else running**: never beside the diagnostic, which had finished before the suite started. Both figures are under the threshold. The earlier exceedances (156 and 159 ms, D177) stay in the record; two passes don't erase them.
- **One worker termination in this run would not have been a pass either.** None happened, but this single clean run says nothing about the termination's rate (`F10-WORKER-DIAGNOSTIC.md` §7): the suite is reported as "no termination in this run", not as having fixed anything.
- **The installation journey was refused once before it ran**: the test installation's folder existed, empty, left by the day's launches. It was checked empty and removed, and the journey run again. The refused attempt's log is kept (`e2e-install-23f1df2-attempt1-refused.log`). The installer reported a WebView2 temporary folder still in use at uninstall, as in F2.
- **Known exceptions carried forward unchanged**: the worker terminations of F2 to F9 (26 recorded, the diagnostic's one making 27), the D177 latency history, and the limitations in `F9-FINAL.md`.

## 3. Acceptance journeys and integrated scenarios that apply (GUS_ROADMAP §8; FPU §9)

Applicability as in `F10_PLAN.md` §3.2. "Device" parts are stage B, C or E, never passed here.

| Journey or scenario | Shown by (automated) | Left for |
| --- | --- | --- |
| **J1** Acquiring and adopting a formulation (capture → evidence → draft → adoption) | `e2e/capture.spec.ts`: "a capture used as evidence, worked from beside the draft, and a new recipe made from another"; `e2e/development.spec.ts`: "a new preparation … first adoption", "a small correction … correction or revision" | Stage B (real input); the trial |
| **J2** Consulting culinary knowledge (search → preparation; technique, concept, source as far as the Notebook has them) | `e2e/w6-search.spec.ts` (five journeys); `e2e/library.spec.ts` (preparation, dish, ingredient reading) | The trial (usefulness, M-6) |
| **J8** (limited) Continuing work across devices | `e2e/transfer.spec.ts` (three journeys, two installations); `src/app/transfer/*.test.ts` | Stage B (T1–T5, wording); tablet: stage E |
| **J9** Recovering from failure (interrupted import, restore, lost device) | `e2e/backup.spec.ts` (back up and prove, restore with a new epoch, put back); `capture.spec.ts` (import carried on only for the same folder); the restore and receipt interruption tests (§4); `e2e/transfer.spec.ts` (exceptional recovery) | Stage B (R1–R4 by hand); trial restore drill (M-6) |
| **S-1** (Windows part) Capture, organised at the desk | `capture.spec.ts`: photo kept as the original, voice note kept as audio, evidence, uncertainty | Real microphone, camera and dictation: stage B C1–C4. Tablet capture: stage E |
| **S-8** (backup part) A backup restored gives the same notebook | `e2e/backup.spec.ts`; `tests/fixtures/notebooks/restore.test.ts` (identical tables after restore) | The tablet's power loss and clock (W7.1, W7.2): stage E and F4 |
| **S-9** An interrupted collection import | `capture.spec.ts`: "a folder of notes, photos and files imported as captures, with provenance and unknown dates", "an import carried on only for the same folder"; `src/data/captureImport.test.ts`: "stops between files with only complete captures, and carrying on skips what was done" | — |
| **S-10** A complete day of transfer | `transfer.spec.ts` first journey; `handover.test.ts` S-10 | Stage B T1–T4 |
| **S-11** An update that keeps the notebook | The installation journey (update in place from `4e80b8a`, schema 12, to the candidate, schema 13; §2); core tests `an_upgrade_needs_a_checked_copy_and_is_one_transaction`, `an_upgrade_that_fails_leaves_the_old_notebook`; "an older build refuses": `a_newer_notebook_is_refused_before_anything_is_read` and `finalAmendments.test.ts` (F1-21), with the real storage core | — (a real older program refused too: §5, D181) |
| **S-12** A forgotten morning transfer | `handover.test.ts` (capture store, restart, capture-only package, incorporation); `transfer.spec.ts` first journey | Stage B |
| **S-13** A delayed package after exceptional recovery | `reconcile.test.ts` (ten cases); `transfer.spec.ts` third journey | — |
| **S-14 b** An upgrade failing in rehearsal | Core tests `an_upgrade_that_fails_leaves_the_old_notebook`, `no_room_for_the_pre_upgrade_copy_refuses_the_upgrade_and_changes_nothing` | — |
| **S-14 c** An upgrade interrupted in place | Core test `an_upgrade_killed_at_any_point_leaves_the_old_notebook_or_the_new_never_a_mixture`; `v7.test.ts`: "an upgrade interrupted before its commit leaves the v6 notebook exactly as it was" | — |

Not applicable (retired or not in the Notebook release): S-14 a and S-15 (Mep, D168), and S-2 to S-7 (FPU). No journey was written for this table: each applicable scenario already had automated evidence.

## 4. The one correction: restore staging left after an interruption

- **Demonstrated**: F2-FINAL §3 listed `restore:staged` as an interruption point not tested end to end. Stage A tested it. A restore killed at `restore:staged` left its staging database (`gus-staging-restore-*`) after restart: the notebook itself was intact and unchanged, but the copy stayed on disk for good, the size of a whole notebook each time.
- **Corrected** (`23f1df2`): `settleBackupStaging` in `src/app/backup/backup.ts` deletes restore and verify staging at start, under the same write lock restore and verify take, so it can never remove a copy in use. `startNotebook` calls it after transfers are settled.
- **Shown**: `handover.test.ts` → "restoring fails safely", killing a restore at `restore:staged`, `switch:recorded`, `switch:old-moved` and `switch:new-moved`. After each, restart leaves a notebook that passes the deep integrity check, no switch record, the same notebook identity and no staging. It is either unchanged (no recovery copy made, and restoring again works) or wholly restored (a new epoch and one recovery copy). 4 of 4 passed.
- **Not changed**: receipt staging is cleaned at start by `settleTransfers` without the write lock. No failure has been shown from it (nothing else runs at that moment), so it stays as it is, noted here.

## 5. S-11 and M-5: an older program against a newer notebook

S-11 asks that an older build refuse an upgraded notebook. M-5 forbids running an earlier executable against a newer notebook schema, so stage A showed the refusal with the real storage core only (`a_newer_notebook_is_refused_before_anything_is_read`; F1-21). **D181 then authorised one check with a real older program**, on a disposable synthetic copy.

**Run** (15 Dec 2026, hidden):
- The candidate's test program (`23f1df2`, schema 13) made a notebook from the synthetic library fixture, in a new folder.
- The recorded test program `4e80b8a` (0.1.5, schema 12; built-program sha256 `78eaf7d9…fd212cf8`, as its record states) was started on it twice, and sent to `/library` the second time.
- The candidate then opened it again.

| Question | Result |
| --- | --- |
| Does it refuse? | **Yes**, both times, and at `/library` too. No screen of the app opened. |
| Does it say why? | **Yes**: "This notebook was last used by a newer version of Gus, so this older version won't open it (it could misread it). Install the newer version of Gus to open it; nothing has been changed." |
| Records unchanged? | **Yes**. All 37 tables (602 rows), the database schema and the schema version (13) are identical before and after. SQLite's integrity check is clean. |
| Original media unchanged? | **Yes**: both files are byte-identical. |
| Does the newer program still open it? | **Yes**, with its Library as before. |

**One file did change on disk, and it isn't a change of content.** `gus.sqlite` differed, and its `-wal` and `-shm` files were gone. The candidate had been ended with saved changes still in SQLite's journal (33 KB). SQLite folds that journal into the main file when the last program closes it, whichever program that is. Folding the same journal into the "before" copy with SQLite alone gives a file **byte-identical** to the one the older program left, so the older program wrote nothing of its own. The refusal's "nothing has been changed" is true of the notebook.

This was a verification exception. M-5 stands: no operational rollback to a program that doesn't understand the notebook's schema. One older build was tested (the last at schema 12), and not every earlier one.

## 6. Evidence

- `F:\gus-06b\evidence\f10\stage-a\`: the logs above.
- `F:\gus-06b\evidence\f10\s11\`: the S-11 check (before and after copies, screenshots, hashes, table comparison).
- `F:\gus-06b\evidence\f10\diagnostic\phase1`, `phase1-run2`, `phase1-run3`: the diagnostic (separate report).
- `.builds\`: the three installers and their records. Two partial export folders from the stopped and refused attempts (`src-b6aa039-20261215172041`, `src-23f1df2-20261215172328`) are left in place.

## 7. What stage A leaves open

- **Stage B** (user-assisted, `DEVICE_CHECKS.md` §16; prepared, not begun): real microphone, camera and dictation; the W8 items (D173); sleep and restart (G-3, G-4); backup, check, restore and put back by hand; transfer wording; G-6; uninstall.
- **The worker termination**: reproduced once in 2,000 diagnostic cycles, not classified. Phase 2 waits for approval (`F10-WORKER-DIAGNOSTIC.md` §8).
- **Stages C and D**: production installation and notebook (M-4), then at least two weeks' trial with weekly checked backups and one restore drill (M-6); each separately approved. Rollback material kept for at least four weeks (M-5).
- **Stage E and Android** (M-2): file picker for backup, restore and checked transfer, and microphone and camera permissions are known gaps, not built. Nothing here shows mobile or kitchen-device readiness (M-1).
