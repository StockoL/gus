# F2 checkpoint after W4: second supplement (B1 and B2)

*13 December 2026; code at `61578da` (branch `gus`, not pushed); measured build `3423c2e`.* Answers the W4 supplementary review: B1 (one deep verification, bound to the notebook switched in) and B2 (mechanical export reading and validation in the core), measured as the review asked. B3 wasn't pursued. It supplements `F2-CHECKPOINT-W4-SUPPLEMENT.md` and doesn't repeat it. Evidence outside the repository is in `F:\gus-06b\evidence\f2-checkpoint\b1b2\`; the review archive is `F:\gus-06b\evidence\f2-checkpoint\F2-W4-supplement-2-review.zip`.

## 1. Summary

| Item | State |
| --- | --- |
| B1 | **Built and verified** (`55afaa1`). The candidate is deep-verified once; the notebook switched in is proven to be that exact candidate by a seal checked before, at and after the switch; a durable gate keeps ordinary writes out until the run ends. Negative, interruption and restart coverage in §2 |
| B2 | **Built and verified** (`3423c2e`). Key checks and field projections are mechanical and in the core; TypeScript keeps the refusals, row fixes and rules (§3) |
| F2-6 | **Not met for the structured import, by 15 to 18 MB.** No instrumentation: peak **444 and 441 MB** in two runs (limit 426; was 461 to 479), duration 197 s, settled 280 to 293, after reload 277 to 288. Both 1 GB media journeys well within (264 and 269 MB). Cause and options in §4 |
| Regression | All green: Vitest, typecheck, Rust, end-to-end (6 refused by design, 0 failed) (§7) |

**Decision needed** (§4.3): whether to close the remaining 15 to 18 MB with one of the options there, or to reassess F2-6 as it stands. As instructed, no further optimisation was started.

## 2. B1: verified once, then bound to the notebook switched in

### 2.1 Correctness of the candidate and identity of the installed notebook

These are now established separately.

- **Correctness of the candidate**: the full deep verification (`verifyCandidate`: integrity with every media file re-hashed, counts, media sizes) runs once, on the candidate, before activation. Unchanged.
- **Identity of the installed notebook with that candidate**: a *seal* (`store/src/seal.rs`), a SHA-256 over the storage version and every stored row (table, key, JSON) of every table except `runs`, in table and key order, read through SQLite in one read transaction. Because it reads through SQLite, the write-ahead log is included and checkpoints make no difference (a seal taken with rows still in the log equals the seal after the close checkpoints them: tested). Counts, record metadata and media presence aren't used as evidence of identity; they're still checked, as extra.

`runs` is left out because it is the import's own lifecycle record, written after verification (the run is marked committed in the candidate) and after the switch. Nothing else is left out. Media bytes aren't in the seal: the content store is addressed by hash, and the bytes are re-hashed after the switch (below).

### 2.2 The binding, step by step

1. **Verification bound to the state**: the candidate is sealed before and after `verifyCandidate`. The two must match, or the import is refused (`changed`) and the notebook is untouched: the verification read exactly the sealed state. The seal is recorded in the run with `verified`.
2. **No unverified change between verification and activation**: the switch for an import is `adopt` with the seal (`adopt_sealed`). The core closes the candidate (checkpointing it), seals it again and refuses (`changed`) if it differs, all under the core's exclusive lock, immediately before the recorded switch. An import can't be switched in without a seal (`unsealed`).
3. **The durable switch installs the verified candidate**: the existing recorded switch (`switch.json`, finished forwards at the next start) is unchanged; it only renames files.
4. **Ordinary writes wait**: before the switch is recorded, the core writes a durable gate (`verifying.json`, synced). While it stands, the core refuses every write to the notebook except to `runs` (`verifying`), across restarts (the gate is read when the core starts). The app lifts it (`settleImport`) only when no import run is unfinished. At start-up, recovery now runs before anything else writes (`startNotebook`: open, recover imports, then the notebook identity, then background jobs); before this, the identity check and job resumption came first.
5. **After the switch and after any restart**: the notebook in place is sealed and must equal the run's seal; counts must equal the recorded counts; every media file the notebook refers to is re-hashed by the core. This replaces the second deep verification. Any mismatch puts the notebook as it was back (the existing put-back, with its fresh identity).
6. **Fallback**: a run recorded without a seal (by an earlier build) gets the full deep verification after the switch, as before. A seal mismatch is never "fallen back" to full verification: it is put back, because a valid but different notebook would pass a full verification.

If the app ends between the switch and the run recording its recovery copy, recovery still finds the copy (as before). If no copy can be found the run is marked failed and the gate lifted; that edge is unchanged from W4 (§5).

### 2.3 Evidence

TypeScript, through the real core (`importMepBackup.test.ts`, "the notebook switched in is the candidate that was verified (B1)", 10 tests), each case built to pass a check of counts and record metadata so that only the binding can refuse it:

- a candidate changed after verification (a record renamed through the records layer: valid dot, vv and stamps; deep integrity clean; counts equal) is refused at the switch; the notebook is untouched; recovery fails the run and leaves nothing behind;
- a candidate offered without a seal, or with another seal, is refused;
- a candidate that changes while it's being verified (a write injected during the deep check) is refused before the switch;
- the gate: after the switch, a record change, a device-counter write and a setting are refused (`verifying`); the run record is written; recovery completes the run and lifts the gate; writes then work;
- the notebook in place changed after the switch (the gate lifted by hand, to simulate a change getting past it), with deep integrity clean and counts equal: put back, with "it isn't the notebook that was checked";
- the notebook in place substituted (another notebook's identity, same records): put back;
- a media file damaged after the switch (same size, one byte changed): found by re-hashing; put back;
- a run without a seal: full verification, completed;
- interrupted after each of staged, verified, committing and committed: recovery ends with the verified notebook or the notebook as it was, every time with the gate lifted and nothing left behind; repeating recovery changes nothing.

Rust, as separate processes ended abruptly (`store/tests/kill.rs`):

- `an_import_candidate_is_switched_in_only_if_it_is_still_exactly_the_state_that_was_sealed`: sealed while its rows are in the log, then switched in: same seal in place; changed after sealing: refused; another database of the same shape copied over the file: refused; bytes damaged inside the file: refused; no seal: refused. In each refusal the notebook is as it was;
- `after_a_sealed_switch_only_run_records_are_written_until_the_import_is_settled_even_across_a_restart`;
- `a_sealed_switch_killed_at_any_point_leaves_one_notebook_whole_and_the_gate_standing_once_it_was_recorded`: killed at `seal:checked`, `seal:gated`, `switch:recorded`, `switch:old-moved`, `switch:new-moved`. Killed before the gate: the old notebook, writable, no gate (the run is recovered as failed). Killed after: the gate stands at the next start and refuses ordinary writes; once the switch is recorded it finishes forwards to the very candidate sealed (the seal in place equals it).

### 2.4 Cost

Each seal reads the candidate once in the core (about 6 s for the structured import's candidate; no rows into the page). Three seals replace the post-switch deep verification (18 s, the memory peak at `a7f20f2`); the import takes 197 s against 203 before. Media journeys: 7.0 s, as before.

## 3. B2: mechanical reading in the core

- **Keys**: the core checks every row's key as it streams the file in (`keyFields`: `key` for settings, `id` otherwise; a row must be an object holding it as text) and marks tables with a row that doesn't. TypeScript refuses, in Mep's own table order, with the same problem and words; a damaged table earlier in that order is still named first. No row is read into the page for the check any more.
- **Projections**: the cross-table rules (v10 assignment links, v14 workplace marks, v8 dish kitchens, dish-line rules, steps without readings) read a few fields per row. Where no frozen row fix changes the table between the export's version and 14, the core cuts the stored rows down to those fields (`mepProject`; a field a row lacks is left out, not null; `len:parts` is a list's length). Where a fix does change it, the rows are upgraded by the frozen fixes in TypeScript, as before. No migration rule is duplicated: the core applies none.
- **Evidence**: refusals: 24 native refusal cases (4 new: a row that isn't an object, a list, null, an id that isn't text) plus order and wording cases comparing the full message with the reference reader's; projection: on all 16 synthetic fixtures, every table and every field, the core's projection equals the rows in the file (`project.test.ts`); equivalence: the 16-fixture native-against-reference staging comparison (records, identities, accounting, legacy, import map, restrictions, provenance) passes unchanged.
- **Effect**: the renderer's early rise (about 118 MB within 7 s at `a7f20f2`) is lower and later; its plateau during mapping is 145 to 155 MB, from the mapping itself (§4).

## 4. F2-6: the remaining excess

### 4.1 Measurements (MB, total of all processes)

No instrumentation (`bare-measure.mjs`, Runtime.evaluate only, private bytes every 2 s), build `3423c2e`:

| Journey | Baseline | Peak | Completion | Settled | After reload | Duration |
| --- | --- | --- | --- | --- | --- | --- |
| Structured import, run 1 | 223 | **444** | 362 | 293 | 288 | 197.4 s |
| Structured import, run 2 | 220 | **441** | 360 | 280 | 277 | 197.3 s |
| Media import, 1 GB | 222 | 264 | 264 | 214 | 214 | 7.0 s |
| Add files, 1 GB | 218 | 269 | 268 | 209 | 222 | 7.2 s |

For comparison, `a7f20f2`: structured 461 to 479 peak, 203 s, settled 275, after reload 279.

Instrumented (Playwright, `e2e/memory.spec.ts`, which records baseline, peak and the page heap, not settled or after-reload), kept separately: structured import 255 → **1,102 MB**, 240 s, page JS heap 6 → 59 MB; media import 258 → 317, 7.0 s; adding files 275 → 335, 5.8 s. The difference from the uninstrumented runs (about 660 MB on the structured import, 50 to 65 MB on the media journeys) is observed instrumentation-associated overhead; it isn't attributed byte for byte to Playwright, but it doesn't appear without the instrumentation and the page's own heap stays under 60 MB.

### 4.2 Demonstrated cause

The peak is no longer after the switch (the post-switch deep verification is gone: after reload the renderer is about 60 MB). It is a 5 to 7 s window near the end of mapping, before verification (run 2, `bare-structured-2.json`, s = 169 to 176): renderer 151, core **56**, GPU 124, browser 62 to 66, network 31.

- The sampler now records the notebook folder from disk each tick (nothing asked of the app): during that window the candidate's write-ahead log grows from 16 to 74 MB, and the switch (staging gone, gate written and lifted) comes 30 s later, at s = 207. So the window is the tail of mapping, not the seals or the switch.
- The same import through the test core with a per-operation timeline (`scale-structured-timeline.json`): the log's growth to 74 MB is entirely `mepKeepWhole`, and the core's private bytes swing 17 → 40 to 43 MB with each call, then fall: each call holds one 2,000-row piece of a table kept whole (the largest is notes, 25,000 rows) while writing it. The candidate check's reads take the core to about 40 MB too, but later (app: s = 180 to 190, core 45 to 53), when the renderer has already fallen to about 60 MB, so the total there is about 340.
- The renderer plateau (145 to 155 MB through mapping) is the mapping's own working state in the page and V8's retained heap; it falls to about 60 MB once the window reloads at the switch.

So the excess is the core's per-piece buffer for records kept whole (about 34 MB above its mapping level in the app), coinciding with the renderer's mapping plateau.

### 4.3 Proportionate options

1. **Smaller kept-whole pieces** (one constant, `KEEP_WHOLE_PIECE` 2,000 → 500). Measured through the test core, not adopted: the core's maximum during `mepKeepWhole` falls from 43 to 24 MB and its overall peak from 52 to 39 MB; the import takes about 5 s longer (125 calls instead of 49). Expected effect on the app peak: about 19 MB, against an excess of 15 to 18: likely just within, with little margin. Evidence: `experiment-piece-500-cli.json`.
2. **Keep whole row by row in the core** (`mep_legacy.rs` streams each row from the scratch read straight into the staging write instead of holding the piece). Removes the per-piece buffer entirely (about 20 to 30 MB in the app), independent of row size; a contained change to one core function with the existing equivalence and interruption tests as its check. Larger change than option 1, larger and more robust margin.
3. **Reassess F2-6 at the measured figure** (444 MB, 4 % over), keeping 426 as the criterion for later work. Not a recommendation to change the threshold; listed because the review asked for proportionate options.

Recommendation: option 2, or option 1 if the smallest change is preferred; either needs one rebuild and the same measurements.

## 5. Qualifications

- Two uninstrumented structured runs; peaks 441 and 444. One desk; WebView2's retention depends on its version.
- The seal guards against change by the app, an interruption or damage. It isn't a defence against someone who can edit both the notebook's files and the run's recorded seal.
- If the recovery copy can't be found after a failed post-switch check, the run is marked failed and the gate lifted, leaving the switched-in notebook in place (unchanged from W4; the alternative would leave the app unusable).
- A run recorded by an earlier build has no seal and gets the full verification, as before.
- The test-only memory hook now also reports private bytes, and the scale test's profile reports the core's private bytes by operation and the candidate's log over time (`61578da`); neither is in the app's behaviour.

## 6. Carried obligations

Unchanged and still open at their agreed stages: install and isolation journeys against disposable data before F2 completion; the worker termination (unresolved; the diagnostic proposal stands, nothing run); measuring the structured Gus backup restore before adoption; the import confirmation lock checks. No W7a work, no production launch, real data, adoption or push.

## 7. Regression

- **Vitest**: 1,086 passed, 2 skipped (75 files; 2 skipped files are the on-request scale and fixture-generation tests). Was 1,052: the new B1, refusal and projection tests.
- **Typecheck**: clean (app, tests, config).
- **Rust**: 39 passed, 2 ignored (3 new kill tests; the put-back test now switches its import in with a seal).
- **End-to-end** (the `3423c2e` test build, every project): 147 passed, 105 skipped (other platforms and measurements on request), **6 refused by design** (install and isolation: the kept session folder exists), **0 failed**. No worker terminated in this run; that doesn't resolve the earlier termination.

Logs: `b1b2\regression\` (`vitest.log`, `typecheck.log`, `rust.log`, `e2e-full-3423c2e.log`, `e2e-summary-3423c2e.json`).

## 8. Commits (since `04e1e15`)

| Commit | What |
| --- | --- |
| `55afaa1` | B1: seal the candidate, check the seal at the switch, gate ordinary writes until the run ends |
| `3423c2e` | B2: export keys checked and rows projected in the core |
| `61578da` | Scale-test profiling of the core's private bytes and the candidate's log |
| (this commit) | This report and the changelog |
