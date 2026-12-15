# F2 final verification and closure

15 December 2026, branch `main` of the Gus worktree, nothing pushed. The directive is "W8 completion and F2 closure". This report stops at final F2 review.

Evidence classes, used throughout:
- **Automated**: unit, core or end-to-end tests run here.
- **Emulated**: end-to-end in the built app, with input or devices emulated through CDP.
- **User-confirmed**: Louis's own report.
- **Physical-device**: none in F2.

## 1. W8: manual disposition

| Item | Class | Result |
| --- | --- | --- |
| Manual testing and exploratory use | User-confirmed | "Comfortable to use"; no issues raised |
| Individual checklist outcomes (DEVICE_CHECKS §15) | Not recorded | None were supplied, so none is recorded. No item is marked passed on the strength of the general assessment |
| Saved notebook against the expected input | **Couldn't be compared** | The prepared notebook (`F:\gus-w8-session\notebook`) is unchanged since it was prepared on 14 Dec at 23:54 (WAL 0 bytes), so nothing typed in the session was saved there. The session didn't use the prepared build and notebook. Where it ran isn't known to me |
| Windows settings restored | Directly verified | Language list as recorded: en-GB with UK (00000809) and **United Kingdom Extended (00000452)**; no Japanese input method. Narrator and accessibility settings (HKCU exports) hash-identical to the recording |
| Retained notebooks | Directly verified | `.test.kept-20261212`, `.test.paste-incident-20261212`, `.test.e2e-20261212` and `-2`: no file newer than 12 Dec |
| Existing installation | Directly verified, with one observation | The Gus Test program and its notebook (`gus.sqlite`, 12 Dec 11:21; `installation.json`, 12 Dec 11:17) are unchanged. **Its WebView2 profile was written on 14 Dec from 23:58:32 to 23:59:49**: the installed app was opened for about 77 seconds. None of my actions ran then. The notebook in it wasn't written |
| Evidence | Preserved | `F:\gus-w8-session` as left: the session notebook and profile, `open-gus.cmd`, `restore-settings.ps1`, `original-settings\`, and now `prepare-w8-session.mjs` |

**Disposition**: the session evidence reveals no material defect, so **W8 is accepted** as the directive provides.
- Its foreground items are user-confirmed in general, without individual outcomes and without a saved notebook to check.
- The emulated A1 to A8 journeys (`e2e/w8-input.spec.ts`) remain the directly verified evidence for input; they pass on the final build (§6).
- If Louis ran the session somewhere else (perhaps the installed Gus Test opened at 23:58), saying where would let the saved content be compared. It isn't needed for acceptance.

## 2. Closure obligations (F2_PLAN §0.5)

| Obligation | State |
| --- | --- |
| Bound structured restore memory | **Done** (§3) |
| Explain the 1 GB synthetic-media failure; verify real large-file intake apart from the Testing tools | **Done** (§4) |
| Representative native structured and large-media backup and restore | **Done** (§3, §4) |
| Recovery and interruption; snapshot consistency, provenance, restrictions and causal integrity | **Done** for restore, put-back and file intake (§3 to §5); one gap noted in §3 |
| Recovery copies: Put back… | **Done** (§5) |
| Assistive-technology and input verification | Emulated and user-confirmed (§1) |
| Installation and isolation journeys | **Deliberately refused**: they refuse by design while the retained manual-session notebooks are present (§6) |
| Recorded build for every verified result | Final results on recorded build `63143e7` (§6) |
| Worker terminations; intermittent resume failure | Resume: **cause established and corrected**. Terminations: disposed of as test-runner infrastructure (§7) |
| Physical-device and professional-use gates; F9 | Deferred, as planned (§8) |

## 3. Bounded structured restore

**Change** (`92f3776`). The storage core now streams `data.json` from the archive straight into the staging notebook, in one SQLite transaction.
- Each record is stored as its exact text, after the core's usual row checks.
- The transaction commits only after the whole archive has been checked: data hash, size, counts, notebook identity, unknown tables and media.
- The page never receives the notebook. It applies the row fixes for older backups in batches (only tables that have fixes), records the media rows, then writes the new identity (epoch). It rebuilds the derived indexes and the search index in batches and runs the deep integrity check.
- Switching in is unchanged: the recorded switch, with the old notebook kept as a recovery copy.
- **The backup format is unchanged** (`GUS_BACKUP_FORMAT.md`), and so are the supported versions.

**Storage core only** (`scale.test.ts`, release core, a fresh core process per stage; evidence `F:\gus-06b\evidence\f2-closure\restore\`):

| Preparations | Backup file | Core peak, before | after | Restore and deep check, before | after |
| --- | --- | --- | --- | --- | --- |
| 1,000 | 2 MB | 273 MB | **131 MB** | 3.9 s | 3.4 s |
| 2,000 | 3 MB | 542 MB | **132 MB** | 6.9 s | 7.2 s |
| 5,000 | 8 MB | 1,348 MB | **133 MB** | 16.9–17.9 s | 16.7 s |

**Whole app** (`e2e/memory.spec.ts`, `restore-file`). Private bytes of `gus.exe` and every WebView2 process under it, plus the page's JavaScript heap, through Settings → Restore (staged, deep-checked, switched in, restarted):

| Preparations | Build | Whole app, peak | Core | WebView2 | Page heap | Time |
| --- | --- | --- | --- | --- | --- | --- |
| 5,000 | **before** (`1aa90ac`) | **4,232 MB** | 2,092 MB | 3,767 MB | 260 MB | 93 s |
| 1,000 | after | 475 MB | 89 MB | 440 MB | 40 MB | 7 s |
| 2,000 | after | 545 MB | 76 MB | 533 MB | 44 MB | 12 s |
| 5,000 | after | **666 MB** | 106 MB | 604 MB | 43 MB | 25 s |

Idle with Settings open is about 270 MB. The times include 1.5 s of settling.

**Residual, measured, not chased**: the whole app still rises by about 40 MB per 1,000 preparations. The rise is in WebView2's processes, not the page heap (flat at about 40 MB) or the core (flat). It is consistent with what F1 found: WebView2's browser process holds the bodies of bridge messages for a while (`F1-CORRECTIVE.md` §5), and the batched writes are such messages. At 5,000 it is a sixth of what it was. Batching larger, or moving the row fixes and index rebuild into the core, would reduce it, but neither is needed for adoption at the target size.

**Correctness and guarantees** (automated):
- `tests/fixtures/notebooks/restore.test.ts`: the library fixture restored by the new path and by the reference reader gives identical record and derived tables (indexes and search entries), and both are identical to the source. The deep integrity check passes, and search answers are the same. A cut archive leaves staging empty.
- Core test `a_staged_restore_stores_every_record_as_its_text_in_the_backup_and_nothing_when_refused`: each row is stored as its exact text; a refused archive stages nothing.
- Unchanged and passing: older backups through the row fixes and upgrades (`v7.test.ts`, the backup and upgrade suites), damaged and refused backups, the restore journey's new epoch and kept recovery copy.
- Provenance and restriction are carried in the records, which are stored as their own text, so they come back exactly. Identity: same notebook, new epoch, new device. Causal metadata (`_revs`, sequence) is advanced, and records' version fields are untouched.
- **Gap**: there is no kill test at the new `restore:staged` point. A kill before the commit leaves the staging transaction uncommitted (SQLite's atomicity, and the refusal test shows nothing is staged before it). The switch after it is kill-tested as before.

**Search after restore**: the latency journey restores the large notebook through Settings, then measures search on the rebuilt index (§6).

## 4. Large-file intake

**Cause of the 1 GB synthetic failure**: established in F1 and unchanged.
- The Testing tools' "Add 100 × 10 MB" makes each file in the page and sends it across the bridge. WebView2's browser process keeps those request bodies for minutes, reaching about 4.3 GB, and the page is lost near the end (`F1-CORRECTIVE.md` §5). H-CLOSURE's closure after about 108 s is that.
- In F2 the only path that sends file bytes from the page is that generator (`src/data/testTools.ts`).
- The ordinary intake, `addChosenFile`, gives the core the chosen path, and the core streams the file from disk. No bytes pass through the page.

**Disposition**: a Testing-tools limitation, **not a failure of ordinary intake**. It stays out of the regression suite (opt-in). F3's capture must keep file bodies out of the page, as already scheduled (D163 (6)).

**Real intake, through the normal mechanism** (`e2e/memory.spec.ts`, `add-files`, with the new `GUS_MEASURE_ROUNDTRIP` backing up and restoring what was added; synthetic incompressible files on disk):

| Input | Add: whole-app rise, core peak | Back up 1 GB: rise | Restore (deep check, switch, restart): rise |
| --- | --- | --- | --- |
| 100 files × 10 MB | 54 MB, 7 MB, 4.8 s | 9 MB, 3.4 s | 12 MB, 3.5 s |
| One file of 1 GB | 6 MB, 6 MB, 1.4 s | 21 MB, 4.0 s | 29 MB, 3.1 s |

Every file was restored, and the restore's deep check reads every media file.

**Interruption and the original** (`f4710c5`): the streamed writer gets the kill points `putBlob` has. New core test `a_chosen_file_killed_while_being_added_is_never_seen_under_its_name_and_the_original_is_untouched`:
- killed before the rename, no file appears under its hash, and the part file is swept;
- killed after the rename, the file is complete;
- in both cases, the chosen file is byte-identical afterwards.

## 5. Recovery copies: Put back…

**Built** (`22963b7`) as proposed in H-CLOSURE §6. Each copy in Settings → Recovery copies offers Put back… beside Remove…. Common path: Settings → Put back… → confirm = **3 taps**.

The confirmation depends on the copy:
- **An earlier notebook** (before a restore, an import or a put-back): "Put back this notebook". The text: "Your notebook goes back to how it was on {date}. The notebook you have now is kept here as a recovery copy. Gus starts again on the notebook you put back."
- **From before a storage upgrade**: "Put back and update it". The text says this version of Gus updates it again, and that "putting back the notebook doesn't bring back how the earlier version worked".
- **Reverting the app or schema version is not offered**; it stays a documented procedure. A unit test keeps "undo", "downgrade" and "earlier version of Gus" out of the wording.

How it works:
- Typing still being saved is saved first, into the notebook being replaced.
- The core then renews the copy's epoch and device, switches it in by the recorded step, and keeps the replaced notebook as "Before a recovery copy was put back". Retention is unchanged: nothing is removed.
- Every window starts again on it, with a message.

Verification:
- **Unit**: wording; put back with the same notebook, a new epoch and every record as it was; typing saved into the kept copy; an unknown copy refused, with nothing changed.
- **End to end** (built app): cancelling changes nothing and returns focus to Put back…; with another window open it is refused and nothing changes; alone it is put back, Gus restarts and says so, and the replaced notebook is listed. The same focus correction applies to Remove….
- **Interruption**: the core's existing kill test (`a_put_back_killed_at_any_point…`).
- A pre-upgrade copy put back and opened again is upgraded again (`v7.test.ts`).

## 6. Final verification

Recorded build **`63143e7`**: `Gus-Test_0.1.5_x64-setup-63143e7.exe`, SHA-256 `f09062ac05308dd70d33db2f559d9e2693487d483d7e46734e306f0dfc773b02`. Program `.builds\src-63143e7-20261215003427\target\release\gus.exe`.

| Suite | Result |
| --- | --- |
| Typecheck | Clean |
| Unit (Vitest) | **1,030 passed**, 6 skipped (W8: 1,026) |
| Core (Rust, `--features test-hooks`) | **40 passed**, 2 measurements not run by design |
| Journeys, full suite, recorded build (351) | **180 passed, 0 assertion or application failures, 4 worker terminations**, 167 skipped (12.7 min) |
| Search latency at 5,000, after restoring through Settings | p50 60 ms, **p95 140 ms**, max 155 ms over 79 keystrokes (W8: p95 127; W6 accepted: 124) |

How the full run's results divide:

| Class | Journeys |
| --- | --- |
| Passed | 180 |
| **Unexecuted: worker terminated** (0xC0000409, all desk-1400, §7) | 4: background stored-file check; paste with a second window; the strict CSP sweep; shell touch targets. Each passed on the other projects where it applies. **Run once more on their own** (`e2e-runs/f2-final-63143e7-unexecuted`, recorded separately, the original run left as it is): 4 passed |
| **Deliberately refused** (retained manual-session data present) | 6: the installation journey and the isolation journey, on each project |
| Skipped by design | 161: journeys that run at one width only, opt-in measurements (memory, latency, editor density: run separately where needed) and the Android emulator journeys |

- *Slip*: I ran the suite with `--reporter=line`, which replaced the configured reporters, so this run has no `e2e-summary.json` or timeline. The classification above comes from the run's log (`F:\gus-06b\evidence\f2-closure\e2e-full-63143e7.log`): every failure's error is "worker process exited unexpectedly (code=3221226505)". The skip counts match W8's classified run (165 with 6 refused, plus the new put-back journey at two widths where it doesn't run).
- *Four terminations in one run* is more than before (none to two). Nothing in this closure touches the test runner. It is recorded, not explained (§7).
- *Latency*: p95 140 ms **meets F2-12** (under 150 ms at the 95th percentile) with less margin than W8's 127 ms. Nothing in search changed. Single measurements have ranged from 119 to 140 ms, so I don't read a trend into it, but the margin is worth watching as the Library grows.

**Not verified here**: installation and update continuity, and isolation from the production installation, as journeys. They need either the retained notebooks moved (refused: retained data) or a clean machine. Development, test and production isolation is otherwise verified by the shell's isolation journey: the test installation, its own folder and only `gus.` keys.

## 7. Intermittent failures

**The resume failure: cause established, corrected** (`63143e7`).
- *Evidence*: the kept trace of the 5b3ba74 failure (`e2e-runs/w7b-full-5b3ba74/results/…phone-320/trace.zip`). `/kitchen`'s heading showed 122 ms after loading. The Shift probe got through at once, and the journey loaded `/` **14 ms** later.
- *Mechanism*: the screen to resume on was remembered in an effect after paint. Preact runs that on the next animation frame, or up to 100 ms later in a window that isn't painting. Unloading in that moment lost `/kitchen`, so `/` stayed. It was intermittent because it depended on how soon the first key arrived.
- *Diagnostic* (evidence `F:\gus-06b\evidence\f2-closure\resume-diag-*.log`): before the change, on a cold first load the heading was visible while the stored screen was still the previous one, and it was written within 200 ms; after it, it is written before the heading shows on every load.
- *The same window existed for a chef*: leaving or closing Gus within that moment of arriving would reopen on the previous screen.
- *Correction*: remembered in a layout effect, before the screen is shown, with the stored screen read once before anything writes.
- *Remaining uncertainty*: the correction holds by construction, but the original failure was rare. A later clean run doesn't prove it, and none is claimed to.

**Worker terminations: disposed of as test-runner infrastructure.**
- *Evidence*: at least nine recorded since F1 (five in H-CLOSURE §8.2, one in H-DISPOSITION, two in W6, one in W7b's final suite) and a tenth in `e2e-runs/w8-affected` (paste-responsiveness, phone-390), the latest. All have exit 0xC0000409 in the Playwright worker (Node), reported between tests, never in Gus's processes and never with an app error.
- *Diagnostic exercise* (authorised, F2 W5): LocalDumps for `node.exe` and `gus.exe`. A probe shows it captures a fail-fast exit (`failfast-probe.exe.31600.dmp`), yet **no termination since has left a dump**, nor a Node fatal-error report.
- *What that suggests*: the worker's exit isn't an ordinary in-process crash that WER sees; it may be ended from outside or by a path that bypasses WER.
- *Uncertainty*: the cause isn't established.
- *Consequences*: a journey at the boundary may be reported failed without running. Results are classified by the reporter, and no app guarantee depends on it.
- *Proposed disposition*: carried as infrastructure, not blocking adoption. A termination is reported as such and never rerun into a pass. No further investigation unless it starts to hide app failures.
- *The exercise is concluded*. Its registry keys (`LocalDumps\node.exe`, `gus.exe`, `failfast-probe.exe`) are still in place. Removing them needs an administrator, so it's in §9. No machine-wide WER value was changed (`Disabled` is still 1).

## 8. Deferred to adoption and platform gates

- **Physical devices**: the Android tablet (capture, memory on the device, renderer recovery); real sleep, reboot and clock change (DEVICE_CHECKS §13). No physical-device evidence in F2.
- **Installation and update continuity, and isolation, as journeys**: on a clean machine, or once the retained notebooks are decided (§9).
- **Professional-use gates and the trial** (F10), and **F9** authority transfer, with its causal-integrity constraints.
- **WebView2's residual growth on restore** (§3): to be checked on the device at the size of the real library.

## 9. Decisions and permissions for Louis

1. **Accept F2** on this report; authorising F3 is separate.
2. **Crash-dump configuration**: run `F:\gus-06b\evidence\wer-config\disable-localdumps.ps1` in PowerShell as administrator. It removes only the three keys this exercise added and confirms LocalDumps matches the original export. Or authorise me to start it, which raises an administrator prompt.
3. **The retained manual-session notebooks** (four folders, 12 Dec): keep, move or remove. Until then the installation and isolation journeys can't run here.
4. Optional: **where the W8 session ran**, if the saved content is to be compared.

## 10. Estimate to permanent Notebook adoption

F2 is complete. What remains, in the units of `FPU_RECONCILIATION.md` §8 (provisional, ±50 %):

| Step | Units |
| --- | --- |
| F3 Capture (tablet capture, captures and Inbox) | 2–2.5 |
| F9 Checked transfer (revised, `F9_AUTHORITY_TRANSFER.md` §6) | 2.25–3 |
| F10 Verification and the professional trial | 1.5–2 |
| **Remaining** | **about 5.75–7.5** |

- **Elapsed**: about 6 to 9 weeks of sessions with reviews, before the trial's own length.
- **Louis**: about 10 to 14 hours, plus the trial.
- **External**: the physical Android tablet blocks Android adoption, including tablet capture. A desktop-only adoption is not affected.
- **F2 cost**: within its range (about 2.0–3.0 units remaining at §0.4), with no carry-over except §8.
