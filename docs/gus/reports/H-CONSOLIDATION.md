# H: Gus consolidation

*14 December 2026; branch `gus`, not pushed.* W7a is accepted and Mep compatibility is retired (D167, D168). This report covers the consolidation and the local transition preparation, then work stops for review. Nothing was pushed, renamed or deployed; no notebook was reset, overwritten or destroyed; W5, W6, W7b and W8 haven't begun. Synthetic data only.

## 1. Decisions recorded

- **D167, W7a accepted with recorded qualifications.** The original regression results are kept as they were: the normal end-to-end suite on 916837d ran once with 153 passed, 115 skipped, 6 refused (install and isolation, by design) and **2 failed** (the composition sweep, on a fault in its own order check, fixed in the test and passed alone; the design journey with native scroll bars, when the Playwright worker crashed, 0xC0000409, not rerun). It isn't described as entirely successful. Obligations carried forward: W7b internal overflow at enlarged text (320 px at 200 %) and verification extended to it; W8 assistive technology and input around composition changes, the settling mechanism included; physical-device and real system text-scaling checks; the Playwright worker investigation; the install and isolation obligations.
- **D168, Gus primary; Mep compatibility retired.** Mep is Gus's predecessor. Not adoption, release or new features. The Mep parts of D117, D120, D143, D150, D152, D165 (obligation 2) and D166 are marked superseded in place, with their text kept.

## 2. Preservation references

All local; none pushed. `git fsck` was clean before the work.

| Reference | Commit | What it preserves |
| --- | --- | --- |
| `mep-final` (tag, new) | a99a7c5 | Mep's final commit: the predecessor, schema v14 (the same commit as `mep-baseline-2026-12`; Mep's last app-code change is 5acab7b) |
| `mep` (branch, new) | a99a7c5 | The same, as a branch for the transition |
| `gus-w7a-accepted` (tag, new) | 084078b | The accepted W7a checkpoint |
| `gus-mep-migration-final` (tag, new) | 084078b | The last revision with the complete Mep migration: native bounded import, field register, accounting, sealed switch, legacy area, fixtures v1–v14 |
| `mep-baseline-2026-12`, `gus-s1-accepted`, `gus-s2-accepted`, `gus-web-final` | unchanged | Verified at their recorded commits |

Reports, review folders and evidence are kept as they were; no historical report was edited. The evidence for this work is in `F:\gus-06b\evidence\f2-checkpoint\h-consolidation\`.

## 3. Removed functionality (4114e9d, then 8148af1 and 9377529)

Removed rather than hidden; 107 files changed, about 10,600 lines removed.

| Area | Removed |
| --- | --- |
| Interface | The From Mep screen and route, the Settings section for importing a Mep backup, the "Mep had more…" notice, the Library's empty-state pointer to the import, "everything Mep's section admin does" on Kitchen |
| Reading Mep | The archive reader and the core's native reader (`mep.rs`), the frozen Mep reader and its v1–v14 handling, the field-level register and the accounting |
| Writing Mep | The legacy writer (`mep_legacy.rs`), the projection, the import-map writer, `src/data/legacy.ts` |
| Import lifecycle | The sealed import switch (`seal.rs`: seal, adopt sealed, the `verifying.json` gate, settle), streamed commits, import-run recovery (`recoverImportRuns`), the native space check (`diskFree`) and the store's `libc` dependency |
| Fixtures and tests | Mep fixtures v1–v14, showcase, composition and states; their generators; the real-backup rehearsal; the Mep scale test |
| Dependencies | `dexie` and `fake-indexeddb` (used only by the frozen Mep reader and its tests) |
| Words | `package.json`'s description |

**Side effect on old test installations**: a leftover `verifying.json` or an unfinished import run is now ignored. An unfinished run's media stays protected from cleanup, which is the conservative direction.

## 4. Fixtures, tests and coverage

**Native fixtures** (`tests/fixtures/notebooks/`, 654af0b): synthetic Gus backups, written by `build.ts` through Gus's own data layer (preparations and formulations created as the dialog creates them, lines and steps read by the editor's readers, drafts adopted, the chef's metadata set through the same functions as About this formulation; kitchens, products, dishes and menus as ordinary records, dish lines checked by the dish-line rules). Each has a manifest. Every Vitest run restores each one into staging, runs the deep integrity check, matches the manifest's counts and checks that nothing in it came from an import.

| Fixture | Holds | Used by |
| --- | --- | --- |
| `library.zip` | 13 preparations, 16 formulations, 46 ingredients, a product with a label photo, 3 dishes (one with a plating photo), a menu; several revisions, personal practice, an experimental formulation, nested preparations, allergens recorded, none and not recorded | library, design, design-shots, continuity, development journeys |
| `composition.zip` | The library plus three long culinary names with substantial methods and 24 more preparations, so the list scrolls | composition sweep, resize continuity |
| `states.zip` | Every in-force state: nothing adopted, a draft over an adopted revision, two candidates, experimental, an explicit choice, personal practice | library-states journey, and a Vitest check of each state |
| `scale.test.ts` (opt-in, `GUS_SCALE`) | A large structured notebook (run with 1,000 preparations; 5,000 didn't finish building, §10), built, backed up, restored with the deep check; time and core memory reported; `GUS_SCALE_OUT` keeps the backup for the memory journey | Replaces the Mep structured-data fixture |

Coverage the directive asked to keep, and where it is now:

| Coverage | Where |
| --- | --- |
| Large structured notebooks | `scale.test.ts` (1,000 preparations so far, §10); `e2e/memory.spec.ts` `restore-file` |
| Large media | `e2e/memory.spec.ts` (`backup`: 1 GB of media backed up, checked and restored; `add-files`); `store/tests/measure.rs` |
| Composition and resize continuity | composition sweep and resize journeys on `composition.zip` |
| Formulation editing | development journeys on `library.zip`; `src/app/formulations` tests |
| Restrictions and provenance | domain and data tests; restriction on fixture records and media |
| Backup, restore and recovery | `src/data/backup`, `src/app/backup`, `src/app/recovery`, backup journeys; the core's restore and put-back kill tests |
| Multi-window integrity | interleaved-writer tests, window journeys, the core's switch tests |
| Interruption and failure | `store/tests/kill.rs` (commit, file write, restore switch, put-back, upgrade, jobs) |

**Retired tests** (covering only Mep compatibility): the Mep import's journeys and data tests (`importMepBackup`, menus, photo links, legacy, fixtures v1–v14, in-force import, native refusals, projection, register, semantic, UUIDv5), the real-backup rehearsal, the Mep scale test, the Rust tests of the native reader, legacy writer, sealed switch and keep-whole import. In the journeys: the import report, re-import and replace prompts, `/settings/from-mep`, "recorded in Mep as…", Mep's suggestion and Mep-only states (a recipe with versions but none current). Rewritten natively: the states journey, the restriction check in Library reading, the unresolved notice in the design journey, and the memory journey's import (now restoring a large backup).

## 5. Schema decision, for approval

**Nothing was changed: the schema stays at v6.** These Mep-shaped parts are held by the schema or by existing records, so removing them is an incompatible change:

| Part | Where | Used today |
| --- | --- | --- |
| `legacyRecords`, `importMap` tables | `data/schema.ts` | No reader or writer remains; empty in native notebooks |
| `Formulation.legacy` (Mep's source category) | domain types, `PreparationPage` ("recorded in Mep as…", From Mep row) | Only on formulations imported from Mep |
| The Mep rule for in force (`mepCompatible`) | `domain/formulations/inForce.ts` | Lets an imported formulation with unrecorded development resolve automatically |
| `FormulationChoiceSuggestion` (origin `mep-import`) and its notice | schema, `PreparationPage` | Only from the import |
| Change kind `import` ("from Mep"), yield provenance `mep-variation-level` | revisions | History of imported revisions |
| Row fix v3 (Mep's "Mine" → personal practice) | `data/rowFixes.ts` | Released upgrade path for older notebooks and backups |

**Options**

- **A. Keep v6 with these parts dormant** (no change). Every notebook and backup opens as now. The cost is Mep vocabulary and a rule that native data never triggers. *Recommended until B is authorised.*
- **B. A v7 migration** (about 0.15–0.25 units): drop `legacyRecords` and `importMap`; turn every in-force result that depends on the Mep rule into an explicit kitchen choice, so nothing changes silently, then remove the rule; drop Mep suggestions; keep historical values (`import`, `mep-variation-level`, sources) readable with neutral wording, because revisions are history and aren't rewritten; remove `Formulation.legacy` after keeping its text as a source note. Older backups still restore (row fixes upgrade them). **Consequences**: notebooks holding imported Mep data change on their next open, with a recovery copy made first (the `upgrade` copy); Mep legacy records in them are discarded except in that copy. Affected installations: the test installation's data (`%LOCALAPPDATA%\io.github.stockol.notebook.test`, which holds the F1-16 session's data and imported fixtures) and any development notebook (`…notebook.dev`). The production folder wasn't looked at or touched.
- **C. A baseline reset** (schema v1 again, upgrade paths removed): older backups and existing test and development notebooks could no longer be opened or restored. Not recommended: it gains little over B and breaks D118's portability.

Identity, data-directory conventions and signing are unchanged by any option.

## 6. Retained infrastructure

Backup, verification and restore; recovery copies (still recognising copies made by earlier imports, reason `import`) and conservative media cleanup; **put-back with recovery identity renewal** (now without a caller in the app: it's kept for putting a recovery copy back, covered by the core's kill tests and a data test); atomic preconditions; the recorded switch; multi-window locking; durable storage and file operations; native file intake (`addFile`, streamed by the core; its helper moved from `mep.rs` into `lib.rs`); original media; provenance, uncertainty and restriction; the F9 constraints; the deployment-data guard (Mep backups still exist on disk) and the isolation guards (Mep's database name and Pages address); `runs` as generic lifecycle and cleanup-safety state.

## 7. Roadmap and estimates

`F2_PLAN.md` §11 reclassifies every criterion (retired, applicable, replacement, historical): F2-1, F2-2, F2-4 and F2-7 retired; F2-3, F2-5, F2-6 and F2-12 verified natively instead; the rest applicable. The real-backup rehearsal is **cancelled**. F2-6's Mep result stays as recorded and isn't used as evidence for anything else. Representative native backup and restore verification stays required before adoption. The roadmap, migration contract, architecture and F9 note carry a D168 note; their text is otherwise unchanged.

**Estimate**: about 2.0–3.0 units remain in F2 (W6 0.35–0.5, was 0.4–0.55). The Notebook release falls by about 0.1–0.2 units, inside the ±50 % range, so it stays about 12–15 units. **F9**: the model and estimate (1.75–2.5 + 0.5) are unchanged; whole-notebook replacements are now restore and put-back only.

## 8. README, documentation index and screenshots

- **README** rewritten in the first person, in the style of Louis's other READMEs: name and subtitle, introduction (with the principle quoted), status (built, in progress, planned, not yet), contents, philosophy, overview, design, technical approach, documentation, repository structure, developing and testing, data and privacy, roadmap, origins (Mep as predecessor, with no migration implied), credits and licence. Commands, paths and links checked (§10).
- **Documentation index** (`docs/README.md`): current guidance, approved-not-built direction, and historical material (Mep, the Mep migration, how Gus was decided). `docs/gus/README.md` points to it; its removed-fixtures row is struck through.
- **Screenshots** (`docs/images/`): from the accepted W7a build (916837d) restoring the native library fixture; synthetic only.
- **Repository description** (suggested, not applied): *"A local-first culinary notebook and working environment for cooks and chefs, connecting culinary knowledge, practical experience and professional development."* Topics: `culinary`, `chef`, `recipes`, `notebook`, `local-first`, `tauri`, `rust`, `sqlite`, `typescript`, `preact`.
- **Licence**: verified that none exists (no licence file on `gus` or `main`; Mep's README said "licence to be chosen before the first public release"). None added. The public repository therefore reserves all rights. Trademark and domain clearance are outstanding.

## 9. Transition procedure

`docs/gus/REPOSITORY_TRANSITION.md`. The key finding: **`main` is an ancestor of `gus`**, so `main` can become Gus by a fast-forward push, without merging the lines or forcing. Gus's tree has no Pages workflow, so moving `main` doesn't redeploy or disturb Mep. **Renaming the repository would move Mep's Pages address**, so the rename needs a decision on Mep's deployment (options A–D there; retiring it with the rename is recommended given D168). Installed apps' identity and data don't depend on the repository's name. Local preparation done: branch `mep`, tags, and Gus's checks set to run on `main` (b323b1e).

## 10. Results

Final build **3e76496** (recorded: `Gus-Test_0.1.5_x64-setup-3e76496.exe`, SHA-256 `ced09a91…35aa16`); later commits change only documents and a usage comment in `scale.test.ts`. Logs in `F:\gus-06b\evidence\f2-checkpoint\h-consolidation\`.

| Check | Result |
| --- | --- |
| Typecheck (app, tests, config) | Clean |
| Vitest | **936 passed, 4 skipped** (the three fixture writers and the opt-in scale test), 64 files. Before H: 1,094 passed, 2 skipped; the difference is the retired Mep tests (§4) less the 4 new fixture checks |
| Rust (`gus-store`, test hooks) | **31 passed, 2 ignored** (the measurements). Before H: 40 and 2; 9 Mep, sealed and keep-whole tests retired. One pre-existing warning in `tests/recovery.rs` |
| Native fixtures | Each restores, passes the deep integrity check and matches its manifest; each in-force state resolves as intended |
| Focused journeys, before the final build (9377529) | 53 passed, 3 failed, 22 skipped. The 3 failures were one assertion of mine on all three projects (the restriction text sits under the folded About this formulation on the phone); corrected, and Library reading then passed 12 of 12. Kept as `e2e-focused-1.log` and `e2e-library-2.log` |
| **Normal end-to-end suite, run once on 3e76496** | **150 passed, 0 failed, 123 skipped**, 10.7 min, one worker. The skipped include the install and isolation journeys, which **refused by design** (retained manual-session data present) on each project, and the opt-in measurement and screenshot journeys. No worker termination occurred in this run; that isn't evidence the environmental fault is gone |
| Composition sweep (in that run) | 348 measurements, **0 problems**, the same count as at W7a; resize continuity passed on the native composition fixture |
| Screenshots | Taken with the accepted W7a build 916837d (restoring `library.zip`), 36 images; four used in the README. The test build's "Testing build: data here is disposable" banner shows in them |
| Leftover references | No code refers to a removed module. 162 lines in code still say "Mep": lineage comments ("Mep's rules"), the schema-held parts in §5 and their tests, the guards, and recovery copies named by earlier imports |
| Documents | Every relative link in `README.md` and `docs/README.md` resolves; the README's commands exist in `package.json` |
| Large structured notebook | **1,000 preparations: passed.** Backup 4.7 s (1 MB), restore 9.2 s, deep integrity check 3.0 s, nothing lost; the core's peak private memory 451 MB over the whole run, the test process's heap 38 MB (`scale-1000.json`). **Building** it through the data layer took 687 s, against about 8 s for 60: it grows faster than linearly (roughly n^1.6). A 5,000-preparation run was **stopped after about 45 minutes, still building**, with the core almost idle, so the time is on the page side (the builder, or data-layer writes that read more as the notebook grows). Not investigated; it matters for F2-12 and W5 and is recorded below |

## 11. Obligations and limitations

- Carried by D167: W7b internal overflow at enlarged text and its verification; W8 assistive technology and input around composition changes; physical-device and real text-scaling checks; the Playwright worker investigation; install and isolation.
- D165's other obligations stand: build records, recovery-copy retention (met in W3), D158, D162 and D163 gates; obligation 2 is superseded for Mep and kept for native intake.
- **Before adoption**: native backup and restore verification on the adopted build (large structured notebook, large media, recovery and interruption).
- The schema decision (§5) is open; until it's made, Mep vocabulary remains in the parts it lists.
- Put-back has no caller in the app now; it's kept as directed and stays tested.
- **Open finding**: creating and adopting preparations through the data layer slows as the notebook grows (§10). Restore and backup at 1,000 preparations are fast; the 5,000 structured notebook couldn't be built in reasonable time, so the replacement for the Mep structured-data fixture is so far verified at 1,000 only. To profile before W5 and W6 (F2-12's latency is measured at that size).
- `GUS_WRITE_FIXTURES` regenerates the fixture zips with new ids; their content is deterministic, their bytes aren't.
- The transition, the description and topics, the licence and the name's clearance are for Louis's decision; nothing remote was changed.
