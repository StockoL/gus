# Gus: migration, integrity and recovery contract

**Status**: approved, 1 Dec 2026, as amended by the architectural approval directive (Part IV). Decisions: D117 (migration), D118 (backup and portability), D120 (professional trial and authoritative notebook).
**Authorised now**: documentation only.

> **Historical since D168 (14 Dec 2026).** Mep compatibility is retired: Gus no longer imports Mep, and the import described here has been removed from the code (`reports/H-CONSOLIDATION.md`). This contract is kept as written, as the record of what was required and built until then (the final implementation is tagged `gus-mep-migration-final`). Its general parts still apply through other documents: backup and restore (`GUS_BACKUP_FORMAT.md`), recovery copies, restriction and provenance (`GUS_ARCHITECTURE.md`). The professional trial (§13) starts from a native notebook, not a Mep backup.

Part of `docs/gus/`.

## 1. Principles

*Tauri selected (D157, 11 Dec 2026): the contract below stands. Where it names Dexie or the web origin, read the permanent application's SQLite transaction and its own installation (`F1_PLAN.md` §5).*

1. **Mep and its data stay untouched.** Gus runs on its own origin and reads only Mep **backup files**. Nothing in Gus opens or changes Mep's database, keys or service worker.
2. **Meaning is preserved, not just rows.** Migration preserves culinary meaning, provenance, restrictions, relationships and practical usefulness. Row counts alone don't show success (directive §33).
3. **Nothing is invented.** Where Mep didn't establish something, Gus records "not recorded", "unknown" or "unclassified", and keeps the original information with a note on its limits. This covers provenance, classification, development state, yields, ownership, evidential continuity and production resolution (directive §35).
4. **Restrictions are never loosened.** Every output of every transformation is at least as strict as its sources. This is verified, and a failure blocks the import (§6).
5. **The working notebook is never put at risk.** A candidate notebook is prepared and verified before it becomes authoritative (§8).
6. **Every source record is accounted for.** Each one is mapped, mapped with stated uncertainty, preserved as legacy, intentionally omitted, or reported as a blocking problem (§7).

## 2. Supported inputs and compatibility

**The compatibility component.**
- Mep's upgrade code, frozen at the baseline tag `mep-baseline-2026-12` (the commit is recorded in `src/data/mepImport/legacy/BASELINE.md`), lives in `src/data/mepImport/legacy/` with its tests. It consists of:
  - `migrations.ts → ROW_FIXES` and `upgradeRow`;
  - `linkAssignmentsToLines`;
  - `markWorkplaceV14`;
  - `readExport`'s checks.
- It turns any supported backup into v14 rows exactly as Mep would.

| Input | Handling |
| --- | --- |
| `mep-export`, `formatVersion 1`, `schemaVersion` 1–14 | Supported. **Each of the 14 schema versions has an automated fixture test** (directive §34). Versions with important structural changes have richer fixtures: v4 (step parts), v5 (unit weights), v8 (dish kitchens), v9 (menu days), v10 (dish lines and assignments), v11 (allergens not recorded), v12 (workplace flags), v13 (journal), v14 (workplace marks on notes and media) |
| A supported schema containing an **unexpected table** | Accepted with a warning. Its rows are preserved as legacy records with reason `unexpected-table`. This is different from an unsupported or malformed input |
| Unknown `formatVersion`, `schemaVersion` > 14, a damaged zip, missing `data.json`, rows without keys, missing media files | Refused with a stated reason. Nothing is written |
| Mep's live database | Not supported, by design |

**Rules**
- **The original backup is kept independently** (directive §34). The import run records the archive's logical hash (§8.4). The chef keeps the file.
- The importer can also keep an encrypted copy as an artefact of the import run. This is optional and recommended for the trial import. It's included in complete backups.
- **Two representations are kept apart**: the backup's original contents, and the v14 rows after normalisation. The report lists the changes Mep's upgrade code made, such as v10 assignment linking and v14 tightening of workplace marks.
- **If Mep changes its schema or backup meaning in a maintenance fix**, compatibility is updated deliberately: new fixtures, a new frozen copy and a new supported range. An unfamiliar future schema is never accepted silently.

## 3. Pipeline

```
 read ─► verify ─► normalise (frozen v14 code) ─► map (pure, deterministic) ─► stage ─► verify staged ─► commit ─► verify after ─► report
                                                                               └──── staging database ────┘ └─ one locked transaction ─┘
```

1. **Read.** The zip is streamed. Media bytes are hashed while they're read.
2. **Verify.** The format checks in §2.
3. **Normalise.** The frozen compatibility component.
4. **Map.** A pure, **deterministic** function: `mapMepV14(tables, options) → { records, legacyRecords, importMap, review }`.
   - Generated identities are deterministic: UUIDv5 from the Mep id plus the role, for records created by splitting a Mep row (directive §46).
   - Mep UUIDs are kept wherever an entity maps one to one.
5. **Stage.** Records and media go into a staging database (GUS_ARCHITECTURE §8.6).
6. **Verify staged.** Integrity checker; counts; media hashes; effective restrictions (§6); semantic checks (§9).
7. **Commit.** Inside a Web Lock: a verified recovery path is established, then the working database is replaced in one transaction, and the indexes are rebuilt.
8. **Verify after.** The working database is re-read and compared with the staged expectations.
9. **Report.** A technical report and a review for the chef (§10).

The lifecycle state is recorded at each step in `importRuns` (§8).

## 4. Mapping

`importMap` records, for every Mep id, the Gus record and the element it became.

### 4.1 Culinary core

| Mep | Gus | Rule |
| --- | --- | --- |
| `components` | `preparations` | Name, aliases, type (`preparation-types`), tags |
| `variations` | `formulations` | §4.2 |
| `versions` | `formulationRevisions` | Ordered by **recorded ancestry** (`parentId`), not by date (directive §35). `changeKind: 'import'`, `changeNote` kept. `currentVersionId` → `adoptedRevisionId`: Mep's current saved version becomes the adopted revision **for continuity**; `changeKind: 'import'` and `adoptedBy: null` distinguish it from an adoption made in Gus, and `adoptedAt` holds when it was saved in Mep. **Adoption is never invented** (D100, S1 D-2): a variation with no versions gets no revision; one whose current version wasn't recorded keeps its versions with none adopted. Both stay readable and available for development, and can't be in force until a revision is adopted. Versions with no parent are roots, in date order only as a tie-break |
| `lines` | Embedded `IngredientLine` (one unnamed group) | Quantity per §5. `prepNote` → `state`. `basis: null`. Product kept. Component → live `preparation` reference |
| `steps` | Embedded `MethodStep` | Text, readings and `confirmed` kept. Component references → preparation references |
| Empty variation | A formulation with **no revision** and no adopted revision (D122) | Readable and available for development; never in force until a revision is adopted. Reported |
| — | Drafts | None created (Mep had none) |

**Element identity across revisions** is conservative (directive §35). The importer walks each variation's ancestry.

| Element | Same id when… | Otherwise |
| --- | --- | --- |
| Line | Same target, **and** same quantity and prep note, **and** that target appears only once in both versions | A new id. Changed lines are new elements |
| Step | **Identical text** after whitespace normalisation | A new id. Position alone never establishes continuity |

- Every Mep line and step id stays in `importMap`, so nothing referring to an old element is lost.
- **No evidential continuity is inferred from ambiguous matches.** Comparison shows them as removed and added.

### 4.2 Variation → formulation (directive §35)

| Mep | Gus | Rule |
| --- | --- | --- |
| `workplace` (v14 mark) | `restriction` | §6. **Never inferred from `source`** |
| `source` (`house`, `mine`, `book`, `idea`) | `legacy.sourceCategory` (kept, shown as "Recorded in Mep as: a house recipe / “Mine” / from a book / an idea"). `mine` → `personalPractice: true`; the others → `null` (D123) | **Not** turned into restriction or development state. "Mine" establishes personal practice only: it never loosens the restriction, which still comes from Mep's `workplace` mark |
| `kitchenId` | `kitchenId` (kitchen association) | |
| `sourceDetail` | A **separate Source** for each formulation: `kind: 'unknown'`, `title` = the original text; and `attributionText` kept verbatim on the formulation | Identical strings are **not** merged. Possible duplicates are listed as suggestions (directive §38) |
| `forkedFromId` | `derivedFrom: { formulationId, revisionId: null, relation: 'copy' }` | The revision at fork time is unknown, so it stays `null` |
| `idea` | `development: null` | Not invented as "experimental". The legacy category is shown |
| `baseYield` | The **adopted revision** gets `yield` with provenance `mep-variation-level` and a note that "Mep recorded yield for the recipe, not per version". Earlier revisions get `yield: null` plus uncertainty `unknown-yield` | Never claimed as verified for every revision |
| `status` (`draft` / `ready`) | `legacy.readiness` kept; suitability recalculated by Gus's rules | **Differences are reported** (§10), for example "ready in Mep, not schedulable in Gus: step 3 has no time" |
| `note` | `note` | |
| `suggestedToChef` | Legacy record linked to the formulation | |

**Formulations in force** (directive §36):
- Where a preparation has exactly one eligible formulation for a kitchen, Gus resolves it normally. No choice record is needed. Imported formulations are eligible under the **Mep compatibility rule** (D100): development not recorded is preserved as not recorded, and a recipe recorded in Mep as an idea never becomes a default. Mep's `status: ready` (the step reader had read every step) is not evidence of culinary maturity.
- Wherever explicit selection is needed (several eligible, or none eligible), the formulation Mep's `getVariationInUse` would have picked is stored as a **suggestion** (`formulationChoiceSuggestions`, origin `mep-import`), provided it has an adopted revision. It is **never** adopted as a choice.
- **The review puts operationally relevant choices first**: preparations on current menus, section lists or recent sheets. Historical and rarely used preparations don't have to be reviewed before release.

### 4.3 Dishes and menus

| Mep | Gus | Rule |
| --- | --- | --- |
| `dishes` | `dishes` | Mep's "No kitchen" → `null`. Plating photo → media record. `workplace` → restriction |
| `dishComponents` | `dishLines` | The five rules are checked |
| `menus`, `menuDishes` | Same (schema 6, F2 W4) | Restriction, days, services, prices, GP targets. Service ids are kept as Mep ids until services arrive (FPU); a menu dish whose menu or dish is missing → legacy, reason `orphan` |
| `menuSectionAssignments` | Same | Orphans (`dishLineId: null` after Mep's v10 upgrade, or a menu dish or line that is missing) → legacy, reason `orphan`, linked to the menu dish |

Field by field, the register in §7.1 is authoritative; these tables summarise it.

### 4.4 Knowledge

| Mep | Gus | Rule |
| --- | --- | --- |
| `ingredients` | Same | `allergens: null` stays not recorded. Density, unit weights and yield loss kept |
| `products`, `suppliers` | Same | Always workplace |
| `techniques`, `techniqueVariants`, `methodTemplates` | Technique, variants, templates | |
| `techniqueKitchenNotes` | WorkplacePractice (kitchen + technique) | Always workplace. Reported as **tightened** |
| `collections` | Personal collections | |
| `listValues` | Same (`component-types` → `preparation-types`) | |
| `wordListEntries` | Reader word list | |

### 4.5 Captures, journal and media (directive §39)

| Mep `notes.kind` | Gus | Rule |
| --- | --- | --- |
| `inbox` | `captures`, open | |
| `kitchen` | `captures`, organised, `about` the kitchen | |
| `attempt` | `journalEntries`, **unclassified**, `about` the formulation and preparation | Never classified by the importer (DECISION 75) |
| `journal` | `journalEntries` | Kinds kept. Hypothesis `confirmed` is shown as **supported**, and the history records "Recorded in Mep as: confirmed". `open` and `ruled-out` kept. History is kept and gains "Imported from Mep" |

**Media**
- Every Mep media row becomes **its own MediaRecord**, keyed to bytes by SHA-256. Rows that share bytes share a blob but keep separate records (directive §39).
- `provenance.originality: 'mep-stored-copy'`. Mep shrank photos when it saved them (`shrinkPhoto`), so they're **never described as full-resolution originals**.
- **Every media reference and its bytes are verified**: present, hash matches, size matches.
- Note links become associations (`createdBy: 'import'`). Links to a variation resolve to the formulation.

### 4.6 Operations (directive §40)

| Mep | Gus | Rule |
| --- | --- | --- |
| Kitchens, sections, services, shift patterns, events, equipment, checklists, checklist runs | Same | Original dates kept |
| `sectionItems`, `houseRules` | Same | Preparation ids |
| `sheets`, `sheetItems` | Sheets and tasks, **historical** | Old sheets aren't today's sheet. Imported tasks never appear as current work |
| `timings`, `partRuns` | Timing observations at **preparation level** (`formulationId: null`, `origin: 'mep-preparation-level'`) | Kept apart from new formulation-level observations. **Running parts aren't restarted**: an unfinished run is recorded as historical, "not finished when exported" |
| `batches` | Production batches without a resolution snapshot (`snapshot: null`, "recorded before snapshots existed") | **No snapshot is invented** from today's formulations |
| `stockCounts` | Dated counts | Never presented as current stock |
| `orderDrafts` | Orders with status **historical** | Never presented as instructions to order |
| `wasteEntries`, `weeklyGoals` | Same | |

### 4.7 Settings

| Key | Gus |
| --- | --- |
| `place` | The current kitchen, as a device preference |
| `workplace.review`, `workplace.unconfirmed` | **Restriction review flags** on the listed formulations; the setting is also kept as legacy (`superseded-setting`) |
| `backup` | Legacy until Gus has backup reminders (undecided) |
| `scale.<id>`, `portions.<id>`, `sectionList.<id>`, `label.initials` | Legacy until working quantities, sections and labels (FPU) |
| `tidy.kept` | Legacy, permanent |
| `hints.seen`, `library.recent`, `storage.persistence`, `storage.marker`, `firstRun.completedAt`, `equipment-bench-added`, `techniques-seeded` | **Intentionally omitted** (Mep interface, device and seeding state), listed in the report |
| Anything else | Legacy, `unmapped-field` |

Since F2 W4 the settings rules are the register's (§7.1, settings keys).

## 5. Quantities and ingredient names (directive §37)

| Mep | Gus |
| --- | --- |
| `quantity: n, unit: u` | `exact n u`. `text` is Mep's display form, with `textOrigin: 'derived'`. `measurement` is `rough` for DECISION 41 units, otherwise `measured` or `counted` by unit. **No extra precision is implied**: "250" stays 250, never "250.0 measured to the gram" |
| `quantity: null` | `unknown` |
| Rough units | Kept as written |
| Prep note | `state` (basis `null`) |

**Malformed ingredient names** ("Salt to taste", "Enough to cover"…) are reported as **suggested corrections** and never automatically renamed, merged or rewritten. A correction may belong to **one formulation** rather than to every record that uses the ingredient. Applying it makes a `correction` revision. The original revision and its evidence stay as they were.

## 6. Restrictions (directive §42)

**Mapping**: Mep `true` → `workplace`; `false` → `personal`; `null` → `unknown`.

**Records with no Mep mark take the strictest rule that applies**:

| Record | Restriction |
| --- | --- |
| Products, sheets and their photos, label photos, workplace practices | Workplace |
| Journal entries | The restriction of their note |
| Sources made from `sourceDetail` | The strictest of the formulations citing them; **unknown** where identity or workplace status is uncertain |
| Legacy records | The strictest of the source row and its related record |
| Associations | The strictest of both ends, for disclosure purposes |

**Verification** (blocking):
1. Compute each Mep record's **effective** restriction with the frozen v14 rules (`strictest`, `effectiveMediaWorkplace`, `isInherentlyWorkplace`).
2. Compute each Gus output's effective restriction. This covers **every output of a one-to-many transformation**: a variation becomes a formulation, revisions, a source and associations.
3. Every Gus output must be **equal or stricter**. Anything looser blocks the import, and the report names it.
4. Tightenings are listed.

The same checks are part of restore, sync merge and every disclosure payload (GUS_ARCHITECTURE §7.4).

## 7. Accounting for every record: categories and legacy preservation (directive §44)

Every source row and field falls into **exactly one** category:

| Category | Meaning |
| --- | --- |
| **Fully mapped** | Has a Gus equivalent with the same meaning |
| **Mapped with historical uncertainty** | Mapped; limits recorded (yields, legacy categories, preparation-level timings, batches without a snapshot, derived text) |
| **Preserved as legacy** | No natural Gus equivalent yet; kept in the From Mep area |
| **Intentionally omitted** | Non-essential interface or device state (§4.7), listed |
| **Blocking** | Prevents the import (malformed input, a loosened restriction, a media mismatch, an integrity failure) |

**Legacy record**

```ts
interface LegacyRecord {
  id: Id; importRunId: Id;
  sourceTable: string; sourceId: string | null;
  reason: 'unexpected-table' | 'unmapped-field' | 'orphan' | 'superseded-setting' | 'no-equivalent';
  data: unknown;                 // raw Mep JSON
  related: RecordRef | null;
  restriction: Restriction;
  state: 'unreviewed' | 'kept' | 'resolved' | 'archived' | 'deleted';   // tombstoned when deleted
  resolution: string;
}
```

- **"Resolved" and "deleted" are different states.** "Resolved" means its information was dealt with. "Deleted" is permanent removal, chosen by the chef with confirmation. Archive, retention and deletion rules apply to legacy records and their media, as for any record.
- **The From Mep area** (Settings): items grouped by category and reason. Each is readable in plain words, with **Open related record**, **Keep**, **Mark resolved**, **Archive** and **Copy as text**.
  - The related record shows a quiet note.
  - Export as JSON and CSV.
  - Included in every backup.
  - No badges or reminders elsewhere.
- **Not a substitute for migration**: keeping something as raw legacy data doesn't count as migrating it.
  - **Essential culinary and operational records must work in ordinary Gus functions before release.**
  - During reconstruction, legacy can be temporary while a feature is still unbuilt, as long as each rehearsal names it (§11).
- **Completeness check.** Every field in the backup is compared against the mapping specification, so unexpected fields can't vanish.
- **Planned, permanent and unclassified are kept apart** (F2 W4 review). Each legacy record carries `plannedFor`: the step planned to map it, `undecided`, null for deliberately permanent legacy (a decision the register records) or an orphan, or `unclassified` for anything the register doesn't name (an unexpected table, field or settings key). Unclassified material is kept whole, reported under "Not yet classified", and described as "kept until it's reviewed"; it is never described or counted as a decision not to map it.

### 7.1 Migration register

<!-- Generated from src/data/mepImport/register.ts by register.test.ts (GUS_WRITE_REGISTER=1). Edit the register, not this section. -->

Mep v14 has 43 tables: 17 mapped (settings by key), 26 kept whole as legacy until a named step. Every field of each has one treatment; a test fails if a fixture holds a table, field or settings key not listed here.

Treatments: **mapped**; **uncertain** (mapped with its limits recorded); **legacy** (kept as Mep held it, linked to the Gus record); **relation** (a reference in a table kept whole: kept, and resolved to the Gus record where the target was mapped); **omitted** (with the reason).

Planned: the step planned to map it; **undecided** (where it belongs is still to be decided); **permanent** (a decision recorded here to keep it only as Mep held it). Anything this register doesn’t name (a table, a field or a settings key) is kept whole as **unclassified**: Gus didn’t expect it, and nothing is decided about it until it is reviewed. Unclassified material is never treated as permanent.

#### Tables

| Mep table | Gus | Kind | Planned | Rows |
| --- | --- | --- | --- | --- |
| `kitchens` | kitchens | mapped | — | Each kitchen; Mep’s built-in “No kitchen” becomes no kitchen (null) |
| `listValues` | listValues | mapped | — | Each value; the list `component-types` is called `preparation-types` |
| `ingredients` | ingredients | mapped | — | Each ingredient; names holding an amount are suggested corrections, never renamed |
| `products` | products | mapped | — | Each product; always workplace; its label photo is always workplace |
| `suppliers` | suppliers | mapped | — | Each supplier; always workplace |
| `media` | mediaRecords + content store | mapped | — | Every row its own media record; bytes stored once by SHA-256 and verified; Mep’s stored copies, not originals |
| `components` | preparations | mapped | — | Each component |
| `variations` | formulations (+ a source) | mapped | — | Each variation (§4.2) |
| `versions` | formulationRevisions | mapped | — | Each version, in recorded ancestry; a version of no variation is kept as legacy (orphan) |
| `lines` | ingredient lines in a revision | mapped | — | Each line, an element of its version’s revision; element ids kept only where continuity is certain |
| `steps` | method steps in a revision | mapped | — | Each step, an element of its version’s revision; same id only for identical text |
| `dishes` | dishes | mapped | — | Each dish |
| `dishComponents` | dishLines | mapped | — | Each dish line; the five dish-line rules checked |
| `menus` | menus | mapped | — | Each menu (F2-Q1) |
| `menuDishes` | menuDishes | mapped | — | Each dish on a menu; restriction is the menu’s |
| `menuSectionAssignments` | menuSectionAssignments | mapped | — | Each assignment, by dish line; one Mep’s v10 upgrade couldn’t match to a line (dishLineId null) is kept as legacy (orphan), linked to its menu dish |
| `notes` | legacy: captures (inbox, kitchen) in F3; journal entries (attempt, journal) in F8 | legacy | F3 | Each note; `inbox` and `kitchen` planned for F3, `attempt` and `journal` for F8 (per row) |
| `techniques` | legacy | legacy | FPU | Each technique |
| `techniqueVariants` | legacy | legacy | FPU | Each variant |
| `techniqueKitchenNotes` | legacy | legacy | FPU | Each note; always workplace |
| `methodTemplates` | legacy | legacy | FPU | Each template |
| `sections` | legacy | legacy | FPU | Each section |
| `sectionItems` | legacy | legacy | FPU | Each item on a section’s list |
| `checklists` | legacy | legacy | FPU | Each checklist |
| `checklistRuns` | legacy | legacy | FPU | Each day’s ticks |
| `services` | legacy | legacy | FPU | Each service |
| `shiftPatterns` | legacy | legacy | FPU | Each pattern |
| `events` | legacy | legacy | FPU | Each event |
| `eventServices` | legacy | legacy | FPU | Each service time of an event |
| `equipment` | legacy | legacy | FPU | Each piece of equipment |
| `houseRules` | legacy | legacy | FPU | Each rule |
| `sheets` | legacy | legacy | FPU | Each sheet, historical; always workplace |
| `sheetItems` | legacy | legacy | FPU | Each task, historical; always workplace |
| `timings` | legacy | legacy | FPU | Each timing, preparation level |
| `partRuns` | legacy | legacy | FPU | Each run, historical (never restarted) |
| `batches` | legacy | legacy | FPU | Each batch, without a snapshot |
| `stockCounts` | legacy | legacy | FPU | Each dated count |
| `orderDrafts` | legacy | legacy | after FPU | Each draft, historical |
| `wasteEntries` | legacy | legacy | after FPU | Each entry |
| `weeklyGoals` | legacy | legacy | after FPU | Each goal |
| `collections` | legacy | legacy | undecided | Each collection, until its relationship with knowledge organisation is settled |
| `wordListEntries` | legacy | legacy | F4 | Each word (F2_PLAN: chef words for the step reader) |
| `settings` | by key (below) | mapped | — | Each key by its own rule |

#### Fields

**`kitchens`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `name` | mapped | name |
| `archived` | mapped | archived |
| `sheetName` | legacy | the kitchen’s word for its sheet; kept until sheets arrive (FPU) |
| `builtIn` | omitted | the built-in “No kitchen” is null in Gus, not a record |
| `usualSectionId` | legacy | kept until sections arrive (FPU) |

**`listValues`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `list` | mapped | list (component-types → preparation-types) |
| `kitchenId` | mapped | kitchenId (“No kitchen” → null) |
| `value` | mapped | value |
| `order` | mapped | order |
| `hidden` | mapped | hidden |
| `mergedIntoId` | legacy | kept for history: Mep had already moved every reference to the merged value |

**`ingredients`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `name` | mapped | name |
| `aliases` | mapped | aliases |
| `kind` | mapped | kind |
| `allergens` | mapped | allergens (null stays “not recorded”) |
| `density` | mapped | density |
| `unitWeights` | mapped | unitWeights |
| `yieldLossPercent` | mapped | yieldLossPercent |

**`products`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `ingredientId` | mapped | ingredientId |
| `kitchenId` | mapped | kitchenId |
| `supplierId` | mapped | supplierId |
| `brand` | mapped | brand |
| `pack` | mapped | pack |
| `contains` | mapped | contains |
| `mayContain` | mapped | mayContain |
| `labelPhotoId` | mapped | labelPhotoId (the media record, linked) |
| `checkedOn` | mapped | checkedOn |
| `price` | mapped | price (kept, not shown) |
| `priceDate` | mapped | priceDate |

**`suppliers`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `kitchenId` | mapped | kitchenId |
| `name` | mapped | name |
| `contact` | mapped | contact |
| `cutOff` | mapped | cutOff |
| `minimumOrder` | mapped | minimumOrder |
| `deliveryDays` | mapped | deliveryDays |

**`media`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `type` | mapped | type |
| `workplace` | mapped | restriction (effective, never looser: own mark, notes, plating, label and sheet photos) |
| `file` | uncertain | bytes, by hash and size (Mep shrank photos when saving them) |

**`components`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `name` | mapped | name |
| `typeId` | mapped | typeId |
| `tagIds` | mapped | tagIds |
| `aliases` | mapped | aliases |

**`variations`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `workplace` | mapped | restriction (never inferred from source) |
| `componentId` | mapped | preparationId |
| `source` | uncertain | legacy.sourceCategory; “mine” → personalPractice true, else not recorded |
| `sourceDetail` | uncertain | a Source of its own (kind unknown) and attributionText, verbatim |
| `kitchenId` | mapped | kitchenId |
| `forkedFromId` | uncertain | derivedFrom (copy; revision at fork time unknown) |
| `status` | uncertain | legacy.readiness; suitability worked out by Gus |
| `baseYield` | uncertain | the adopted revision’s yield, marked as recorded for the recipe, not the version |
| `note` | mapped | note |
| `suggestedToChef` | legacy | a legacy record linked to the formulation (no Gus equivalent) |
| `currentVersionId` | uncertain | adoptedRevisionId, for continuity (changeKind import, adoptedBy null) |

**`versions`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `variationId` | mapped | formulationId |
| `parentId` | mapped | parentRevisionId |
| `changeNote` | mapped | changeNote |

**`lines`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `versionId` | mapped | the revision it belongs to |
| `ingredientId` | mapped | target (ingredient) |
| `componentId` | mapped | target (live preparation) |
| `productId` | mapped | target.productId |
| `quantity` | uncertain | quantity (exact; text derived from Mep’s display) |
| `unit` | uncertain | quantity unit |
| `prepNote` | mapped | state |
| `order` | mapped | position in the group |

**`steps`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `versionId` | mapped | the revision it belongs to |
| `order` | mapped | position |
| `text` | mapped | text |
| `parts` | mapped | parts (component references → preparation references) |
| `confirmed` | mapped | confirmed |

**`dishes`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `workplace` | mapped | restriction |
| `name` | mapped | name |
| `kitchenId` | mapped | kitchenId (“No kitchen” → null) |
| `description` | mapped | description |
| `platingPhotoId` | mapped | platingPhotoId (the media record, linked) |
| `platingSpec` | mapped | platingSpec |
| `tagIds` | mapped | tagIds |

**`dishComponents`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `dishId` | mapped | dishId |
| `componentId` | mapped | target (preparation) |
| `ingredientId` | mapped | target (ingredient) |
| `productId` | mapped | target.productId |
| `quantityPerPortion` | uncertain | quantityPerPortion (text derived) |
| `prepNote` | mapped | state |
| `inPrep` | mapped | inPrep |
| `order` | mapped | order |

**`menus`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `workplace` | mapped | restriction |
| `kitchenId` | mapped | kitchenId (“No kitchen” → null) |
| `name` | mapped | name |
| `typeId` | mapped | typeId |
| `status` | mapped | status |
| `starts` | mapped | starts |
| `ends` | mapped | ends |
| `copiedFromId` | mapped | copiedFromId |
| `days` | mapped | days |
| `serviceIds` | mapped | serviceIds (services are legacy until FPU; the ids resolve through the import map) |

**`menuDishes`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `menuId` | mapped | menuId |
| `dishId` | mapped | dishId |
| `courseId` | mapped | courseId |
| `order` | mapped | order |
| `price` | mapped | price (kept, not shown; D152) |
| `targetGpPercent` | mapped | targetGpPercent (kept, not shown) |

**`menuSectionAssignments`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | mapped | id (the same id) |
| `createdAt` | mapped | createdAt |
| `updatedAt` | mapped | updatedAt |
| `menuDishId` | mapped | menuDishId |
| `dishLineId` | mapped | dishLineId |
| `componentId` | omitted | a copy of the dish line’s component (Mep v10); the line is the reference |
| `ingredientId` | omitted | a copy of the dish line’s ingredient (Mep v10); the line is the reference |
| `sectionId` | mapped | sectionId (sections are legacy until FPU; the id resolves through the import map) |

**`notes`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `kind` | legacy | kept as Mep held it |
| `journal` | legacy | kept as Mep held it |
| `body` | legacy | kept as Mep held it |
| `workplace` | legacy | kept as Mep held it |
| `mediaIds` | relation | resolved to the Gus record of the media row |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `sectionId` | relation | resolved to the Gus record of the sections row |
| `links` | legacy | kept; each link resolved to its Gus record (variation → formulation) |

**`techniques`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `name` | legacy | kept as Mep held it |
| `aliases` | legacy | kept as Mep held it |
| `notes` | legacy | kept as Mep held it |
| `mistakes` | legacy | kept as Mep held it |
| `categoryId` | relation | resolved to the Gus record of the listValues row |
| `mediaIds` | relation | resolved to the Gus record of the media row |

**`techniqueVariants`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `context` | legacy | kept as Mep held it |
| `notes` | legacy | kept as Mep held it |
| `techniqueId` | relation | resolved to the Gus record of the techniques row |

**`techniqueKitchenNotes`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `notes` | legacy | kept as Mep held it |
| `techniqueId` | relation | resolved to the Gus record of the techniques row |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |

**`methodTemplates`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `steps` | legacy | kept as Mep held it |
| `techniqueId` | relation | resolved to the Gus record of the techniques row |

**`sections`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `name` | legacy | kept as Mep held it |
| `order` | legacy | kept as Mep held it |
| `hidden` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `mergedIntoId` | relation | resolved to the Gus record of the sections row |

**`sectionItems`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `par` | legacy | kept as Mep held it |
| `shelfPosition` | legacy | kept as Mep held it |
| `order` | legacy | kept as Mep held it |
| `sectionId` | relation | resolved to the Gus record of the sections row |
| `componentId` | relation | resolved to the Gus record of the components row |
| `ingredientId` | relation | resolved to the Gus record of the ingredients row |

**`checklists`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `kind` | legacy | kept as Mep held it |
| `items` | legacy | kept as Mep held it |
| `sectionId` | relation | resolved to the Gus record of the sections row |

**`checklistRuns`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `date` | legacy | kept as Mep held it |
| `ticked` | legacy | kept as Mep held it |
| `checklistId` | relation | resolved to the Gus record of the checklists row |

**`services`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `name` | legacy | kept as Mep held it |
| `order` | legacy | kept as Mep held it |
| `hidden` | legacy | kept as Mep held it |
| `iWorkThis` | legacy | kept as Mep held it |
| `windows` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `mergedIntoId` | relation | resolved to the Gus record of the services row |

**`shiftPatterns`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `start` | legacy | kept as Mep held it |
| `end` | legacy | kept as Mep held it |
| `days` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |

**`events`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `date` | legacy | kept as Mep held it |
| `name` | legacy | kept as Mep held it |
| `covers` | legacy | kept as Mep held it |
| `notes` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `replacesServiceId` | relation | resolved to the Gus record of the services row |
| `menuId` | relation | resolved to the Gus record of the menus row |

**`eventServices`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `name` | legacy | kept as Mep held it |
| `start` | legacy | kept as Mep held it |
| `end` | legacy | kept as Mep held it |
| `eventId` | relation | resolved to the Gus record of the events row |

**`equipment`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `name` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `typeId` | relation | resolved to the Gus record of the listValues row |

**`houseRules`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `kind` | legacy | kept as Mep held it |
| `value` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `componentId` | relation | resolved to the Gus record of the components row |
| `componentTypeId` | relation | resolved to the Gus record of the listValues row |

**`sheets`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `date` | legacy | kept as Mep held it |
| `covers` | legacy | kept as Mep held it |
| `writtenAt` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `sectionIds` | relation | resolved to the Gus record of the sections row |
| `photoId` | relation | resolved to the Gus record of the media row |

**`sheetItems`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `text` | legacy | kept as Mep held it |
| `quantity` | legacy | kept as Mep held it |
| `topUpTo` | legacy | kept as Mep held it |
| `done` | legacy | kept as Mep held it |
| `order` | legacy | kept as Mep held it |
| `source` | legacy | kept as Mep held it |
| `sheetId` | relation | resolved to the Gus record of the sheets row |
| `componentId` | relation | resolved to the Gus record of the components row |
| `sectionItemId` | relation | resolved to the Gus record of the sectionItems row |
| `serviceId` | relation | resolved to the Gus record of the services row |

**`timings`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `stepKey` | legacy | kept as Mep held it |
| `quantity` | legacy | kept as Mep held it |
| `minutes` | legacy | kept as Mep held it |
| `interrupted` | legacy | kept as Mep held it |
| `inServiceWindow` | legacy | kept as Mep held it |
| `equipmentId` | relation | resolved to the Gus record of the equipment row |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |

**`partRuns`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `date` | legacy | kept as Mep held it |
| `jobId` | legacy | kept as Mep held it |
| `partKey` | legacy | kept as Mep held it |
| `stepKey` | legacy | kept as Mep held it |
| `mode` | legacy | kept as Mep held it |
| `quantity` | legacy | kept as Mep held it |
| `startedAt` | legacy | kept as Mep held it |
| `doneAt` | legacy | kept as Mep held it |
| `interrupted` | legacy | kept as Mep held it |
| `inServiceWindow` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `equipmentTypeId` | relation | resolved to the Gus record of the listValues row |

**`batches`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `madeAt` | legacy | kept as Mep held it |
| `useBy` | legacy | kept as Mep held it |
| `componentId` | relation | resolved to the Gus record of the components row |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |

**`stockCounts`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `date` | legacy | kept as Mep held it |
| `counts` | legacy | kept as Mep held it |
| `sectionId` | relation | resolved to the Gus record of the sections row |

**`orderDrafts`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `date` | legacy | kept as Mep held it |
| `lines` | legacy | kept as Mep held it |
| `supplierId` | relation | resolved to the Gus record of the suppliers row |

**`wasteEntries`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `text` | legacy | kept as Mep held it |
| `quantity` | legacy | kept as Mep held it |
| `cost` | legacy | kept as Mep held it |
| `date` | legacy | kept as Mep held it |
| `kitchenId` | relation | resolved to the Gus record of the kitchens row |
| `sectionId` | relation | resolved to the Gus record of the sections row |
| `componentId` | relation | resolved to the Gus record of the components row |
| `ingredientId` | relation | resolved to the Gus record of the ingredients row |
| `reasonId` | relation | resolved to the Gus record of the listValues row |

**`weeklyGoals`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `week` | legacy | kept as Mep held it |
| `text` | legacy | kept as Mep held it |
| `reflection` | legacy | kept as Mep held it |
| `suggestedFrom` | legacy | kept as Mep held it |

**`collections`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `name` | legacy | kept as Mep held it |
| `members` | legacy | kept as Mep held it |

**`wordListEntries`**

| Field | Treatment | Gus |
| --- | --- | --- |
| `id` | legacy | sourceId; the legacy record has its own Gus id |
| `createdAt` | legacy | kept |
| `updatedAt` | legacy | kept |
| `word` | legacy | kept as Mep held it |
| `mode` | legacy | kept as Mep held it |
| `equipmentTypeId` | relation | resolved to the Gus record of the listValues row |

#### Settings keys

| Key | Treatment | Gus | Planned |
| --- | --- | --- | --- |
| `place` | mapped | this device’s current kitchen | — |
| `workplace.review` | mapped | restriction review flags on the formulations listed; the setting kept as legacy | — |
| `workplace.unconfirmed` | mapped | restriction review flags on the formulations listed; the setting kept as legacy | — |
| `backup` | legacy | kept until Gus has backup reminders | undecided |
| `scale.*` | legacy | working-quantity choice per preparation; kept until working quantities (FPU) | FPU |
| `portions.*` | legacy | portions per dish; kept until working quantities (FPU) | FPU |
| `sectionList.*` | legacy | the last section list used per kitchen; kept until sections (FPU) | FPU |
| `label.initials` | legacy | the chef’s initials for labels; kept until labels (FPU) | FPU |
| `tidy.kept` | legacy | components the chef kept in Mep’s tidy list; kept for history | permanent |
| `hints.seen` | omitted | Mep interface state | — |
| `library.recent` | omitted | Mep interface state | — |
| `storage.persistence` | omitted | Mep browser storage state | — |
| `storage.marker` | omitted | Mep browser storage state | — |
| `firstRun.completedAt` | omitted | Mep first-run state | — |
| `equipment-bench-added` | omitted | Mep’s own seeding marker | — |
| `techniques-seeded` | omitted | Mep’s own seeding marker | — |
| anything else | legacy | kept whole as an unexpected setting | unclassified |


## 8. Import integrity and recovery (directive §45–46)

### 8.1 Lifecycle

`importRuns` (and `restoreRuns`) record each run, kept durably:
- `id`, `logicalHash`, `startedAt`;
- `state`: `preparing → staged → verified → committing → committed → verified-after → complete`, or `failed` with its reason;
- `stagingDb`, `recoveryCopy`, `report`.

### 8.2 Staged candidate

The candidate notebook is built and verified in a staging database, never in the working one.

**Before starting**, `navigator.storage.estimate()` must show room for:
- the candidate;
- a recovery copy;
- the media.

If there isn't room, the import stops before writing anything.

### 8.3 Making the candidate authoritative

1. **Take a Web Lock** (`gus-notebook`) so other tabs, background work and sync are held off. Continuity is paused for the duration.
2. **Establish a verified recovery path.**
   - If the working notebook isn't empty, write a recovery copy to the staging area, then **re-read it and check it against its manifest**.
   - If storage doesn't allow that, require the chef to save a backup and **re-open it inside Gus to verify** it. A started download isn't proof of a backup (directive §45).
3. **Replace** the working data with the verified candidate in one transaction. Rebuild the indexes.
4. **Verify after**, then mark the run `complete`. Delete the staging data only once the run is complete.

### 8.4 Recovery after interruption

On start-up, any run that isn't `complete` or `failed` is recovered:

| State | Recovery |
| --- | --- |
| `preparing`, `staged`, `verified` | Discard the staging data. The working notebook was never touched |
| `committing` (transaction not committed) | Dexie rolled it back. Discard the staging data |
| `committed` but not verified after | Run the verification. If it fails, restore from the recovery copy |
| A failure during restore from the recovery copy | Try again (the procedure is idempotent). If the recovery copy itself fails verification, stop and show the verified backup path; nothing is deleted |

**Every recovery step is safe to repeat.**

**Continuity**: completing an import or restore starts a **new notebook epoch**. Other devices see "This notebook was replaced on [date]: continue with the new one?". The replacement is **never** sent as deletions (GUS_ARCHITECTURE §8.6).

### 8.5 Repeated imports

- No merging of independent notebooks.
- Importing into a **non-empty** notebook means "replace with this backup", through the full verified-recovery path. Nothing is duplicated and nothing unrelated is quietly overwritten.
- **Backups are identified by logical content**: SHA-256 of the canonical (key-sorted) `data.json` content plus the sorted list of media hashes. Two zips with different metadata or compression count as the same backup. The importer says "This backup was already imported on [date]".
- **Deterministic mapping**: the same backup gives the same Gus records, ids and relationships. Only run details (timestamps, run ids) differ.

## 9. Semantic verification (directive §41)

Representative migrated records are checked against Mep's established behaviour, using fixtures and the real-backup rehearsal:
- **Scaling**: supported conversions give the same working quantities as Mep's `scaleAmount`, `roundForKitchen` and `formatAmount`.
- **Nested resolution**: Mep's in-use resolution where it was unambiguous; otherwise unresolved, plus a suggestion.
- **Allergens**: Gus's result equals Mep's (contains, may contain), and is **never more complete**. Unknown stays incomplete.
- **Costing**: equal per-portion costs where calculable; the same missing items.
- **Shelf life and food safety**: `shelfLifeFor` rules and critical targets.
- **Dish lines and section assignments**: the same lines per dish, the same assignments.
- **Workplace restrictions**: §6.
- **Revisions and evidence**: ancestry, attempt links and journal links resolve.

**Unknown never becomes zero, allergen-free or operationally complete** just because migration succeeded structurally.

Every difference caused by an approved Gus rule (readiness → suitability; "confirmed" → "supported"; legacy categories) is explained in the report and covered by a test.

## 10. Reports (directive §47)

**Technical reconciliation** (JSON and Markdown, saved with the run). It covers:
- per-table accounting by category (§7);
- media integrity;
- restriction comparison and tightenings;
- uncertainty created;
- legacy records;
- transformations made by Mep's compatibility code;
- element-identity decisions;
- readiness differences;
- suggested corrections.

**Review for the chef**, ordered by urgency. The sections are never shown as equally urgent:

| Section | Examples |
| --- | --- |
| **Blocking problems** | Media mismatch, a restriction that would loosen, malformed rows |
| **Operational decisions to review** | Formulation choices for current menus, restriction review flags |
| **Historical uncertainty** | Yields not per version, timings at preparation level, batches without a snapshot |
| **Optional suggested corrections** | "Salt to taste", possible duplicate sources |
| **Informational changes** | "Confirmed" → "supported", tightened workplace practices, omitted interface settings |

**Comparing rehearsals**: each rehearsal's report is compared automatically with the previous one. You're asked to review only **meaningful differences**, not unchanged reports.

## 11. Rehearsals (C3, every slice; directive §48)

1. **CI**: every fixture backup (all 14 schemas). The expectations **match the scope implemented so far**:
   - every source record accounted for;
   - every implemented mapping verified;
   - unimplemented mappings **named** (preserved as temporary legacy).
2. **Real data**, only where you authorise it: **locally**, from a copy of your Mep backup kept outside the repository (`MEP_BACKUP`). Never in public CI artefacts (directive §43).
3. **Property checks**: synthetic notebooks round-trip through import, Gus backup and restore with identical records.

**No claim of complete functional migration is made before the target features exist.** At release, the essential mappings are complete and every blocking issue is resolved.

## 12. Diagnostics and privacy (directive §43)

- Migration reports may contain restricted information. They stay local.
- Real notebook contents, raw reports, workplace screenshots and private fixtures are **never** sent to external services, issue trackers, pull requests or public CI artefacts for debugging.
- Development diagnostics are **synthetic or redacted**. The importer can produce a redacted report, with names replaced by stable placeholders and counts kept.
- Real backups and restricted media are **never committed** to Git. The guard is a `.gitignore` rule for `*.zip` under fixture folders, plus a test that fixture backups are the synthetic ones.

## 13. Professional trial and authoritative notebook (D120; directive §50–51)

**Before the trial** (S10c, after explicit approval):
1. The agreed initial-release features are complete.
2. Integrated and device verification are good enough to permit the trial.
3. Create the latest complete Mep backup and **verify it** (re-open it and check its manifest).
4. Lock Mep's other copies with its own **Move my notebook** (DECISION 71), so Mep has one final state.
5. Import and reconcile that backup into the **trial installation**: the intended production origin, database `gus` (D120). The production origin is resolved before S10c.
6. Establish the recovery path: a verified Gus backup, plus continuity's own copies.

**During the trial**:
- **Gus is the single authoritative notebook for new work.** You don't keep two notebooks.
- Mep stays installed, locked, as a fallback.
- All new Gus work is kept: captures, drafts, revisions, journal entries and operational records.

**Production promotion** (S11):
- The **authoritative trial installation becomes production**: the same origin, the same `gus` database, the same notebook. Only the build is promoted.
  - **Contingency only**: if the production origin had to change after the trial began, the notebook moves by a verified Gus backup and staged restore, with continuity re-paired to a new epoch. This needs its own approval.
- During the trial, experimental builds and destructive tests stay on the testing origin (`gus-test`) and previews. They're never deployed to the production origin.
- **Nothing is overwritten by importing another Mep backup at S11.**

**Rollback** is three different things:

| Kind | Meaning | Guarantee |
| --- | --- | --- |
| **Application rollback** | Deploy an earlier Gus build | Allowed only between builds whose schema the data can be read by. Each release records the schemas it can read and write; an older build refuses a newer schema rather than damaging it. Verified in S10 |
| **Gus data recovery** | Restore a verified Gus backup | §8 |
| **Product rollback to Mep** | Return to Mep for a while | Unlock Mep. **Gus knowledge stays recoverable and readable**: the Gus backup plus the readable export (Markdown and CSV). Mep can't represent every Gus record, and no Gus-to-Mep importer is built |

**The rollback window**: 4 weeks, provisional. It's a period of extra recovery readiness (daily backup reminders, Mep kept unlocked-ready), reviewed at S10 (O-12).
- **The end of the window isn't a deadline for deletion or archiving.**
- Mep's data on each device is removed only by you.

## 14. Long-term portability (D118; directive §49)

- **The backup format is documented and versioned**: `GUS_BACKUP_FORMAT.md`, from S0.
- **Fixtures**: historical compatibility fixtures are kept for every Gus schema and backup-format version, as well as Mep's.
- **Schema changes** have explicit upgrade paths: on the device, and through import for older backups.
- **Three version numbers stay separate**: the application, the schema and the backup format.
- **Readable exports** (Markdown and CSV) and documented recovery procedures. Your knowledge never depends on a particular Gus build or hosted interface.

## 15. Risks

| Risk | Mitigation |
| --- | --- |
| A Mep field is missed | Completeness check (§7) |
| Wrong element continuity | Conservative matching; no evidential continuity inferred; `importMap` |
| A restriction is loosened | Blocking comparison over every output (§6) |
| Storage runs out mid-import | Estimate checked first; staging; recovery path |
| An interrupted commit | Durable lifecycle record; idempotent recovery (§8.4) |
| A replacement propagates by sync | New epoch; never sent as deletions |
| Real data disclosed while debugging | Local-only rehearsals; redacted diagnostics (§12) |
| Trial work lost at promotion | Promote the trial notebook; never re-import (§13) |
