# F2 checkpoint after W0–W4: migration

*12 December 2026; code at `34f3e18` (branch `gus`, not pushed).* For review before W7a. The plan's checkpoint (F2_PLAN §3, W4) asks for the register, mapping and semantic evidence, the treatment of uncertain and unsupported material, the bounded-pipeline measurements, the W0 note and reconciliation, and any change to scope or estimate. Evidence outside the repository is in `F:\gus-06b\evidence\f2-checkpoint\` (`w0`, `w2`, `w4`).

## 1. Summary

| Work | State |
| --- | --- |
| W0 Obligations, F9 note, reconciliation | Done. Build records, journey isolation and failure classification (`8aceb88`); F9 note and reconciliation (`524cff5`) |
| W1 Preconditions | Done (`614cd0b`): 17 interleaved-writer tests over every guarded operation |
| W2 Native bounded import and intake | Done, **with one acceptance figure not met** (§6): importing the structured-data fixture peaks above F2-6's limit in the app. The 1 GB media import and adding 1 GB of files are well within it |
| W3 Recovery-copy retention | Done (`b981f60`) |
| W4 Migration completeness | Done (`7cdda38`, `7a7debe`): register, menus, legacy with planned step and links, photo links, per-field accounting |

**Decision needed** (§6.3): how to bring the structured import within F2-6. The import is correct and bounded in Gus's own code (page heap under 151 MB, core under 50 MB); the excess is WebView2 keeping the traffic between page and core, as F1 found for files.

**Defects found and fixed in passing**: putting a recovery copy back rewound the device counter (§10); the importing window never showed its outcome, because the switch reloads it (§7); W2's rewrite had dropped the import's room check (§7); seven journeys still used the import's old file input (§12).

## 2. The register (W4.1)

`GUS_MIGRATION.md` §7.1, generated from `src/data/mepImport/register.ts`; `register.test.ts` fails if the document and the register differ, or if any fixture holds a table, field or settings key the register doesn't list.

- **43 tables**, matching Mep's `TABLE_NAMES` exactly: **17 mapped** (16 tables and `settings` by key) and **26 kept whole as legacy** until a named step: F3 (`notes` inbox and kitchen; attempt and journal notes F8), F4 (`wordListEntries`), FPU (20 tables), after FPU (3), undecided (`collections`). With menus moved to mapped, this reconciles the plan's 13 + 1 + 29 (F2-Q3).
- **363 fields** across the 42 tables other than settings, each with one treatment: mapped, uncertain (mapped, limits recorded), legacy (with the step for fields of mapped tables, such as `kitchens.sheetName`, FPU), relation (a reference in a kept table, resolved to the Gus record where its target was mapped) or omitted (with the reason).
- **16 settings keys and patterns** (`scale.*`, `portions.*`, `sectionList.*` and the rest); anything else is kept as legacy, never dropped.
- **Silent drops found by the register and now kept**: `kitchens.sheetName`, `kitchens.usualSectionId`, `listValues.mergedIntoId`, and any field of a mapped table the mapping doesn't place (`map.ts → keepUnplaced`, grouped as one legacy record per row and release).
- Every one of the 16 fixtures passes: no unlisted table, field or key; `summary.fields` has no `unexpected` entry.

## 3. Mapping and semantic evidence

**Representative rows in, records out**: `w4/mep-v14-*-examples.json` (three fixtures) show, for each category, the Mep row and what Gus made of it: a kitchen (mapped, its unplaced fields kept as legacy for FPU), a component → preparation, a version → revision (quantities as derived text, uncertain), a dish line, a menu, kept notes (F3, F8), techniques (FPU), sheets (FPU), weekly goals (after FPU), an orphan assignment (permanent, with its import-map entry) and the settings `place`, `workplace.review`, `backup`, `tidy.kept`, `hints.seen`. Each comes with the generated report (`w4/*-report.md`), including the new per-field table.

**Accounting** (v14 fixture): every row is in exactly one category; temporary legacy is grouped by planned step in the report ("Kept for later, until FPU: kitchens (1), methodTemplates (11), sections (6) …").

**Semantic checks**

| Check | Result |
| --- | --- |
| Existing (S1): formulation in force, allergens, costs, working quantities agree with Mep's own code on the v14 fixture | Pass, unchanged |
| Menus (new, `menus.test.ts`): per section, the component each assignment names is the one on the Gus dish line it points at, and the line belongs to the menu dish's dish (Mep's `menuComponentsForSection`); menu restriction, kitchen ("No kitchen" → none), status, days, services, copies, prices and GP targets kept | Pass |
| Menus end to end: imported through the core, integrity sound, and identical after a Gus backup and restore | Pass |
| Photo links (`photoLinks.test.ts`): every plating photo resolves and is at least as restricted as its dish; every label photo is workplace; a broken or loosened link is reported by integrity | Pass |
| Deterministic ids: the same backup gives the same records and ids in any notebook | Pass (`fixtures.test.ts`, `importMepBackup.test.ts`) |
| Native reader against the reference reader on all 16 fixtures: logical identity, rows, media, records, legacy, import map and summary identical | Pass |

**The menu-rich fixture** is built by `menus.test.ts` from Mep's own v14 fixture, adding synthetic menus. It is **not made by Mep**, and says so. It adds three menus (workplace, the chef's own with "No kitchen" and a service, unknown) and five kinds of orphan: an assignment Mep's v10 upgrade couldn't match, a menu dish whose dish is missing, one whose menu is missing, an assignment whose line belongs to another dish, and one whose menu dish is missing. Each is kept as legacy (reason `orphan`), linked to whatever exists, in the import map, and never guessed.

## 4. Uncertain, unsupported and deferred material

- **Uncertain** (mapped, with limits in the report's historical section): Mep's stored photos are shrunk copies, not originals; yield was per recipe, not per version (only the adopted revision carries it); quantities are derived text (`textOrigin: 'derived'`).
- **Deferred (temporary legacy)**: kept whole, with the step planned to map them (`plannedFor`: F3, F4, F8, FPU, after FPU, undecided), the complete Mep row, its Mep id and Gus import id (import map), **references resolved to Gus ids where the target was mapped** and kept as Mep ids where not (`links`, each saying `record`, `legacy`, `no kitchen` or `not in the backup`), restriction and media. From Mep groups them by table, reason and step, and each record says "Kept until Gus has this feature (planned: FPU)" or "Kept until it's decided where it belongs" and lists its links (`7a7debe`). Included in every backup.
- **Permanent legacy**: orphans, `tidy.kept`, unexpected tables, fields and keys: "Kept for good: Gus has no plan to use it".
- **Omitted**: Mep's interface, device and seeding settings (`hints.seen`, `library.recent`, `storage.*`, `firstRun.completedAt`, two seeding markers), listed in the report.
- **Unsupported input** is refused before the notebook can change (§7).
- **Not done**: the quiet note on the *related record* (GUS_MIGRATION §7) waits for the library pages of W5. The S-15 run (mapping legacy into a feature later without re-import) belongs to F2's verification.

## 5. Restriction and provenance

Restriction is checked as each record is made, for every output including menus, menu dishes, assignments and legacy; any loosening blocks the import. Over all 16 fixtures and the structured fixture: **no loosening**. One tightening on the v14 fixture (a formulation's source: Mep personal → Gus unknown), reported. Every output has an import-map entry (Mep table and id → Gus kind and id), legacy rows included (W4).

## 6. Bounded processing (W2.8; F2-6)

### 6.1 Measurements

Whole app: `gus.exe` and every WebView2 process under it, private bytes, sampled about every 0.3 s; the page's JavaScript heap sampled over CDP. Test build `e4af09f` (the import code of `8ea7209`; later commits changed only the room check and documents). **Limit: 1.5 × 284 MB = 426 MB** (the F1 correction's backup peak).

| Journey | Input | Time | Whole-app peak (rise) | Core peak | Page heap peak | F2-6 |
| --- | --- | --- | --- | --- | --- | --- |
| Import the 1 GB media fixture | 100 × 10 MB photos, 1,049 MB | 8.5 s | **330 MB** (+48) | 10 MB | 16 MB | Met |
| Add 1 GB of files from disk | 100 × 10 MB | 8.4 s | **326 MB** (+32) | 7 MB | 19 MB | Met (F1: 4.3 GB, page lost) |
| Import the structured-data fixture, Playwright attached | 55 MB of data.json (5,000 preparations, 15,000 revisions, 60,000 lines, 2,000 dishes, 200 menus, about 50,000 legacy rows) | 685 s | 2,134 MB (+1,852); repeat 2,155 MB | 47 MB | 151 MB | Not met |
| The same, **without Playwright** (controlled run, below) | same | 516 s | **604 MB** (+383) | 49 MB | n/a | **Not met** |

Gus's pipeline itself is bounded: the page's heap stays under 151 MB and the core under 50 MB on the largest fixture, and no export, JSON text, parsed export or media is held whole in the page. The Node-side measurement (`w4/scale-structured-after-w4.json`) agrees: page heap peak 96 MB, core 41 MB, 308 s, nothing blocking or loosened, menus mapped.

### 6.2 What the excess is

- **Where**: per-process sampling (`w2/bytype-structured.log`) shows the growth in WebView2's **renderer**, rising steadily throughout the import (to about 1.3–2 GB) and released when the switch reloads the page. It is outside the V8 heap (66 MB) and outside ArrayBuffers (0 MB), probed directly over CDP.
- **Most of it was the measurement**: Playwright drives the app over CDP and enables network instrumentation, which keeps every request body sent from the page. A **controlled run with no Playwright** (`w2/method/bare-import.mjs`: same build, hidden, off-screen, own temporary folder, driven by `Runtime.evaluate` only) peaked at **604 MB**.
- **What remains is real**: without instrumentation, the browser process (33 → 154 MB), the network service (21 → 97 MB) and the renderer (37 → 184 MB) still grow with the traffic, and about 455 MB is still held a minute after. This is F1's finding (WebView2 lets request bodies go only over minutes) for the **mapped records** the page sends to staging (about 550 MB of staging database for this fixture). W2 moved files and the export off that path; the records are still on it. It grows with the library, so a library larger than the fixture would need more.
- **Consequence for earlier measurements**: F1's figures were taken with Playwright attached too. For backup, check and restore little crosses the page, so the effect there is small, but whole-app figures with heavy page traffic overstate WebView2. Future journeys should report both, or measure such steps without CDP network instrumentation.

### 6.3 Decision needed

| Option | What | Effect | Cost |
| --- | --- | --- | --- |
| **A (recommended)** | The core builds the **legacy rows and import-map entries** itself from the scratch database; the page sends only culinary records. Legacy rows are mostly Mep rows already in the core; the import map is ids. The culinary mapping stays in TypeScript (settled) | Removes most of the traffic (on this fixture about 50,000 legacy rows and 180,000 import-map entries of about 280,000 staged rows) | About 0.1–0.15 units; the reference mapping stays for tests and equivalence |
| B | Try another transport for large writes (WebView2's post-message channel or raw binary bodies) and measure whether it is retained the same way | Unknown until measured; might fix all page-to-core volume | An experiment of about 0.05 units first |
| C | Accept a qualified F2-6 for the one-off migration (record the figure, as F1's qualifications) | No work | A one-off operation above the limit; grows with library size |

A and B combine: B's experiment first, then A if B doesn't remove the retention. **Nothing has been changed pending your choice.**

## 7. Interruption, recovery and safe refusal

| Case | Evidence | Result |
| --- | --- | --- |
| Killed while the core reads (rows written, media copied) | `kill.rs → a_mep_read_killed_part_way…` | Notebook exactly as it was; scratch media kept until the scratch database is dropped, then released |
| Interrupted after staging | `importMepBackup.test.ts` | Staging and scratch dropped; notebook never touched |
| Just before the switch | same | Recovered as failed; notebook unchanged |
| After the switch | same | Recovery verifies and completes; repeating changes nothing |
| Switched in but failing its check | same | The recovery copy is put back (found even if unrecorded); the failed notebook kept as a recovery copy in turn; **now with a new epoch and device** (§10) |
| The switch reloads the importing window | Found by the memory journey; `importMepBackup.test.ts → after the switch reloads the window…` | **Defect fixed** (`e4af09f`): the import finished correctly (start-up recovery verified it) but the window never said so. It now notes that it started an import and shows the outcome after the reload |
| Malformed, newer, damaged or wrong input | `nativeRefusals.test.ts`: 16 cases (not a zip, no data.json, another format, top level not an object, format 2, schema 15, 0, text or missing, truncated, tables not an object, a table not a list, a row without its id, a setting without its key, a photo missing, damaged compression) | Refused before the notebook can change, identically to the reference reader. One documented difference: damaged compression is `not-a-mep-backup` in the reference and `damaged` natively |
| Not enough disk space | `kill.rs → a_mep_import_without_room_is_refused…` | **Defect fixed** (`87bbfee`, `7d49cec`): W2's rewrite had dropped the room check. The core now refuses before writing anything, saying how much is needed. The estimate (14 × data.json + media + 64 MB) comes from the structured fixture's measured databases (scratch 100 MB, staging about 550 MB for 55 MB of data.json) |
| Oversized | Bounded by design: the core streams, and the room check refuses what the disk can't hold. No separate size limit | |

## 8. Recovery copies (W3)

- Settings → Recovery copies lists each copy (`gus.before-<reason>-<time>.sqlite`: restore, import, put-back, upgrade) with reason, date, database size and **media that only it uses** (what removal would actually free), or "can't be worked out" when a database can't be read.
- Kept indefinitely; never suggested for removal; removed only by name, after confirmation (three taps). Media go at the next cleanup, not at removal.
- `store/tests/recovery.rs`: reclaimable counts correct; copies kept through cleanup and restart; only named copies removable; an unreadable database gives "media unknown" and **a cleanup that removes nothing**. `recoveryCopies.test.ts`: four tests, including an import's copy end to end.

## 9. Preconditions and interleaved writers (W1)

`interleaved.test.ts`: 17 tests. Each lets "another window" write between an operation's reads and its commit, and checks the decision was made again from fresh reads, never replayed: adopting a draft (changed, no snapshot, adopted first), restoring a revision, creating and deriving formulations, choosing and clearing a choice, tightening restriction, updating a deleted preparation, creating a duplicate ingredient, saving, beginning, switching, undoing and rebasing drafts, and index updates. One behaviour change was needed and made: clearing a choice now decides in one transaction (`614cd0b`). All earlier behaviour tests pass unchanged.

## 10. F9 feasibility (W0.4)

`docs/gus/feasibility/F9_AUTHORITY_TRANSFER.md`. **The foundations support the authority-transfer model** without changing the record format: installation identity, dots, version vectors, epochs, tombstones and the recorded switch.

- **Deletion and causal history**: tombstones travel and are never purged; archive is a field change; the only hard removals are derived indexes and test-only synthetic media. Whole-notebook replacements (restore, replacing import, put-back) can't be sent as changes; the epoch marks them so that F9 sends a full state.
- **Defect found and fixed**: putting a recovery copy back restored the copy's device counter, so later changes could reuse dots already used in the set-aside notebook. A new epoch and device identity are now started after a put-back (`3c68687`).
- **Constraints for F2 and later** (C1–C7): vectors are per record (aggregates are their join); no tombstone purge; deletion stays a tombstone; every whole replacement starts an epoch; derived state, **the W6 search index included**, is rebuilt, never transferred; device preferences stay out of record tables; cleanup counts packages in transit.
- **Revised F9 estimate**: about **1.75–2.5 units + 0.5 verification** (was 1.5–2 + 0.5).

## 11. Notebook release reconciliation (W0.5)

`docs/gus/reports/F2-NOTEBOOK-RECONCILIATION.md`, at `7a7debe`, with file references for Foundation, Migration, Library, Capture (F3) and Cross-device (F9). F3's estimate is unchanged; F9's is revised as above; **the Notebook release is about 12.25–15.5 units in all** (was 12–15).

## 12. Regression

| Suite | Result |
| --- | --- |
| Typecheck (app, tests, node) | Clean |
| Vitest | **1,048 passed**, 2 skipped (the opt-in scale test and the unauthorised real-backup rehearsal) |
| Rust (`gus-store`, test hooks) | **34 passed**, 2 ignored (opt-in measurements) |
| Journeys (Playwright, test build `8ea7209` with the journeys of `34f3e18`, one worker, no retries; axe at 320, 390 and 1400 px) | **146 passed**, 105 skipped by design (width-specific and opt-in measurements), 6 refused (below), **1 worker terminated** (below). Log: `regression/e2e-full-8ea7209-34f3e18.log` |
| Install and isolation journeys | Refused by design while the kept session folder (`io.github.stockol.notebook.test`) exists: they never use retained data (W0, F2-19) |

**Worker termination (W0.3: investigated, not rerun into a pass).** `navigation-focus.spec.ts › a screen left while its data was still coming can't move focus on the next screen`, phone-320: Playwright's worker (Node) exited with `0xC0000409` (a fail-fast abort) before the test began (0 ms). The runner classified it as *worker terminated*. Findings: the app's log for that run is empty (no panic); Windows recorded no error report and kept no dump, because local dumps aren't configured for `node.exe`; the same file run alone three times passed every time (12 passed, 3 skipped by design; `regression/worker-investigation`). It is the recurrence of F1's worker terminations, in Node, not the app. **Next step if it recurs**: enabling Windows local dumps for `node.exe` (a per-user registry setting), which I haven't changed without your agreement.

**Changed assertions** (F2-20): `finalAmendments.test.ts` now expects schema 6, tests upgrades from both 4 and 5, and builds the "future" schema as current + 1 (schema 6 adds menus); `fixtures.test.ts` allows field-level legacy from mapped tables; `importMepBackup.test.ts`'s recovery test also checks the new epoch and device after a put-back. **Journeys**: seven still uploaded Mep fixtures through the file input W2 removed, so they failed (found in this regression run, fixed in `34f3e18` with one helper answering the native dialog through the test hook); `library.spec.ts`'s replace journey now answers both questions (already imported, then replace), and its From Mep wording names the planned step.

## 13. Qualifications

- **F2-6 not met for the structured import** (§6), pending your decision. The 1 GB media import and adding 1 GB of files meet it.
- **Measurement method**: whole-app figures taken with Playwright attached overstate WebView2 where much crosses the page (§6.2). This also qualifies how F1's figures should be read for page-heavy steps; it doesn't change them for backup, check and restore.
- **Import time in the app**: 516 s without instrumentation for the structured fixture (308 s in Node). Not a criterion; noted for F3 and the rehearsal.
- **One journey worker terminated** (§12); investigated, not reproduced, the app not at fault.
- **The decide callback holds the notebook lock** while waiting for the chef's answer (other windows wait).
- **Backup restore's reader still returns `data` whole to the page** (outside W2's scope; carried).
- **The quiet note on the related record** for legacy waits for W5's library pages.
- **Synthetic only**: no real Mep backup was read. The real-backup rehearsal remains unauthorised (F2-Q7).
- Measurement runs left their temporary data folders under `%TEMP%` (`gus-e2e-*`, `gus-bare-*`); none touches a kept or production folder.

## 14. Scope and estimate

- No scope change. Added within W2 and W4 for demonstrated defects: the put-back identity fix, the import outcome after reload, the core room check, and From Mep naming steps and links.
- F2 so far is within its amended range. **Option A or B in §6.3 would add about 0.1–0.2 units.**
- F9 revised (§10); Notebook release about 12.25–15.5 units.

## 15. Commits (since `1c42648`)

`8aceb88` W0 records and journeys · `614cd0b` W1 · `33e2f15` W2 native reading and recorded switch · `f717b1c` native refusals · `50fab89` file intake and scale tooling · `b981f60` W3 · `7cdda38` W4 register and menus · `3c68687` put-back identity · `2b454ab` encoding repair · `4815afd`, `5b8a84f` memory journeys · `7a7debe` From Mep steps and links · `524cff5` F9 note and reconciliation · `e4af09f` import outcome after reload · `87bbfee`, `7d49cec` room check · `8ea7209` changelog · `34f3e18` journeys through the native dialog · this report.
