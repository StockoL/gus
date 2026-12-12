# F2 plan: Library and migration

**Status**: **proposed, 12 Dec 2026, for review before implementation** (D165). Nothing in F2 has been started. No remote push, production launch or real Mep migration is authorised.

Part of `docs/gus/`. Roadmap step F2 (`GUS_ROADMAP.md` §5a): *Library and migration with the legacy area; menus; search*, for the **Notebook release** (D150). It follows F1 (accepted, D165) and precedes F3 (capture) and F9 (checked transfer).

## Contents

1. Purpose and boundaries
2. Where F2 starts (surveyed)
3. Work, in order
4. Acceptance criteria
5. Dependencies
6. Decisions needed before or during F2
7. Estimate
8. Risks
9. What F2 leaves for later

## 1. Purpose and boundaries

**Purpose**: make the Library complete and usable enough to be the chef's permanent notebook, and make migration from Mep accountable, bounded and recoverable, so that the Notebook release can follow F3 and F9 without returning to either. The aim is the **earliest responsible permanent adoption**, not feature growth: anything not needed for that is left out (§9).

**Within**: the Notebook release's Library and migration scope (`GUS_ROADMAP.md` §2.1: accepted S1–S2.1 behaviour; menus and dish lines; ingredients, products; search; every Mep record accounted for; the legacy area), plus the obligations carried forward by D165 and F1's schedule (`F1_PLAN.md` §8).

**Fixed**: the native framework (Tauri, D157), the storage core and its protocol, the backup format, the migration contract (`GUS_MIGRATION.md`), restriction rules (D97, D112), and the accepted culinary domain. F2 changes none of these; where it needs a schema change, it's a versioned migration with fixtures (`GUS_MIGRATION.md` §14).

**Not authorised by this plan**: real Mep migration, production launch, permanent adoption, remote push, hardware purchase. A local, read-only rehearsal on a copy of a real backup is a separate decision (§6, F2-Q7).

## 2. Where F2 starts (surveyed)

Surveyed on `2c2dc28` (12 Dec 2026). Facts, not plans.

| Area | Now | Gap for the Notebook release |
| --- | --- | --- |
| **Preparations** | Read, create, formulation chooser, nested preparations, scaling, allergens, used in, history | No rename, aliases, type or tags editing (`updatePreparation` exists, unused); **no archive or delete** anywhere (`archivedAt` is read, never set) |
| **Formulations** | Drafts, autosave, adoption (correction or revision), discard with undo, alternatives across windows, rebase, comparison, restore, about and restriction | No archive. In-transaction checks still to become preconditions (`adopt.ts`, `create.ts`, `drafts.ts`, `culinary.ts`) |
| **Dishes, dish lines** | Read only (lines, plating, allergens) | No creation, editing or deletion; dish-line rule 4 waits for menus |
| **Ingredients, products** | Read only; `createIngredient` from the link review | No editing (allergens, density, unit weights, aliases), no product screen |
| **Suppliers** | Type and import only | No screen, no data functions |
| **Menus** | **None**: no type, table or screen (Mep's `src/core/menus` is unused residue) | Everything |
| **Search** | **None**: the Library filters the current list by a substring of the name | Everything |
| **Mep import** | Staged, verified, recoverable pipeline; accounting of every row; restriction blocking; From Mep area; 14 schema fixtures | Reads the **whole export into page memory** (`arrayBuffer`, `unzipSync`); media pass through the page; HTML file input, not the native dialog; space estimate from the browser; **only 13 of Mep's 43 tables mapped** (`map.ts → MAPPED_IN_S1`; settings handled key by key), the other 29 temporary legacy, including menus |
| **Media** | Stored by hash; no viewer; plating and label photo links are fields only | Native intake; dish and label photos shown |
| **Recovery copies** | Kept and counted by cleanup | Not listed, not shown, not removable; no policy |
| **Layout** | Compositions measured in rem; 10 width media queries (7 distinct values); 3 container queries | Fluid foundations (session finding) |
| **Desktop input and accessibility** | Automated axe, reflow, 48 px, keyboard journeys | A1, A4 (persistence), A7, A8, B5–B13, 06B.3 §4 unverified on the permanent build |
| **F9 feasibility** | **F1's planned note (F1_PLAN §6 item 11) wasn't written**, and the F1 reports didn't list it as missing | The note, early in F2 |

## 3. Work, in order

Nine pieces, in dependency order. **Stops**: the work continues through, except for the decisions in §6, and one **checkpoint after W4** (migration), because the per-table treatment fixes data shapes that the rest builds on.

### W0. Carried obligations and hygiene (D165)

1. **Build records**: hash the program as built **and** as packaged (after Tauri's bundle-type marker), state their relationship, and a check that compares an installed `gus.exe` with both (obligation 3).
2. **Journey isolation**: the install and isolation journeys use their own temporary test identity or a moved-aside folder, never retained manual-session data; they refuse to start if a kept session folder is present instead of using it (obligation 4).
3. **Worker termination**: the e2e runner records the worker's exit code and classifies each failure as *worker terminated*, *application failure* or *assertion failure* in a summary; a worker termination is never retried silently. **A further recurrence triggers a focused investigation** (collect the worker's crash dump and the app log for that test) rather than a rerun (obligation 5).
4. **F9 feasibility note** (F1's missing item): installation identity, transfer packages, relinquishing and recovering authority, what F1's identity and switch already give; a note, not a design.
5. Leftover Dexie wording in comments and messages corrected.

### W1. The data layer on preconditions (F1_PLAN §3)

`adopt.ts`, `create.ts`, `culinary.ts`, `drafts.ts`, `indexes.ts` and the Mep commit move their checks from inside transactions to the core's preconditions, the pattern F1 proved on one adoption (F1-17). Behaviour unchanged; their existing tests unchanged and passing; new tests for interleaved writers on each.

### W2. Native, bounded file intake and Mep reading (obligation 2; D163)

1. **Chosen files opened by the core**: the native dialog gains purposes *Open a Mep export* and *Add files*; the core reads the chosen file itself, once (the F1 grant pattern).
2. **Mep export read natively and streamed**: the core lists the zip, streams `data.json` to the page in bounded pieces (or parses it natively and sends rows in batches), and copies each media file straight into the content store, hashing as it goes. No export or media bytes are held whole in the page.
3. **Space checked on the disk** (the core reports free space), not by the browser's estimate (F1 known limitation).
4. **Adding media from the page** goes the same native way; anything that must come from the page is sent in bounded pieces, with memory measured end to end (as F1's memory journey).
5. **Measured**: the memory journey extended to a Mep export with 1 GB of media: peak whole-tree memory stays within the F1 correction's bounds (§4, F2-6).

### W3. Recovery-copy retention (obligation 1; D163)

Settings lists every recovery copy (pre-upgrade and before-restore): when, why, size, media it keeps. Removal only by an explicit, confirmed action per copy, never automatic, never to reclaim space silently; media released by the next cleanup only after removal. A copy that can't be read is shown as such and blocks cleanup, as now. The policy wording is F2-Q5.

### W4. Migration completeness (D152; `GUS_MIGRATION.md`), then the checkpoint

1. **A per-table register** (`GUS_MIGRATION.md` gains §7.1): for each of Mep v14's 43 tables (`MEP_V14_TABLES`) and every settings key, its category at the Notebook release (fully mapped, mapped with uncertainty, legacy with the release that will map it, intentionally omitted with a reason, blocking), with the uncertainty it creates. Proposed treatment in F2-Q3.
2. **New mappings in F2**: menus, menu dishes and section assignments (with W5); plating and label photos linked to their records; settings already planned (§4.7). Everything else stays legacy as the register says, readable in From Mep, with ids, provenance, relationships and restriction, in every backup, and mappable later without re-importing Mep (D152, S-15).
3. **Explicit uncertain, deferred, unsupported and legacy treatment**: every one of these says so in the report and on the related record, never silently; **temporary legacy** (to be mapped in a named later step) is distinguished from **permanent legacy** (no planned feature).
4. **Provenance and restriction** checked over every new mapping: restriction never loosened (blocking), provenance and Mep ids kept in `importMap`.
5. **Verification and recovery**: semantic checks for the new mappings (§9 of the contract); kill points through the native read and the commit (interrupted import leaves the working notebook untouched or completes on restart, S-14 a); safe refusal of malformed, oversized, newer or damaged input before anything is written; the 14 schema fixtures plus a menu-rich fixture; deterministic ids across runs.
6. **The report**: per-table accounting matches the register exactly; a test fails if any table, field or setting is unaccounted for.

### W5. Library completeness

The record kinds the Notebook release names, editable, with the existing reading pages kept.

1. **Preparations**: rename, aliases, type, tags; archive and restore (hidden from lists and search, kept in backups, still resolvable where referenced).
2. **Formulations**: archive and restore; the rest exists.
3. **Ingredients**: edit name, aliases, allergens (with "not recorded" kept distinct from "none", D70), density, unit weights, yield loss; archive.
4. **Products** (always workplace): read and edit, linked to ingredients and suppliers; **suppliers** as readable, editable records without administration (F2-Q2).
5. **Dishes and dish lines**: create, edit and remove, through one rules module (the five dish-line rules; rule 4 with menus); restriction per dish; plating photo shown.
6. **Menus** (scope F2-Q1): menus with dishes by course, restriction, days and services as recorded; section assignments kept by `dishLineId`; reading and editing; **no costs or GP shown** (D152; Mep DECISION 54).
7. **Deletion**: only for records nothing refers to, confirmed, with undo; otherwise archive (F2-Q6).
8. Every flow states its tap count (CLAUDE.md), stays within 48 px targets, and confirms itself (visible feedback).

### W6. Search (S4's search part)

1. **One search** across preparations, formulations, ingredients, products, suppliers, dishes and menus, and the readable text of legacy records (scope F2-Q4): names and aliases first, then contents (ingredient lines as written, method text, notes).
2. **Results say why** they matched (name, alias, ingredient, method), grouped by kind, restriction marks shown; archived records only on request.
3. **Ranking fixtures**: exact name beats alias beats contents; scope kept; accents and plurals folded with the existing name rules (`domain/ingredients/names`).
4. **Index** in the core or a derived table, rebuilt after import and restore, updated on each commit; it's derived state, never authoritative.
5. **Performance at a representative size** (V-8, R-4): at least 5,000 records and 20,000 ingredient lines, first results under 100 ms on the desk and measured on the emulator; whole-table reads replaced where they don't scale (`library.ts → toArray()`).

### W7. Fluid layout foundations (session finding; design direction)

1. **An inventory** of every layout change by width (10 media queries, the composition `minWidths`, 3 container queries), each classified as a **structural transition** (the composition must change: shell navigation bar, rail, sidebar; collection and detail side by side or folded; recipe columns side by side or stacked) or **continuous adaptation** (should be fluid, not a step).
2. **Continuous adaptation made fluid**: content-driven sizing (intrinsic widths, `minmax`, `clamp`, flex-basis), flexible proportions instead of fixed splits, meaningful minimum and maximum widths for reading measure and controls, container queries where a component decides for itself. LooseLeaf's layout primitives and tokens first; new CSS follows CUBE (CLAUDE.md UI rules).
3. **Structural transitions kept few and deliberate**, each with a stated reason and threshold in content terms (rem); **no breakpoint added to compensate** for a rigid layout. A guard lists width media queries and fails on a new one without a recorded reason.
4. **The Library at intermediate desktop widths** first (the finding's example): list and record sharing space by proportion, controls that keep their size, no cramped toolbar; then the editor (its 6 px margin at the default window) and the shell rail.
5. **Resizing keeps context**: navigation, the open record, editing state, unsaved typing, focus and scroll position survive resizing across every structural transition (journeys resize mid-edit and check each).
6. Design changes stay within the approved identity (`GUS_DESIGN.md`); §7 there is revised with the classification. **Not a redesign.**

### W8. Desktop input and accessibility (F1_PLAN §8; D159)

Automated where valid, then one short foreground session (F2-Q8):
- A7 plain-text paste; A8 caret kept across windows; A1 accent by dead key and A4 Japanese composition **saved** (W3.7, W3.8).
- B5–B13 with Narrator on the Library and recipe: window names, row names with their words, removal says which, search results announced and distinguishable (with W6).
- 06B.3 §4: focus isn't lost when a pressed button becomes disabled; every screen has one main heading.
- The paste-responsiveness journeys stay; the paste incident's capture instructions (DEVICE_CHECKS §14) apply to every manual session.

### Verification and report

Full automated run (Vitest, Rust, e2e with axe, the memory journey), the per-table accounting test, interrupted-import runs, search performance, resize journeys, and the foreground session; a completion report for review, with evidence retained (obligation 7 applies from the first real-data step onwards).

## 4. Acceptance criteria

Each is met only with its evidence; deferred items are never recorded as passed (D162).

| # | Criterion | Evidence |
| --- | --- | --- |
| F2-1 | **Every Mep table, field and setting** is in the register with one category; the import's accounting matches it exactly for all 14 schema fixtures and the menu-rich fixture; an unaccounted field fails a test | `GUS_MIGRATION.md` §7.1; accounting test |
| F2-2 | Menus, menu dishes and section assignments **imported** with restriction, days, services and dish lines kept; orphans legacy with reason | Fixtures; semantic checks |
| F2-3 | **Restriction never loosened** and provenance kept for every output, new mappings included; a loosening blocks | Restriction tests over all fixtures |
| F2-4 | Temporary and permanent **legacy** distinguished, readable in From Mep with ids, provenance, relationships and restriction; in backups; mappable later without re-import (S-15 with a representative test feature) | Tests; S-15 run |
| F2-5 | **Interrupted import** at each kill point leaves the working notebook untouched, or completes on restart; malformed, newer, oversized and damaged input refused before writing (S-14 a) | Kill tests; refusal tests |
| F2-6 | **Bounded memory**: importing a Mep export with 1 GB of media, and adding 1 GB of files, keep whole-tree peak memory within 1.5× the F1 correction's backup peak, and no export or media bytes are held whole in the page | Memory journey; page-fetch spy |
| F2-7 | Disk space checked natively before import; refusal says how much is needed | Test |
| F2-8 | **Recovery copies** listed with when, why and size; removed only by confirmed action; never automatically; media kept until removal | Tests; journey |
| F2-9 | Preparations, formulations, ingredients, products, suppliers, dishes, dish lines and menus **created, edited, archived and restored** as F2-Q1, Q2 and Q6 decide; deletion only when unreferenced, with undo | Journeys; data tests |
| F2-10 | Dish-line rules 1–5 enforced on every write and on import | Rules tests |
| F2-11 | **Search**: ranking fixtures pass (exact beats alias beats contents; scope kept); reasons shown; restriction marks shown; archived only on request | Fixtures; journeys |
| F2-12 | Search first results under 100 ms at 5,000 records and 20,000 lines on the desk; measured on the emulator (not device evidence) | Measurement |
| F2-13 | **Fluid layout**: every width-dependent change classified; continuous adaptation has no step changes across 600–1600 px in the Library, editor and shell (checked by screenshots at 20 px intervals for layout jumps other than the stated structural transitions); no new width media query without a recorded reason (guard) | Inventory; screenshot sweep; guard |
| F2-14 | **Resizing keeps context**: navigation, open record, edit state, unsaved typing, focus and scroll survive every structural transition | Resize journeys |
| F2-15 | All journeys pass with axe at phone and desk widths, light and dark, 200 % text, 48 px targets | e2e |
| F2-16 | A7, A8, A1 and A4 saved, B5–B13, 06B.3 §4: automated where valid; the rest in the foreground session | Journeys; DEVICE_CHECKS session with saved data compared |
| F2-17 | Data-layer writes use preconditions; interleaved writers decide again from fresh reads; no behaviour change | Tests |
| F2-18 | Build records carry built and packaged hashes and their relationship; installed binaries checked against them | Record; check |
| F2-19 | Install and isolation journeys can't use retained manual-session data; e2e failures classified (worker, application, assertion), worker terminations investigated, not rerun into a pass | Guard; runner summary |
| F2-20 | Domain, core, F1 and S1–S2.1 tests pass unchanged (or changed assertions listed with reasons) | Full run |
| F2-21 | F9 feasibility note written | Note |

## 5. Dependencies

| Dependency | For | State |
| --- | --- | --- |
| F1 accepted | All | Done (D165) |
| Decisions F2-Q1 to F2-Q6 | W4, W5, W6, W3 | §6; Q1–Q3 needed before W4 |
| Synthetic fixtures, including a new menu-rich one | W4 | Made in F2 (no real data) |
| A real Mep backup copy, read-only, local | Optional rehearsal (F2-Q7) | Not authorised; not needed for acceptance |
| Foreground session, about 45 minutes | W8 | Louis's authorisation (F2-Q8) |
| The emulator | Search and memory measurements on Android (not device evidence) | Available |
| Physical Android, Apple hardware | Nothing in F2 | Deferred (D158, D145) |
| LooseLeaf-UI | W7 primitives; upstream candidates noted | Installed; changes upstream are Louis's |

## 6. Decisions needed before or during F2

Each with a recommendation. Q1–Q3 are needed before W4.

| # | Decision | Recommendation |
| --- | --- | --- |
| **F2-Q1** | **Menus at the Notebook release**: what is editable | Menus with dishes by course, restriction, days and services as recorded, read and edit. **Section assignments imported and kept**, shown read-only on the menu, edited when sections arrive (F5). Prices and GP targets kept as data, not shown (D152) |
| **F2-Q2** | **Suppliers** | Readable and editable records linked from products; no ordering or administration (D152) |
| **F2-Q3** | **Per-table treatment** of the 29 unmapped tables | *Mapped in F2*: menus, menuDishes, menuSectionAssignments. *Temporary legacy, mapped in F3*: notes `inbox` and `kitchen` (captures). *Temporary legacy, mapped in F8*: notes `attempt`, `journal`. *Temporary legacy, mapped with FPU steps*: techniques, techniqueVariants, methodTemplates, techniqueKitchenNotes (techniques as records), sections, sectionItems, services, shiftPatterns, events, eventServices, equipment, checklists, checklistRuns, houseRules, sheets, sheetItems, timings, partRuns, batches, stockCounts (F4–F7). *Temporary legacy after FPU* (D152): orderDrafts, wasteEntries, weeklyGoals. *Decide*: collections (with S4 subjects, after FPU) and wordListEntries (map in F2 if the step reader uses them; else legacy). Every one readable in From Mep meanwhile |
| **F2-Q4** | **Search scope** | Library records and their contents, plus legacy records' readable text marked as legacy; restricted records included (search is local); archived on request |
| **F2-Q5** | **Recovery-copy retention policy** | Keep every copy until the chef removes it; show total space; suggest (never perform) removing copies older than the latest two of each kind; removal confirmed per copy |
| **F2-Q6** | **Archive and deletion** | Archive for every kind (reversible); deletion only when nothing refers to the record, confirmed, with undo; never for imported records with legacy links unless the chef confirms seeing them |
| **F2-Q7** | **A real-backup rehearsal** during F2 | Recommended once near the end: local, read-only, on a scratch test installation, from a copy outside the repository; report kept locally, redacted for review; **evidence retained** (obligation 7). Engineering validation only, not migration (A-12). Needs explicit authorisation |
| **F2-Q8** | **Foreground session** for W8 | About 45 minutes at the end, recorded builds, synthetic data, saved data compared with what's reported |
| **F2-Q9** | **LooseLeaf changes** | Fluid primitives that prove general go to LooseLeaf as candidates (GUS_ARCHITECTURE §10), at Louis's discretion; Gus keeps local blocks meanwhile |

## 7. Estimate

**Provisional planning ranges (±50 %), in the units of `FPU_RECONCILIATION.md` §8** (one unit: S2 and S2.1's implementation, about four days elapsed including reviews).

| Work | Units |
| --- | --- |
| W0 Obligations, F9 note | 0.15–0.25 |
| W1 Preconditions | 0.25–0.35 |
| W2 Native bounded intake and Mep reading | 0.35–0.5 |
| W3 Recovery-copy retention | 0.1–0.2 |
| W4 Migration completeness | 0.5–0.75 |
| W5 Library completeness, menus | 0.75–1.1 |
| W6 Search | 0.35–0.5 |
| W7 Fluid layout foundations | 0.3–0.5 |
| W8 Desktop input and accessibility | 0.15–0.25 |
| **Implementation** | **2.9–4.4** |
| Verification (automated, measurements, report) | 0.5–0.75 |
| **F2 agent work** | **about 3.4–5.1** |
| Louis | about 4–6 hours: decisions (1 h), checkpoint review (1 h), foreground session (45 min), completion review (1–2 h); plus the optional rehearsal (30 min) |
| Elapsed | about 3–5 weeks, one agent in sessions, with the checkpoint and reviews |

**Why higher than F1_PLAN §10 (1.5–2 + 0.5)**: that figure assumed the S1–S2.1 Library needed porting only. The survey found menus and search absent, editing missing for most record kinds, and no archive; and F2 now carries native bounded import, retention, fluid layout and the desktop checks (D163, D165).

**Effect on the Notebook release** (F1_PLAN §10: about 9.5–12 units): about **11.5–14.5 units**; elapsed from F1's authorisation about **9–13 weeks**. Physical Android remains outside the development estimate and blocks Android adoption (D158).

**Ways to reduce, if wanted** (each a decision, none recommended by default):
- Menus read-only at the Notebook release, editing in F6 (saves about 0.2).
- Search over names and aliases only, contents later (about 0.15).
- Products and suppliers read-only (about 0.1).

## 8. Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Native zip streaming of Mep exports is harder than expected (fflate in the page today) | W2 slips | Rust zip crate already in use for backups; the reader is strict and tested |
| Search performance over Tauri messages (R-4) | Slow Library | Index in the core; measured early in W6 |
| Fluid layout work grows into redesign | Delay, unapproved change | Inventory and classification first; Library and editor only; GUS_DESIGN §7 revised, identity unchanged |
| Menu and section semantics need operations (F5) | Partial menus | Q1: assignments kept, edited in F5 |
| Precondition port changes behaviour | Regressions | Behaviour tests unchanged and run before and after |
| Worker termination recurs | Unreliable evidence | Classified and investigated (W0) |
| A real-data surprise found late | Rework before release | Optional rehearsal near the end of F2 (Q7); otherwise at release verification |

## 9. What F2 leaves for later

- **Capture** (F3), including mapping Mep's inbox and kitchen notes.
- **Techniques and reference notes as records** (FPU), **journal and enquiry** (F8).
- **Operations** (sections, sheets, timings, batches, stock: F4–F7) and **costing, GP, suppliers' administration, waste** (after FPU, D152): legacy until then.
- **Checked transfer** (F9; only its feasibility note here).
- Subjects and collections beyond search (after FPU).
- Every deferred verification of D158, D162 and D163, and the adoption gates of D161 and D165.
