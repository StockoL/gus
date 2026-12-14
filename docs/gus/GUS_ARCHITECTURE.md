# Gus: approved technical architecture

**Status**: approved, 1 Dec 2026, as amended by the architectural approval directive (`GUS_ARCHITECTURAL_APPROVAL.md`).
**Authorised now**: documentation only. Implementation starts slice by slice, as authorised in `GUS_ROADMAP.md`.

> **Mep compatibility retired (D168, 14 Dec 2026).** The Mep importer, its legacy area and its migration accounting are no longer part of the architecture. Provenance, uncertainty, historical formulations, restriction and general importing (D115) are unchanged. The schema-held Mep parts were removed at schema v7 (D169): no suggestions, no Mep rule for the formulation in force, no legacy records, import map or `Formulation.legacy`. Passages below that describe them are historical.

> **Tauri selected (D157, 11 Dec 2026).** Where this document assumes the web platform (a PWA, Dexie and IndexedDB, a service worker, Web Locks, browser storage persistence, web hosting), it describes the accepted web application, not the permanent one. Affected: §1, §2, §8's storage mechanism, §13, §15 and §16. Their replacements are proposed in `F1_PLAN.md` §4–5, and these sections are rewritten as F1 settles each foundation. **Every semantic contract stands unchanged**: vocabulary, formulations, quantities, knowledge records, capture and restrictions, change metadata, persistence guarantees, search, design, interface, continuity, external processing (§3–§12, §14).

Part of `docs/gus/`. The current state of Mep is in `ARCHITECTURE_BASELINE.md`. Decisions such as **D101** and open questions such as **O-9** are in `GUS_DECISIONS.md`. "Directive §n" cites the approval directive.

| Label | Meaning |
| --- | --- |
| **Approved** | Settled |
| **Approved requirement; mechanism open** | The product requirement is settled; the technical choice is made at the point named, from evidence |
| **To verify** | An assumption about browsers, devices, fonts, hosts or providers that is not yet established |

"Mep today" describes verified code.

---

## 1. Shape of the system (Approved)

> **D137 and D138 (7 Dec 2026), amended by D144–D147 (8 Dec 2026)**: Gus becomes native-first, on Windows and Android and then iOS and iPadOS, with the technology under comparison (`c2.1/README.md`). This document describes the accepted web application, which stays the behavioural reference. It's rewritten once a technology is chosen.

Gus is a local-first web app, not a local-only one (D97).

- **One codebase**, installed as a PWA on phone and desktop (D103 look, P-13 platform). Web-first, not necessarily web-only: other delivery mechanisms may wrap the same application (D127).
- **One culinary domain and one Library** (GUS §28).
- **Offline**: everyday work, capture and consultation run without a connection (GUS §74, §103).
- **Network services** are optional and behind explicit boundaries:
  - continuity (§12), enabled by the chef;
  - later external processing (§14), not in the initial release.

```
 features (Today, Library, Capture, Journal, Kitchen, Settings)
        │ reads (live queries)          │ writes
        ▼                               ▼
   src/data (queries)            src/app (operations: adopt, integrate, record production, import, restore…)
        │                               │
        └──────────────► src/data (schema, repositories, integrity, backup, indexes) ◄─┘
                                         │
                                         ▼
                              src/domain (pure culinary model and rules)

 src/ui (shell, compositions, patterns, primitives) ── may use src/domain types and formatting only
 src/platform (camera, microphone, wake lock, notifications, storage, files, locks) ── leaf
```

The dependency direction is enforced by an automated check (§15). Most of what is new sits in the domain model, quantities, evidence and continuity. The web stack, storage engine, offline shell and many pure calculations carry over from Mep (ARCHITECTURE_BASELINE §9). Reliable domain logic is kept, not rewritten for the sake of a new directory structure (directive §3).

---

## 2. Hosting and data isolation

**Approved requirement** (D109; directive §19). Hosting provider and domain: open (O-1, O-13).

**Problem.** Everything on `stockol.github.io` is one origin. Every site on it shares:
- IndexedDB and localStorage;
- quota and the persistent-storage grant;
- "clear site data".

Mep's database is named `'mep'`, and some of its keys are unprefixed (`theme`, `library.menu`, `more.component`). A Gus build on that origin could upgrade or erase the real notebook, or be erased along with it (ARCHITECTURE_BASELINE §6). A different path on the same host is **not** isolation.

**Requirement: Gus keeps all of the following separate from Mep.**

| Kept distinct | Gus |
| --- | --- |
| Web origin | Never `stockol.github.io` |
| Database names | `gus` (the authoritative notebook: professional trial, then production), `gus-test` (engineering testing and rehearsals; disposable), `gus-preview` (ephemeral previews), plus a staging database for import and restore (§8.6). Chosen at build time from the deployment kind, never from the URL |
| Storage keys | Every localStorage and sessionStorage key starts `gus.`. LooseLeaf's theme key is wrapped or configured so it isn't the bare `theme` |
| Service-worker scope and caches | Scope = the app's base path; Workbox `cacheId: 'gus'` |
| Deployment workflows | Separate workflow files. Mep's `deploy.yml` is never edited to deploy Gus |

**Automated guards** (S0):
- A test fails if the source opens a database named `'mep'` (Mep backups are only read from zip files in `src/data/mepImport/`).
- It fails on any storage key without the `gus.` prefix.
- It fails if a deployment workflow targets `stockol.github.io`.

**Deployment kinds**

| Kind | Purpose | Data |
| --- | --- | --- |
| **Stable testing origin** | Engineering testing, migration rehearsals, repeated device testing, read-only Library testing (A-12), experimental builds | `gus-test`. Durable across redeploys, but **disposable**: never the authoritative notebook |
| **Ephemeral previews** | Per-branch or per-pull-request checks, screenshots, accessibility runs | **Throwaway**. `gus-preview`. Never a durable notebook. Never paired with continuity or the authoritative notebook |
| **Production origin** | The controlled professional trial (S10c) and, after promotion (S11), daily use: **one installation, one notebook** | `gus`. The authoritative notebook from the start of the trial |

**The trial runs on production** (C0 authorisation §1):
- The professional trial takes place at the **intended production origin**, with the `gus` database. The installation and notebook created for the trial become production at S11 without moving data, wherever possible.
- **The production origin is resolved before S10c**, not at S11 (O-1).
- Once the trial has begun, experimental builds and destructive tests run only on the testing origin (`gus-test`) or in previews (`gus-preview`). They're never deployed to the production origin, and they never touch the authoritative notebook.
- The production origin only gets release-candidate builds, each one approved.
- The trial starts only after explicit approval following S10a and S10b.

**Previews are always throwaway.** Each preview build has continuity switched off at build time, and shows a permanent "Preview: data here is temporary" notice.

**Hosting choice** (O-13). The options are evaluated during C0/S0 preparation. **Approval comes before any external service is set up or anything is deployed** (directive §19).

**Settled 1 Dec 2026 (O-13): Cloudflare Pages** for the stable testing origin and previews (HOSTING_OPTIONS.md). Production stays open until S10c (O-1).
- **Implemented in S0**: `.github/workflows/gus-deploy.yml` deploys `gus` as a `test` build and `gus/**` branches as `preview` builds, once Louis adds the account's token.
- The build emits `_headers` with a Content-Security-Policy whose `connect-src 'self'` makes the browser refuse any network call to another origin. A door opens only with an approved slice (D97, D112).

| Option | Separate origin | Stable testing origin | Previews | Notes |
| --- | --- | --- | --- | --- |
| A. New repository on `stockol.github.io` | **No** | — | — | Fails the requirement |
| B. GitHub Pages with a custom domain | Yes | Yes | No | Needs a domain (O-1) |
| C. Static host with per-branch preview origins | Yes | Yes (fixed project URL or custom domain) | Yes | Needs an account with the provider; hosting only |
| D. GitHub Pages under a separate organisation (`<org>.github.io`) | Yes | **Not separate from production**: project sites share `<org>.github.io` | No | Needs a second organisation or a domain to keep testing and production apart |

The full comparison and recommendation are in `HOSTING_OPTIONS.md` (C0 step 8, for approval). A permanent product domain isn't needed to start the foundations. The testing origin can be renamed later only through a Gus backup and restore (§8.5), because data lives per origin.

---

## 3. Vocabulary (Approved, D98, D99)

| Mep | Gus | Notes |
| --- | --- | --- |
| Component | **Preparation** (`preparations`) | An enduring culinary entity |
| Variation | **Formulation** (`formulations`) | One specification of how a preparation is made |
| Version | **FormulationRevision** (`formulationRevisions`) | An immutable adopted specification |
| — | **FormulationDraft** (`formulationDrafts`) | Developing work |
| Line, Step | Lines, groups and steps **embedded** in a revision | §4.3 |
| DishLine (`dishComponents`) | **DishLine** (`dishLines`) | "Component" is a role on a dish |
| Note (`inbox`, `kitchen`) | **Capture** (`captures`) | |
| Note (`journal`, `attempt`) | **JournalEntry** (`journalEntries`) | |
| NoteLink | Typed references and **Association** (`associations`) | §7.2 |
| — | Concept, Source, SourceRef, ReferenceNote, WorkplacePractice, Investigation, Subject, Document | Introduced |

- A **recipe** is how a formulation revision reads. It's never stored separately.
- The UI, types, tables and documentation use the same words (GUS §12).
- **Not every formulation is a variation of an original.** Derivation is an explicit relationship.
- **Four kinds of change stay distinct** (directive §6):
  - a correction;
  - a revision;
  - a distinct formulation;
  - a related preparation.

---

## 4. Preparations and formulations (Approved, D99–D101, D113)

### 4.1 Entities

```mermaid
erDiagram
  PREPARATION ||--o{ FORMULATION : "has"
  FORMULATION ||--o{ FORMULATION_REVISION : "adopted states"
  FORMULATION ||--o| FORMULATION_DRAFT : "developing work"
  FORMULATION }o--o| FORMULATION : "derived from"
  FORMULATION_REVISION ||--|{ INGREDIENT_GROUP : "content (embedded)"
  INGREDIENT_GROUP ||--|{ INGREDIENT_LINE : "embedded"
  FORMULATION_REVISION ||--o{ METHOD_STEP : "embedded"
  INGREDIENT_LINE }o--o| INGREDIENT : "uses"
  INGREDIENT_LINE }o--o| PREPARATION : "uses (nested)"
  FORMULATION_CHOICE }o--|| FORMULATION : "in force"
  FORMULATION_CHOICE }o--|| KITCHEN : "context"
```

**Preparation**
- Fields: `id`, `name`, `aliases[]`, `typeId` (editable list), `tagIds[]`, `subjectIds[]`, sync metadata (§8.2), `archivedAt`.
- Knowledge about a preparation as a whole is attached through typed references and associations: reference notes, concepts, journal entries.

**Formulation**

| Field | Meaning |
| --- | --- |
| `id`, `preparationId` | |
| `name` | Optional label; presented with its provenance when empty |
| `restriction` | **Disclosure restriction**: `workplace \| personal \| unknown` (§7.4). The value `personal` means "not workplace material"; it says nothing about practice, ownership or rights (amended by D123) |
| `kitchenId \| null` | **Kitchen association and historical context**: the kitchen it is associated with. Not a disclosure rule; independent of personal practice |
| `personalPractice: boolean \| null` | **Personal practice** (D123): `true` = established as part of the chef's personal culinary practice; `false` = deliberately established as not; `null` = not recorded, never a "no". Used only by D100's personal tier. Not legal ownership, not a disclosure permission, not a rights statement. Editable metadata: changing it makes no revision and needs no re-adoption |
| `sourceRefs[]` | **Provenance**: where it came from (§6.3). Empty means "not recorded" |
| `derivedFrom \| null` | **Derivation**: `{ formulationId, revisionId \| null, relation: 'copy' \| 'adaptation', note }` |
| `development \| null` | **Development state**: `established \| experimental`; `null` = not recorded |
| `labelIds[]` | **Descriptive labels**: an editable list (`formulation-labels`), for example "classical" or "competition" |
| `note` | A free-text note about the formulation as a whole |
| `batchLimit \| null` | Optional batch or equipment capacity for working quantities (§5.6) |
| `adoptedRevisionId \| null` | The current adopted revision |
| `archivedAt \| null` | Archive, distinct from deletion |

**Related but separate preparations.** Béarnaise and mousseline are separate preparations from hollandaise. Their relation is a typed `related` association, or `derivedFrom` when one formulation really was adapted from another.

### 4.2 Independent dimensions (Approved, D99; directive §7)

The seven dimensions above (restriction, kitchen association, personal practice, provenance, derivation, development state, labels) are **independent**. None of them implies another (amended by D123):

| Statement | Allowed |
| --- | --- |
| A formulation associated with a workplace kitchen is part of the chef's personal practice | Yes. Kitchen association ≠ personal practice |
| A formulation of personal practice keeps a workplace restriction inherited from its sources | Yes. Personal practice ≠ disclosure permission |
| An unrestricted formulation (`restriction: personal`) is not the chef's practice, for example a reference kept for study | Yes. Disclosure status ≠ personal practice |
| A formulation derived from the chef's own is not recorded as personal practice | Yes. Derivation alone never establishes personal practice |
| A published recipe is unrestricted, and its publisher still holds rights | Yes. Rights belong to the source, never to `restriction` or `personalPractice` |
| A published formulation is also classical | Yes. Provenance and labels are independent |
| A formulation of personal practice is experimental | Yes |
| A formulation has a source but no derivation, or a derivation but no source | Yes |

**Rules**
- `labelIds` never decide disclosure permission or epistemic authority. Nothing computes permissions or trust from them.
- `restriction` is set by explicit rules (§7.4), never inferred from `kitchenId`, `sourceRefs`, labels or `personalPractice`.
- `personalPractice` is set by the chef (S2's editors) or from established Mep provenance ("Mine"), never inferred from `restriction`, `kitchenId` or `derivedFrom`. It never loosens a restriction, never authorises transferring workplace material and never feeds `canDisclose`. Gus does not establish legal ownership or publication rights (D123).
- `development` is recorded by the chef. `null` is a legitimate value (D117: migration doesn't invent it).

### 4.3 Revisions, drafts and adoption (Approved, D101)

**FormulationRevision** (immutable)
- Fields: `id`, `formulationId`, `number`, `parentRevisionId`, `changeKind` (`initial | correction | revision | restore | import`), `changeNote`, `adoptedAt`, `adoptedBy` (device id), `yield: Quantity | null`, `content: FormulationContent`.
- A revision contains everything needed to understand that specification on its own, without reference to later changes (directive §8).
- **Restore** creates a new revision (`changeKind: 'restore'`, `parentRevisionId` = the current one) whose content copies the earlier revision. History is never modified.

**FormulationDraft** (at most one per formulation)
- Fields: `formulationId`, `baseRevisionId | null`, `content`, `yield`, `updatedAt`, sync metadata.
- **Autosave writes only here.** It never adopts.
- Drafts survive navigation, reload, interruption and restart.
- **Drafts take part in cross-device continuity** (directive §8). A draft started on the phone continues on the desk. Sync moves drafts but never adopts them.
  - If two devices edit the same draft offline, both versions are kept as a draft conflict for the chef to resolve.
  - **Locally (S2.1, D133)**: two or more windows on one device. Each save checks the draft's `contentVersion` in the same transaction as the write. A stale window's work goes into its own entry in `alternatives` on the draft record, never overwriting anything. The chef swaps or removes versions (undoable), and adoption waits until one remains. **S9 must review** whether alternatives join causal synchronisation directly or need migrating. Removed versions stay recoverable while the draft exists. Adoption names their deletion and checks, in its own transaction, the snapshot the chef saw (D135).

**Adoption** (`src/app/formulations/adoptDraft`, one transaction)
1. Integrity check (§4.6).
2. Cycle check (§4.5).
3. **Base check**: if `baseRevisionId` isn't the formulation's current `adoptedRevisionId`, adoption stops and offers a comparison. It never merges automatically.
4. Write the new revision and point `adoptedRevisionId` at it.
5. Remove the draft.
6. Update derived indexes (§8.4).

Adoptions that conflict across devices are never combined (§12).

**UI states**, always shown distinctly (GUS §45, §94):
- Draft saved
- Draft not adopted
- Adopted
- Save failed

**FormulationContent (embedded)**

```ts
interface FormulationContent {
  groups: IngredientGroup[];            // at least one; a single unnamed group reads as a plain list
  steps: MethodStep[];
  doneWhen: Guidance[];                 // DECISION 78
  storageAndUse: Guidance[];            // DECISION 78
}
interface IngredientGroup { id: Id; name: string | null; lines: IngredientLine[] }
interface IngredientLine {
  id: Id;                               // stable across revisions where identity continues (§4.6)
  derivedFromLineId: Id | null;         // when copied into a derived formulation
  target: { kind: 'ingredient'; ingredientId: Id; productId: Id | null }
        | { kind: 'preparation'; preparationId: Id; formulationId: Id | null }   // live or pinned (§4.5)
        | { kind: 'unresolved'; text: string };                                    // never auto-creates an ingredient
  quantity: Quantity;                   // §5
  scaling: 'proportional' | 'fixed' | 'adjust' | 'not-scalable' | null;          // §5.6; null = default
  state: string;                        // "roasted and peeled"
  basis: 'as-listed' | 'before-preparation' | 'after-preparation' | null;
  sourceRefs: SourceRef[];
  uncertainties: Uncertainty[];         // §5.4
}
interface MethodStep { id: Id; text: string; parts: StepPart[]; sourceRefs: SourceRef[]; uncertainties: Uncertainty[] }
```

`StepPart` keeps the step reader's readings (`src/core/parser`), with preparation references in place of component ids.

**Why embedded** (Approved). A revision is immutable and always read whole.

**Trade-off.** Questions that cut across revisions ("which formulations use butter?") are answered from derived indexes (§8.4). Those indexes can always be rebuilt and are never the only copy of anything.

### 4.4 Formulation in force (Approved, D100)

**Data**
- `formulationChoices { contextKind: 'kitchen', contextId, preparationId, formulationId, chosenAt, madeBy }`: explicit choices only. `madeBy: 'upgrade'` marks a choice the schema v7 upgrade recorded to keep what was in force (D169); the page says the chef hasn't chosen it and offers to choose it. Everything else is `'chef'`.
- *Until schema 7*: `formulationChoiceSuggestions` held Mep's suggestions, never treated as choices (directive §10, §36). Retired (D169).

**Resolution** (`src/domain/formulations/inForce.ts → resolveInForce`, pure; it takes an ordered list of contexts). Amended 1 Dec 2026 (S1 D-1 to D-3):
1. A valid **explicit operational choice** for the context: a formulation of the preparation, not archived, with an adopted revision. An adopted experimental formulation can be chosen deliberately.
2. Otherwise the **sole eligible** formulation associated with the current kitchen.
3. Several eligible kitchen formulations: **unresolved**; the chef chooses.
4. No eligible kitchen formulation: the **sole eligible formulation of personal practice** (`personalPractice === true`; not recorded and "no" never qualify, and the disclosure restriction plays no part; D123).
5. Several eligible personal formulations: **unresolved**; the chef chooses.
6. None eligible: **unresolved**. Where it matters, the UI asks.

**Eligible** for automatic resolution (`isAutoEligible`): not archived, not experimental, an adopted revision, and `development: 'established'`. *Until schema 7, the Mep compatibility rule also made imported formulations with development not recorded eligible; retired (D169), with what it kept in force recorded as upgrade choices.* Not-recorded development is not eligible. **Operational** (`isOperational`): not archived, with an adopted revision; only operational formulations can be chosen or suggested. Reading or developing a formulation needs neither.

**Rules**
- When there are several candidates, Gus never picks by ownership, recency, display order or any priority.
- A formulation the chef is just *looking at* (opened from a chip, compared, consulted) never becomes the one in force.
- Choosing is a deliberate action ("Use this one in [kitchen]").

**Extension path.** `contextKind` and the list-based resolver allow menu, section or service contexts to be added later as data, not restructuring. None is implemented now (directive §5, O-7).

### 4.5 Nested preparations (Approved, D113)

**Reference levels**

| Reference | Meaning | Used by |
| --- | --- | --- |
| `preparationId` | Live: resolves through the formulation in force | Ordinary lines (default) |
| `+ formulationId` | Pinned to a formulation; its adopted revision | A deliberate pin by the chef |
| `+ revisionId` (+ element) | Exact | Evidential references and production snapshots only (§4.6, §9) |

**Occurrences and resolution snapshots.** A preparation can appear in more than one branch of a recipe, for example a stock used directly and again inside a sauce. Each appearance is an **occurrence**, identified by its **path**: the list of line ids from the root to that line.

A **resolution snapshot**, recorded with production records (§9), is:

```ts
interface ResolutionSnapshot {
  rootFormulationId: Id; rootRevisionId: Id;
  occurrences: { path: Id[]; preparationId: Id; formulationId: Id | null; revisionId: Id | null;
                 workingQuantity: Quantity; status: 'resolved' | 'unresolved' | 'cycle' }[];
}
```

Occurrences are kept separately when their resolution or working quantity differs. They are never merged by preparation id.

**Cycles** are detected using the **active traversal path**.
- A preparation already on the current path is a cycle.
- The same preparation appearing in two separate branches is **not** a cycle.
- Adoption refuses a revision that creates a cycle through formulations in force or pins, and names the path ("Romesco → Roasted peppers → Romesco").
- Walkers that read data which might be imported or synced report `cycle` as a calculation limitation rather than failing.

**Consistent semantics.** Scaling, costing, allergens and production all use the same resolver and walker (`src/domain/formulations/walk`). Unresolved, unknown or cyclic branches are always shown as such:

| Calculation | An unresolved branch never becomes… |
| --- | --- |
| Scaling | A zero quantity: it shows "as needed; yield not recorded", or "unresolved" |
| Costing | A zero cost: it is listed as missing (Mep's `componentCost` behaviour) |
| Allergens | "Contains nothing": the result is incomplete (DECISIONS 52, 70) |
| Production | Silently resolved: the snapshot records `unresolved` |

### 4.6 Stable identities and evidential references (Approved, D101, D111)

**Element identity**

| Event | Identity |
| --- | --- |
| Draft opened from a revision | Same group, line and step ids |
| Edit, correction, reorder, move between groups | Same id |
| Line deleted | Gone from later revisions; still present in earlier ones |
| New or materially distinct element | New UUID. The editor decides "materially distinct"; for example, replacing a step's instruction entirely creates a new step |
| Split | One part keeps the id, the other gets a new one |
| Derived formulation | New ids plus `derivedFromLineId` |

**Two kinds of reference** (directive §9)

```ts
type NavigationalRef = { kind: RecordKind; id: Id };                      // follows the current state
type EvidentialRef   = { kind: RecordKind; id: Id; revisionId: Id; elementId: Id | null };   // fixed
```

- **Navigational** (ordinary links, "related", "about"): opens the record as it is now.
- **Evidential** (evidence for a line or step, source references for a claim, integration records): always shows the **exact revision and element it was attached to**.
  - When the element still exists, unchanged, in the current revision, the UI may say "still in the current version".
  - When it has changed or been removed, the UI says so: "this step was rewritten in revision 6", "removed in revision 5".
  - Evidence attached to a historical step **never** quietly becomes evidence for a materially different current instruction.
- Deleting an element in a newer revision **never** removes access to evidence attached to the old one.
- Both kinds of reference keep their identity through backup, migration and sync.

**Integrity rules**, checked on adoption, import, restore and sync merge:
- ids are unique within a revision;
- targets exist or are `unresolved`;
- a product belongs to its ingredient;
- step references resolve;
- yields are valid;
- every evidential reference resolves to an existing revision.

### 4.7 Comparison (Approved)

- **Normalisation**: pure, in `src/domain/comparison`, to a basis the chef chooses: target yield or an ingredient anchor.
- **Line alignment**: by target, then `derivedFromLineId`, then name.
- **Classification of each pair**:
  - an established quantitative difference;
  - a different state or basis (whole versus clarified butter, raw versus roasted): **not equivalent**;
  - qualitative or unknown: **not comparable**.
- **Steps**: procedural differences are shown side by side.
- **No verdict**: comparison never ranks one formulation above another. Interpretation belongs to the chef, and can become a journal entry.
- **Layout**: parallel on the desk; on narrow screens, quantities stay side by side and procedures can be switched between (§11).

---

## 5. Quantities (Approved, D102)

### 5.1 Principles

- **Original expression and computational interpretation are separate** (GUS §21).
- **Unknown is never zero.**
- **A number is not physical precision.** "2 pinches" is an exact count without an exact mass.
- **A recipe quantity is not a purchasing quantity.** A pack size never silently becomes a recipe amount.
- **Display rounding never changes the stored value.**
- **No universal expression language.** Expressions that can't be interpreted reliably are kept and their limits are shown.
- **Mep's policies stay**: rough units (DECISION 41), density and unit-weight conversion, yield loss, rounding (DECISION 42), and incomplete calculations listed rather than guessed.

### 5.2 Representation

```ts
interface Quantity {
  text: string;                          // as written; '' when never written
  textOrigin: 'chef' | 'derived';        // 'derived' when Gus composed it (e.g. from Mep's numbers)
  value:
    | { kind: 'exact'; amount: number; unit: UnitRef }
    | { kind: 'range'; min: number; max: number; unit: UnitRef; approximate: boolean }
    | { kind: 'approximate'; amount: number; unit: UnitRef }
    | { kind: 'relative'; toLineId: Id; factor: number }        // "the same weight as the eggs": only when reliable
    | { kind: 'qualitative'; expression: QualitativeKind }      // to-taste | as-required | to-cover | to-finish | for-dusting | other
    | { kind: 'unknown' };
  measurement: 'measured' | 'counted' | 'rough';               // what the number means physically
  container: { size: { amount: number; unit: UnitRef } } | null;   // "2 × 400 g tins": the recipe amount is 2 tins
  remainder: string;                                             // text kept after the computable part: "or to taste"
}
```

- **`UnitRef`**: a fixed unit (g, kg, ml, l, tsp, tbsp, pint) or a count unit from an editable list. Each count unit can have an optional weight per ingredient.
- **Fractions and mixed numbers** ("½", "1½", "1 1/2") are input and display forms; the `text` keeps them.
- **Purchasing quantities** (pack sizes, case counts, order units) live on **Product** and order lines, not in `Quantity`. A recipe line's quantity in packs ("butter 1 pack") is a **count of packs**. It becomes a mass only through the product's recorded pack size, and that conversion is labelled as derived.

### 5.3 Measurement basis and state

- `IngredientLine.state` holds what is done to the ingredient.
- `IngredientLine.basis` says which state the quantity measures. `null` means not recorded.
- Calculations never treat different bases as equal. Costing an `after-preparation` amount uses the ingredient's yield loss; if that isn't recorded, the cost is listed as missing.

### 5.4 Uncertainty

Kinds, per line or step (GUS §44), each with an optional note and an evidential reference:
- `missing-quantity`
- `ambiguous-unit`
- `ambiguous-basis`
- `unclear-handwriting`
- `inferred-ingredient`
- `unconfirmed-instruction`
- `unknown-yield`
- `unknown-storage`
- `conflicting-evidence`

There are no confidence scores. Uncertainties are shown where they matter.

### 5.5 Representative fixtures (written first in S0: `src/domain/quantity/fixtures.json`)

These are the starting set; S0 expands it where the agreed meanings need more coverage (directive §12). Each fixture asserts five things: the reading, the round-trip back to text, scaling, costing behaviour and display.

| Typed | Value | Line state / basis | ×2 | Notes |
| --- | --- | --- | --- | --- |
| `butter 500g` | exact 500 g, measured | | 1 kg | |
| `½ lemon` | exact 0.5 each, counted | | 1 lemon | Counts display to ¼ (Mep `formatAmount`) |
| `1½ tbsp honey` | exact 1.5 tbsp | | 3 tbsp | Mixed number |
| `1,5kg potatoes` | exact 1.5 kg | | 3 kg | Decimal comma |
| `5cl brandy` | exact 50 ml; text "5 cl" | | 100 ml | |
| `2–3 cloves garlic` | range 2–3 clove, counted | | 4–6 cloves | |
| `garlic 2-3 cloves` | range 2–3 clove | | 4–6 cloves | Hyphen, en dash, "to" |
| `approx 100ml cream` | approximate 100 ml | | approx 200 ml | "approx", "about", "c.", "~" |
| `cream 100–150ml approx` | range 100–150 ml, approximate | | 200–300 ml | Approximate range |
| `salt to taste` | qualitative to-taste | | to taste | **Never** an ingredient called "Salt to taste" |
| `salt (to taste)` | qualitative to-taste | | to taste | |
| `oil, enough to cover` | qualitative to-cover on *oil* | | enough to cover | A qualitative phrase after a comma belongs to the previous item |
| `flour for dusting` | qualitative for-dusting | | for dusting | |
| `chives, to finish` | qualitative to-finish | | to finish | |
| `stock, as required` | qualitative as-required | | as required | |
| `mirepoix` | unknown | | — | "quantity not recorded"; listed by scaling and costing |
| `a pinch of salt` | exact 1 pinch, **rough** | | 2 pinches | Count exact; mass not; conversion uses DECISION 41's estimate, labelled as an estimate |
| `half a lemon` | exact 0.5 each | | 1 lemon | Word amounts |
| `3 large eggs` | exact 3 each | state "large" | 6 | |
| `egg yolks 4` | exact 4 each | | 8 | |
| `2 x 400g tins tomatoes` | exact 2 tin, container 400 g | | 4 tins (1.6 kg derived) | The recipe amount is tins; mass derived from the stated container |
| `butter 1 pack` | exact 1 pack | | 2 packs | Mass only through the product's recorded pack size, labelled derived |
| `500g red peppers, roasted and peeled` | exact 500 g | state "roasted and peeled"; basis **null** → uncertainty `ambiguous-basis` | 1 kg | The chef settles the basis; the reader never guesses |
| `500g roasted peeled red peppers` | exact 500 g | basis after-preparation | 1 kg | |
| `lemon juice ½ lemon` | exact 0.5 lemon of a *different* ingredient | | 1 lemon | Converts only through a recorded "lemon → juice" weight |
| `3–4 tbsp, or to taste` | range 3–4 tbsp; remainder "or to taste" | | 6–8 tbsp, or to taste | Mixed numeric and qualitative |
| `sugar, same weight as the egg whites` | relative to the egg-white line, factor 1 | | follows that line | Only when the referenced line has a calculable amount; otherwise shown as unresolved |
| `butter, the weight of the eggs in their shells` | qualitative other; text kept | | as written | Not reliably representable: preserved, and its limit shown |
| `salt 10g` on a line marked `fixed` | exact 10 g, scaling fixed | | 10 g (fixed) | Scaling exception (§5.6) |

Every case Mep's `shorthand.test.ts` gets right is kept as a regression fixture.

### 5.6 Scaling (Approved, D102; directive §13)

**Working quantities are a derived view.** They are never written back to the formulation (GUS §23).

**Defaults**
- Exact, range, approximate and relative quantities scale proportionally.
- Qualitative and unknown quantities pass through unchanged.

**Per-line exceptions** (optional; `IngredientLine.scaling`):

| Value | Meaning |
| --- | --- |
| `null` | No classification needed. Proportional where calculable |
| `proportional` | Explicit |
| `fixed` | The same amount at any batch size ("1 bay leaf per pot") |
| `adjust` | Scale, then adjust to taste ("salt: start at the scaled amount, then taste") |
| `not-scalable` | Can't be scaled reliably; shown as written with a note |

**Never scaled automatically**: temperatures, cooking durations, storage periods, readiness endpoints, equipment requirements, batch capacity.
- Steps with times show "times not scaled".
- When working quantities exceed `batchLimit`, Gus shows the number of batches. It never proposes one impossible batch.

**What the chef sees.** Every line that couldn't be scaled reliably is marked, with the reason: qualitative, unknown, a fixed or adjust exception, a basis mismatch, or an unresolved nested preparation.

**Three separate functions**: calculation, display rounding (Mep's `roundForKitchen` and the "never rounds to 0" rule) and culinary interpretation.

---

## 6. Knowledge records (Approved)

### 6.1 Dishes

- **Dish**: `name`, `description`, `kitchenId | null`, `restriction`, plating photo (media record), spec, tags, subjects.
- **DishLine**: exactly one ingredient or preparation reference (live or pinned), `quantityPerPortion`, `state`, `inPrep`, `productId`, `order`.
- Mep's five dish-line rules carry over.

### 6.2 Ingredients, products, suppliers

- **Ingredient**: an independent record. Its knowledge sections are reference notes with aspects (§6.4).
  - Allergens: `null` means not recorded (DECISION 70).
  - Density, unit weights and yield loss are kept.
- **Product and Supplier**: kitchen-scoped and always workplace (DECISION 72). Purchasing quantities live here (§5.2).

### 6.3 Sources and source references

- **Source** holds the source's identity only. Fields:
  - `kind`, from an editable list;
  - `title`, `contributors`, `edition`, `year`, `publisher`, `identifiers`;
  - `restriction`;
  - `notes`.
- A source needs no attached file. A bibliographic record never implies that the source has been consulted (directive §16).
- **SourceRef**: `{ sourceId, locator, quote | null, evidential: EvidentialRef | null }`. It's medium-appropriate:
  - page, section or chapter for documents;
  - timestamp for recordings;
  - region for photographs;
  - free text for verbal attribution.
- **Kept distinct**:
  - source identity (Source);
  - accessible material (Document, §6.6);
  - references and locators (SourceRef);
  - interpretation (reference notes, drafts);
  - adopted knowledge (revisions, guidance).
- **Never fabricated** from contextual association (GUS §10, §35).

### 6.4 Techniques, concepts, reference notes, workplace practices, guidance

- **Technique**: Mep's technique, plus explanation, signs it's working, difficulties, equipment and source references. Variants and per-kitchen notes are kept.
- **Concept**: name, aliases, definition, explanation, influencing factors, practical implications, subjects and source references.
- **ReferenceNote**: body, `aspect` (editable list), `about` references, source references and restriction.
- **WorkplacePractice**: scoped to a kitchen, and applying to a kitchen, preparation type, technique or chosen formulations (O-3). Always workplace. It is separate from **HouseRule**, which holds Mep's food-safety rules.
- **Guidance**: `{ id, kind: 'sign' | 'readiness' | 'difficulty' | 'storage' | 'use', text, sourceRefs, origin: 'instruction' | 'personal' }`.
  - Instruction and personal experience stay distinguishable (GUS §25).
  - Hypotheses never appear here unless deliberately integrated (§7.5).

### 6.5 Classification and collections

- **Subject**: a stable id, a name and parents. Overlapping subjects are allowed. A starter framework is seeded (O-6).
- **Collection**: either `personal` (references the chef chose) or `smart` (live criteria). Both are kept distinguishable in one area.

### 6.6 Documents and literature (Approved, D115; storage mechanism open: O-8)

**Document**
- Fields: `id`, `sourceId`, `mediaRecordId` (the original file), `format`, `availability: 'local' | 'remote-only' | 'removed'`, `extraction` (status, method, version), `restriction`.
- **Availability belongs to the device.** A large document can stay on one device while its source record, locators, notes and permitted knowledge sync everywhere (directive §28).

**DocumentContent and Passage**
- Extracted text is split into passages, each with a locator (page or section) and an extraction note.
- Discovered passages are kept apart from adopted knowledge.
- Passages can be rebuilt from the document wherever the document is available.

**The interface distinguishes**:
- locally available content;
- known but unavailable content ("on your desk");
- removed content.

An unavailable document never hides the personal knowledge linked to it.

**Initial-release capabilities** (directive §28):
- bibliographic sources without documents;
- import of supported, permitted documents;
- consultation of local documents;
- extraction and retrievable passages;
- passage → locator navigation;
- source references and annotations;
- parallel consultation;
- deliberate integration;
- offline consultation;
- selective retention of original documents;
- complete and smaller backups.

**Still open**: supported formats and performance criteria are set by the S0 and S8 investigations.
- No importers for individual publications.
- No DRM circumvention.
- Not being able to import a protected purchase isn't a failure of Gus.

---

## 7. Capture, evidence, journal and restrictions (Approved, D111, D112, D114)

### 7.1 Capture and media

**Capture**
- Fields: `body`, `mediaRecordIds[]`, `capturedAt`, `kitchenId` (where it was taken, not a disclosure status), `restriction` (starts `unknown`), `status: 'open' | 'organised' | 'set-aside'`.
- No classification is needed. Context is optional and can be removed.

**Original evidence is kept by default** (D114; directive §15).
- **MediaRecord** (one per captured item) holds:
  - `id`, `blobHash` (original bytes), `type`, `byteSize`, `filename | null`;
  - `capturedAt`, `restriction`;
  - `provenance`: `{ origin: 'camera' | 'file' | 'recording' | 'mep-import', originality: 'original' | 'mep-stored-copy' }`;
  - `derivatives: { purpose: 'display' | 'thumbnail', blobHash }[]`.
- **Optimised derivatives** are for display and thumbnails. A derivative never stands in for the original unless the chef deliberately chooses a retention action, such as "keep only the optimised copy".
- **Record identity and binary identity are separate.** Two MediaRecords can share a `blobHash`, so identical bytes are stored once. Each record keeps its own provenance, dates, restriction, filename and evidential relationships.
- **Voice**: the original audio is kept. A transcript is a separate, derived text.

### 7.2 Typed references and associations (Approved, D111)

**Typed references** are fields wherever the domain defines a relationship: formulation → preparation, line targets, dish lines, journal entry → investigation, source references.

**Associations** hold supplementary links:

```ts
interface Association {
  id: Id;
  from: RecordRef;  to: RecordRef;                        // NavigationalRef or EvidentialRef (§4.6)
  role: 'about' | 'evidence' | 'related' | 'mentions';
  status: 'direct' | 'suggested';                          // suggested ≠ knowledge (GUS §34)
  createdBy: 'chef' | 'capture-context' | 'import' | 'reader' | 'search';
}
```

- Associations are indexed in both directions.
- **Evidence associations always use `EvidentialRef`.**
- **Derived relationships** (reached through defined domain paths) are computed by bounded, named queries, never stored as associations.
- Search-derived suggestions are labelled with `createdBy: 'search'`, so they're never mistaken for structural relationships.
- The chef picks records in context ("Link to…"). There are no technical relationship types to choose from.

### 7.3 Pending evidence and interpretation

- A capture associated with a formulation, with role `evidence`, is **pending evidence** for a specific revision, or for one of its elements.
- It doesn't change the adopted revision. It is either:
  - integrated (it goes into a draft, which the chef adopts);
  - kept separate (as a new formulation or a journal entry);
  - set aside.
- **Interpretation workflow** (GUS §41): original → interpretation → draft → review → adoption. Every reader feeds the same draft editor, beside the evidence (§11.3), and readers mark what they're unsure of: typing, paste, the shorthand reader, the step reader, and later extraction.

### 7.4 Restrictions and disclosure (Approved, D112)

**Values**: `workplace | personal | unknown`. Unknown is treated as workplace for anything that leaves the device.

**Carried by**:
- formulations (and therefore their revisions);
- dishes, menus, captures, media records, journal entries, investigations, reference notes;
- sources, documents and legacy records;
- workplace practices and products (always workplace).

**Rules** (`src/domain/restriction`; Mep's tests ported first):
1. `strictest`: workplace > unknown > personal.
2. The **effective restriction** of a media record is the strictest of its own value and every record that uses it. Label and sheet photos are always workplace.
3. **Automatic operations only preserve or tighten.** They never loosen.
4. Copies, derivations, restores, imports and sync merges inherit the strictest restriction of everything they came from. For one-to-many transformations, every output is checked (directive §42).
5. **Loosening is a recorded assertion by the chef** (`assertedBy`, `at`, optional reason). It isn't proof of entitlement.

**Kitchen ≠ disclosure status ≠ personal practice** (GUS §70, D123). `restriction` is disclosure only: Gus does not establish legal ownership, and published-source rights are a property of the source, never of `restriction` or `personalPractice`.

**Operational sharing** stays usable (GUS §72): sheets, orders, the allergen matrix, reports.

**Purposes are distinct.** `canDisclose(payload, purpose)` checks each purpose separately:

| Purpose | Gate |
| --- | --- |
| `encrypted-continuity` | Permitted for workplace and unknown material **only** when the chef has enabled encrypted continuity and confirmed they're authorised to keep and transfer it (directive §27) |
| `share` (another person) | Separate permission; workplace and unknown need an explicit decision for each item |
| `publish` | Separate; never for workplace or unknown |
| `external-ai`, `external-ocr`, `external-transcription` | Separate; not in the initial release (D107) |
| `diagnostics` | Synthetic or redacted only; never real restricted content (directive §43) |

Enabling encrypted continuity never enables any other purpose.

**The check runs on the actual payload**: the embedded records, attachments, derived content and metadata.

**Metadata outside encryption** (filenames, manifests, record ids, content hashes, sizes, timestamps) is reviewed in the S0 continuity investigation. The default is to encrypt it or make it opaque. Encryption isn't legal or workplace authorisation (directive §27).

### 7.5 Journal and investigations (Approved, D106)

**JournalEntry**
- `kind`: observation, hypothesis, finding, lesson, or unclassified for historical material.
- `status`: for a hypothesis, `open`, `supported` or `ruled-out`.
- Also `outcome`, `history[]`, `body`, media, `restriction`, `investigationId` and `about` references.
- **Terminology changes keep history.** Mep's "confirmed" is shown as "supported", and the history records the original word (directive §39).
- Observation (what was seen) and explanation (hypothesis) stay distinct.
- A hypothesis's status doesn't express certainty.

**Investigation**
- `question`, `description`.
- `currentUnderstanding`: revisable, with its history.
- `furtherQuestions[]`.
- Linked evidence and entries.
- `status: 'open' | 'paused' | 'concluded'`. These are administrative lifecycle states, not certainty, and an investigation can always be reopened.

**Integration** (`src/app/journal/integrate`) is deliberate. A finding or lesson can go into:
- a technique;
- a concept;
- a reference note;
- a **personal** formulation draft.

The integration is recorded as an evidential association. A journal entry never becomes established guidance automatically. A workplace formulation is never changed this way.

---

## 8. Persistence (Approved, P-7; literature storage open: O-8)

### 8.1 Storage engine

**Choice**: one primary IndexedDB database per deployment kind (§2), through Dexie 4.

| Need | How |
| --- | --- |
| Transactions | One transaction per app operation |
| Referential integrity | Repositories check typed references; a shared integrity checker runs on adoption, import, restore, sync merge and on demand |
| Live UI | Dexie `liveQuery` |
| Drafts | `formulationDrafts`, autosaved and synced |
| Media | `MediaStore` boundary (§8.3) |
| Derived data | Rebuildable tables (§8.4) |
| Staging and recovery | A separate staging database for import and restore candidates (§8.6). Justified temporary storage, not a second general-purpose database |

**Alternatives** (evaluated only where evidence justifies them; directive §21)

| Option | Where it might be justified | Status |
| --- | --- | --- |
| SQLite (WASM) on OPFS | Full-text search over literature | Evaluated in the S0 literature investigation; decided in S8 |
| OPFS for large documents | Storing large documents | The same |
| A sync-database product (Dexie Cloud, RxDB, PouchDB) | Continuity | Evaluated in the S0 continuity investigation; decided before S9 |
| Native storage | — | Not unless a native runtime is adopted (§13, D127); its durability must then be established by verification, not assumed |

No second general-purpose database is added in anticipation.

### 8.2 Sync-ready conventions (Approved in principle; validated by the S0 investigation, D116)

**Every record has**:
- `id` (UUID);
- `createdAt`, `updatedAt`;
- `deletedAt` (tombstone);
- **change metadata**, whose exact form is chosen from the S0 continuity investigation:
  - device id;
  - a per-record version;
  - a logical clock or version vector.

**Global ordering is not assumed.** Neither timestamps nor per-device sequences give a reliable order of concurrent changes (directive §22). Concurrency is detected from per-record version metadata and resolved explicitly (§12).

**Aggregates are the sync units**:
- a preparation;
- a formulation with its revisions (append-only) and its draft;
- a dish with its lines;
- a menu with its dishes and assignments;
- each capture, journal entry, investigation and knowledge record;
- operational day records.

Each aggregate is written in one transaction.

**These operations must reconcile safely**:
- adoption: concurrent adoptions are never combined;
- deletion: tombstones;
- restore: a restore marks a new notebook epoch, and is never sent to other devices as mass deletion (§8.6);
- media references;
- restriction changes: tightening always wins, and loosening needs its recorded assertion.

**No sync engine is built before S9** (directive §22).

**Settled in S0** (D121, from `feasibility/CONTINUITY.md` §4). Every record carries:
- `id`, `aggregateId`;
- `createdAt`, `updatedAt`;
- `deletedAt` with `deletedBy` (the dot of the deleting change);
- `epoch` (a UUID);
- `vv`, the aggregate's version vector;
- `dot`, the change that produced it.

Each installation has a random device id, never reused after a restore, and a monotonic counter. Every write goes through `src/data/records.ts`, which stamps these fields in the same transaction. The sync-time fields (`baseVv`, `hlc`, `conflict`) are added with the mechanism in S9.

**D121 in detail** (reviewed at C1):

| Need | How the metadata meets it |
| --- | --- |
| Identify concurrent offline changes | `compareVersions(a.vv, b.vv)` (`src/domain/versions`): `concurrent` when each vector has a change the other hasn't seen. Timestamps are never used to decide (directive §22) |
| Record identity | `id` (UUID), never reused. `aggregateId` names the sync unit |
| Device identity | A random `deviceId` per installation, stored in `meta`, never in a backup |
| Change identity | `dot = { deviceId, counter }`. The counter is per device and only grows, so a dot names one change uniquely |
| Restore without duplicating a device | A backup carries records but no device identity. The restored installation creates its own `deviceId`, so its new dots can't collide with dots already in the records |
| Adding a device (C1 clarification) | Ordinary onboarding keeps the notebook's causal history: the same records, vectors and epoch. Only the new device's identity is new |
| Replacement and recovery (C1 clarification) | Intentionally replacing a notebook, or recovering one, **may** require an epoch transition (§8.6). The exact protocol (when a new epoch is required, how other devices learn of it, what happens to their unsynced changes) is settled in S9. Until then, an S1 restore that replaces the working notebook always gives the replacing installation a new `deviceId`, and records whether it started a new epoch |
| Deletion | A tombstone is a change: `deletedAt`, `deletedBy` (its dot), `vv` advanced. The record and the blobs it refers to stay; reviving is a further change. A deletion concurrent with an edit compares as `concurrent`, never a silent win. Compaction waits for acknowledgement (S9) |
| Future reconciliation | Both sides of a conflict keep their full records and vectors. After the chef (or a rule such as "strictest restriction wins") resolves it, `mergeVersions` gives a vector that supersedes both |

**Technical versions are not culinary revisions.**
- `vv` and `dot` describe *changes to stored records*, for every record kind. They're bookkeeping, are never shown to the chef as history, and say nothing about culinary meaning.
- A **FormulationRevision** (§4.3) is culinary history: an immutable, adopted specification with its own id, number, `parentRevisionId` and `changeKind`.
  - Adopting writes a **new revision record** (whose metadata has a single dot, because it's never updated) and changes the formulation's `adoptedRevisionId`. That's an ordinary change to the formulation aggregate's `vv`.
  - Editing a draft changes the draft record's `vv` and creates no revision.
  - So two concurrent adoptions show up as concurrent changes to the formulation's pointer, while both revisions survive intact (CONTINUITY.md §4).

### 8.3 Media store

- `MediaStore { put(blob) → { hash, size, type }; get(hash); has(hash) }`.
- Blobs are keyed by SHA-256.
- **MediaRecords** (§7.1) refer to blobs. Several records can share one blob without losing their own identity.
- **Garbage collection** (`collectUnreferencedBlobs`) removes a blob only when nothing references it. That includes:
  - media records;
  - derivatives;
  - historical revisions;
  - drafts;
  - captures;
  - journal entries;
  - legacy records;
  - documents;
  - **pending import and restore runs**;
  - **unacknowledged sync state**.
- Collection runs only when no import, restore or sync is in progress, coordinated through Web Locks (§8.6).

### 8.4 Derived indexes

| Table | Built from | Used for |
| --- | --- | --- |
| `ingredientUses` | Adopted revisions, dish lines | "Used in", lookups |
| `preparationUses` | Adopted revisions, dish lines | Cycle checks, deletion guards |
| `searchIndex` | Searchable records (§9) | Search |
| `relatedDerived` | Bounded relationship queries | Related sections |
| `passages` index | Document content (§6.6) | Literature search |

- Derived indexes are **never the only place information exists**.
- They are updated incrementally in the same transaction as the change.
- `rebuildAll()` runs after import, restore and on request.
- **A test checks that incremental updates and a full rebuild give the same result.**

### 8.5 Backup format (Approved, D118)

**A documented format**, independent of the interface. The specification is written in S0 as `docs/gus/GUS_BACKUP_FORMAT.md`.

**Three versions are kept separate**: the application version, the database schema version and the backup-format version.

**Contents**
- `manifest.json`:
  - all three versions;
  - kind (`complete | smaller`);
  - counts per table;
  - SHA-256 of `data.json`;
  - the list of media blobs with hashes and sizes;
  - omitted documents, for smaller backups.
- `data.json`: canonical records only.
- `media/<hash>`.

**Derived indexes are regenerated** on restore.

**Smaller backups** leave out chosen, reacquirable literature files only. They keep the source records, locators, annotations and knowledge needed to understand what's missing (directive §23).

**Streaming**: fflate streaming zip, with File System Access on the desk where available. **Memory use is measured on real devices in S0** (V-9). A streaming library alone doesn't make the whole download-and-restore path bounded (directive §23).

**Readable exports**, for long-term portability (D118):
- Markdown per preparation, formulation and journal entry, plus CSV per table, in a separate export.
- So the knowledge doesn't depend on a particular Gus build (directive §49).

### 8.6 Import, restore and recovery (Approved, D117, D118)

**Staged candidate, then commit** (directive §45):
1. Import or restore writes into a **staging database** (`gus-staging-<run>`) and verifies it there: integrity, counts, media hashes, restrictions.
2. Only then is the working database replaced.
3. Replacement happens in one transaction, inside a Web Lock that keeps other tabs, background work and sync out.

**Before any destructive replacement**:
1. Check `navigator.storage.estimate()` for room for both the candidate and a recovery copy.
2. Establish a **verified recovery path**: a recovery copy of the current notebook in the staging area, re-read and checked against its manifest.
3. If that isn't possible, require an explicit backup step that is itself **verified by re-reading**. A started download isn't proof that a backup exists.

**Durable lifecycle record** (`importRuns`, `restoreRuns`):
- States: `preparing → staged → verified → committing → committed → verified-after → complete`, or `failed`.
- On start-up, any run not `complete` or `failed` is recovered by the same idempotent procedure. That procedure is safe to repeat after another interruption.

**Continuity**: a restore or replacement starts a **new notebook epoch**.
- Other devices are told the notebook was replaced.
- The replacement is never propagated as deletions.

---

### Storage compatibility (Approved, D136)

- **The rule**: the storage (schema) version advances whenever an older build could interpret newer records in a materially misleading or unsafe way, even when the stored structure is still physically compatible. Additive fields count when their meaning matters (S2.1: qualifiers, kept wording, draft versions → schema 5).
- **Backups**: a backup records its schema version, and a build refuses a newer one (`restoreBackup → newer-schema`).
- **Databases**: Dexie opens a database at a higher installed version when the tables it declares exist, so the version alone doesn't stop an older build. Every build therefore checks the version it actually opened (`src/app/notebook.ts → assertCompatible`) and refuses a newer notebook before reading anything.
- **Upgrades in progress**:
  - a build left open closes its connection and asks to be reloaded when a newer one upgrades (`versionchange`);
  - an upgrade blocked by a window that won't let go waits, and says so (`blocked`).
- **Limits**: builds released before D136 don't check. There are no downgrade migrations and no general backwards compatibility.
- **Tested** against the real earlier builds: `e2e/compat` (opt-in).

## 9. Search and retrieval (Approved, P-10; to verify: V-8)

**Requirements** (GUS §33, DECISION 87):
- local and deterministic;
- ranked;
- shows a match reason;
- exact matches beat context;
- the current kitchen is only a tie-breaker and never changes the selected scope;
- works without AI, a network or a literature provider.

**Starting point**: an in-house inverted index (`src/domain/search`), persisted in `searchIndex`.

| Aspect | Rule |
| --- | --- |
| Field weights | Names 10, aliases 8, subjects 4, labels and tags 3, body 1 |
| Normalisation | Accents and case folded, plural made singular (`normalizeName`), plus an editable synonym list |
| Ranking | Exact > alias > prefix > token, then explicit scope, then current kitchen as a tie-breaker, then recency |
| Match reason | Shown on every result |
| Keep distinguishable | Structural relationships, source provenance, and associations suggested by search |

**Change of approach**: a specialist library (MiniSearch, FlexSearch or SQLite FTS5) is adopted only if representative retrieval or performance tests justify it.

**Adopted (D172, W6)**: SQLite FTS5 in the storage core, beside the derived `searchEntries` table, instead of the in-house index. It supplies candidates only; ranking, reasons and relationships stay in `src/domain/search`. It is derived and rebuildable, never authoritative and never transferred. Types and tags are indexed (weight 4); subjects, labels, synonyms and recency aren't yet.

---

## 10. LooseLeaf and visual foundations (Approved, D103; amended by D125)

**The canonical design system is `GUS_DESIGN.md`** (D125): tokens, components, culinary patterns, motion, responsive composition, and the recorded departures from LooseLeaf. This section keeps the build mechanics.

**Layers** (GUS §84):
1. LooseLeaf: tokens, compositions, primitives.
2. Gus vocabulary (`src/styles/patterns/`).
3. Culinary interaction patterns.
4. Screens.

**Tokens**
- `design/gus-tokens.json` (v0.4) is compiled by `looseleaf-ui compile` through `npm run tokens`. CI fails if the committed output is stale.
- **`action-hover`** gets a distinct value; the proposal is action.700 light and action.300 dark. Contrast is verified in both themes (V-7).
  - **Implemented in S0** as literal values (`#264833` light, `#b9e0c5` dark): the action hue and chroma at the ramp's 700 and 300 lightness stops. LooseLeaf generates only 400–600 for brand hues.
  - `npm run tokens:check` verifies all 22 contrast pairs, hover included, and fails if hover equals action.
  - Generating 300 and 700 for brand hues is added to the upstream candidates below.
- **Action hierarchy**: the action colour is used sparingly, with a clear primary action in each context. On complex screens there can be more than one filled action where each context needs one. "One filled action per screen" isn't an absolute rule (directive §31).

**Fonts** (to verify: V-1)
- Self-hosted **Newsreader** (variable, optical sizes, roman; D125, replacing Instrument Serif) and DM Sans, in `public/fonts/`, with their licence notices.
- Precached, `font-display: swap`, and metric-matched fallbacks (Newsreader against Georgia, measured with fontTools).
- `font-synthesis: none`; no italic is shipped for Newsreader.
- Text size keeps following the system setting (DECISION 26).

**Guards**: a build check fails on any `@import url(`, `https://` or other network reference in the compiled CSS. LooseLeaf's Google Fonts import must never ship (ARCHITECTURE_BASELINE §7). Fonts and styles are tested offline.

**Upstream LooseLeaf improvements** are evaluated one at a time (P-15). Each goes upstream only if it's useful to LooseLeaf beyond Gus. Otherwise it's done locally. None blocks Gus. The candidates:
1. Scope of the `li` measure cap.
2. An option to switch off web fonts in `compile`.
3. A configurable theme storage key, and exporting `theme.js`.
4. Segmented-control wrapping and hyphenation defaults.
5. A two-region composition.
6. Generating the 300 and 700 stops for brand hues (action, accent), so hover colours can be token references (S0 finding).
7. A recessed and edge-highlighted elevation scale, and a segmented-control component (D125; GUS_DESIGN §2).
8. `--target-min` set where an application can override it without a specificity contest (the 46.75 px finding, D124 verification).

---

## 11. User interface architecture (Approved, D104)

### 11.1 Navigation and shell

**Destinations**:
- **Today**, including the advisory Plan.
- **Library**.
- **Capture**: the central action, not a destination.
- **Journal**.
- **Kitchen**: section, pars, opening and closing, menus, production and labels, orders and suppliers, costing, waste, equipment, workplace practices.

**Shell**
- Mobile: bottom navigation.
- Desk: a sidebar.
- Settings: in the header on mobile, at the foot of the sidebar on the desk.
- Search is global.

**Scrolling** (implemented in S0): the shell is the height of the screen and only `<main>` scrolls. So the navigation never covers content or a focused control at any scroll position (WCAG 2.4.11), and compositions save and restore each region's position in `<main>`.

**Resume**: the last meaningful location, including scope, filters and collection, is kept under `gus.resume`. Camera and dialogs are never restored. Developing work is preserved separately from navigation (GUS §76).

**Consequential or destructive actions** ask for confirmation. Ordinary reversible actions get Undo instead (GUS §96).

### 11.2 State and routing

- **Routing**: preact-iso, with routes declared per feature.
- **State**:
  - Persistent state lives in Dexie, read through live queries.
  - Shared UI state that doesn't persist uses a small module store with a hook, the pattern Mep uses for `saveStatus` and `UndoBar`.
  - `@preact/signals` is an option only if that becomes necessary.
- **Developing work lives in the database.**
- **Escape never discards work** (GUS §99).

### 11.3 Compositions and patterns

**Working contexts** (D124): phone (portable reference, capture, personal use), compact tablet (operational reference, preparation, production) and desktop (editing, research, library management). They are emphases, not restrictions: every context has the whole feature set. Layouts respond to available space, content and input capabilities, never to device identity. There are no device-specific routes or duplicated features.

**Compact tablets** (8-inch, portrait and landscape) are a first-class target:
- single-column or parallel compositions chosen by the space a region actually has (container queries on the record, not screen sizes);
- ingredients and method side by side where the record is wide enough;
- reading comfort at arm's length and generous targets;
- light-mode legibility in bright kitchens;
- motion that stays cheap on modest hardware.

**Four compositions**: focused, collection/detail, content/context and parallel workspace. A composition may give its regions minimum widths in rem: they sit side by side only when the composition's own width holds them all, and otherwise behave as on a narrow screen, even on a wide one (D124; the Library uses 15 and 40 rem, GUS_DESIGN §7).
- On narrow screens, switching between regions keeps each region's **selection, scroll position and unsaved work** (directive §30).
- There is no universal tabbed workspace or docking system.

**Patterns** grow from real needs. The first set:
- `RecordHeader`, `RecordList` and `RecordRow`;
- `RelationshipSection` and `RecordPicker`;
- `IngredientTable`, `QuantityText`, `MethodSteps`, `Guidance`;
- `ProvenanceRef`, `RestrictionMark`, `AttentionNotice`, `DraftStatus`;
- `Workspace`, `ActivityRegion`, `SectionEditor`.

**Abstraction rule** (directive §54): specialised culinary components start inside features and move to `src/ui/patterns` when a second feature needs them. They aren't built in S0 before real culinary content exists.

---

## 12. Cross-device continuity

**Approved requirement; mechanism open** (D116; directive §26–27).

### 12.1 Requirement

**Seamless continuity is part of the initial release.** Once it's set up:
- ordinary sync needs **no** routine export, import, file-picker management or manual transfer of bundles;
- it's explicitly enabled and end-to-end encrypted;
- manual handover stays as a recovery fallback (D110).

**It syncs**:
- ordinary records and their relationships;
- formulation drafts;
- adopted revisions;
- evidence and media;
- journal entries and investigations;
- deletions;
- restriction changes;
- large documents, selectively.

**It must**:
- surface conflicts explicitly;
- never combine conflicting adoptions;
- keep both concurrent offline changes, and what they mean, until the chef reconciles them.

**Sync is never the only backup.**

### 12.2 Candidate mechanisms

These are candidates, not established solutions. None of the following is assumed: that iCloud, Google Drive or OneDrive give the browser access, authentication, background behaviour or conflict handling that's needed (directive §26).

| Candidate | What would need to be true |
| --- | --- |
| A. Chef-held provider storage through the provider's own API | OAuth with PKCE works from an installed PWA on iOS and the desk; per-aggregate encrypted objects can be read and written without a file picker; rate limits and quotas are workable |
| B. A small encrypted relay the chef controls (self-hosted or a minimal hosted function) | Operating and maintenance cost are acceptable; nothing readable is ever on the server |
| C. A managed local-first sync service | End-to-end encryption is available or can be layered on; cost, lock-in and data location are acceptable; approval under D97 |
| D. Manual handover only | **Doesn't meet the requirement.** Fallback only |

### 12.3 S0 feasibility investigation (directive §26.1)

Prototypes, tested on **iOS (installed PWA) and the desk**. A desktop-only proof doesn't count. It establishes:
- viable mechanisms;
- authentication and authorisation;
- the limits of installed PWAs;
- encryption and key management, including recovery when a key is lost;
- provider access and operating limits;
- how offline changes are handled;
- the identity and conflict metadata needed (feeding §8.2);
- large media and selective literature transfer;
- cost and maintenance;
- which metadata would sit outside the encryption (§7.4);
- remaining assumptions and risks.

**If no mechanism can meet the requirement, work stops and the evidence and alternatives are presented** (directive §26.1). Routine manual handover is never quietly substituted.

**Decision and implementation**: the final design and any provider are approved before S9. Implementation happens in S9.

**Test scenarios** (S9 and S10b):
- interrupted transfers;
- conflicting deletions;
- missing media;
- restoring an older backup (a new epoch);
- recovery of encryption keys;
- a draft started on mobile, continued on the desk and adopted;
- a restricted payload checked by `canDisclose`.

---

## 13. Platform (P-13 and D127, superseded by D137 and D138; to verify: V-2–V-4)

> **Superseded as direction, 7 Dec 2026.** Native-first delivery and recovery independent of Gus replace the web-first direction and the permanent PWA fallback. Kept as the record of the accepted application's behaviour and limits.

**Web-first, not necessarily web-only (D127).** The installed PWA is first-class and stays so. Native delivery is a possible extension, for the same application, investigated only with separate authorisation and at no additional recurring cost.

| Context | Delivery (preferred direction, not a commitment) |
| --- | --- |
| iPhone | Installed PWA |
| Android compact tablet | Investigate a directly installed native app (a native runtime such as Capacitor), no store required |
| Desktop | Responsive web app |
| iOS native | A future option only |

**Native readiness, not native commitment**:
- One culinary domain, one workflow implementation, one design system. Platform-dependent behaviour stays behind `src/platform` adapters, and native compatibility is considered when capture, storage, notifications, timers, literature and continuity are built. No speculative abstraction layers.
- The notebook, its formats (backup v1, D118) and its recovery never depend on an app store, a signing certificate or a developer membership. Losing a native channel must never prevent recovering the chef's knowledge: a backup restores into the PWA.
- A native runtime is not assumed to give more durable storage, reliable background execution or reliable audible alerts. Each is established by implementation and device verification.

**Feasibility investigation** (N1 in GUS_ROADMAP, provisionally before S3, by separate authorisation, synthetic data only):
- **Fit**: compatibility with the app and the Vite build.
- **Storage and service worker**: native storage, origin and persistence; service-worker behaviour inside the runtime.
- **Moving between runtimes**: backup, migration and recovery; device identity and causal history (D121).
- **Android distribution**: direct installation, signing and updates.
- **Device capabilities**:
  - notifications, timers, screen wake and lifecycle;
  - camera, microphone, documents and incoming shares;
  - secure credential storage.
- **Cost**: security, dependency maintenance and distribution; practical development and device-verification costs.
- **iOS**: may use occasional access to a friend's Mac and free personal signing, if available. Not a committed resource; nothing is bought.

**The PWA today** (unchanged):

| Capability | Gus approach |
| --- | --- |
| Offline | Workbox precache, as in Mep |
| Installation | iOS Add to Home Screen; desktop install |
| Camera and microphone | As in Mep, with permissions explained in context |
| Timer **state** | Persisted. Countdowns are recalculated from stored start times, so a timer keeps its correct expiry across suspension |
| Timer **alerts** while suspended or closed | **Not promised** (V-3). The timer says so plainly. In the app: a sound and a visual alert, and wake lock during active timing. Expiry draws attention; it never means "ready" |
| Storage durability | `persist()`, backup reminders, continuity |
| Large files | Measured in S0 and S8 |
| Background processing | Not relied on. Extraction runs in a foreground worker, with honest progress |

**Tested on real devices**: installation, offline launch, updates, permissions, wake lock, persistence, suspension and recovery (GUS_ROADMAP §6).

**Compact Android tablets** (D124): the same PWA in installed Chrome, with no hardware-specific dependency. For the slices that use them:
- optional screen wake lock during active preparation;
- reliable restoration of working recipes after interruption;
- timer state under Android backgrounding and screen locking.

All of these are subject to browser and operating-system limits, and are stated as such. Stylus, programmable buttons, barcode scanning, kiosk mode and device management are out of scope.

---

## 14. External processing boundaries (Approved, D107; providers deferred)

**Interfaces, no providers** (directive §5, §32):

| Interface | What it does |
| --- | --- |
| `TextExtractor` | Deterministic extraction (for example pdf.js or EPUB, chosen in S8). Returns text with locators |
| `PassageRetriever` | Deterministic retrieval over passages |
| `Interpreter` | Turns text or media into a **draft** with uncertainties and source references. The rules-based readers are the only implementations |
| `canDisclose(payload, purpose)` | Every external exit (§7.4) |

**Rules**
- Deterministic processing and assisted reasoning stay distinct.
- An interface **doesn't authorise** external processing.
- No AI providers, credentials, agent infrastructure or embedding stores in the initial reconstruction.
- **Kept distinct** for any future assisted reasoning:
  - original material;
  - extracted content;
  - retrieved passages;
  - interpretation;
  - general explanation;
  - hypothesis;
  - adopted knowledge.

---

## 15. Application structure (Approved, P-6)

```
src/
  domain/     pure: quantity, scaling, units, parsing, formulations (resolveInForce, walk, cycles),
              comparison, allergens, costing, stock, scheduler, prep, timings, restriction, search,
              foodSafety, journal
  data/       Dexie schema, repositories, queries, integrity, indexes, backup, mepImport, mediaStore, staging
  app/        operations: formulations/adoptDraft, formulations/deriveFormulation, capture/organise,
              evidence/integrateEvidence, journal/integrate, production/recordBatch, production/completeTask,
              kitchen/carryForward, backup/restore, migration/importMepBackup, continuity/* (S9)
  platform/   camera, microphone, wakeLock, notifications, storagePersistence, files, deviceId, locks
  ui/         shell, compositions, patterns, primitives
  features/   today, library, capture, journal, kitchen, settings
  styles/     looseleaf import, compiled Gus theme, patterns, features
```

**Dependency rules**, checked by an automated test that parses imports:

| Module | May import |
| --- | --- |
| `domain` | Nothing internal |
| `data` | `domain` |
| `app` | `data`, `domain`, `platform` (locks and files: §8.3 and §8.6 put import, restore and collection inside Web Locks; S0 correction) |
| `platform` | Nothing internal |
| `ui` | `domain` (types and formatting), `platform`. Never `features`, `app` or `data` |
| `features` | `app`, `data` (queries), `ui`, `domain`, `platform`. Never another feature |
| `config` (added in S0) | Nothing. Build-time constants only (deployment kind, database names, storage prefix); every layer may import it |
| `core` (S0, transitional) | `domain` only. Mep's pure modules not yet adopted; each moves to `domain` in the slice that uses it, and nothing new may import `core` |

**Operations that matter live in `src/app`**: adoption, evidence integration, production recording, import and restore. That way their rules exist once (directive §20).

**Not introduced**: dependency-injection containers, command buses, repository interfaces with several implementations, event sourcing or generic graph layers. The structure stays understandable to one developer maintaining a personal app.

---

## 16. Testing architecture (Approved, P-11)

| Level | Tool | Covers |
| --- | --- | --- |
| Domain | Vitest | Quantity fixtures, scaling exceptions, comparison, resolveInForce, occurrence snapshots, path-based cycles, allergens, costing, restrictions, search ranking, scheduler. Mep's core tests ported first |
| Data and integration | Vitest + fake-indexeddb | Repositories, integrity, index rebuild = incremental, backup round trip, drafts after reload, garbage-collection safety |
| App operations | Vitest + fake-indexeddb | Atomic adoption, base-moved detection, integration, production snapshots, staged import and restore with interruption recovery |
| Migration | Vitest + fixtures for all 14 Mep schemas; the real backup locally only | GUS_MIGRATION §10 |
| Architecture | Vitest | Import boundaries, storage namespaces, workflow targets, no network CSS |
| Interaction | Playwright | Integrated journeys at 320, 390 and 1400 px, offline, interruption; compact-tablet viewports (600×960, 960×600, 744×1133, 1133×744) for compositions, reflow and axe. Responsive emulation is **not** physical tablet verification (D124) |
| Accessibility | @axe-core/playwright, plus manual keyboard and screen-reader checks | A clean axe run is **not** a claim of WCAG conformance (directive §25) |
| Device | Manual checklists | GUS_ROADMAP §6 |

Further test dependencies are added only where justified. A passing unit test is never taken as proof of how the app behaves when a phone suspends it.

---

## 17. Decision summary

| Area | Decision | Status |
| --- | --- | --- |
| Hosting isolation | Separate origin and namespaces; guards | Approved; provider and domain open (O-13, O-1) |
| Vocabulary | Gus terms everywhere on the branch | Approved (D98, D99) |
| Formulation dimensions | Six independent fields | Approved (D99) |
| Drafts and adoption | Immutable revisions, synced drafts, explicit atomic adoption | Approved (D101) |
| References | Navigational versus evidential; stable element ids | Approved (D101, D111) |
| In force | Explicit; single-candidate fallback; suggestions aren't choices | Approved (D100) |
| Nested | Live or pinned; occurrence-aware snapshots; path-based cycles | Approved (D113) |
| Quantities | Text plus small value union; measurement, containers, relative, remainder; scaling exceptions | Approved (D102) |
| Media | Originals kept; record ≠ blob; safe garbage collection | Approved (D114) |
| Persistence | One Dexie database + staging; derived indexes | Approved; literature storage open (O-8) |
| Sync conventions | Tombstones, per-record versions, aggregates, epochs | Approved in principle; S0 validates |
| Backup | Documented versioned format; complete and smaller; readable exports | Approved (D118) |
| Continuity | Seamless, encrypted, explicit; separate disclosure purposes | Approved requirement; mechanism open (D116, O-9) |
| Literature | Initial-release capabilities; availability per device | Approved requirement; formats and storage open (D115, O-8) |
| Platform | PWA; honest timer limits | Approved |
| Processing | Interfaces only; no providers | Approved (D107) |
