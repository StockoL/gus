# F2 checkpoint after W4: third supplement (the kept-whole allocation)

*13 December 2026; code at `f772a3c` (branch `gus`, not pushed); measured build `81478eb`.* Answers the W4 supplementary review 2: the approved option 2 (kept-whole rows written one at a time in the core), measured as asked. It supplements `F2-CHECKPOINT-W4-SUPPLEMENT-2.md` and doesn't repeat it. Evidence outside the repository: `F:\gus-06b\evidence\f2-checkpoint\option2\`. Review archive: `F:\gus-06b\evidence\f2-checkpoint\F2-W4-supplement-3-review.zip` (the implementation and tests of the B1 seal, the write gate, the B2 projection and this correction, with the diff since `04e1e15`).

## 1. Summary

| Item | State |
| --- | --- |
| Option 2 | **Built and verified** (`81478eb`). No change to transactions, durability, identities, accounting or TypeScript's ownership |
| F2-6 | **Met, narrowly.** Structured import with no instrumentation, three runs: peak **425, 420, 420 MB** (limit 426); 196 to 204 s; settled 274 to 282; after reload 273 to 284. 1 GB media journeys: 263 and 270 |
| Regression | All green: Vitest, typecheck, Rust, end-to-end (6 refused by design, 0 failed) (§6) |

**For closure**: F2-6 is met on all three structured runs and both media journeys. The margin is small (1 to 6 MB) and the run-to-run spread is about 5 MB, mostly WebView2's GPU process (117 to 149 MB at the peak sample, independent of Gus's code). That qualification is stated in §4; no further optimisation was done.

## 2. The correction

`src-tauri/store/src/mep_legacy.rs → mep_keep_whole`, with `lib.rs → Store::begin_streamed / StreamedCommit`.

- **Before**: each call read its piece (up to 2,000 scratch rows) whole, copied each row into its legacy record, and held every stamped record in a list until one commit; the core held the piece about three times over (17 → 40 to 43 MB per call).
- **Now**: the call opens the piece's one IMMEDIATE transaction on staging, reads the scratch rows through a cursor one at a time, builds that row's legacy record (the row itself moved into `data`, not copied) and its import-map record, checks each as `commit` checks every row, and writes them into the open transaction. After the last row it writes the device's moved-on counter, the table revisions and the sequence, and commits once.
- **Unchanged**: one transaction and one synced commit per piece (`KEEP_WHOLE_PIECE` stays 2,000; no per-row synchronisation; no more disk syncs than before); the device row's revision as the precondition (a stale device writes nothing); the gate and upgrade checks; all or nothing (any error, or the process ending, rolls the piece back; TypeScript's run recovery is as before); the records' content, ids (UUIDv5), stamps and the accounting returned to TypeScript (`Part`). No new storage abstraction: `begin_streamed` is `commit` with its rows supplied one at a time, using the same checks.
- TypeScript is unchanged: it still decides every table's plan; the core applies it.

## 3. Evidence

### 3.1 Correctness

- **Equivalence and preservation**: the 16-fixture comparison of the native staging against the TypeScript reference (every record and identity, accounting, legacy records including each kept row's `data`, import map, restrictions, provenance) passes unchanged (`fixtures.test.ts`).
- **Interruption** (Rust, separate process ended abruptly, `store/tests/kill.rs → kept_whole_rows_written_one_at_a_time_are_one_transaction_a_piece_and_preserved_exactly`): ended on the third row of a piece, and ended after the last row before the commit: none of the piece is in staging and the device counter is as it was; uninterrupted: every row kept exactly as written (nested lists and objects, non-ASCII text, quotes, newlines, a 18 KB field, numbers, nulls), one map entry each, two dots a row; the same piece again gives the same ids.
- **Import interruption** (TypeScript, through the real core): "fails part-way while the core keeps tables whole" (nothing changes, nothing left, trying again gives the same records) and the B1 interruption cases pass unchanged.
- **Test core**: `mepKeepWhole`'s highest private bytes 43 → **21 MB**; the core's peak over the whole import 52 → 38 MB; `mepKeepWhole` 36 s for 49 calls (34 s before) (`scale-structured-profile.json`).

### 3.2 Measurements (MB, total of all processes)

No instrumentation (`bare-measure.mjs`; Runtime.evaluate only; private bytes every 2 s, with the notebook folder read from disk each tick), build `81478eb`:

| Journey | Baseline | Peak | Completion | Settled | After reload | Duration |
| --- | --- | --- | --- | --- | --- | --- |
| Structured import, run 1 | 221 | **425** | 348 | 282 | 284 | 198.4 s |
| Structured import, run 2 | 219 | **420** | 353 | 274 | 273 | 203.9 s |
| Structured import, run 3 | 223 | **420** | 358 | 278 | 280 | 195.7 s |
| Media import, 1 GB | 222 | 263 | 263 | 214 | 212 | 4.8 s |
| Add files, 1 GB | 224 | 270 | 270 | 211 | 229 | 4.9 s |

Before this correction (`3423c2e`): structured 444 and 441; media 264 and 269.

Where the peak now is: during mapping (s = 116 to 147), renderer 142 to 152, core 30 to 43, GPU process 117 to 149, browser 57 to 69, network 33. The keep-whole window (core 56 at `3423c2e`) is gone.

Instrumented (Playwright, `e2e/memory.spec.ts`; baseline, peak and page heap), kept separately: structured import 255 → **1,120 MB**, 235 s, page JS heap 6 → 63 MB; media import 255 → 317, 6.5 s; adding files 279 → 346, 5.9 s. The difference from the uninstrumented runs is observed instrumentation-associated overhead, not attributed byte for byte.

## 4. Qualifications

- **Narrow margin**: 1 to 6 MB under 426 on the structured import. Three runs on one desk; WebView2's GPU process alone varied by 32 MB between runs at the peak sample. A different WebView2 version or desk may land either side of the line.
- The structured fixture is synthetic (41,000 culinary records, 50,000 kept-whole rows); a real notebook's shape will differ.
- Durations vary by about 8 s between runs (196 to 204 s); the test core's import took 217 s in its profiled run (profiling adds a call per operation).

## 5. Carried obligations

Unchanged and open at their agreed stages: install and isolation journeys against disposable data before F2 completion; the worker termination (unresolved, nothing run); measuring the structured Gus backup restore before adoption; the import confirmation lock checks. No W7a work, production launch, real data, adoption or push.

## 6. Regression

- **Vitest**: 1,086 passed, 2 skipped. The first run timed out one B1 test (four imports in one test, 5.1 s against the 5 s default, on a loaded run; the core was then stopped under it, which gave a follow-on "write after end"). Not a fault in the import: the test now has its own 30 s budget (`f772a3c`) and the full run passes. Both logs are kept (`vitest-first-run-timeout.log`, `vitest.log`).
- **Typecheck**: clean.
- **Rust**: 40 passed, 2 ignored (one new kill test).
- **End-to-end** (`81478eb` test build, every project): 147 passed, 105 skipped, **6 refused by design** (install and isolation: the kept session folder exists), **0 failed**. No worker terminated in this run; the earlier termination stays unresolved.

Logs: `option2\regression\`.

## 7. Commits (since `8a5d3e7`)

| Commit | What |
| --- | --- |
| `81478eb` | Kept-whole rows written one at a time into each piece's single transaction |
| `f772a3c` | The four-import B1 interruption test given its own time budget |
| (this commit) | This report and the changelog |
