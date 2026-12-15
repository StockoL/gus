# F2 plan: Library and migration

**Status, 14 Dec 2026**: W0, W1, W2 (native intake), W3, W4 and W7a are **done**; W5 is **accepted** (`reports/F2-W5.md`, with the review clarifications in its §9); W6 is **accepted** (`reports/F2-W6.md`, refinements in its §8; D172); W7b is **accepted and closed** (`reports/F2-W7B.md`, completion items in its §8); W8's automated part is **accepted** (`reports/F2-W8.md`, with the focus recovery behaviour); its foreground session (F2-Q8, DEVICE_CHECKS §15) is **approved in scope and method, prepared, and waits until Louis says he is ready**; the Mep work is **retired** (D168, D169); the final verification is **outstanding**. **§0 is the current guidance and overrides anything later in this plan.** Sections 1 to 10 are the plan as approved on 12 Dec 2026 (D165, D166); the parts that only served Mep are marked *Historical* where they appear and must not be followed. No remote push, production launch, real-data rehearsal or permanent adoption is authorised.

Part of `docs/gus/`. Roadmap step F2 (`GUS_ROADMAP.md` §5a): *Library and migration with the legacy area; menus; search*, for the **Notebook release** (D150). It follows F1 (accepted, D165) and precedes F3 (capture) and F9 (checked transfer).

## Contents

0. Where F2 stands (current guidance)
1. Purpose and boundaries
2. Where F2 starts (surveyed)
3. Work, in order
4. Acceptance criteria
5. Dependencies
6. Decisions
7. Estimate
8. Risks
9. Notebook release reconciliation (F3, F9)
10. What F2 leaves for later
11. Amendment after D168 (historical record of the reclassification)

## 0. Where F2 stands (current guidance)

Read this section first. Where it differs from §1 to §11, it wins. **H (consolidation) is accepted with recorded qualifications (D171).** Requirements written for Mep or for importing Mep are history, not instructions (§0.2).

**Remaining sequence**: W5 → W6 → W7b → W8 → F2 verification → **F2-S (working quantities)** → F3 → F9 → Notebook release verification and adoption. F8 (culinary enquiry and reference) follows as the first update. **W5, W6, W7b, W8 and the final verification are accepted (D173); F2-S is accepted and F2 closed (D175); F3 is authorised.**

### 0.1 Work

| Work | State | Notes |
| --- | --- | --- |
| W0 Obligations, F9 note, reconciliation | **Done** | `feasibility/F9_AUTHORITY_TRANSFER.md`; `reports/F2-NOTEBOOK-RECONCILIATION.md` |
| W1 Preconditions | **Done** | Retained infrastructure |
| W2 Native bounded import and intake | **Done; Mep part retired** | Native file intake (`addFile`, the core streams the file) is kept. The Mep reader, import, space check and staging pipeline are removed |
| W3 Recovery-copy retention | **Done** | Retained |
| W4 Migration completeness | **Done; retired** | Closed (`reports/F2-W4-CLOSURE.md`); its register and accounting are historical results |
| W7a Fluid foundations | **Done** (D167) | |
| Schema v7 | **Done** (D169) | Mep tables and fields removed by a versioned upgrade; `reports/H-DISPOSITION.md` |
| Notebook-size performance | **Corrected** (14 Dec) | §0.3 |
| Backup memory (Option A, D170) | **Corrected** (14 Dec); accepted (D171). Restore **bounded** (15 Dec) | §0.3; `reports/F2-FINAL.md` §3 |
| H consolidation | **Accepted** (D171) | `reports/H-CONSOLIDATION.md`, `H-DISPOSITION.md`, `H-CLOSURE.md` |
| v7 resolution exceptions | **Accepted as they are** (D171) | A previously undecided preparation may now resolve; a personal formulation may not resolve with no kitchen. No extra choice state, kitchen, suggestion interface or invented decision |
| Recovery copies: Put back… | **Done** (15 Dec) | Settings → Recovery copies → Put back… → confirmation (D171; `reports/H-CLOSURE.md` §6; `reports/F2-FINAL.md` §5) |
| W5 Library completeness, menus | **Accepted** (14 Dec) | §3 W5, read with §0.2; `reports/F2-W5.md` (§9: review clarifications) |
| W6 Search | **Accepted** (14 Dec; D172) | §3 W6, read with §0.2 and §0.3; `reports/F2-W6.md` (§8: refinements) |
| W7b Refinement and verification | **Accepted and closed** (14 Dec) | §3 W7b, with the W7b directive's composition principles; `reports/F2-W7B.md` |
| W8 Desktop input and accessibility | **Accepted** (15 Dec): automated part, and the foreground session on Louis's general assessment (no individual outcomes) | §3 W8; `reports/F2-W8.md`; `reports/F2-FINAL.md` §1 |
| Final verification and report | **Accepted with recorded qualifications** (15 Dec; D173) | `reports/F2-FINAL.md`: bounded restore, large-file intake, Put back…, intermittent failures |
| F2-S Working quantities | **Accepted** (15 Dec; D174, D175). **F2 closed** (D175) | Corrective slice before F3: any multiplier, to a yield, from what I have, dish portions, the intention kept; `reports/F2-S.md` |
| Real-backup rehearsal (F2-Q7) | **Cancelled** | Never authorised or run |

### 0.2 Retired: don't build or verify these

- Anything that reads, imports, maps, shows or searches Mep material: the import, the From Mep area, legacy records, the import map, Mep's suggestions and in-force rule, `Formulation.legacy`. None of them exist from schema v7.
- The migration register, accounting test and Mep schema fixtures (F2-1, F2-2, F2-4), the native space check before import (F2-7), the structured-data fixture's 50,000 legacy rows, and interrupted-import kill points.
- In W5: deletion conditions about import-map entries and legacy records. In W6: indexing legacy text, "legacy" as a match reason, freshness after import.

What replaces them, where something does, is in §11.2 (F2-3, F2-5, F2-6, F2-12): restriction, interruption and boundedness are verified on **restore**, file intake and ordinary writes. Records imported from Mep before v7 keep their provenance as a Source titled "An earlier notebook (Mep)"; they're ordinary records now.

### 0.3 Notebook size and the performance correction

The large structured notebook (`largeSpec(5000)`: 5,000 preparations of 8 lines and 5 steps over 300 ingredients, every tenth nesting an earlier one) stays the target for W5 and W6, and F2-12's latency is measured at that size. It has one revision per preparation and no dishes or menus yet: **W5 adds dishes, menus and revision histories to it** as their editing is built (the retired Mep fixture's 2,000 dishes and 200 menus are the order of magnitude), so that W6's latency is measured over every kind it searches.

- **Finding** (`reports/H-DISPOSITION.md` §4): reading a preparation and adopting a revision loaded every culinary table whole, so each cost grew with the notebook (6.3 s and 7.3 s at 5,000; about 43 and 50 MB through the bridge), and building a notebook by adopting every preparation was quadratic.
- **Correction**: reading a preparation, adopting, the dish page and the formulation editor's preview read only what the recipe or dish reaches (`culinary.ts → loadCulinaryDataFor`), with the same preconditions, expressed as table watches and per-row checks. At 5,000, reading a preparation takes about 5 ms and adopting about 15 ms, the same at every size measured; `culinaryScope.test.ts` shows the scoped reading gives the same results as reading everything.
- **Fixture**: `tests/fixtures/notebooks/bulk.ts` generates the notebook in about a minute (the first preparation through the real operations, the rest cloned and deep-checked). `profile.test.ts` measures ordinary operations at sizes from 100 to 5,000 (`GUS_PROFILE`).
- **W5 settled** (`reports/F2-W5.md` §4): the ingredient page, the editor's name lists, comparison, the drafts list, the pickers and deletion checks read by key, as field projections or in the core; the Library list, the drafts list and the pickers still list everything (337, 267 and 108 ms at 5,000, as field projections), and matching a new ingredient by name reads every ingredient (18 ms at 300 ingredients).
- **Still proportional to the notebook** (as found before W5), each to be profiled at 5,000 when its screen is built or changed: the Library collection list (`libraryIndex`, about 1.2 s at 5,000; listing everything is inherent, but W5 can page or index it); the ingredient page (`ingredientView` reads formulations, preparations and dishes whole for names); history and comparison (`development.ts`); matching a new ingredient by name (`createIngredient` reads every ingredient). Rebuilding indexes, the integrity check and upgrades read everything by nature. W6's search index must not read whole tables per keystroke.
- **W6 settled** (`reports/F2-W6.md` §4): search reads no whole table; the index is in the storage core (FTS5) and a derived table kept in step by the commit. At 5,000: keystroke to rendered results in the app p95 124 ms (max 156); the storage and TypeScript part alone p95 77 ms while typing; writes about 1–2 ms more. A restore now also rebuilds the search index (one more pass over the records).
- **Backup** (D170, `reports/H-CLOSURE.md` §4): the core held the whole notebook several times over while backing up (2.3 GB at 5,000). It now streams `data.json` from rows as stored: about 4 MB at 1,000, 2,000 and 5,000 preparations, and quicker (1.2 s against 5.4 s at 5,000). **Restore is still proportional** (the core peaks at about 1.3 GB at 5,000, because the whole data is parsed and passed to the page to be planned and written). That is what F2-6's replacement measures, so it must be bounded **before adoption**; it isn't needed for W5 or W6. **Bounded on 15 Dec** (`reports/F2-FINAL.md` §3): the core streams the records into staging; core peak 133 MB and whole app 666 MB at 5,000.

### 0.4 Estimate

Provisional planning ranges (±50 %), units of `FPU_RECONCILIATION.md` §8.

| Work | Units | Change from §11.3 |
| --- | --- | --- |
| W5 Library completeness | 0.8–1.2 | None. Scoped reads for dish pages, where W5 needs them, fit inside it |
| W6 Search | 0.35–0.5 | None. The latency target was at risk on the old whole-table paths; the correction and the profile remove most of that risk, and the profile is the measurement method |
| W7b | 0.2–0.3 | None |
| W8 | 0.15–0.25 | None |
| Verification | 0.5–0.75 | None |
| **F2 remaining** | **about 2.0–3.0** | None |

The performance correction and schema v7 were done inside the H disposition. **The Notebook release stays about 12–15 units in all**, the elapsed estimate unchanged. Louis: about 3.5–5.5 hours (confirmation, checkpoint and completion reviews, the foreground session).

### 0.5 Obligations carried (D171)

Not done, and not to be treated as done. Each has its place in the sequence.

| Obligation | Where |
| --- | --- |
| Collection scalability (Library list, ingredient page, history, matching by name), profiled at 5,000 | W5 |
| Search scalability and freshness; the index never reads whole tables per keystroke | W6 |
| The representative structured notebook: W5 adds dishes, menus and revision histories to `largeSpec(5000)` | W5, W6 |
| Internal overflow and enlarged-text verification | W7b |
| Assistive-technology and input verification | W8 |
| Composition and resize continuity | W7b, W8 |
| Installation and isolation journeys (refused while the retained manual-session notebooks are present) | F2 verification |
| Recorded builds for every verified result | Every phase |
| Recovery-copy retention, and Put back… (§0.1) | Before adoption |
| **Native backup and restore, before adoption**: bound structured restore memory; explain the 1 GB synthetic-media intake failure (`reports/H-CLOSURE.md` §8.4); verify real large-file intake apart from the Testing tools; representative native structured and large-media backup and restore; recovery and interruption; snapshot consistency, provenance, restrictions and causal integrity. The backup format and supported backup compatibility stay as they are | F2 verification, before adoption |
| The Playwright worker terminations and the intermittent resume failure (recorded, not explained) | Continuing verification |
| Physical-device and professional-use gates | Notebook release, FPU |
| F9 authority transfer and causal-integrity constraints | F9 |

The backup figures in §0.3 are the **storage core's process memory**, not the whole app's (the page and WebView2 are measured by `e2e/memory.spec.ts`).

## 1. Purpose and boundaries

*§1 to §10 are the plan as approved; §0 overrides them.*

**Purpose**: make the Library complete and usable enough to be the chef's permanent notebook, and make migration from Mep accountable, bounded and recoverable, so that the Notebook release can follow F3 and F9 without returning to either. The aim is the **earliest responsible permanent adoption** of Gus as a complete and usable culinary notebook, not feature growth for its own sake (§10).

**Within**: the Notebook release's Library and migration scope (`GUS_ROADMAP.md` §2.1: accepted S1–S2.1 behaviour; menus and dish lines; ingredients, products; search; every Mep record accounted for; the legacy area), plus the obligations carried forward by D165 and F1's schedule (`F1_PLAN.md` §8).

**Fixed**: the native framework (Tauri, D157), the storage core and its protocol, the backup format, the migration contract (`GUS_MIGRATION.md`), restriction rules (D97, D112), and the accepted culinary domain. **Culinary decisions stay in TypeScript; mechanical operations (reading files, streaming, hashing, copying, checking space) are native.** Where F2 needs a schema change, it's a versioned migration with fixtures (`GUS_MIGRATION.md` §14).

**Not authorised by this plan**: real Mep migration, a real-data rehearsal, production launch, permanent adoption, remote push, hardware purchase.

## 2. Where F2 starts (surveyed)

Surveyed on `2c2dc28` (12 Dec 2026). Facts, not plans. *Historical: the Mep import row describes code since removed.*

| Area | Now | Gap for the Notebook release |
| --- | --- | --- |
| **Preparations** | Read, create, formulation chooser, nested preparations, scaling *(corrected 15 Dec 2026: only ×½–×4 was reachable; scaling to a yield and from what the chef has existed only as calculations; F2-S, D174)*, allergens, used in, history | No rename, aliases, type or tags editing (`updatePreparation` exists, unused); **no archive or delete** anywhere (`archivedAt` is read, never set) |
| **Formulations** | Drafts, autosave, adoption (correction or revision), discard with undo, alternatives across windows, rebase, comparison, restore, about and restriction | No archive. In-transaction checks still to become preconditions (`adopt.ts`, `create.ts`, `drafts.ts`, `culinary.ts`) |
| **Dishes, dish lines** | Read only (lines, plating, allergens) | No creation, editing or deletion; dish-line rule 4 waits for menus |
| **Ingredients, products** | Read only; `createIngredient` from the link review | No editing (allergens, density, unit weights, aliases), no product screen |
| **Suppliers** | Type and import only | No screen, no data functions |
| **Menus** | **None**: no type, table or screen (Mep's `src/core/menus` is unused residue) | Everything |
| **Search** | **None**: the Library filters the current list by a substring of the name | Everything |
| **Mep import** | Staged, verified, recoverable pipeline; accounting of every row; restriction blocking; From Mep area; 14 schema fixtures | Reads the **whole export into page memory** (`arrayBuffer`, `unzipSync`) and parses it whole; media pass through the page; HTML file input, not the native dialog; space estimate from the browser. **Tables**: Mep v14 has **43** (`MEP_V14_TABLES`): **13 mapped** (`map.ts → MAPPED_IN_S1`), **1 handled key by key** (`settings`: mapped, intentionally omitted or legacy per key, `GUS_MIGRATION.md` §4.7), and **29 kept whole as temporary legacy**, menus included (13 + 1 + 29 = 43) |
| **Media** | Stored by hash; no viewer; plating and label photo links are fields only | Native intake; dish and label photos shown |
| **Recovery copies** | Kept and counted by cleanup | Not listed, not shown, not removable; no policy |
| **Layout** | Compositions measured in rem; 10 width media queries (7 distinct values); 3 container queries | Fluid foundations (session finding) |
| **Desktop input and accessibility** | Automated axe, reflow, 48 px, keyboard journeys | A1, A4 (persistence), A7, A8, B5–B13, 06B.3 §4 unverified on the permanent build |
| **F9 feasibility** | **F1's planned note (F1_PLAN §6 item 11) wasn't written**, and the F1 reports didn't list it as missing | The note, in W0 |

## 3. Work, in order

**W0 → W1 → W2 → W3 → W4 → checkpoint → W7a → W5 → W6 → W7b → W8 → verification.** (W0 to W7a done; §0.1.)

After approval, implementation runs through **W0 to W4 and stops at the migration checkpoint** for review before the rest. Otherwise it continues through, stopping only for a decision §6 doesn't settle. W7 is split so that the new Library interfaces are built on the fluid foundations rather than on layout assumptions that would be replaced (a sequencing change, not more scope).

### W0. Carried obligations, feasibility and reconciliation (D165)

1. **Build records**: hash the program as built **and** as packaged (after Tauri's bundle-type marker), state their relationship, and a check that compares an installed `gus.exe` with both (obligation 3).
2. **Journey isolation**: the install and isolation journeys use their own temporary test identity or a moved-aside folder, never retained manual-session data; they refuse to start if a kept session folder is present instead of using it (obligation 4).
3. **Worker termination**: the e2e runner records the worker's exit code and classifies each failure as *worker terminated*, *application failure* or *assertion failure* in a summary; a worker termination is never retried silently. **A further recurrence triggers a focused investigation** (the worker's crash dump and the app log for that test) rather than a rerun (obligation 5).
4. **F9 feasibility note** (F1's missing item). It states whether the existing and proposed foundations support the agreed authority-transfer model (`FPU_RECONCILIATION.md` §5.1; D151): installation identity, change metadata (version vectors, dots, epochs, D121), the recorded switch, transfer packages, read-only devices that keep capturing, relinquishing and exceptional recovery of authority, divergence detection and preserving both branches; **how deletion and causal history behave across transfer** (tombstones, archived records, recovery copies); and the material risks or constraints F2 must accommodate (for example in archive semantics, search index rebuilds and import epochs). A note, not a design, and not authorisation to implement F9.
5. **Notebook release reconciliation** (§9), lightweight and implementation-based.
6. Leftover Dexie wording in comments and messages corrected.

### W1. The data layer on preconditions (F1_PLAN §3)

`adopt.ts`, `create.ts`, `culinary.ts`, `drafts.ts`, `indexes.ts` and the Mep commit move their checks from inside transactions to the core's preconditions, the pattern F1 proved on one adoption (F1-17). Behaviour unchanged; their existing tests unchanged and passing; new tests for interleaved writers on each.

### W2. Native, bounded import and file intake (obligation 2; D163)

> *Historical (done; Mep part retired, §0.2). Only the native file intake (items 1 and 7) remains in the code. Don't follow this section for new work.*

**Bounded throughout the pipeline**, not only in transfer between core and page: reading, parsing, transformation, relationship resolution, staging, media intake and semantic verification each work on bounded pieces.

1. **Chosen files opened by the core**: the native dialog gains purposes *Open a Mep export* and *Add files*; the core reads the chosen file itself, once (the F1 grant pattern).
2. **Reading and parsing**: the core lists the zip and streams `data.json`, parsing it natively into rows sent to the page **table by table in batches**; the page never holds the export, its whole JSON text or every parsed row at once. Media files are copied straight from the zip into the content store, hashed as they go.
3. **Transformation and relationship resolution**: the TypeScript mapping keeps every culinary decision. It runs per table in dependency order (kitchens and lists, ingredients and products, preparations, formulations and revisions, dishes and lines, menus), writing each batch to staging; relationships are resolved through **compact id maps** (Mep id → Gus id and role), not by holding earlier tables' rows. Revision ancestry is resolved per variation.
4. **Staging and verification**: staged rows are written in batches; verification (integrity, counts, restrictions, semantic checks, accounting) reads staging in batches through the core, never the whole candidate.
5. **What interruption and bad input can do**: malformed or interrupted input may leave **isolated staging writes** (a `gus-staging-…` database and content-store files not yet referenced), which recovery discards or resumes; it **never partially replaces or corrupts the authoritative notebook**, which changes only by the recorded switch after full verification.
6. **Space checked on the disk** by the core before anything is written, counting the staging database, temporary files, imported media and the **required recovery copy** of the current notebook; the refusal says how much is needed (F1 known limitation replaced).
7. **Adding media from the page** goes the same native way; anything that must come from the page is sent in bounded pieces.
8. **Fixtures and measurements**: a **1 GB media fixture** and a **substantial structured-data fixture** (synthetic, generated: at least 5,000 preparations, 15,000 revisions, 60,000 lines, 2,000 dishes, 200 menus, 50,000 legacy rows); whole-tree peak memory measured end to end for each (F1 memory journey method) and a page-side check that no export or media bytes are held whole.

### W3. Recovery-copy retention (obligation 1; D163)

1. Settings lists every recovery copy (pre-upgrade and before-restore): **reason, date, size of the database copy**, and **media that would actually become reclaimable** if it were removed (media referenced only by that copy, not those the notebook or another copy still uses), with what removal means for recovery.
2. **Kept indefinitely**; removal only by an explicit, confirmed action per copy; never automatic, never suggested by age or count, never to reclaim space silently. Media released by the next cleanup only after removal.
3. **Conservative cleanup kept**: if any authoritative or recovery reference can't be established (a copy that can't be read, an unknown database file), cleanup removes nothing and says why, as now.

### W4. Migration completeness (D152; `GUS_MIGRATION.md`), then the checkpoint

> *Historical (done and closed; retired, §0.2). Don't follow this section for new work.*

1. **The register** (`GUS_MIGRATION.md` gains §7.1): every one of Mep v14's 43 tables, **every field** of each, and every settings key, with exactly one category at the Notebook release (fully mapped, mapped with uncertainty, legacy with the release that will map it, intentionally omitted with a reason, blocking) and the uncertainty it creates. The 13 + 1 + 29 split above is reconciled in it table by table.
2. **New mappings in F2**: menus, menu dishes and section assignments (with W5); plating and label photos linked to their records; settings already planned (§4.7).
3. **Deferred records keep what future native mapping needs**, not only a readable summary: the complete structured row as Mep held it, its Mep id and Gus import identity, **relationships resolved to Gus ids where the target was mapped** (and kept as Mep ids where not), provenance, restriction, and any original material (media) stored and linked. A later release maps them from this without re-importing Mep (D152, S-15).
4. **Explicit uncertain, deferred, unsupported and legacy treatment**: each says so in the report and on the related record, never silently; **temporary legacy** (to be mapped in a named later step) is distinguished from **permanent legacy** (no planned feature).
5. **Provenance and restriction** checked over every output, new mappings and legacy included: restriction never loosened (blocking); provenance and Mep ids kept in `importMap`.
6. **Verification and recovery**: semantic checks for the new mappings (contract §9); kill points through the native read, staging and commit (S-14 a); safe refusal of malformed, oversized, newer or damaged input before the authoritative notebook can change; the 14 schema fixtures, a menu-rich fixture and the structured-data fixture; deterministic ids across runs.
7. **The report**: per-table and per-field accounting matches the register exactly; a test fails if any table, field or setting is unaccounted for.

**Checkpoint (review before continuing)**: the actual register; representative mapping evidence (fixture rows in, Gus records and legacy records out, for each category); the semantic-check results; the treatment of uncertain and unsupported material; the bounded-pipeline measurements; the W0 note and reconciliation; and any change to scope or estimate.

### W7a. Fluid layout principles and foundations (session finding)

*Done (D167).* Before the new Library interfaces are built.

1. **Inventory** of every width-dependent change (10 media queries, composition `minWidths`, 3 container queries), each classified as a **structural transition** (the composition must change: shell bar, rail, sidebar; collection and detail side by side or folded; recipe columns side by side or stacked) or **continuous adaptation** (should be fluid).
2. **Principles** written into `GUS_DESIGN.md` §7: structural transitions few and deliberate, each with a reason and a threshold in content terms (rem); continuous adaptation through content-driven sizing (intrinsic widths, `minmax`, `clamp`, flex-basis), flexible proportions instead of fixed splits, meaningful minimum and maximum widths for reading measure and controls, container queries where a component decides for itself; **no breakpoint added to compensate** for rigidity.
3. **Reusable foundations**: the compositions (`Compositions.tsx`) and a small set of local primitives and tokens built on LooseLeaf's (CUBE: composition, utility, block), which W5 and W6 then use. Upstream candidates noted for Louis (F2-Q9).
4. **Context preserved across structural transitions** built into the compositions: navigation, the open record, edit state, active drafts, unsaved typing and text composition, focus and scroll position.
5. **A guard** lists width media queries and fails on a new one without a recorded reason.

### W5. Library completeness

The record kinds the Notebook release names, editable, on the W7a foundations, with the existing reading pages kept.

1. **Preparations**: rename, aliases, type, tags; archive and restore.
2. **Formulations**: archive and restore; the rest exists.
3. **Ingredients**: edit name, aliases, allergens ("not recorded" distinct from "none"), density, unit weights, yield loss; archive.
4. **Products** (always workplace): read and edit, linked to ingredients and suppliers; **suppliers** readable and editable, linked to products, no procurement administration (F2-Q2).
5. **Dishes and dish lines**: create, edit and remove lines through one rules module (the five dish-line rules; rule 4 with menus); restriction per dish; plating photo shown.
6. **Menus** (F2-Q1): naming, courses, dish membership and ordering, restriction, days and services, editable. Section assignments kept by `dishLineId`, **shown read-only until F5**. Prices and GP targets kept, **not shown** (D152; Mep DECISION 54).
7. **Archive semantics, per record kind** (F2-Q6):
   - **Common**: archiving is reversible; it hides the record from lists, search (unless archived results are asked for) and pickers for new references. It **preserves existing references, historical revisions, provenance and evidence**; a referenced archived record **stays resolvable and is shown as archived** wherever it appears (a nested preparation, a dish line, a menu, a comparison).
   - **Formulation**: archiving the formulation in force **never silently selects another**: the chef is told which kitchens and references it serves and chooses (keep it in force while archived, choose another explicitly, or leave the choice unresolved, which is then shown). Its revisions and drafts are kept; an open draft or alternative is named before archiving.
   - **Preparation**: archives its formulations with it only if the chef confirms; references to it stay resolvable.
   - **Ingredient, product, supplier**: lines and links that name them keep resolving and show "archived".
   - **Dish, menu**: archived menus keep their dishes; archived dishes stay on historical menus, marked.
8. **Destructive deletion** (tombstoned, permanent): offered only when **no relationship of any kind** remains: no active, historical or archived reference; no revision, draft or alternative; no provenance that names it; no evidence or media association. Records with provenance (a Source, including "An earlier notebook (Mep)") are in practice archived, not deleted. Confirmation and undo as everywhere. Deletion's behaviour across transfer follows the F9 note.
9. Every flow states its tap count, keeps 48 px targets, and confirms itself (visible feedback).
10. **F9 constraints carried in (W4 review; `feasibility/F9_AUTHORITY_TRANSFER.md` §4)**: aggregate membership stays stable (a record never moves between aggregates; menus, menu dishes and assignments keep the menu's `aggregateId`) (C1); destructive deletion is a tombstone, never an unrecorded removal (C3); archiving is a recorded field change through `updateRecord`, never a removal or a move to another table (C3); device-local preferences (the current kitchen among them) stay outside the notebook's record tables (C6).

### W6. Search (S4's search part)

1. **One full-content search** across preparations, formulations, ingredients, products, suppliers, dishes and menus (F2-Q4): names and aliases, then contents (ingredient lines as written, method text, notes, guidance).
2. **Understandable ranking and reasons**: each result says why it matched (name, alias, ingredient, method, notes). Exact name beats alias beats contents; accents and plurals folded with the existing name rules. **Grouping by kind never hides a highly relevant result**: the best matches lead, whatever their kind, before the grouped remainder. Restriction marks shown; archived results only when asked.
3. **Index**: derived and rebuildable, never authoritative; in the core or a derived table; updated on each commit, rebuilt after restore and on demand.
4. **Freshness verified** after creation, editing, renaming, archiving, restoring, and changes made in another window.
5. **Latency measured from input to visible results** (keystroke to rendered list), at the large structured notebook's size (`largeSpec(5000)`, built with `bulk.ts`; §0.3): under 150 ms at the 95th percentile on the desk; measured on the emulator (not device evidence); whole-table reads replaced where they don't scale (§0.3 lists those left), measured with `profile.test.ts`.
6. **F9 constraint carried in (W4 review, C5)**: the search index is derived and rebuildable, never the only copy of anything, never transferred; after a restore or (later) a received package it is rebuilt or updated from records.

### W7b. Refinement and verification of the completed compositions

After W6: the finished Library, editor, search and shell checked against W7a's principles and refined; the Library at intermediate desktop widths; the editor's margin at the default window; narrow screens and enlarged text; the verification of F2-13 and F2-14.

**Recorded for W7b from the W5 visual review (14 Dec 2026).** These are findings to work from when W7b is authorised; they don't authorise it.
- **Collection priority**: the drafts section and the controls take too much of the collection pane.
- **Reading and authoring**: on the dish reading view, Change and Add a line dominate.
- **Compact layouts**: at 320 px, unspecified quantities sit on lines of their own, and the first content starts too far down.
- **Scroll regions**: the outer, collection and detail scrollbars all show at once. Resolve the nesting; don't just hide the scrollbars.
- **Language**: review "Drafts not adopted", "in force", the archive consequences, the wording of deletion refusals and "Add a line", keeping the distinctions they carry. Also the preparation summary line "In force in X: …", which doesn't say the formulation is archived (`reports/F2-W5.md` §9).
- **Dialogue actions**: a deletion refusal should lead with its alternative (archive), not show a disabled Delete as its main control.
- **Consistency**: hyperlink styling on menus.
- **Screenshots**: take them only once the interface has settled (some W5 screenshots were blurred or faded mid-transition).

### W8. Desktop input and accessibility (F1_PLAN §8; D159)

Automated where valid, then one focused foreground session (F2-Q8):
- A7 plain-text paste; A8 caret kept across windows; A1 accent by dead key and A4 Japanese composition **saved** (W3.7, W3.8).
- B5–B13 with Narrator on the Library and recipe: window names, row names with their words, removal says which, search results announced and distinguishable.
- 06B.3 §4: focus isn't lost when a pressed button becomes disabled; every screen has one main heading.
- The paste-responsiveness journeys stay; the paste incident's capture instructions apply to every manual session.

**Automated accessibility checks are evidence of the properties they test**, not a claim of complete accessibility compliance.

### Verification and report

**The verification record classifies journeys that didn't pass** (W8 review): passed; failed; worker terminations; **deliberately refused** (the install and isolation journeys while retained manual-session data exists, `e2e/keptData.ts`); **skipped by design** (a project a journey doesn't apply to, or a measurement run only on request); and anything otherwise unexecuted, each counted separately rather than as one "skipped" figure.

Full automated run (Vitest, Rust, e2e with axe, memory journeys), interrupted-restore runs, the large structured notebook backed up and restored, search freshness and latency, layout invariants and resize journeys, and the foreground session; a completion report with evidence retained (obligation 7 applies from the first real-data step onwards).

## 4. Acceptance criteria

All 21 criteria, with the review's clarifications. *F2-1, F2-2, F2-4 and F2-7 are retired and F2-3, F2-5, F2-6 and F2-12 replaced: §11.2 says by what, and it applies over this table.* Each is met only with its evidence; deferred items are never recorded as passed (D162). F1's qualifications and every adoption and professional-use gate stand.

| # | Criterion | Evidence |
| --- | --- | --- |
| F2-1 | *Retired (§11.2).* **Every Mep table (43), field and settings key** is in the register with one category; the import's accounting matches it exactly for all 14 schema fixtures, the menu-rich fixture and the structured-data fixture; an unaccounted table, field or key fails a test | `GUS_MIGRATION.md` §7.1; accounting test |
| F2-2 | *Retired (§11.2).* Menus, menu dishes and section assignments **imported** with restriction, days, services and dish lines kept; orphans legacy with reason | Fixtures; semantic checks |
| F2-3 | *Replaced (§11.2).* **Restriction never loosened** and provenance kept for every output, new mappings and legacy included; a loosening blocks | Restriction tests over all fixtures |
| F2-4 | *Retired (§11.2).* Temporary and permanent **legacy** distinguished; deferred records keep their structured row, ids, relationships (Gus ids where mapped), provenance, restriction and original material; readable in From Mep; in backups; mapped later without re-import (S-15 with a representative test feature) | Tests; S-15 run |
| F2-5 | *Replaced (§11.2).* **Interrupted import** at each kill point, and malformed, newer, oversized or damaged input, leave the authoritative notebook **unchanged and uncorrupted**; isolated staging writes are discarded or resumed on restart; nothing partially replaces the notebook (S-14 a) | Kill tests; refusal tests |
| F2-6 | *Replaced (§11.2).* **Bounded throughout the pipeline**: importing the 1 GB media fixture and the structured-data fixture, and adding 1 GB of files, keep whole-tree peak memory within 1.5× the F1 correction's backup peak; no export, JSON text, parsed export or media held whole in the page at any stage | Memory journeys; page-side checks |
| F2-7 | *Retired (§11.2).* Disk space checked natively before writing, counting staging, temporary files, imported media and the required recovery copy; refusal says how much is needed | Tests |
| F2-8 | **Recovery copies** listed with reason, date, database size and **actually reclaimable media**; kept indefinitely; removed only by confirmed action; cleanup removes nothing when any reference can't be established | Tests; journey |
| F2-9 | Preparations, formulations, ingredients, products, suppliers, dishes, dish lines and menus created, edited, **archived and restored with the per-kind semantics of W5.7** (references resolvable and marked archived; archiving a formulation in force never selects another silently); **deletion only when no relationship of any kind remains**, with undo | Journeys; data tests |
| F2-10 | Dish-line rules 1–5 enforced on every write and on restore | Rules tests |
| F2-11 | **Search**: ranking fixtures pass; reasons shown; the most relevant results lead across kinds; restriction marks; archived on request; **index fresh** after create, edit, rename, archive, restore and another window's change; rebuildable | Fixtures; freshness tests; journeys |
| F2-12 | *Replaced (§11.2).* Search **input-to-visible-results** under 150 ms (95th percentile) at the structured-data fixture's size on the desk; measured on the emulator (not device evidence) | Measurement |
| F2-13 | **Fluid layout**: every width-dependent change classified; across 320–1600 px in the Library, editor, search and shell there is **no compositional discontinuity except the stated structural transitions**. Natural content reflow (text and control wrapping, intrinsic grid changes) is legitimate. Evidence: a screenshot sweep at 20 px intervals and **measurable invariants** at every width and **immediately either side of each structural threshold**: controls at least 48 px and unclipped; no unintended horizontal overflow or overlapping elements; reading measure within the stated minimum and maximum; space allocated by the stated proportions (no region starved while another has spare room); at narrow widths and at 200 % text too. No new width media query without a recorded reason (guard) | Inventory; sweep; invariant checks; guard |
| F2-14 | **Resizing keeps working context** across every structural transition: navigation, open record, edit state, **active drafts**, unsaved typing, **text being composed** (IME), focus and scroll position | Resize journeys |
| F2-15 | All journeys pass with axe at phone and desk widths, light and dark, 200 % text, 48 px targets: **evidence of the tested properties, not a claim of complete accessibility compliance** | e2e |
| F2-16 | A7, A8, A1 and A4 saved, B5–B13, 06B.3 §4: automated where valid; the rest in the foreground session, with corroborating evidence retained | Journeys; one checklist; saved data compared |
| F2-17 | Data-layer writes use preconditions; interleaved writers decide again from fresh reads; no behaviour change | Tests |
| F2-18 | Build records carry built and packaged hashes and their relationship; installed binaries checked against them | Record; check |
| F2-19 | Install and isolation journeys can't use retained manual-session data; e2e failures classified (worker, application, assertion), worker terminations investigated, not rerun into a pass | Guard; runner summary |
| F2-20 | Domain, core, F1 and S1–S2.1 tests pass unchanged (or changed assertions listed with reasons) | Full run |
| F2-21 | **F9 feasibility note** (support for the authority-transfer model, deletion and causal history, risks and constraints for F2) and the **Notebook release reconciliation** written | Note; §9 |

## 5. Dependencies

| Dependency | For | State |
| --- | --- | --- |
| F1 accepted | All | Done (D165) |
| Louis's confirmation of F2-Q1 to F2-Q9 | W3–W8 | §6 (F2-Q3 and F2-Q7 retired) |
| Synthetic fixtures: native composition and states, the large structured notebook (`largeSpec`, `bulk.ts`), 1 GB media | W5, W6, W7b | Generated (no real data). *The Mep menu-rich and structured-data fixtures are retired* |
| ~~A real Mep backup copy~~ | ~~Rehearsal (F2-Q7)~~ | **Cancelled** (§0.1) |
| Foreground session, about 45 minutes | W8 | Approved in principle; exact procedure and authorisation requested when ready (F2-Q8) |
| The emulator | Search and memory measurements on Android (not device evidence) | Available |
| Physical Android, Apple hardware | Nothing in F2 | Deferred (D158, D145) |
| LooseLeaf-UI | W7a primitives | Installed; upstream work isn't a Gus dependency (F2-Q9) |

## 6. Decisions

As the review proposed, **subject to Louis's confirmation**.

| # | Decision |
| --- | --- |
| **F2-Q1** Menus | Editable: naming, courses, dish membership and ordering, restrictions, days and services. Section assignments preserved, read-only until F5. Prices and GP targets preserved, not displayed |
| **F2-Q2** Suppliers | Readable and editable records linked to products; no procurement administration |
| **F2-Q3** Migration treatment | *Retired (D168); historical.* The proposed destinations approved **in principle, subject to the field-level register and the W4 review**: *mapped in F2*: menus, menuDishes, menuSectionAssignments. *Temporary legacy, mapped in F3*: notes `inbox`, `kitchen`. *In F8*: notes `attempt`, `journal`. *With FPU steps*: techniques, techniqueVariants, methodTemplates, techniqueKitchenNotes; sections, sectionItems, services, shiftPatterns, events, eventServices, equipment, checklists, checklistRuns, houseRules, sheets, sheetItems, timings, partRuns, batches, stockCounts. *After FPU* (D152): orderDrafts, wasteEntries, weeklyGoals. **collections**: temporary legacy until their relationship with future knowledge organisation is established. **wordListEntries**: temporary legacy (below). That is the 29 |
| **F2-Q4** Search | Unified full-content search (*readable legacy material lapses, §0.2*), restriction marks and optional archived results; understandable ranking and match reasons |
| **F2-Q5** Recovery copies | Indefinite retention; explicit confirmed removal; no suggestion to remove by age or count; reason, date, size and retention implications shown |
| **F2-Q6** Archive and deletion | Reversible archiving with per-kind semantics (W5.7); destructive deletion only when no relationship of any kind remains (W5.8); acknowledging legacy links doesn't make deletion safe |
| **F2-Q7** Real-backup rehearsal | *Cancelled (§0.1).* Accepted in principle, **not authorised**; separate authorisation requested after synthetic migration verification |
| **F2-Q8** Foreground session | One focused session approved in principle; exact procedure and authorisation when ready; one authoritative checklist; corroborating evidence retained |
| **F2-Q9** LooseLeaf | Local use of reusable principles and primitives; upstream candidates at Louis's discretion; upstream work isn't a Gus dependency |

*Historical:* **wordListEntries, explained**: Mep's word list held the chef's own words for its step reader: a word, the step mode it signals (for example active or hands-off work) and an equipment type from the kitchen's equipment list, so that Mep could read steps written in the chef's vocabulary and time them. Gus's step reader (`domain/parsing/parseStep.ts`) can accept chef words (`options.words`), but **nothing passes them today** (`domain/formulations/reading.ts → readStepParts`), and Gus has no equipment lists yet (equipment is legacy until FPU). Existing reading behaviour therefore doesn't need them: they stay **temporary legacy**, with their structure kept, and are mapped when step timing and equipment arrive (F4), or earlier if the reader starts using chef words.

## 7. Estimate

*Historical: superseded by §0.4.* **Provisional planning ranges (±50 %), in the units of `FPU_RECONCILIATION.md` §8** (one unit: S2 and S2.1's implementation, about four days elapsed including reviews).

| Work | Proposed | Amended | Why |
| --- | --- | --- | --- |
| W0 Obligations, F9 note, reconciliation | 0.15–0.25 | 0.2–0.3 | The note's wider scope; the reconciliation |
| W1 Preconditions | 0.25–0.35 | 0.25–0.35 | |
| W2 Native bounded import and intake | 0.35–0.5 | **0.45–0.65** | Bounded parsing, transformation, staging and verification; the structured-data fixture |
| W3 Recovery-copy retention | 0.1–0.2 | 0.1–0.2 | Reclaimable media computed from references (already available to cleanup) |
| W4 Migration completeness | 0.5–0.75 | 0.5–0.75 | Field-level register was intended; structured legacy relationships add little |
| W7a Fluid foundations | 0.3–0.5 (all W7) | 0.15–0.25 | Split |
| W5 Library completeness, menus | 0.75–1.1 | **0.8–1.2** | Per-kind archive semantics; deletion eligibility over all relationships |
| W6 Search | 0.35–0.5 | **0.4–0.55** | Freshness across windows; input-to-visible latency |
| W7b Refinement and verification | (in W7) | 0.2–0.3 | Split; invariant checks either side of thresholds |
| W8 Desktop input and accessibility | 0.15–0.25 | 0.15–0.25 | |
| **Implementation** | 2.9–4.4 | **3.2–4.8** | |
| Verification | 0.5–0.75 | 0.5–0.75 | |
| **F2 agent work** | 3.4–5.1 | **about 3.7–5.6** | |
| Louis | 4–6 h | about 4–6 hours: confirmation (30 min), checkpoint review (1–2 h), foreground session (45 min), completion review (1–2 h); the rehearsal, if authorised, about 30 min | |
| Elapsed | 3–5 weeks | about **3.5–5.5 weeks**, with the checkpoint and reviews | |

**Effect on the Notebook release**: about **12–15 units** of agent work in all (F1_PLAN §10 said 9.5–12; F1 is done), so about **10–13 units remain** (F2, F3, F9, release verification). Elapsed from now to the Notebook release's verification: roughly **9–13 weeks**, one agent in sessions with reviews. F9's figure may change with the feasibility note (§9). Physical Android remains outside the development estimate and blocks Android adoption, including tablet capture (D158, D144).

## 8. Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| *Retired:* Native streaming parse of Mep's `data.json` is harder than expected | W2 slips | The Rust zip and JSON tooling is already used for backups; tables are independent arrays, so per-table streaming is natural; measured early |
| *Retired:* Bounded transformation conflicts with relationship resolution | Memory regains its peak | Compact id maps; per-variation ancestry; the structured-data fixture catches it |
| Search latency over Tauri messages (R-4) | Slow Library | Index in the core; measured early in W6 with `profile.test.ts` at 5,000 preparations; reading and adoption already scoped (§0.3) |
| Paths still proportional to the notebook (§0.3) | Slow pages at 5,000 | Profile each W5 and W6 screen at 5,000; scope reads as reading and adoption were |
| Fluid layout grows into redesign | Delay, unapproved change | Inventory and principles first (W7a); identity unchanged; W7b only refines |
| Archive semantics touch formulation choice (D100) | Silent behaviour change | Never select silently (W5.7); tests on every reference kind |
| Menu and section semantics need operations (F5) | Partial menus | Assignments read-only until F5 (Q1) |
| Precondition port changes behaviour | Regressions | Behaviour tests unchanged and run before and after |
| Worker termination recurs | Unreliable evidence | Classified and investigated (W0) |
| *Retired:* A real-data surprise found late | Rework before release | Rehearsal cancelled with Mep compatibility |

## 9. Notebook release reconciliation (F3, F9)

Lightweight and implementation-based (review §3), at `2c2dc28`. Categories: **implemented and verified**, **implemented but incomplete**, **specified but absent**, **not yet designed**. The full version, with file references, is part of W0's deliverable; this is its first reading.

**F3: capture and evidence** (S3 with A-11; tablet capture, D144)

| Item | State |
| --- | --- |
| Media store: content-addressed, originals kept, safe cleanup, bounded checks | Implemented and verified (S0, F1, D163) |
| Restriction rules, `canDisclose`, workplace marks on media | Implemented and verified as domain logic; propagation to captures absent |
| Native file intake | Specified; **brought forward into F2 (W2)** |
| Capture action | Implemented but incomplete: a placeholder dialog reachable from every screen (`CaptureDialog.tsx`) |
| Captures, Inbox, associations (navigational and evidential), titles, descriptions, dictated notes | Specified but absent (GUS_ARCHITECTURE, S3) |
| Photo, dictation and audio capture on the Android tablet | Specified but absent; native plugins unproven; physical verification deferred (D158) |
| One source yielding several interpreted items; probable repeats; resumable collection import with unknown dates (A-11) | Specified in principle; **canonical wording not yet settled** (O-14): not yet designed |
| Desk interpretation workspace | Specified in outline (S3); not yet designed |
| Mep notes `inbox` and `kitchen` into captures | Specified (`GUS_MIGRATION.md` §4.5); kept as temporary legacy by F2 |

**F9: checked transfer of editing authority** (D151; `FPU_RECONCILIATION.md` §5.1)

| Item | State |
| --- | --- |
| Installation identity, never copied by restore | Implemented and verified (F1-8) |
| Change metadata: version vectors, dots, epochs, tombstones (D121) | Implemented and verified on every record (S0, F1) |
| Recorded, recoverable notebook switch | Implemented and verified (F1-6, F1-20) |
| Authority state, read-only devices that keep capturing, transfer and capture-only packages, interrupted and repeated packages, exceptional recovery, divergence detection and branch preservation, record-by-record recovery | Specified (§5.1, S-10, S-12, S-13) but absent; **not yet designed** in detail |
| Deletion and causal history across transfer | Not yet designed; addressed by the W0 note |

**Estimate implications**: none material found yet. F3's estimate (1.5–2 + 0.5) was made with A-11 known; F2's taking native intake slightly reduces it, while A-11's undesigned parts and unproven tablet capture weigh on its upper end. F9's estimate (1.5–2 + 0.5) predates any design; **it is re-estimated with the W0 feasibility note at the W4 checkpoint**, and any change reported then.

## 10. What F2 leaves for later

- **Capture** (F3), including mapping Mep's inbox and kitchen notes.
- **Techniques and reference notes as records** (FPU), **journal and enquiry** (F8).
- **Operations** (sections, sheets, timings, batches, stock: F4–F7) and **costing, GP, procurement administration, waste** (after FPU, D152): legacy until then, with their structure kept.
- **Checked transfer** (F9; only its feasibility note here).
- Collections and subjects (after their relationship to knowledge organisation is settled).
- Every deferred verification of D158, D162 and D163, and the adoption gates of D161 and D165.

## 11. Amendment after D168: Mep compatibility retired (14 Dec 2026)

*Kept as the record of the reclassification; §0 is current. Since then: the schema-held Mep parts were removed at schema v7 (D169), and the 5,000-preparation notebook is generated and profiled (§0.3).*

Gus is the primary project and Mep its predecessor; there is no valuable Mep notebook, so the Mep import is retired (D168) and its code removed (`reports/H-CONSOLIDATION.md`). This section reclassifies the plan. Nothing above is rewritten: the Mep work was required when it was done, and its results stand as recorded.

### 11.1 Work

| Work | State |
| --- | --- |
| W0, W1, W3 | Done; unaffected. W1's preconditions and W3's recovery copies are retained infrastructure |
| W2 Native bounded import and intake | Done. **The Mep part is historical** (its code is removed); **native file intake is retained** (`addFile`, the core streams the file) |
| W4 Migration completeness | Done and closed (`reports/F2-W4-CLOSURE.md`); **historical** |
| W7a | Accepted (D167) |
| W5, W6, W7b, W8 | Not started; **unauthorised**. W5 no longer maps or shows Mep legacy records; W6 no longer indexes legacy material (F2-Q4's "including readable legacy material" lapses) |
| Real-backup rehearsal (F2-Q7) | **Cancelled**. It was never authorised or run |

### 11.2 Criteria

Categories: **retired** (Mep-only; no longer a requirement), **applicable** (unchanged), **replacement** (still required, verified natively instead), **historical** (a finding or result kept as recorded).

| # | Category | Now |
| --- | --- | --- |
| F2-1 | Retired; historical | The register and accounting met at the W4 checkpoint; kept as a historical result. No Mep table is read any more |
| F2-2 | Retired | Menus become editable in W5 (F2-9, F2-Q1); nothing is imported |
| F2-3 | Replacement | Restriction is never loosened on any write, backup or restore: domain tests and the native fixtures' restriction and provenance (`tests/fixtures/notebooks`) |
| F2-4 | Retired | Legacy material isn't shown or mapped. Its tables and fields were removed at schema v7 (D169) |
| F2-5 | Replacement | Interrupted and refused **restores** (malformed, newer, oversized, damaged backups) leave the notebook unchanged: the core's kill tests (`store/tests/kill.rs`) and backup refusal tests (`src/data/backup`) |
| F2-6 | Retired for Mep; historical; replacement | The Mep result stays as recorded (structured import 425, 420 and 420 MB against 426, with its qualification), and isn't claimed as evidence for anything else. **Replacement**: restoring a large native backup and adding 1 GB of files stay bounded (`e2e/memory.spec.ts`: `backup`, `restore-file`, `add-files`; `tests/fixtures/notebooks/scale.test.ts` for the large structured notebook), before adoption |
| F2-7 | Retired | The native space check served only the import and is removed. Restore and file intake write to staging and switch atomically, so running out of space leaves the notebook unchanged; a space check before restore is a candidate for later, not a requirement |
| F2-8 | Applicable | Done in W3 |
| F2-9, F2-10 | Applicable | "On import" in F2-10 reads "on every write and on restore" |
| F2-11 | Applicable | Index fresh after create, edit, rename, archive, restore and another window's change ("import" lapses) |
| F2-12 | Replacement | Measured at the size of the native large structured notebook (`largeSpec(5000)`, generated by `bulk.ts`; the build-time finding of `reports/H-CONSOLIDATION.md` §10 is diagnosed and corrected, §0.3) instead of the Mep structured-data fixture |
| F2-13, F2-14, F2-15 | Applicable | W7a's sweep and resize journeys now use the native composition fixture |
| F2-16 to F2-19 | Applicable | |
| F2-20 | Applicable | Tests that covered only Mep compatibility are retired, listed in `reports/H-CONSOLIDATION.md` §4 |
| F2-21 | Done; historical in part | The F9 note's Mep references describe the code when it was written; §11.4 gives the consequences |

**Before adoption**, representative native backup and restore verification stays required: a large structured notebook and large media backed up, checked and restored, with recovery copies and the interruption cases, on the build to be adopted.

### 11.3 Estimate

W2 and W4 are spent and historical. For the remaining F2 work: W5 0.8–1.2 (no legacy mapping, but the per-kind archive semantics are unchanged), **W6 0.35–0.5** (was 0.4–0.55: no legacy material to index), W7b 0.2–0.3, W8 0.15–0.25, verification 0.5–0.75; **about 2.0–3.0 units remain in F2**. Louis's time loses the rehearsal (about 30 minutes). In F3, mapping Mep's inbox and kitchen notes into captures lapses (a small reduction, inside F3's range). D120's trial notebook is no longer created from a Mep backup; the professional trial starts from a native notebook, which removes the real-data migration exercise from the release path but not the native backup and restore verification above. **Effect on the Notebook release**: a reduction of about 0.1–0.2 units, inside the ±50 % range; the figure stays **about 12–15 units in all** (F9_AUTHORITY_TRANSFER §6 gave 12.25–15.5), and the release's elapsed estimate is unchanged.

### 11.4 F9

The F9 model is unchanged. Whole-notebook replacements are now **restore** and **put-back** only: the "replacing Mep import" in C4 no longer exists. Put-back has no caller in the app after the import's removal; it is kept as recovery identity renewal (D168) for putting a recovery copy back, and stays covered by the core's kill tests and a data test. C4, C5 and C6 stand (C6's example of Mep's `place` is historical; the kitchen remains a device preference). F9's estimate (1.75–2.5 + 0.5) is unchanged.
