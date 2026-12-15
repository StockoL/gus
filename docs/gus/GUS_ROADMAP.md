# Gus: implementation roadmap and governance

**Status**: approved, 1 Dec 2026, as amended by the architectural approval directive (Parts V and VI).
**Authorised now**: documentation only. C0 and every slice need their own explicit authorisation.

Part of `docs/gus/`.

> **Gus primary; Mep compatibility retired (D168, 14 Dec 2026).** Mep is Gus's predecessor. Wherever this roadmap asks for a Mep import, migration accounting, a legacy area, a real Mep backup rehearsal or a trial notebook made from a Mep backup, that requirement is **retired**; the text is kept as written. The Notebook release's "Migration" row lapses; native backup, verification and restore stay required before adoption. Mep's deployment and `main` stay untouched until a reviewed transition (`reports/H-CONSOLIDATION.md` §9).

> **Releases (D148–D156, 10 Dec 2026)**: Gus is adopted in permanent stages on one architecture and one authoritative notebook: the **Notebook release** (first permanent professional adoption), then **FPU** (the first complete professional working environment), then the **complete agreed scope** (§2.1). The route to FPU is §5a. Detail and rationale: `FPU_RECONCILIATION.md` (revision 2).
>
> **Technology (D157–D159, 11 Dec 2026)**: **Tauri is selected** and C2.1 is closed (`c2.1/SELECTION.md`). Physical Android testing is deferred, not waived: it no longer blocks implementation, and stays mandatory before Android adoption and professional service use (D158). The next step is **F1**, planned in `F1_PLAN.md` and waiting for review and authorisation.
>
> **Platform order (D144–D145, 8 Dec 2026)**: Windows and Android first. Wherever this roadmap asks for iOS or iPadOS, that requirement stands, **iPhone capture included**, but may be met after First Professional Use. macOS, Linux and browser delivery are deferred. What First Professional Use includes is settled after selection (D143).

## 1. Principles

- **Build incrementally, verify continuously, release holistically.**
- **Slices are engineering and verification milestones, not product releases** (directive §3).
- They're ordered by technical dependency, architectural coherence and engineering merit. *Amended by D150 (10 Dec 2026)*: the route to FPU (§5a) is also ordered to reach **permanent professional adoption** sooner, without weakening any foundation.
- **Mep isn't resumed** (D143). Until the Notebook release, Louis works without either application.
- *Amended by D149, D150*: **releases are permanent and staged** (§2.1), never an MVP or a transitional application. Each meets every applicable foundational requirement and needs explicit acceptance before adoption. Operational parity with Mep is necessary for FPU but not sufficient.
- **Writing every planned piece of code isn't release readiness** (directive §70).

## 2. Agreed scope (directive §4; D108)

*D149 (10 Dec 2026): this is the **complete agreed scope**. It is delivered across the releases in §2.1; none of it is dropped.*

| Area | Included |
| --- | --- |
| Library core | Preparations; formulations with immutable revisions, drafts and explicit adoption; ingredients, products, suppliers; dishes and direct dish ingredients |
| Knowledge | Techniques, concepts, sources, reference notes, guidance, workplace practices |
| Capture | Global capture, original evidence, Inbox, structured consolidation |
| Retrieval | Unified search, subjects, collections, contextual navigation |
| Reflection | Journal entries, investigations, deliberate integration |
| Work | Today, preparation sheets, working recipes, advisory Plan, concurrent timers, production records |
| Kitchen | Sections, menus, stock, orders, costing, allergens, labels, equipment, checklists and the other retained Mep capabilities |
| Literature | Consultation, retrievable passages, locators, personal integration (D115) |
| Continuity | Seamless, explicitly enabled, end-to-end encrypted, across devices (D116) |
| Foundations | Offline core; backup, migration, recovery, long-term portability; the approved visual identity, compositions, patterns and accessibility |

**After the initial release** (directive §5):
- AI-assisted interpretation and reasoning, AI providers, credentials, embeddings and adapters.
- Handwriting recognition beyond the extraction established for literature.
- Curated knowledge collections.
- Contexts for the formulation in force other than the kitchen, unless shown to be necessary.

Proportionate boundaries for these are defined now. No speculative infrastructure is built.

### 2.1 Releases (D149–D155)

| Area | Notebook release | FPU adds | Complete agreed scope adds |
| --- | --- | --- | --- |
| Foundations | Native foundation (Windows, Android); storage, integrity, backup, recovery, restriction, change metadata; non-destructive updates | | iOS and iPadOS (D144, D145) |
| Migration | Every Mep record accounted for; legacy area (D152) | | Legacy records mapped into their features as they arrive, never by re-import |
| Library core and knowledge | Accepted S1–S2.1 behaviour; menus and dish lines; ingredients, products; search | Techniques and reference notes as records | Concepts, subjects, collections beyond what search needs; workplace practices in full |
| Capture | Text, photo, dictation, audio on the tablet; titles, descriptions, association; originals; Inbox; manual interpretation; collection import | | Automatic photograph recognition (D154); iPhone capture (D144) |
| Reflection and enquiry | | Journal, clarifications, experiments, investigations, reasons (F8: the first update, D156) | |
| Literature | | Limited local PDF and EPUB (D153) | Extraction, indexing, passages, annotation, assisted research (D115) |
| Work | | Sheets, working recipes, advisory Plan, active and process time, multi-day production, service with assembly guidance, closing and handover (D155) | Advanced scheduling |
| Kitchen | | Readiness and observations, ingredient requests, allergens, batches, labels | Costing and GP, supplier administration, waste (D152) |
| Cross-device | Checked transfer of editing authority (D151) | | Seamless encrypted continuity (D116) |

**From the Notebook release, the authoritative notebook is production data** (D150): development, experimental migrations, migration rehearsals and destructive tests stay isolated from it, and every later release upgrades it in place, verified and non-destructively.

## 3. C0: baseline and reconstruction preparation

Done on `main` **only when authorised**. The full sequence is in `RECONCILIATION_MAP.md` §6.

1. **Privacy review** of the pending changes: documentation, screenshots (`docs/ui-audit/`), fixtures and `docs/GUS.md`, for private or workplace material (directive §53, §77).
2. **Commit the pending changes in deliberate, logical groups.** No bulk commit.
3. Run and record the existing test suite, type check and build.
4. **Tag** `mep-baseline-2026-12` (the recoverable Mep baseline).
5. **Make an independently verified Mep notebook backup**: exported, then re-opened and checked. The Git tag and the notebook backup are separate recovery assets.
6. **Generate the Mep fixture backups**, one per schema version from 1 to 14, using Mep's own test helpers.
7. Evaluate hosting options and **seek approval** before setting up any service (O-13).
8. Create the `gus` branch and the worktree `../mep-chef-notebook-gus`.
9. Apply the canonical-document changes prepared for the branch (`RECONCILIATION_MAP.md` §3–5) on `gus` only.
10. Mep's deployment, data and `main` stay as they are. From then on Mep gets maintenance fixes only.

**C0 outcome (1 Dec 2026): complete, with one explicit waiver.**
- Done: privacy review and corrections; grouped commits on `main`; tests (525), type check and build passing; tag `mep-baseline-2026-12` (`a99a7c5`); fixtures for schema v1–v14, generated and verified with Mep's importer; hosting compared; `gus` branch and worktree; branch documentation applied.
- **Waived by Louis**: step 5, a fresh, independently verified backup of the live notebook. He accepted that the latest existing backup (30 Nov 2026) is out of date. Development and migration testing use the synthetic fixtures and the existing historical backups, which stay local. The waiver doesn't change D120: the professional trial still starts from a verified final Mep backup.
- Approved after C0: Cloudflare Pages as the testing host (O-13). Pushing `main`, the baseline tag and `gus` was authorised, under the deployment and privacy safeguards. The production origin and domain stay open until S10c (O-1).

## 4. Branching and deployment

| Branch | Purpose | Deploys to |
| --- | --- | --- |
| `main` | Mep, fixes only | Unchanged (`stockol.github.io/mep-chef-notebook/`) |
| `gus` | Reconstruction trunk | Stable testing origin, `gus-test` (once hosting is approved). Release candidates go to the production origin only with approval (S10c onwards) |
| `gus/<slice>-<topic>` | Work branches | Ephemeral previews, `gus-preview`. Throwaway; continuity disabled |

- Separate deployment workflows. Mep's `deploy.yml` is never changed to deploy Gus.
- **Changing the default branch or the deployment workflow must never accidentally replace Mep** (directive §61).
- **CI on every pull request into `gus`**:
  - type check;
  - Vitest;
  - architecture guards;
  - Playwright with axe;
  - build;
  - fixture migration rehearsal.

## 5. Slices

The criteria in §7 apply to every slice, in addition to its own acceptance criteria.

### S0: Foundations

Organised in four strands (directive §54):

**1. Environment, isolation and deployment safeguards**
- Branch and worktree; approved hosting.
- Database and storage namespaces; staging database.
- Guards for the `'mep'` database name, unprefixed keys and deployment targets.
- CI, Playwright and axe.

**2. Early technical feasibility investigations**, each with a written outcome in `docs/gus/feasibility/`:
- **Continuity** (GUS_ARCHITECTURE §12.3). Prototypes on an installed iOS PWA **and** the desk:
  - mechanisms, authentication, encryption and key recovery;
  - metadata left outside the encryption;
  - conflict metadata (feeds §8.2), media, selective literature;
  - cost.
  - **If no viable mechanism exists, stop and escalate** (directive §26.1).
- **Literature**:
  - realistic document sizes;
  - extraction workloads (pdf.js and EPUB);
  - storage on representative mobile devices;
  - the effect on backups;
  - Google Play Books access (O-2).
- **Backup streaming and restore**: memory and time, measured on real devices (V-9).

**3. Domain and persistence foundations**
- **Quantity fixtures written first**, expanded beyond GUS_ARCHITECTURE §5.5 as needed. Then the quantity model, reader and display.
- Ports of Mep's core tests: units, scaling, rounding, restriction rules, the step reader.
- Schema conventions, informed by the continuity investigation: ids, tombstones, per-record versions, epochs.
- Repositories, the integrity checker, MediaStore with safe garbage collection.
- Backup format v1 with `GUS_BACKUP_FORMAT.md` and round-trip tests.

**4. Interface foundations**
- Shell with the five destinations and the desk sidebar.
- The four compositions, with state kept when switching on narrow screens.
- Tokens (with the hover fix), self-hosted fonts and their licence notices, the no-network-CSS guard.
- Shared primitives.
- **No specialised culinary UI abstractions before real content exists** (S1–S2).

**Acceptance**
- Quantity fixtures, ported tests and backup round trip all pass.
- The guards fail when they should.
- The shell passes axe and manual keyboard checks at 320, 390 and 1400 px, at 200 % text, in light and dark, and offline.
- Feasibility outcomes are written.
- **Measured foundations** (bundle size, start-up time, backup memory) are recorded.
- No unresolved foundational defect carries forward (directive §54).

**Checkpoint C1**: foundations and feasibility. **Closed 1 Dec 2026** (`reports/C1.md`); VoiceOver carried forward.

### S1: Culinary core and Library reading

**Scope**
- Preparation, Formulation (independent dimensions), FormulationRevision (embedded content, stable ids), Ingredient, Product, Supplier, Dish, DishLine.
- In-force resolution with suggestions.
- Nested references: live, pinned, occurrence-aware, path-based cycles.
- Derived indexes.
- Reading on phone and desk; working quantities with scaling exceptions.
- **Mep importer, culinary part**: staged pipeline, legacy, restrictions, reports.

**Difficult cases are required** (directive §55):
- nested preparations;
- qualitative quantities;
- approximation and basis;
- non-proportional scaling;
- incomplete workplace recipes;
- alternative formulations;
- historical revisions;
- direct dish ingredients;
- recursive scaling, costing and allergens.

**Acceptance**
- Difficult-case fixtures pass.
- All 14 Mep schema fixtures import within the implemented scope.
- The real-backup rehearsal (when authorised) shows no blocking items.

**Read-only real-data testing** starts here, as engineering validation only (A-12).

**Status**: **accepted 2 Dec 2026**, on build `f2c1c8a`; baseline tag `gus-s1-accepted`.
- **Evidence**: `reports/S1.md` addendum 8 and DEVICE_CHECKS.md §9. F-1 to F-12 were collectively confirmed.
- **Deferred, non-blocking**: physical checks on a compact Android tablet and an iPad (§6, DEVICE_CHECKS.md §8).

### S2: Formulation development

**Scope**
- Drafts (autosave, survive restart), adoption with base check, restore as a new revision.
- Section editors, groups, the quantity reader, the step reader, guidance.
- Corrections versus revisions; derivation.
- Comparison: parallel on the desk, switching on narrow screens.
- Choosing the formulation in force.

**Acceptance**
- Autosave never adopts.
- Adoption is atomic.
- Element ids are stable as specified.
- Evidential references stay fixed to their revision.
- Comparison fixtures pass.
- Escape never discards work.
- **The desk formulation-development experience is verified**, as well as reading and small corrections on mobile.

**Status**: **implemented 2 Dec 2026; stopped for review.**
- Automated acceptance passes (`reports/S2.md`, completion report).
- The physical checks are in DEVICE_CHECKS.md §10, not yet run.
- Decisions: D128–D130.

**S2.1 (2 Dec 2026)**: usability refinement within S2, after physical desk use (`reports/S2.1.md`).
- Decisions: D131–D133.
- Implemented; physical checks in DEVICE_CHECKS.md §11.

**Status**: **accepted 5 Dec 2026**, with S2.1, on build `e84e318`; baseline tag `gus-s2-accepted`.
- **Evidence**: E-1 to E-11 and W-1 to W-12 collectively confirmed (`reports/S2.1.md` → "S2 and S2.1 accepted").
- **Next**: C2.1, technology architecture reassessment, before S3. Review 06A is complete and accepted as the basis for investigation; 06B.0, the experimental specification, is authorised (7 Dec 2026): `c2.1/README.md`. The roadmap is otherwise unchanged.

**S2.1 final amendments (5 Dec 2026)**: D134–D136.
- Accepted subject to physical acceptance; deployed as `e84e318`.
- S2 remains open pending E-1 to E-11 and W-1 to W-12.
- **Before S3**: a technology architecture reassessment, then comparative feasibility work. Neither is authorised yet, and S3 and N1 aren't to begin.
- **Before production**: verify the blocked-upgrade notice. Carry the 0.4 s pending-typing loss into the lifecycle and persistence assessment.

**Checkpoint C2**: culinary domain and formulation development. Material weaknesses in the domain model are resolved here, before later features depend on them.

### N1: Native runtime feasibility (checkpoint; separate authorisation; D127)

> **Replaced by C2.1's Review 06B** (D137; `c2.1/06B_PLAN.md`). Kept as history.

Provisionally before S3, because capture, notifications and timers are where native capabilities matter.

- **Not part of any slice, and not a commitment.** It may be deferred, or found unnecessary.
- **Form**: a feasibility prototype with synthetic data only, investigating the questions in GUS_ARCHITECTURE §13. The likely shape is an Android build of the same application (Capacitor or an equivalent), installed directly, with no store.
- **Constraints**: no expenditure, accounts or native dependencies before authorisation.
- **Outcome**: a report of measured results, costs and risks, and a recommendation: adopt for Android, defer, or stay web-only.

### 5a. The route to FPU (D149–D151; 10 Dec 2026)

*For the route to FPU this replaces the order of S3 to S10.* Each step reuses the content of the slices named; their acceptance criteria and §7 still apply. Details: `FPU_RECONCILIATION.md` §7.

| Step | Content | Slices reused | Depends on | Release |
| --- | --- | --- | --- | --- |
| F0 | Technology selection and authorisation (separate process). **Done: Tauri, D157 (11 Dec 2026)** | | | |
| F1 | Native foundation, update path, build provenance. **Plan: `F1_PLAN.md`. Accepted at phase level, D165** | S0 | F0 | Notebook |
| F2 | Library and migration with the legacy area; menus; search. **Plan: `F2_PLAN.md` (amended after review, D166; for approval)** | S1, S2, S4 (search) | F1 | Notebook |
| F3 | Capture and evidence | S3 | F2 | Notebook |
| F9 | Checked transfer of editing authority; *feasibility investigated during F1–F2, to reduce release risk* | S9 (in part) | F2 | Notebook |
| — | **Notebook release**: verification, acceptance, adoption | S10 | F1–F3, F9 | |
| F8 | Enquiry and limited literature: **the first permanent update** (D156) | S5, S8 (in part) | F3 | Update |
| F4 | Today and production | S6 | F2 | Update |
| F5 | Section readiness | S7 (in part) | F4 | Update |
| F6 | Service and assembly | | F4, F2 | Update |
| F7 | Closing and handover | | **F5 and F6** | Update |
| — | **FPU**: verification, acceptance | S10 | All | |

**Estimates** (`FPU_RECONCILIATION.md` §8, §11; revised for Tauri to the Notebook release in `F1_PLAN.md` §10) are **provisional planning ranges, not commitments**. They keep implementation, verification, owner review and elapsed time apart, and give figures for keeping or re-implementing the TypeScript domain code. No saving may waive a technology-selection requirement.

**Acceptance**: every release runs GUS_ROADMAP §8's journeys that apply, plus `FPU_RECONCILIATION.md` §9's S-1 to S-15 that apply.

### S3: Capture and evidence

**Scope**
- Global multimodal capture, with optional removable context and return-to-place.
- Media records keeping originals, with derivatives.
- Associations: navigational and evidential.
- Full restriction propagation and `canDisclose`.
- Inbox.
- Pending evidence, the interpretation workflow, and the desk evidence workspace.
- Importer for notes, media and links.

**Acceptance**
- Mep's restriction cases are ported and passing.
- Evidence never changes an adopted revision.
- Evidence survives reorder and deletion.
- Originals are kept; garbage collection is safe.

### S4: Library knowledge and search

**Scope**
- Techniques, concepts, sources and references with locators, reference notes, workplace practices (O-3), guidance.
- Subjects (O-6) and collections.
- Library home; search with reasons; related sections; record picker.
- Importer for techniques, templates, kitchen notes, collections and lists.

**Acceptance**
- Ranking fixtures pass; exact matches beat context; scope is kept.
- Performance at a representative size (V-8).

### S5: Journal and investigations

**Scope**
- Journal entries (four kinds plus unclassified; supported or ruled out; history).
- Investigations (lifecycle, current understanding, further questions).
- Deliberate integration.
- The interface for classifying historical attempts (O-10).
- Importer for the journal.

**Acceptance**
- No automatic promotion.
- Workplace formulations are never touched by integration.
- Terminology history is kept.

**Integrated knowledge-system review** (after S5; directive §56). Complete journeys connecting:
- captured evidence;
- interpretation;
- developing formulations;
- source references;
- techniques and concepts;
- observations and hypotheses;
- investigations;
- deliberate integration.

These include representative troubleshooting journeys that **keep uncertainty** rather than declare findings.

### S6: Today and production

**Prerequisites brought forward**: the minimal kitchen, section, food-safety and validation pieces S6 needs. Full administration screens stay in S7.

**Scope**
- Preparation sheet: linked preparations and plain tasks; quick add (lookup and text in one box); completion separate from navigation; undo.
- Working recipe.
- Advisory Plan (`greedyScheduler` ported).
- Concurrent timers and the activity region.
- Production: actual yield, batches, labels, durations, occurrence-aware resolution snapshots.
- Deliberate carry-forward.
- Importer for operational history (historical, never current).

**Rules and acceptance**
- **Labels are never produced against missing or invented shelf-life rules.**
- Completion, actual yield, batch, label and reflection stay distinct.
- Timer state survives suspension; alerts are described honestly.
- **Compact tablets** (D124):
  - optional screen wake lock during active preparation;
  - reliable restoration of the working recipe after interruption;
  - large, legible quantities and instructions;
  - minimal interaction while working;
  - offline access to local recipes and production information;
  - timer behaviour under Android backgrounding and screen locking, within platform limits.
- **Interaction budgets are part of acceptance testing.** Each of these stays direct and low-friction:
  - completion;
  - undo;
  - opening a linked working recipe;
  - starting quick add;
  - opening Capture;
  - opening Plan;
  - reaching visible timers.

### S7: Kitchen administration

**Scope**
- Kitchens, sections, pars, opening and closing, menus (with the menu study view), stock, orders, suppliers, costing and GP, allergens and the matrix, house rules and food safety, labels, waste, equipment, weekly goals.
- Importer for the remaining tables.

**Acceptance**
- Mep's allergen, costing, stock and food-safety behaviour is ported and passing.
- The importer has no `unexpected-table` or unmapped entries for essential records.

**Checkpoint C4: core application completeness review.** Gus isn't described as feature-complete while literature and continuity are outstanding (directive §57).

### S8: Literature

**Scope**
- Informed by the S0 findings.
- Documents with per-device availability; extraction; passages; locators; parallel consultation; extraction into reference notes; deliberate integration; offline; selective retention; complete and smaller backups.
- **The minimum capabilities in GUS_ARCHITECTURE §6.6 stand.** If one proves infeasible, it's escalated for a product decision, never removed quietly (directive §58).

**Slice review** after S8.

### S9: Cross-device continuity

**Scope**
- Final design from the S0 findings. **Approval of any external provider or service** comes first.
- Across Android, iOS and desktop, phones and compact tablets alike (D124).
- Seamless, explicitly enabled, end-to-end encrypted continuity covering:
  - records, drafts and revisions;
  - evidence and media;
  - journal entries;
  - deletions and restriction changes;
  - conflicts, epochs;
  - selective literature.
- Manual handover kept as a fallback.

**Acceptance**
- **Mobile capture → desk draft development → mobile consultation**, without routine manual transfer.
- Offline changes, conflicts, deletions, missing media, interrupted transfers, older restored backups, key recovery and restriction checks.

**Full feature-completeness review** against §2 (directive §59).

### S10: Integrated testing, professional trial and release assessment

- **S10a. Integrated verification**:
  - full regression;
  - acceptance journeys (§8);
  - accessibility;
  - performance at representative sizes;
  - offline;
  - integrity;
  - final migration rehearsals.
- **S10b. Device and recovery verification**:
  - real installations (iOS, Android phone and compact tablet, desktop);
  - permissions, interruption, continuity, backup;
  - recovery drills, including failed and interrupted import, restore and eviction;
  - application rollback compatibility (GUS_MIGRATION §13).
- **S10c. Controlled professional trial**, after **explicit approval following S10a and S10b**. The trial runs at the **intended production origin** with the `gus` database: that origin is resolved before S10c (O-1). The authoritative trial notebook is created from the verified final Mep backup (GUS_MIGRATION §13). The release candidate is used for real professional work, and all new work is kept. From here on, experimental builds and destructive tests run only on the testing origin and previews.
- **S10d. Release assessment**:
  - resolve blocking defects (§9);
  - verify the trial data;
  - review the rollback window (O-12);
  - assess readiness for promotion.
  - **No fixed trial length**: completion depends on representative evidence.

**Checkpoint C5**: release readiness.

### S11: Production promotion and release

Only after **explicit approval of production deployment**.

1. Resolve before deployment: the repository arrangement (O-11), and the manifest identity and icons. The production origin and domain (O-1) are already settled before S10c.
2. **Promote the trial installation itself**: the same origin, the same `gus` notebook; only the build changes. No re-import of Mep, and no data migration unless the contingency in GUS_MIGRATION §13 is separately approved.
3. Verify the data, media, relationships, restrictions, backup and continuity.
4. Mep is kept independently as a fallback.

**Checkpoint C6**: production release and rollback readiness.

## 6. Device verification

Kept in `docs/gus/DEVICE_CHECKS.md`, created in S0. Run at C1, C4, after S9, at S10b, and whenever a slice touches the platform.

- **iOS installed PWA**:
  - install, offline start, update;
  - camera and microphone permissions;
  - suspension and return (timer state kept, no alert while closed);
  - wake lock;
  - maximum text size;
  - storage persistence, and the effect of "clear website data";
  - continuity sign-in and sync after opening;
  - large documents.
- **Android Chrome installed PWA**: the same.
- **Compact Android tablet (8-inch), portrait and landscape** (D124): the same, plus:
  - reading at a distance;
  - bright-light legibility;
  - wake lock during preparation;
  - timers under backgrounding and screen lock;
  - rendering and motion on modest hardware.

  **Outstanding until a physical device is available**; browser emulation doesn't count as verification.

  *D157–D158 (11 Dec 2026)*: Gus is now an installed Tauri application, so the PWA items above apply to the browser only if it's delivered later (D144). Physical Android verification of the installed app is deferred, not waived: it comes at the earliest practical opportunity, before Android adoption, and with W1.9's sustained reliability before professional service use. **Emulator results are never recorded as device results.**
- **Desktop Chrome or Edge**: the same, plus keyboard-only use, the evidence workspace and literature consultation.
- **Kitchen conditions**:
  - one-handed use;
  - wet hands;
  - low and bright light;
  - accidental taps next to completion;
  - interruption mid-edit.

## 7. Criteria for every applicable slice (directive §67)

A criterion is marked not applicable only with a reason.

1. **Functional behaviour**: integrated journeys (Playwright), not just screens rendering.
2. **Domain integrity**: the integrity checker after every operation in tests.
3. **Accessibility**: WCAG 2.2 AA target; axe plus keyboard and screen-reader checks. A clean axe run isn't a conformance claim.
4. **Responsive composition**: 320 px reflow, 390 and 1400 px, 200 % text, light and dark.
5. **Persistence**: drafts and records survive reload and restart.
6. **Backup and recovery**: round trip covers new tables and fields.
7. **Offline**: journeys pass with no network after first load.
8. **Workplace protection**: restriction tests for new record types; `canDisclose` covers new exits.
9. **Representative performance**: measured where claimed; no unbounded scans on frequent paths.
10. **Regression**: all earlier tests pass.
11. **Migration rehearsal** (C3): fixtures, and the real backup when authorised.
12. **Documentation**: register, traceability (§11), CHANGELOG and LEARNING entries.

**Real-device checks** wherever browser emulation can't establish the guarantee. Touch targets are at least 48 px.

## 8. Evidence-based release readiness (directive §70)

Release needs evidence that the whole application works, through these representative journeys, run automated **and** on devices:
1. Acquiring and adopting a formulation (capture → evidence → draft → adoption).
2. Consulting culinary knowledge (search → preparation → technique → concept → source).
3. Developing an investigation (observation → hypothesis → evidence → current understanding → integration).
4. Preparing for work (sheet → plan → working recipe).
5. Producing a preparation (timer → completion → yield → batch → label).
6. Maintaining section responsibilities (pars → count → order; checklists; allergens).
7. Consulting literature (document → passage → locator → note → integration).
8. Continuing developing work across devices (phone draft → desk → adoption → phone).
9. Recovering from failure (interrupted import, restore, key recovery, lost device).

Release also needs: device verification, recovery drills, the completed controlled trial, and **explicit release approval**.

*D149–D150 (10 Dec 2026)*: each permanent release runs the journeys that apply to its scope, plus the integrated scenarios S-1 to S-15 in `FPU_RECONCILIATION.md` §9 that apply. Journeys 7 and 8 apply in full when literature and continuity are complete; their limited forms apply at FPU.

## 9. Release-blocking defects (directive §69)

**Critical and major defects block release.** Examples:
- data loss or unrecoverable corruption;
- unauthorised disclosure;
- wrong or misleading allergen or food-safety information;
- loss of historical evidence;
- unreliable adoption;
- broken core scaling or costing;
- unreliable continuity;
- failed essential recovery;
- unusable core workflows.

**Other defects**
- Moderate defects are assessed one by one.
- Minor cosmetic defects can be deferred if they don't weaken accessibility, usability or functional guarantees.
- **A consequential defect is never reclassified to finish the roadmap.**

## 10. Governance (directive §62–66, §71)

**Autonomy within an authorised slice**
- Routine engineering decisions are made without asking: file edits, utility extraction, tests, refactors, debugging. Auto Mode is fine.
- Being able to run a command doesn't make a product or architectural decision.
- **Auto Mode doesn't widen the authorised scope.**

**Before an authorised slice**: a short, proportionate preparation of its scope, dependencies, relevant requirements, acceptance criteria and unresolved decisions.

**Mandatory stop after every slice.** The next slice never starts automatically. The **slice completion report** has these sections:
- **Scope**: authorised versus implemented.
- **Verification**: tests executed and their results, counts and failures. Tests written are listed separately from tests executed, and browser automation separately from device checks.
- **Architecture**: what was kept, material deviations, decisions to review.
- **Data integrity and migration**: integrity, round trips, rehearsal, restrictions.
- **User experience**: journeys, responsive behaviour, accessibility, manual checks.
- **Outstanding work**: defects, unverified assumptions, limitations, deferrals, blockers.
- **Repository state**: branch, commits, working tree, testing deployment.
- **Next slice**: proposed scope and dependencies.
- **Status**: *Implementation stopped pending approval.*

A slice isn't complete just because its planned files exist.

**Stop immediately and ask for a decision** before any material change to:
- approved scope;
- culinary semantics;
- integrity guarantees;
- historical evidence;
- disclosure or ownership rules;
- storage or sync architecture;
- recovery guarantees;
- interaction architecture;
- significant dependencies or services;
- financial commitments;
- production deployment;
- destructive repository or data operations.

A demonstrated browser or platform limitation that blocks an agreed capability is also escalated.

**When escalating**, present the problem, the evidence, the alternatives, a recommendation and the consequences. Never weaken a requirement, remove a feature or change a test to make work look complete.

**Documentation load**
- Consequential decisions are documented; ordinary ones are implemented.
- No new broad proposal per slice.
- Canonical docs are updated when implementation reveals a meaningful change.
- *Amended 10 Dec 2026*: estimates are **provisional planning ranges** (`FPU_RECONCILIATION.md` §8, §11), never delivery commitments, keeping implementation, verification, owner review and elapsed time apart.

**Checkpoints**

| Point | Review |
| --- | --- |
| C0 | Baseline and reconstruction preparation |
| After S0 / C1 | Foundations and feasibility |
| After S1 | Ordinary slice review |
| After S2 / C2 | Culinary domain and formulation development |
| After S3, S4 | Ordinary slice reviews |
| After S5 | Integrated knowledge-system review |
| After S6 | Ordinary slice review |
| After S7 / C4 | Core application completeness |
| After S8 | Literature slice review |
| After S9 | Full feature completeness |
| After S10 / C5 | Release readiness |
| S11 / C6 | Production release and rollback readiness |

- C3 migration rehearsal runs throughout.
- Major checkpoints get a broader review; ordinary slice reviews stay proportionate.
- **Explicit approval is needed before the professional trial and before production promotion.**

## 11. Requirements traceability (directive §68)

This keeps requirements from disappearing during reconstruction. Status values:
- **Planned**
- **In progress**
- **Implemented** (code exists)
- **Verified** (with evidence: test or journey names, device-check dates)
- **Limited** (with an approved limitation)
- **Deferred** (with a decision)

**A requirement isn't verified just because a screen exists.** This table is updated at each slice stop. It doesn't duplicate the specification.

| Requirement (GUS.md) | Decision | Slice | Status | Evidence |
| --- | --- | --- | --- | --- |
| §6, §119 Branching, isolation, previews | D108, D109 | C0, S0 | In progress | `gus` branch and worktree; database names by build kind; `gus.` keys (theme script rewritten); own ports, caches, workflows; guards in `tests/guards/guards.test.ts`; journey "isolation from Mep" (e2e/shell.spec.ts). Testing origin and previews: workflow ready, not piloted (waits for the Cloudflare token) |
| §12 One vocabulary | D98, D99 | S0–S1 | In progress | S1 code and screens use preparation, formulation, revision, dish line. The Mep importer keeps Mep words only for Mep's own rows. Moved Mep modules (`domain/parsing`) keep Mep names until S6 |
| §13–14 Preparation, formulation, derivation, distinct change kinds | D99, D101, D128, D130 | S1–S2 | Verified | S2: drafts, adoption with correction or revision (D128), restore, derivation (copy, adaptation, new related preparation) inheriting the strictest restriction: `src/app/formulations/formulations.test.ts`; e2e/development.spec.ts. Physical checks §10 collectively confirmed on `e84e318` (5 Dec 2026) |
| §15 Ingredients as knowledge records | D99 | S1, S4 | In progress | S1: ingredients, products, suppliers stored and read (allergens not-recorded kept, weights, yield loss); ingredient page with products and used-in |
| §16 Techniques | — | S4 | Planned | |
| §17 Concepts | — | S4 | Planned | |
| §18, §35 Sources, locators, provenance | D111 | S4 (structure S1) | Planned | |
| §19 Reference notes, workplace practices | — | S4 | Planned | |
| §20 Incomplete knowledge legitimate | D101 | S1–S2 | In progress | S1: empty formulations, unknown quantities, missing yields shown as such; never zero, never complete (`difficultCases.test.ts`, `semantic.test.ts`) |
| §21 Quantity semantics | D102 | S0 (fixtures), S1–S2 | In progress | S0 fixtures (247 tests); S1: lines carry quantities through import (derived text, measurement), working quantities shown on reading pages |
| §22 Ingredient tables and groups | D101 | S1–S2 | In progress | S1: embedded groups and lines with stable ids; imported as one unnamed group; read as a plain list. Named groups in the editor: S2 |
| §23 Scaling, exceptions | D102, D174 | S1; **F2-S** (ordinary Notebook scaling); F4 (prep-sheet requirements, production) | **Corrected, 15 Dec 2026: was recorded as Implemented while only a fixed multiplier was reachable** | *Domain (S1)*: recursive working quantities with per-line exceptions and nested yields (`walk.ts`; `difficultCases.test.ts`); yield and anchor factors ported from Mep but unused by any screen. *User workflow (F2-S)*: any multiplier, to a yield, from what the chef has (a nested preparation's line included), dish portions, the intention kept per formulation and applied only to its revision (`intent.ts`, `intent.test.ts`, `src/data/workingQuantities.test.ts`; `e2e/scaling.spec.ts`). Prep-sheet requirements and batch counts: F4, not built. The earlier iPhone confirmation (DEVICE_CHECKS §9, F-3; f2c1c8a) covered ×½–×4 only |
| §24–26 Method, sensory guidance, timing and readiness | D105, D129 | S2, S6 | In progress | S2: steps with cues (signs it's working, ready when, watch out for), Done when, Storage and use, read and edited; the step reader's readings shown. Structured timing and confirmation: S6 |
| §27 Comparison | — | S2 | Verified | `src/domain/comparison/compare.test.ts` (comparison fixtures); compare screen journey (e2e/development.spec.ts). Physical check E-3 collectively confirmed on `e84e318` (5 Dec 2026) |
| §28–31 Library, scope, classification | — | S4 | Planned | |
| §32 Collections | — | S4 | Planned | |
| §33 Search | — | S4 | Planned | |
| §34 Relationships (direct, derived, suggested) | D111 | S3–S4 | Planned | |
| §36–38 Global capture, voice, quiet Inbox | D114 | S3 (F3) | Verified, emulated only; device checks owed (D158) | F3: capture dialog (words in two taps, files, camera on touch screens, voice notes kept as audio, pending words kept), Inbox from Capture and the Library with no counts, capture pages, captures on linked records (`src/data/captures.test.ts`; `e2e/capture.spec.ts` at 320, 390, 1400 px; recorded build c843183, `reports/F3.md`). Folder import (A-11): `src/data/captureImport.test.ts`, folder grant journey on c843183 |
| §39, §42–44 Pending evidence, evidence workspace, conflicts, uncertainty | D111, D176 | S3 (F3, F3-C) | Verified, emulated only; device checks owed (D158) | F3: evidence against an exact revision and element, its state against the recipe now, outcomes with Undo (refused when stale), worked in tightening the recipe (`src/app/capture/interpret.test.ts`). F3-C: evidence that disagrees joined by the chef, shown together, resolved deliberately (context, correction, separate, confirmed) with the originals kept; specific uncertainty recorded by hand on a capture or a version's line or step; no detection, no score, no task workflow (`src/app/capture/uncertainties.test.ts`; `e2e/capture.spec.ts`; `reports/F3-C.md`) |
| §40–41 Structured editing, shared interpretation | D101 | S2–S3 | In progress | S2: section editors, row editing, bulk paste of lines and steps through the readers, unresolved kept as written. Interpretation of captures (F3): Work from this beside the draft, New recipe from a capture with its part, repeats pointed out by name, never merged (`interpret.test.ts`; `e2e/capture.spec.ts`) |
| §45 Drafts versus adoption; drafts across devices | D101, D116 | S2, S9 | In progress | S2: drafts autosave, never adopt, survive reload and restart, travel in backups; four distinct states; atomic adoption (`formulations.test.ts`). Across devices: S9 |
| §46–50 Journal, investigations, integration | D106 | S5 | Planned | |
| §51–55 Today, sheet, working recipe, completion | D105 | S6 | Planned | |
| §56–58 Plan, timers, activity region | D105 | S6 | Planned | |
| §59 Shift continuity (deliberate carry-forward) | — | S6 | Planned | |
| §60 Kitchen | — | S6–S7 | Planned | |
| §61 Interaction budgets | — | S6 (acceptance) | Planned | |
| §62–66 Literature | D115 | S0 (feasibility), S8 | In progress | `feasibility/LITERATURE.md` (desk): pdf.js and FTS5 desk figures; O-2 answered (DRM-free only, no circumvention); device measurements pending |
| §67–69 Assisted reasoning | D107 | Boundaries S0–S3; providers deferred | Deferred (providers) | |
| §70–72 Workplace restrictions, disclosure | D112 | S0–S3, S9 | In progress | `src/domain/restriction`: Mep's rules ported (strictest, effective media, inherent workplace, tighten only, recorded loosening) and `canDisclose` per purpose: `restriction.test.ts`, 26 tests. CSP `connect-src 'self'` |
| §73 Data continuity, backups | D118 | S0, S10 | In progress | Backup format v1 (`GUS_BACKUP_FORMAT.md`); streaming write and checked restore; round trip and 12 refusal cases (`src/data/backup/backup.test.ts`); Settings: back up and check a saved backup (e2e/backup.spec.ts). Desk measurements in `feasibility/BACKUP_STREAMING.md`; device V-9 pending |
| §74 Local-first, continuity | D97, D116 | S0 (feasibility), S9 | In progress | `feasibility/CONTINUITY.md` (desk): no sign that no mechanism exists. Relay (B) and Dropbox (A-D) to prototype; P2 and P3 need accounts and approval. D121 change metadata in every record |
| §75–79 Navigation, compositions, contextual navigation | D104 | S0, then each slice | In progress | Shell with five destinations and Capture; desk sidebar; resume under `gus.resume`; four compositions keeping selection, scroll and unsaved work (e2e/compositions.spec.ts) |
| §80–86 Visual foundations, LooseLeaf | D103 | S0 | Implemented | v0.4 tokens compiled by LooseLeaf's compiler (`npm run tokens:check`, 22 contrast pairs); distinct hover; self-hosted OFL fonts with metric-matched fallbacks; no-network-CSS guard (build and tests). Superseded by the canonical design (D125, GUS_DESIGN.md). iPhone appearance collectively confirmed in the S1 final review (DEVICE_CHECKS §9; f2c1c8a) |
| §87–90 Record anatomy, shared patterns | — | S1 onward | Planned | |
| §91–97 States, empty states, loading, persistence, errors, reversibility, feedback | — | Each slice | Planned | |
| §98–103 Touch, keyboard, accessibility, reflow, appearance, offline | D104 | Each slice; S10 audit | In progress | S0 shell: axe at 320, 390 and 1400 px, light and dark, and at 200 % text; keyboard journeys; 48 px targets; offline reload; strict CSP with no console errors (e2e/shell.spec.ts). iPhone: large text, Reduce Motion, offline fonts and VoiceOver collectively confirmed in the S1 final review (DEVICE_CHECKS §9, F-8 to F-12; f2c1c8a). Compact Android tablet and iPad: physical checks deferred (non-blocking) |
| §104 Interface language | — | Each slice | Planned | |
| §114 Migration and preservation | D117 | S1–S7 (C3), S10 | In progress | S1: the culinary part of the importer, staged, verified and recoverable (`importMepBackup.test.ts`); 14 schema fixtures (`fixtures.test.ts`); semantic checks against Mep's own answers (`semantic.test.ts`); local real-backup rehearsal passing with no blocking items. Everything else kept as named temporary legacy |
| §2 Purposes: Perform, Understand, Develop | D148 | All | Planned | |
| FPU brief: releases, transfer, deferrals, handover, enquiry first | D149–D156 | §5a | Planned | `FPU_RECONCILIATION.md` |
| C2.1 desktop carry-over: typing, keyboard, Narrator, headings (A1, A4, A7, A8, B5–B13) | D159 | F2 | Planned | Requirements in `F1_PLAN.md` §8; Tauri's earlier results in `reports/06B_DESKTOP_RESULTS.md` (manual by report, with qualifications) |
| C2.1 carry-over: service with keyboard and Narrator (B1–B4); **repeated cancellation is never an effective cancellation** | D159 | F6 | Planned | Defect seen in Louis's session (`reports/06B_DESKTOP_RESULTS.md` §2) |
| C2.1 carry-over: book selection, Find, position, reading order, Narrator (C1–C6, B14) | D159 | F8 | Planned | `reports/06B_PDF.md`; `reports/06B_DESKTOP_RESULTS.md` §3 |
| Physical Android verification (W1.7–W1.9, W6.3, W7.3–W7.6, W8.2; renderer death frequency) | D158 | Earliest opportunity; before Android adoption | Deferred (D158) | Emulator evidence only so far, labelled as such |
| §116–119 Slices, testing, acceptance, release | D108, D119, D120, D150 | All | In progress | C0 complete with the backup waiver (§3); S0 report `reports/C1.md`; CI `gus-ci.yml` |

## 12. Relationship to Mep's process

- The `gus` branch follows this roadmap and the Gus-branch version of `CLAUDE.md` (`RECONCILIATION_MAP.md` §3).
- Mep's phase-by-phase instructions keep governing `main`.
- BUILD_ORDER.md stays as Mep's history (D108).
