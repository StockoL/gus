# F10 entry: bounded diagnostic proposal for the worker terminations

*15 Dec 2026. Required by D179 (§5 of the final F9 acceptance) as an F10 entry requirement. **A proposal only.** Nothing here has been run. The evidence review was read-only: files, `reg query` and the event log. No setting was changed.*

## 1. The evidence reviewed

Every log, run folder and evidence folder since F1 was searched, along with the Application event log (30 days), the WER folders and the WER registry. Found: **26** occurrences of `worker process exited unexpectedly (code=3221226505, signal=null)` (0xC0000409), from 12 to 15 Dec.

| # | When (Dec, UTC) | Run | Project | Spec:line |
| --- | --- | --- | --- | --- |
| 1–2 | 12 | F1 `d8a25a9`, `0faf47e` | phone-390, phone-320 | design:118, design:101 |
| 3 | 12 | W4 `8ea7209` | phone-320 | navigation-focus:106 |
| 4–8 | 14 | W7a, its corrections, H disposition | phone-390, desk-1400 ×4 | memory:64, shell:171, design:161, design:136, design:113 |
| 9–16 | 14 | W5, W6, W7b | desk-1400 ×5, phone-320 ×2, phone-390 | design:131, development:21, design:59, continuity:58, navigation-focus:63, design:96, writing:74, resize-continuity:99 |
| 17 | 14 | W8 affected | phone-390 | paste-responsiveness:86 |
| 18–21 | 15 | F2 final `63143e7` | desk-1400 ×4 | lifecycle:121, paste-responsiveness:130, shell:115, shell:173 |
| 22 | 15 | F2-S `712a5e0` | desk-1400 | continuity:58 |
| 23–24 | 15 | F3 | phone-320 ×2 | capture:283, scaling:51 |
| 25 | 15 | F9 checkpoint 2 | phone-320 | scaling:97 |
| 26 | 15 | F9 final | phone-390 | capture:116 |

Paths for each are in the survey's notes. The run folders are in `e2e-runs\`; logs are in `F:\gus-06b\evidence\` (f2-checkpoint, f2-closure, f3, f9) and the session scratchpad. Item 6 (`focused-340c520`) wasn't in H-CLOSURE's list.

**Environment**:
- Node 24.15.0;
- `@playwright/test` 1.65.1;
- `workers: 1`, `retries: 0`;
- `NODE_OPTIONS=--report-on-fatalerror`.

`e2e/app.ts` starts the test build's `gus.exe` hidden for each test. It then calls `chromium.connectOverCDP` up to 80 times, 250 ms apart, until WebView2's debugging port answers.

## 2. What is established, inferred and unknown

**Established**:
- **The process that ends is the Playwright worker, `node.exe`**, for the latest case at least:
  - WER's registry holds `TermReason\27644` (`Terminator=WerSvcKernelMsgDone`, `Reason=1`), created at 15:11:22.
  - PID 27644 is that run's worker: its own warning at 15:10:51.213 in `e2e-runs\f9-final\worker-output.log`.
  - Four further `TermReason` entries match the times of #18–21 to the second. Their PIDs can't be tied to a program, because those runs kept no worker output.
- **It is not a reported Node fatal error**: no Node report was written, although `--report-on-fatalerror` was set.
- **It prints nothing**: no worker-output log of any run holds an assertion, `FATAL` or abort message.
- **No Application Error event (1000) or WER report** exists for any termination. The only two 1000 events are the probe's.
- **When it happens.** In every run with a timeline (13 cases), the worker ended **365 to 426 ms after the test's `gus.exe` was started**. The start time is when its log was created; #26 shows the app started at 15:11:21.667 and the worker ended at 15:11:22.032. That is inside `launch()`'s `connectOverCDP` retry loop, while WebView2 is starting.
- **The workers weren't fresh**: each had already run 3 to 73 tests. "0 ms" durations are a reporting artefact.
- **The earlier crash-dump exercise** (F2 W5 to F2 closure; `F:\gus-06b\evidence\wer-config\`):
  - It added HKLM `LocalDumps` keys for `node.exe`, `gus.exe` and a probe.
  - The probe (`std::process::abort()`, also 0xC0000409) left a dump.
  - Thirteen worker terminations (#9–21) happened while the keys were in place, and none left a dump.
  - The keys were removed elevated on 15 Dec at 02:05, and the LocalDumps section was verified identical to the original export (`RESTORED.md`).
  - Read today, the configuration still matches the original: WER `Disabled=1`, the empty LocalDumps root with three vendor subkeys, and no HKCU LocalDumps.

**Inferred, not established**:
- The fail-fast is raised in the worker itself while it connects to a debugging port that is just coming up. That fits the timing, but the faulting code is unknown: it may be Node, a native part of Playwright's connection, or a security check (stack cookie, control-flow guard, heap). **0xC0000409 alone doesn't say which**: `abort()`, `__fastfail` with any of its codes, and a stack-buffer overrun all report it.
- Whether `gus.exe` or WebView2 do anything abnormal at that moment. Their PIDs and exit codes have never been recorded.

**Corrections to earlier reports**:
- F2-FINAL §7 suggested the exit "may be ended from outside or by a path that bypasses WER". WER's kernel path did handle #26, so it doesn't bypass WER. Why WER kept no dump is unexplained.
- F2-W5's "first journey of a freshly started worker" is contradicted: the workers had already run 3 to 73 tests.

**Not established at all**:
- the faulting module;
- the fail-fast sub-code;
- the stack;
- whether this is a defect in the test tooling, in Node, or something Gus's start-up provokes.

The failures stay unclassified. Nothing here treats them as a test-infrastructure defect.

## 3. Why not repeat the earlier configuration

LocalDumps has already failed 13 times out of 13 for these terminations, while succeeding for the probe. Repeating it would most likely give nothing new. Widening it (machine-wide `DumpType 2`, re-enabling WER, starting `WerSvc`) changes system behaviour for every program, for an uncertain gain.

What is different now is the timing: the failure is tied to one short, reproducible step, starting the app and connecting to it. That allows:
- a **focused reproduction** that changes nothing on the machine;
- if needed, a dump taken by a **debugger attached to that one process**. A debugger sees a fail-fast before WER does, so it doesn't depend on the path that kept no dump.

## 4. The proposal

### Phase 1: no machine change (test code and a test script only)

This is F10 execution, so it waits for review of `F10_PLAN.md`. It needs no machine-configuration approval.

1. **Record each launch step durably** in `e2e/app.ts`, with synchronous appends that survive the process ending abruptly, into `<run>\launch-trace.log`:
   - the worker PID, `gus.exe` PID and port;
   - each `connectOverCDP` attempt, with its start time, end time and error message;
   - each later step (page found, `__TAURI_INTERNALS__`, `about`);
   - at `end`/`stop`: `gus.exe`'s exit code and the `taskkill` result.

   The last line before a termination then names the step and attempt. This stays in the harness permanently: it costs nothing and turns every future termination into evidence.
2. **A focused reproduction**, `scripts/diagnose-launch.mjs`: in one hidden Node process, repeat what `launch()` and `stop()` do, against the recorded test build with a throwaway data folder each time. Each cycle:
   1. start `gus.exe` hidden;
   2. poll `connectOverCDP` as the harness does;
   3. wait for the page and `about`;
   4. close and end the tree;
   5. delete the folder.

   Its own trace is written the same way. It is non-disruptive: hidden windows, test identity, no production data, no other suites running.
3. **Stopping condition**: the first termination, or **2,000 cycles** (about 1.5 to 2 hours unattended), whichever comes first. The suites have shown roughly one termination per full run (about 230 executed journeys, each one launch or more), so 2,000 cycles should reproduce it if launch and connection alone are the trigger. If it doesn't, that is itself evidence: the trigger needs more than launching and connecting. It is reported as such, and Phase 2 isn't run.

### Phase 2: a debugger on the reproduction only (needs separate explicit approval)

Run only if Phase 1 reproduces the termination.

| Item | Detail |
| --- | --- |
| **Change** | <ol><li>**Obtain ProcDump** (Microsoft Sysinternals, one signed executable, no installer) from Microsoft's official download into `F:\gus-06b\tools\sysinternals\`. This is a download from the internet: no project data is sent. Check its Authenticode signature (Microsoft) before use.</li><li>**Run the reproduction under it**: `procdump64.exe -accepteula -ma -e -x F:\gus-06b\evidence\f10\dumps node.exe scripts\diagnose-launch.mjs`. ProcDump starts that one Node process as a debugger and writes a full dump on an unhandled exception, including a fail-fast.</li></ol> |
| **Scope and affected processes** | Only the reproduction's `node.exe`. **No** system-wide setting: no LocalDumps, no WER values, no `WerSvc` change, no AeDebug (postmortem debugger), no elevation. `gus.exe` and WebView2 are untouched; their exit codes come from Phase 1's trace. |
| **Settings to preserve** | ProcDump's `-accepteula` writes one per-user value, `HKCU\Software\Sysinternals\ProcDump` `EulaAccepted=1`. Before the run, that key is exported (or its absence recorded) to `F:\gus-06b\evidence\f10\diagnostic\before-HKCU-Sysinternals.reg`. HKLM WER is exported too, for comparison only. |
| **Evidence intended** | <ul><li>The dump's exception record: the code; the **fail-fast sub-code** (its first parameter, for example 2 stack cookie, 7 fatal app exit or abort, 10 invalid call target); and the **faulting address, mapped to a module** (`node.exe`, `ucrtbase.dll`, `ntdll.dll` or another).</li><li>The thread's stack, as far as it can be read without symbols.</li></ul>It is read by a small minidump parser in the session scratchpad (exception stream and module list), so no further tool is installed. Symbols, which would need Node's symbol server, are a separate, later question. |
| **Reproduction and stopping** | As in Phase 1, but stopping at the **first dump** or 2,000 cycles. At most one Phase 2 run. |
| **Duration** | About 10 minutes to prepare, then up to 2 hours unattended. Louis is needed only to approve the download and the run; there is no administrator prompt. |
| **Restoration and verification** | <ol><li>The ProcDump EULA value is removed, or put back as exported. Afterwards the key is compared with the export: it must be identical, or absent if it was absent.</li><li>The HKLM WER export is compared with the one taken before. It must be identical apart from `TermReason` entries, which Windows writes and expires itself.</li><li>Kept: ProcDump's file (or deleted, as Louis prefers), the dumps, the traces and a `RESTORED.md` like the earlier one.</li></ol> |

### Afterwards

- **A report** with what was found, classified only as far as the dump supports.
- **What it can lead to**:
  - a reported Node or Playwright defect, with a test-side mitigation agreed separately (for example, connecting only after WebView2 has written its `DevToolsActivePort` file);
  - a defect in Gus's start-up, corrected as a release-blocking defect if it affects users;
  - "not established", with the rule unchanged.
- **No full suite is rerun** to get a clean result. Stage A's single regression run records any termination under the same rules (D165 (5), D179).

## 5. Not proposed

- HKLM `LocalDumps`.
- Re-enabling WER, or starting `WerSvc`.
- AeDebug or any postmortem-debugger registration.
- Kernel or full-memory dumps.
- Driver verifier.
- Elevation.
- Changing Node or Playwright versions as an experiment.
- Retrying failed journeys automatically.

## 6. Estimate

| Part | Effort | Louis |
| --- | --- | --- |
| Phase 1: trace and reproduction script, run, report | about 0.1 unit; up to 2 hours unattended | none |
| Phase 2 (if Phase 1 reproduces): download, run, dump reading, restoration, report | about 0.1–0.2 unit; up to 2 hours unattended | the approval, about 5 minutes |

## 7. Phase 1 results (15 Dec 2026; approved by D180)

**Run**: `scripts/diagnose-launch.mjs` against the release candidate's recorded test program (`.builds\src-23f1df2-20261215172733\target\release\gus.exe`, SHA-256 `2acf1304…2d032838`, as its record states).
- One hidden Node 24.15.0 process at a time.
- A new throwaway data folder each cycle.
- Nothing else running on the machine.

Evidence: `F:\gus-06b\evidence\f10\diagnostic\phase1`, `phase1-run2` and `phase1-run3`. Each holds `launch-trace.log`, `summary.json`, `exit.txt`, `node-output.log` and the app logs.

| Run | Cycles | Outcome |
| --- | --- | --- |
| 1 (17:39–17:40 UTC) | 68 | **Terminated** at cycle 68. The Node process ended with exit −1073740791 (**0xC0000409**). |
| 2 (17:40–17:57) | 966 | All completed; no termination. |
| 3 (17:57–18:14) | 966 | All completed; no termination. |
| **Total** | **2,000** (the approved maximum; about 35 minutes of the 2 hours) | 1,999 completed; 0 failed connections; 0 apps ending early; 0 other errors; **1 termination** |

**The termination (cycle 68)**:
- `spawned` at 17:40:21.286. The first connection attempt was refused at 17:40:21.288, as in every cycle.
- The second, `connect-try` attempt 1, began at **17:40:21.547**, 261 ms after the spawn. Nothing follows it: no `connected`, no `connect-failed`.
- In the 1,999 cycles that completed, `connected` came 265 to 431 ms after the spawn (medians 284, 287 and 290 in the three runs), always on attempt 1. *(Corrected 15 Dec: this first gave 271 to 338 ms, which was run 1 alone.)*
- So the process ended while `connectOverCDP` attempt 1 was under way, at about the time WebView2's debugging port normally starts answering. This matches the journeys' window of 365–426 ms after the spawn (which also counts the fixture's own start).
- **WER**: `HKLM\…\Windows Error Reporting\TermReason\21052` (the Node process's PID), `Terminator=WerSvcKernelMsgDone`, `Reason=1`, created at the termination. That is the same signature as the journeys'.
- **Not present**: an Application Error event (1000) or WER report, a Node report, and any output from Node.
- **The app**: its log is empty. It wasn't running afterwards, having ended by itself; its exit code wasn't recorded, because its parent had gone.
- **WebView2's data folder for that cycle** (kept as `phase1\cycle-68-data-folder`) holds Crashpad's settings but **no crash report**.

**Resource checks** (every 50 cycles):
- no `gus.exe` left running;
- the WebView2 process count stayed at 12 (other programs');
- the Node process's memory was flat (110 → 160 MB resident, heap 47–66 MB);
- no data folder failed to be removed.

So the termination wasn't preceded by build-up.

**What this establishes**:
- The fail-fast happens **in a Node process that only starts the app and connects to it**. No journey, Playwright test runner or Playwright worker machinery is involved, so it is not specific to the test runner. It is the same Node `chromium.connectOverCDP` path. The reproduction rate is low: 1 in 2,000 here, against roughly one per full suite (each suite runs about 230 journeys, some with several launches).
- It happened during a connection attempt at the moment the port comes up, as far as a trace written between steps can say.

**What it doesn't establish**:
- The faulting module, the fail-fast code or the stack.
- Whether Node, Playwright's connection code or something on WebView2's side of the socket triggers it.

0xC0000409 and the timing don't identify the cause (D180), and the failures stay unclassified. One reproduction in 2,000 cycles doesn't resolve the historical failures, and a run without one wouldn't have either.

## 8. Phase 2: the request for approval

Phase 1 reproduced the termination, so phase 2 is presented, as D180 requires. **Nothing here has been done.**

| Item | Exactly |
| --- | --- |
| **Tool and source** | **ProcDump**, Microsoft Sysinternals, from Microsoft's official page `https://learn.microsoft.com/sysinternals/downloads/procdump` (archive `https://download.sysinternals.com/files/Procdump.zip`). It is unpacked into `F:\gus-06b\tools\sysinternals\procdump\`. Before use, `Get-AuthenticodeSignature` must say **Valid**, signed by **Microsoft Corporation**, or nothing is run. No installer. Nothing about this project is sent; the download is the only network use. |
| **Check that it can catch this kind of exit** | First, the existing probe (`F:\gus-06b\evidence\wer-config\failfast-probe.exe`, which aborts with 0xC0000409): `procdump64.exe -accepteula -ma -e -x F:\gus-06b\evidence\f10\diagnostic\phase2\probe F:\gus-06b\evidence\wer-config\failfast-probe.exe`. A dump must appear. If it doesn't, the same with `-e 1` (first chance). If neither gives a dump, phase 2 stops and is reported. |
| **Invocation** | From the repository folder, with `GUS_APP`, `GUS_DIAG_DIR` (`F:\gus-06b\evidence\f10\diagnostic\phase2\run`), `GUS_DIAG_CYCLES=6000` and `GUS_DIAG_MINUTES=120` set: `procdump64.exe -ma -e -x F:\gus-06b\evidence\f10\diagnostic\phase2\dumps "C:\Program Files\nodejs\node.exe" scripts\diagnose-launch.mjs` (or `-e 1` if the probe needed it). |
| **Target process** | That one `node.exe`, started by ProcDump as its debugger. Not the journeys, not `gus.exe`, not WebView2, no other process. No elevation. |
| **Stopping condition** | The first dump; or 6,000 cycles; or 2 hours, whichever comes first. At most one run. Under a debugger the timing may change and suppress the failure. If no termination comes, that is reported and phase 2 ends. |
| **Expected duration** | About 10 minutes to download, check and probe, then up to 2 hours unattended (about 1 s a cycle). At phase 1's rate a termination isn't certain within 6,000 cycles. |
| **Registry, before** | Read on 15 Dec 2026: `HKCU\Software\Sysinternals` **doesn't exist**. HKLM WER: as in §2 (`Disabled=1`, LocalDumps original). Both are exported again just before the run, to `phase2\before-*.reg`. |
| **Registry, during** | `-accepteula` creates `HKCU\Software\Sysinternals\ProcDump`, `EulaAccepted=1`. Nothing else is written; HKLM is untouched. |
| **Restoration and verification** | `reg delete "HKCU\Software\Sysinternals" /f` (it didn't exist before). Then `reg query "HKCU\Software\Sysinternals"` must fail ("unable to find"), and a new HKLM WER export must equal the one taken before, apart from `TermReason` entries Windows makes itself. Recorded in `phase2\RESTORED.md`. ProcDump's folder is kept or deleted as Louis prefers. |
| **Dumps** | Kept outside the repository, under `F:\gus-06b\evidence\f10\diagnostic\phase2\dumps`, with synthetic data only (empty notebooks). Never uploaded. Read locally by a small parser for the exception record (code, fail-fast sub-code, address) and the module list. No symbol server is used without a further decision. |

## 9. Phase 2 results (15 Dec 2026; approved by D181)

**No termination, so no dump. The cause isn't established, and the failure stays unclassified.**

| Step | Result |
| --- | --- |
| Download | `Procdump.zip` from `download.sysinternals.com` (sha256 `5FE68E81…CEAD708A2D`), ProcDump 12.02, into `F:\gus-06b\tools\sysinternals\procdump\` |
| Signature, before running | `procdump64.exe`: **Valid**, Microsoft Corporation (sha256 `22C2A2B0…949C5124`) |
| Probe | **Captured** with `-ma -e`: exception 0xC0000409 (fail-fast code 7), and a dump that could be read locally down to the faulting module and the whole call stack. So this method does catch this kind of exit. |
| Run | One, 19:47 to 21:25 UTC (98 minutes): **6,000 of 6,000 cycles completed**. 0 failed connections, 0 apps ending early, 0 errors, 0 terminations. ProcDump: "Dump count not reached". |
| Build-up | None: no `gus.exe` left, WebView2 count 12, Node 112 to 175 MB, every data folder removed |
| Registry | ProcDump added one value, `HKCU\Software\Sysinternals\ProcDump\EulaAccepted=1`. The value, then its empty subkey, then the empty parent (absent before) were removed, each checked first. `HKCU\Software\Sysinternals` is gone again. `AeDebug` and the HKCU WER settings are unchanged. In HKLM WER, only the `TermReason` list changed: Windows' own rolling record of ended processes. |

Evidence: `F:\gus-06b\evidence\f10\diagnostic\phase2` (`RESTORED.md`, `signature.txt`, `probe\`, `run\`). Nothing was uploaded.

**One addition to §8's invocation**: `_NO_DEBUG_HEAP=1` was set for that process tree only. Without it, Windows gives a process started by a debugger a different heap, which would have made the run less like phase 1.

**What it adds**:
- **The WER signature is weakly specific.** The probe's deliberate fail-fast left the same `TermReason` entry as the terminations (`WerSvcKernelMsgDone`, `Reason=1`). Every other entry in both exports (36) reads `HAM`, `Reason=4`. That fits a fail-fast inside the Node process that WER handled. It doesn't say what raised it.
- **Timing under ProcDump was close to phase 1's but not the same**: connected after 260 to 655 ms (median 275); 7 of 6,000 needed a second attempt after the port came up, which never happened in phase 1.

**Limitations**:
- At phase 1's rate (1 in 2,000), about 3 terminations would be expected in 6,000 cycles, and none would come about 1 time in 20. That suggests the debugger may suppress the failure. But the rate rests on a single event, so this can't be told apart from chance.
- Not reproducing it is not resolving it.

**Relevance to ordinary use**:
- The process that ends is **Node**, running Playwright's connection code. The installed app contains neither, and it opens no debugging port unless an environment variable asks WebView2 for one.
- No run showed `gus.exe` itself failing, and no notebook was harmed.
- This is evidence about which process ends. Whether something on WebView2's side of the connection contributes is not known.

**Disposition (D182, 16 Dec 2026): closed, unexplained.** It is recorded as an unexplained termination in the automated Node launch-and-connect infrastructure, not conclusively a test-harness defect. The uncertainty is carried into the trial and the adoption assessment, and D182 says what would reopen it. The rule is unchanged: every termination is recorded as a failure, and never rerun into a pass. No further diagnostic is authorised. The launch trace stays in the harness, so a future occurrence says which step it was in.
