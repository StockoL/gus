# F2 checkpoint after W4: supplementary evidence

*12 December 2026; code at `a7f20f2` (branch `gus`, not pushed).* Answers the W4 checkpoint review: the F2-6 memory correction (Option A), the recovery identity interruption boundary, the migration accounting distinction, the F9 constraints carried forward, the carried verification obligations, and the affected regression. It supplements `F2-CHECKPOINT-W4.md` and doesn't repeat it. Evidence outside the repository is in `F:\gus-06b\evidence\f2-checkpoint\optionA\`; the review archive is `F:\gus-06b\evidence\f2-checkpoint\F2-W4-supplement-review.zip`.

## 1. Summary

| Review item | State |
| --- | --- |
| 1. F2-6, Option A | **Implemented and verified; F2-6 still not met for the structured import.** Peak with no instrumentation 604 → **461 MB** (limit 426), duration 516 → 203 s, settled 455 → 275 MB. Both 1 GB media journeys well within (264 and 267 MB). Evidence and remaining options in §2 |
| 2. Recovery identity | **Corrected** at the interruption boundary (`f30c051`), with kill and restart coverage (§3) |
| 3. Migration accounting | **Done** (`e930d7f`): unexpected material is "not yet classified", never permanent (§4) |
| 4. F9 constraints | **Recorded** (`c94add7`): carried into W5 and W6; changes-only selection left to F9's design (§5) |
| 5. Carried obligations | Carried, not discharged here; diagnostic proposal for the worker termination (§6) |
| 6. Regression | All green: Vitest, typecheck, Rust, end-to-end (6 refused by design) (§7) |

**Decision needed** (§2.5): how to close the remaining 35 MB on the structured import.

## 2. F2-6: Option A

### 2.1 What was built

**Native construction of the mechanical records** (`8adbdff`; `store/src/mep_legacy.rs`). TypeScript still makes every migration decision; the core applies them as data.

- **Tables kept whole** (notes, timings, sheets, sheet items, sections, services and the other 20): TypeScript sends a plan per table (`map.ts → wholeTablePlan`): reason, planned step (for notes, by kind, from `register.ts → NOTE_RELEASE`), how the restriction is read from the row, which fields refer to which tables, what each referenced table became. The core reads the rows from the scratch database, builds each legacy record and its import-map entry, stamps them as `stampNew` does (staging's epoch, one dot per record, the device counter moved on in the same commit, with the device row's revision as precondition), and writes them in pieces of 2,000 rows. It answers counts by planned step, rows per field, each distinct (Mep mark, restriction written) pair with the first ids, and the photos notes use with their marks. TypeScript accounts for these exactly as for rows it keeps itself, and checks every restriction pair (`map.ts → accountKeptByCore`).
- **Only tables whose rows the frozen Mep code leaves unchanged** go to the core (`source.ts → scratch.unchanged`: no frozen row fix between the export's schema and 14, no cross-table fix). For a v14 export that is every kept table; older exports keep the affected tables on the TypeScript path. Unexpected tables always stay on the TypeScript path.
- **Import-map entries for mapped records** travel as compact tuples (`stage.ts → stagingSink`); the core makes each id with UUIDv5 as `uuidv5.ts` does (its SHA-1 and UUIDv5 tested against RFC 9562's vector) and stamps it.
- **No duplicated culinary semantics in Rust**: the core has no table names, releases, marks or link rules of its own; it applies the plan.

Two further reductions, found by measuring (both mechanical):
- **Record metadata checked in the core** (`5312d3e`): integrity's change-metadata rules (D121) now run where the rows are stored; only problems come back, so the integrity check no longer streams every legacy and import-map row through the page. The TypeScript copy of the rules is removed.
- **Projected first pass** (`a7f20f2`): integrity's first pass, which keeps only ids and links, reads those fields (cut down in the core), not whole rows.

### 2.2 Correctness evidence

- **Record-by-record equivalence on all 16 fixtures** (`fixtures.test.ts`): each fixture is staged twice from the native source, through the core and through the TypeScript reference path (`stagingSink(…, { native: false })`). Every record of every table is equal (all fields except the dot and vector, and, for records made at import time, the time), the device counter ends at the same value, and the mapping's summary (accounting, per-field counts, planned legacy, restrictions, review, created counts) is identical, and equal to the reference reader's.
- **Complete accounting and deferred material**: covered by the summary equality and by the existing register tests (every table, field and key; nothing unexpected).
- **Deterministic identities**: importing the same backup twice gives the same legacy and import-map ids (`importMepBackup.test.ts`); identical ids on both paths (equivalence).
- **Relationships, restrictions, provenance**: links, restrictions and import-map entries are record fields, so the equivalence covers them; inline restriction checks agree with the reference check on every fixture; nothing loosened at scale (0 blocking, 0 looser).
- **Interruption and safe refusal**: an import whose core keeping fails part-way leaves the notebook unchanged, no staging left, the run recorded as failed, and a retry imports identically (`importMepBackup.test.ts`); existing interruption tests at every recorded state pass.

### 2.3 Measurements

The structured-data fixture (`mep-structured.zip`: 41,000 culinary records, 50,000 kept-whole rows, 128,000 import-map entries) and the 1 GB media journeys, in the Windows test build, hidden and off-screen, with their own temporary notebook folders. **No instrumentation**: `optionA\method\bare-measure.mjs` drives the app by `Runtime.evaluate` only (no CDP Network or Performance domain) and samples private bytes of every process every 2 s. **Instrumented**: `e2e/memory.spec.ts` under Playwright. Limit 426 MB (1.5 × the 284 MB idle baseline measured under Playwright in F1).

**Structured import, no instrumentation** (MB, total of all processes):

| Build | Baseline | Peak | Completion | Settled (60 s) | After reload | Duration |
| --- | --- | --- | --- | --- | --- | --- |
| W4 (`34f3e18`) | 221 | **604** | n/a | 455 a minute after | n/a | 516 s |
| Option A (`8adbdff`) | 224 | 466 | 410 | 277 | 278 | 202 s |
| + metadata in the core (`5312d3e`) | 223 | 479 | 435 | 280 | 279 | 204 s |
| + projected first pass (`a7f20f2`) | 222 | **461** | 416 | 275 | 279 | 203 s |

At `a7f20f2`'s peak: renderer 194 MB (baseline 36), browser 69 (34), network service 33 (13), GPU 135 (122), core 56 (6). The 466 → 479 → 461 spread is run-to-run variation of the post-switch spike (§2.4).

**1 GB media journeys, no instrumentation** (`5312d3e`): importing a Mep export with 1 GB of media: baseline 221, peak **264**, settled 213, after reload 215, 7.1 s. Adding 1 GB of files: baseline 218, peak **267**, settled 208, after reload 232, 7.3 s.

**Instrumented (Playwright, `a7f20f2`)**: structured import baseline 286, peak **1,139 MB** (W4: 2,134), page JS heap 5 → 61 MB, 254 s; media import 283 → 326, 7.0 s; adding files 293 → 340, 5.3 s. The difference between the instrumented and uninstrumented structured runs (about 680 MB) is Playwright's CDP session retaining traffic, not the application; the page's own JS heap never exceeds 61 MB.

Files: `optionA\bare-structured*.json`, `bare-media-1gb.json`, `bare-add-files-1gb.json` (every sample), `pw-*` (Playwright output), `scale-structured-profile-a7f20f2.json`.

### 2.4 Where the memory and time still go

**Memory** (time series, `bare-structured-3.json`):
- **From the start**: the renderer reaches about 118 MB within 7 s and stays at 130–150 MB through the mapping. The native reader's checks read every scratch row into the page (`source.ts → prepareNative`: the key check reads every row of every table; the cross-table projections read whole rows of several tables).
- **Before the switch** the total reaches about 420 MB (mapping plateau plus the core's 56 MB during the candidate check).
- **After the switch** the page reloads (renderer 58 MB), start-up recovery verifies the switched-in notebook (`verifyAfter → checkIntegrity(deep)`: the culinary pass reads formulations, revisions with their content, dish lines and the rest in full, the second time for the same file), and the renderer rises to 174–216 MB: **this is the peak**. It is released within 20 s (settled 275).
- Browser and network service growth (+35 and +20 MB) is what remains of WebView2 retaining traffic (W4: browser +121, network service +76).

**Time** (`scale-structured-profile-a7f20f2.json`, the same import through the test core, 200 s): reading the export 34 s; mapping and staging 129 s; candidate check 18 s; check after the switch 18 s. By core operation: import-map writes 43 s (266 calls), kept-whole records 35 s (49 calls), mapping reads 38 s (`bulkGet` and grouped `query`: 207 MB into the page), integrity's second pass 15 s (125 MB into the page, both checks), record metadata 16 s, mapped-record commits 13 s (77 MB out of the page). The page itself computes for 8 s; the rest is the core, dominated by per-batch durable commits into staging (about 600, each fully synced) and reading. No duration threshold applies; this is for information.

### 2.5 Decision needed: the remaining 35 MB

Option A did what it was for: the mechanical records no longer travel, and the structured import is 23 % lower, 2.5 × faster and releases what it held. What remains is the page reading culinary rows for TypeScript's own work (mapping and the integrity rules), which Option A deliberately left in TypeScript.

- **B1. Verify the switch, not the culinary rules again** (recommended, with B2). After the switch, confirm the notebook in place is the verified candidate: counts by the core (as now), record metadata in the core, every media file present, identity and run state; the culinary pass and the deep media re-hash already ran on the same file before the switch, and the only rows written between are the `runs` table's. Removes the post-switch spike (expected peak about 420 MB, the pre-switch level) and 18 s. **A change to what is verified after the switch**, so yours to decide.
- **B2. The reader's checks in the core.** Move the key check (every row an object with its key) into the core's read, and read the cross-table projections as fields (`pageFields` on scratch rows). Mechanical, no decision; lowers the plateau through the whole import (an estimated 60–80 MB off the renderer). About 0.25 unit.
- **B3. Accept F2-6 qualified at 461 MB** (8 % over), with the media journeys well within and memory released after.

B2 alone is unlikely to bring the post-switch spike under the limit; B1 alone leaves the pre-switch total at about 420 MB, at the limit. B1 and B2 together should meet it with margin. Not proposed for F2-6, for information: staging could commit without a full sync per batch (a crash discards staging anyway), which would shorten the import, not lower its memory.

## 3. Recovery identity: the interruption boundary

**Finding**: the W4 correction ran as separate awaited steps after the switch: put the copy back, reopen, renew the identity (`afterPutBack`), record the outcome. If the process ended after the physical put-back and before the identity was renewed, the earlier notebook was in place and writable with its old device and counter; at the next start its run said `committing` ("the switch didn't happen"), and nothing renewed it. The required invariant didn't hold. No existing durable mechanism covered it.

**Correction** (`f30c051`; `switch.rs → put_back → fresh_identity`), within the existing recoverable switch: before the switch is recorded, the core writes a new epoch into the copy's notebook row and a new device (`counter: 0`, this installation's id) in one SQLite transaction, fully synced. Then the recorded switch proceeds as before. There is no point at which the put-back notebook is in place with its old identity:
- ended after the identity write, before the switch: the imported notebook is still in place, untouched; recovery repeats the put-back (writing another fresh, never-used identity);
- ended at any later point: the next start finishes the switch from its record, the identity already renewed.

Preserved: the notebook id and `createdAt`, the installation id, every record with its dots and provenance, and the set-aside notebook (kept as `gus.before-put-back-…`, untouched). `afterPutBack` is removed. Recovery now records truthfully that a put-back happened when it finds the run as `committing` with a put-back copy made since the run started.

**Evidence**:
- `store/tests/kill.rs → a_put_back_killed_at_any_point_never_leaves_the_earlier_notebook_writable_with_its_old_device_and_counter`: no kill, and kills at `put-back:identity`, `switch:recorded`, `switch:old-moved` and `switch:new-moved`, each followed by a fresh process. It **fails with the identity write removed** (checked).
- `importMepBackup.test.ts → a put-back the app ends straight after…`: through the app's recovery; new epoch distinct from both earlier epochs, device `counter: 0` with this installation's id, same notebook id and `createdAt`, run recorded as put back.

This is a checkpoint correction, not F9 work; the F9 note (§3.1) records it.

## 4. Migration accounting

- Each legacy record's `plannedFor` now distinguishes: a release (planned); `undecided`; **null** for deliberately permanent legacy (a decision the register records) or an orphan; **`unclassified`** for anything the register doesn't name (an unexpected table, field or settings key).
- Unclassified material is kept whole, never counted as temporary or as permanent, reported as "**Not yet classified**: … Gus didn't expect these; it keeps them whole, and nothing has been decided about them yet", and described on each record as "kept until it's reviewed". Orphans read "kept as it was, for review". Permanent legacy reads "for good: Gus has decided to keep it only as it was".
- The generated register (§7.1) and §7 of `GUS_MIGRATION.md` say the same; a test covers an unexpected table, field and settings key end to end.
- The generated register and complete structured preservation of deferred material are unchanged. The S-15 verification and related-record qualifications stay open for their agreed stages.

## 5. F9 feasibility

Recorded in the F9 note (W4 review paragraph) and `F2_PLAN.md`: C1–C7 accepted in principle, C4 subject to §3 (now corrected). Carried into W5 (item 10): stable aggregate membership, tombstones rather than unrecorded removal, archiving as a recorded field change, device-local preferences outside transferred records. Into W6 (item 6): derived, rebuildable search state. C2 and C7 stay with F9. The correctness of changes-only package selection across divergent and partially received histories is left to F9's detailed design.

## 6. Carried verification obligations

Not discharged at this checkpoint; each stays open before F2 completion.

- **Installation and isolation journeys against disposable data**: still refused by design when the kept session folder would be touched; independent execution against a disposable installation remains to be shown.
- **The worker termination** stays an unresolved infrastructure finding. Proposed diagnostic capture (not enabled):
  1. Record context in every full run (a repository change only): each worker's exit code, the test and project it was running, elapsed time and free memory, written into `test-results/`.
  2. Node diagnostic reports for the runner's workers (`NODE_OPTIONS=--report-on-fatalerror --report-uncaught-exception --report-directory=<evidence>`). It may not fire for a fail-fast exit (`0xC0000409`).
  3. If both stay silent: a dump of `node.exe` only, which needs a Windows Error Reporting LocalDumps key (a registry change) or a separately installed tool. Needs separate authorisation; not proposed now.
- **Structured Gus backup restoration**: to be measured with a representative structured-data-heavy backup before deciding on corrective work.
- **Import confirmation lock**: pending edits safe, cancellation releasing the lock, other windows' feedback: to be established.

## 7. Regression

At `a7f20f2`:
- **Vitest**: 1,052 passed, 2 skipped (74 files).
- **Typecheck**: clean.
- **Rust** (`gus-store`, test hooks): 36 passed, 2 ignored.
- **End-to-end** (the `a7f20f2` test build, every project): 147 passed, 105 skipped (other platforms and measurements on request), **6 refused by design** (install and isolation journeys: the kept session folder exists), **0 failed**. No worker terminated in this run; that doesn't resolve the earlier termination (§6). Log: `optionA\regression\e2e-full-a7f20f2.log`.

## 8. Qualifications

- F2-6 is **not met** for the structured import (461 MB against 426); §2.5.
- Figures are from one desk; WebView2's retention depends on its version. The no-instrumentation baseline (222 MB) is lower than the Playwright one (286) the limit came from.
- The media measurements without instrumentation were taken on `5312d3e`; `a7f20f2` changes only integrity's first pass, and its instrumented media figures are within the limit.
- The timing breakdown is from the test core (debug build) through Node, not the app; its total (200 s) matches the app's (203 s).
- Exports older than v14 keep the tables the frozen fixes change on the TypeScript path; they are correct (equivalence holds on all 14 historical fixtures) but not measured at scale.

## 9. Commits (since `30b6fc5`)

| Commit | What |
| --- | --- |
| `f30c051` | Recovery identity renewed inside the copy before the put-back |
| `e930d7f` | Unexpected material kept as not yet classified |
| `8adbdff` | Option A: kept-whole legacy and import-map records built in the core |
| `c94add7` | F9 constraints into W5 and W6; scale test timing breakdown |
| `5312d3e` | Record metadata checked in the core |
| `a7f20f2` | Integrity's first pass reads ids and links only |
