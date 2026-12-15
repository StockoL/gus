# Gus changelog

One entry per slice. Mep's history is in `docs/CHANGELOG.md`.

## S0: Foundations (1 Dec 2026)

- **Branch**: `gus` from `mep-baseline-2026-12`. Mep's app layer is removed from the branch (it stays at the tag and on `main`). Mep's pure units, scaling, step reader and ingredient names moved to `src/domain` with their tests; the rest wait in `src/core`.
- **Isolation**:
  - database by build kind (`gus`, `gus-test`, `gus-preview`, `gus-staging-*`);
  - `gus.` storage keys, with LooseLeaf's theme keys rewritten;
  - own dev and preview ports, Workbox `cacheId: 'gus'`, own workflows;
  - guards for databases, storage, deployment targets, dependency boundaries and network CSS.
- **Hosting**: Cloudflare Pages deployment for `test` and `preview` builds (it skips until the token exists). Strict CSP with `connect-src 'self'`.
- **Quantities**: fixtures first (42 cases), then the reader, canonical text, display, scaling with per-line exceptions, and costing behaviour. "Salt to taste" is no longer an ingredient name.
- **Restrictions**: Mep's workplace rules as `workplace | unknown | personal`, plus `canDisclose` checking each purpose separately.
- **Data**:
  - schema v1 with change metadata (D121: version vectors, dots, epochs, tombstones);
  - content-addressed media store with safe garbage collection;
  - integrity checker;
  - backup format v1 with streaming write, checked restore and `GUS_BACKUP_FORMAT.md`.
- **Interface**:
  - v0.4 tokens compiled by LooseLeaf's compiler, with a distinct hover;
  - self-hosted Instrument Serif and DM Sans (OFL) with metric-matched fallbacks;
  - shell with five destinations and Capture, desk sidebar, resume;
  - four compositions keeping state on narrow screens;
  - Settings with back up, check a saved backup, storage and build information.
- **Tests**:
  - 607 Vitest tests;
  - 48 Playwright journeys with axe at 320, 390 and 1400 px, light and dark, 200 % text, offline, under the CSP.
- **Feasibility** (desk): continuity, literature, backup streaming. Measured foundations in `feasibility/measurements-desk.json`.
- **Dependencies added**:
  - `@playwright/test`: browser journeys (approved S0 scope);
  - `@axe-core/playwright`: automated accessibility checks.

## S1: Culinary core and Library reading (1 Dec 2026)

- **Domain**:
  - preparations, formulations (six independent dimensions), immutable revisions with embedded content and stable element ids;
  - ingredients, products, suppliers, dishes and dish lines (Mep's rules).
  - Allergens and costing moved from Mep's core with their tests.
- **In force** (D100):
  - explicit choices, the single-candidate rule and import suggestions; several candidates are never decided for the chef.
  - "Use this one in [kitchen]" is the only S1 write.
- **Nested preparations** (D113): one walker for scaling, allergens and costing.
  - Occurrences by path; path-based cycles reported, never thrown.
  - Nested working quantities by the share of the yield.
  - Unresolved, unknown and cyclic branches are never zero and never complete.
- **Difficult-case fixtures**: nested, qualitative, approximation and basis, fixed scaling, incomplete workplace recipe, alternative formulations, historical revisions, cycle, dish with direct ingredients, recursive scaling, costing and allergens.
- **Data**: schema v2 (additive). The integrity checker knows the culinary rules.
  - Derived indexes (`ingredientUses`, `preparationUses`), with incremental updates equal to a rebuild.
  - Backups cover every record table.
- **Mep importer, culinary part**:
  - the frozen v14 compatibility code from the baseline;
  - a deterministic mapping (UUIDv5 for split rows);
  - blocking restriction verification;
  - staging, then a verified recovery copy, a one-transaction commit and verification afterwards;
  - durable runs with recovery after interruption, and repeat detection by logical content;
  - reports with the review ordered by urgency;
  - legacy records and the From Mep area.
  - All 14 schema fixtures import within scope, and semantic checks agree with Mep's own answers.
  - Everything not yet mapped is named temporary legacy.
- **Interface**: Library reading on phone and desk (lists, preparations, dishes, ingredients, working quantities ×½–×4, nested "What goes in", allergens, revisions, used in); a kitchen picker; Import from Mep; From Mep.
- **Accessibility fix**: links are underlined by default (token `link.decoration`), because axe found a link in a sentence distinguishable by colour alone (WCAG 1.4.1).
- **Tests**:
  - 705 Vitest tests (the rehearsal skips without a backup);
  - 65 Playwright journeys at 320, 390 and 1400 px with axe, light and dark, 200 %.
- **Real-backup rehearsal** (local, redacted report outside the repository): no blocking items.

### S1 correction: D100 eligibility (1 Dec 2026, D-1 to D-3)

- **Resolution**: automatic tiers count only formulations that are not archived, not experimental and adopted, and are established or covered by the Mep compatibility rule. Choices need an adopted, unarchived formulation; an adopted experiment can be chosen deliberately.
- **Import**: no invented adoptions. A Mep recipe with no versions gets no revision; one with no recorded current version keeps its versions with none adopted. Both stay readable. Mep's pick is suggested only when it can be chosen.
- **Reading**: a formulation without an adopted revision shows its latest revision, marked as not adopted, or "Nothing has been recorded". Mep's current version is shown as "carried over from Mep".
- **Tests**: D100 hierarchy and import fixtures, choice refusal, and reading without adoption. The deployment data check has its own tests.

### S1 correction: personal practice (1 Dec 2026, D123)

- **Data**: schema v3 adds `Formulation.personalPractice` (yes, no or not recorded). One row fix (`rowFixes.ts`) serves the database upgrade and restoring older backups. It is set only from Mep's "Mine", never from the restriction.
- **Resolution**: the personal tier reads `personalPractice === true`. The restriction no longer takes part.
- **Import**: "Mine" → yes; everything else not recorded. Restrictions unchanged.
- **Interface**: ownership wording removed. The restriction reads "Not workplace material" or "Workplace status not known yet". Cards show personal practice when recorded.
- **Fixtures**: `mep-v14-states-synthetic.zip`, with empty, unadopted and idea recipes, in the import tests and a new browser journey with axe.
- **Docs**: D122 and D123 recorded. D99, D100 and D112 marked as amended. Architecture, migration and backup format updated.

## S1.1: Interface craftsmanship, exploration (2 Dec 2026)

- **Previews**: three working treatments of the Library and recipe reader (A editorial, B instrument, C atelier) beside the current S1 interface. They're chosen in Testing tools or with `?preview=`, in testing builds only, and stubbed out of production builds. Canonical design system unchanged. Report: `reports/S1.1-design-exploration.md`.
- **Fonts (testing builds only)**: Newsreader and Source Serif 4, self-hosted, OFL.
- **Tests**: preview journeys with axe for each treatment; guard against previews reaching production.

### S1.1: A′ composition pass (2 Dec 2026)

- **A′ · Editorial, refined** (testing preview, beside A and Current S1). The Library has the kitchen in the title row, counts set apart and an integrated search. The reader puts identity first and offers a compact formulation chooser, keeping reading apart from in force and putting the metadata in one place. Ingredients and method sit side by side where the record is wide enough, and units are set apart from amounts. The shell has the `gus.` wordmark and Capture as the bar's centre; compact tablets in landscape get an icon rail.
- **Showcase fixture** for design review (synthetic, derived).
- **Screenshots**: `docs/gus/s1.1-review/`. Report: `reports/S1.1-composition-review.md`.

### Compact tablets (2 Dec 2026, D124)

- **D124** recorded: compact tablets are a first-class responsive and verification target. Architecture and roadmap reconciled; physical Android tablet verification is outstanding.
- **Responsive verification** at 8-inch Android and iPad mini sizes, with A′'s journey now covering them (axe, reflow). Finding: on 8-inch Android sizes the recipe stacks; options are in the S1.1 review, for decision.
- **Fix**: touch targets measured 46.75 px, not 48. Gus's `--target-min` now overrides LooseLeaf's on `:root`; a new journey guards it.

## S1 final design consolidation (2 Dec 2026, D125)

- **The approved design is canonical**:
  - Contemporary Editorial, refined (A′), with tokens compiled from `design/gus-tokens.json` (literal approved colours, Newsreader, radii 8 and 10 px);
  - extension tokens in `global/foundation.css`; components in `blocks/controls.css`; culinary patterns in `blocks/library.css`; motion in `blocks/motion.css` and `ui/motion/entrances.ts`;
  - recorded in `GUS_DESIGN.md`.
- **Compact landscape (D124)**: the list folds away when list and record can't both have room (15 and 40 rem); returning keeps the Library's state.
- **Finishing**:
  - tighter spacing between the Library row, "Back to library" and the record;
  - formulation metadata beneath the name;
  - compact, plainer operational notices ("Not in force in …", "a suggestion, not a choice");
  - no focus ring on the heading after taps (kept for the keyboard);
  - no automatic hyphenation of names;
  - a thin space between amount and unit.
- **Fixes**: icon sizes outranked by LooseLeaf's utilities, now in `blocks/exceptions.css`; a wide kitchen chooser and nav labels overflowed at 200 % text.
- **Removed**:
  - the preview treatments and selector;
  - `?preview=`, the layer switches and the interaction-timing tool;
  - the original view-transition code and the preview build plugin and its guard;
  - Instrument Serif and Source Serif 4.

  The safe-area screen diagnostics are kept.
- **Tests**: `e2e/design.spec.ts` covers composition, latency, reduced motion, focus, compact tablets with Library state restoration, and axe at six sizes. Opt-in screenshots: `e2e/design-shots.spec.ts`; final set in `docs/gus/s1-final/`.

### S1 fix: Library continuity on return (2 Dec 2026)

- **Defect** (found on the iPhone): returning to the Library (swipe-back, history, "Back to library") put the list back at the top.
- **Fix**: `ui/scrollMemory.ts`. A return restores the screen's position before paint; going forward still starts at the top; the focused heading no longer scrolls the page.
- **Regression journey**: `e2e/continuity.spec.ts`.
- **Testing tools journey**: its waits now name their steps, after one unattributed intermittent failure.

### Safe-area investigation: device evidence and experiments (2 Dec 2026)

- **Evidence recorded**: the iPhone's portrait and landscape readings (DEVICE_CHECKS.md §6). The banner is blurred, not clipped; no layout defect is shown.
- **Diagnostics added**: computed compositing effects on the banner and its ancestors, the top-edge sampling point and its nearest fixed or sticky box, and the active experiments.
- **Testing-only experiments** (`ui/shell/shellExperiments.ts`, opt-in in Testing tools): banner below the header, and a sticky top row. The default shell is unchanged; production never applies them.

### Safe-area: permanent correction (2 Dec 2026, D126)

- **Fix**: the shell's top rows are sticky at the top in every build, so iOS paints a solid top edge instead of blurring the top row. No visual change; the header is the top row in production.
- **Clean-up**: the experiment switches are removed. The screen diagnostics stay until the iPhone retest (R-1 to R-7).
- **Regression journeys**: the top row qualifies in portrait and landscape with geometry unchanged; the header qualifies without the banner; the diagnostics report the sticky box.

### C1 closed; platform strategy (2 Dec 2026)

- **Safe-area investigation closed**: D126 is accepted on the iPhone (R-1 to R-7). The temporary screen diagnostics and the service-worker status they read are removed; the build identifier in Settings stays.
- **D127**: native readiness and financial sustainability. Gus is web-first, not necessarily web-only; £0 additional recurring cost; native feasibility (N1, provisionally before S3) needs separate authorisation. Nothing native is installed.

## S1 accepted (2 Dec 2026)

- **Acceptance**: Louis imported the synthetic showcase fixture and tested build `f2c1c8a` as an installed PWA on the iPhone, then reported that everything works.
  - F-1 to F-12 are recorded as **collectively confirmed**. No per-check results were supplied.
- **Baseline**: tag `gus-s1-accepted`.
- **Deferred, non-blocking**: physical checks on a compact Android tablet and an iPad. Relay feasibility stays a separate investigation.

## S2: Formulation development (2 Dec 2026)

- **Decisions**:
  - D128: correction or revision is the chef's choice at adoption;
  - D129: step cues, closing O-4;
  - D130: classifying new formulations ("Does this formulation contain workplace material?", with Not sure yet chosen).
- **Domain**:
  - pure content editing with stable element ids, judged against the draft's base while typing;
  - reading lines and steps (unknown names stay unresolved);
  - comparison by yield or ingredient anchor, with alignment, not-equivalent and not-comparable classes, and no verdict.
- **Data**: schema v4 (`formulationDrafts`, additive). Drafts begin on the first change, autosave never adopts, and they survive restart and travel in backups. Discard is explicit with Undo.
- **Adoption**: one transaction with integrity, cycle and base checks. It never merges. Restore makes a new revision.
- **Creation and derivation**: derivation inherits the strictest restriction and can only tighten it. Metadata edits make no revision, and loosening is a recorded assertion.
- **Interface**:
  - the editor with a live preview (parallel on the desk, switching on phones), desk keys, a draft bar and the adopt dialog;
  - the comparison screen;
  - the recipe page's Edit, draft notice, cues and guidance, restore, compare, new formulation and details;
  - the Library's New preparation and Drafts not adopted.
- **Tests**: 827 Vitest tests and 110 Playwright journeys. The new development journeys include 48 px targets and axe on the editor and dialogs.
- **Dependencies added**: none.

## S2.1: Writing a recipe like a notebook (2 Dec 2026)

- **Decisions**:
  - D131: the chef's wording is kept, and cleared when stale;
  - D132: qualifying text is read conservatively, with an optional qualifier that keeps calculations honest;
  - D133: a draft edited in several windows keeps every version.
- **Reading**: quantity first, wherever it is; preparation only when it plainly is one; everything else kept as written. Sizes never change identity. The measurement question is asked only of measured amounts. A pasted list is one ingredient per line.
- **Editor**:
  - compact rows (10 visible, from 3, on the measured desk viewport);
  - an always-ready row, so no keystroke is lost;
  - Enter, Backspace and paste flow;
  - Details, and one "not linked yet · Review";
  - plainer wording, and no hyphenation.
- **Two windows**: an atomic version check; per-window alternatives; swap, removal with Undo; adoption waits.
- **Tests**: 862 Vitest tests and 116 Playwright journeys. The before-and-after measurements are in `docs/gus/s2.1-review/`.
- **Dependencies added**: none.

### S2.1 final correctness amendments (5 Dec 2026)

- **D134**: the chef's original wording is kept after structured edits ("Originally written" in Details; use it again, with Undo).
- **D135**: removed draft versions stay recoverable while the draft exists. Adoption names their deletion and re-checks, atomically, what the chef saw. Failed recovery always says so.
- **D136**: storage schema 5, and a recorded principle for when it must advance. Each build checks the version it opened and refuses a newer notebook; a window left open stops when a newer build upgrades.
  - Tested against the real earlier builds (`e2e/compat`).
  - Builds released before D136 still open a schema 5 notebook; that's a known limitation, with options recorded.
- **Tests**: 878 Vitest tests, 116 Playwright journeys, and 8 compatibility journeys.

## S2 and S2.1 accepted (5 Dec 2026)

- **Acceptance**: physical testing of build `e84e318`, with E-1 to E-11 and W-1 to W-12 **collectively confirmed** (no per-check results supplied).
- **Baseline**: tag `gus-s2-accepted` on `e84e318`. The implementation, regression suite and synthetic fixtures are the behavioural reference for C2.1.
- **Retained**:
  - the superseded-build limitation (`7b7cc56`, `ca5a11c`);
  - blocked-upgrade messaging to verify before production;
  - pending-write durability during updates (≤ 0.4 s);
  - outstanding physical platform checks (compact Android tablet, iPad).
- **Next**: C2.1, technology architecture reassessment (separate instructions).


### Post-acceptance maintenance (7 Dec 2026)

- **Fixed**: a screen's heading could take focus after the chef had started typing (in the accepted build). Physical checks M-1 and M-2 passed on build `3fdd847`, as confirmed by Louis; the corrective-patch verification is closed.
- **Tests**: confirmed and interrupted removal of a draft version are separate scenarios; late data is produced on demand.
- **Deployment verification** checks the commit actually running, and a failed verification now fails the run.
- The acceptance tags and the accepted baseline `e84e318` are unchanged.

## C2.1: Review 06A (7 Dec 2026)

- **Requirements**: professional section and service requirements consolidated (`PROFESSIONAL_REQUIREMENTS.md`), with conflicts recorded for decision.
- **Audit**: repository, four candidate technologies, and platform costs (`c2.1/`). Report and proposed Review 06B: `reports/06A.md`.
- **Nothing selected, built or changed** in the application.

## Backup correction (8 Dec 2026)

- **Fixed**: a backup holding a file with ZIP markers inside it (any e-book or Word document, or by chance a photo) was written correctly but couldn't be restored. The reader now uses the zip's own index (`src/data/backup/readZip.ts`). Backups already made need nothing done to them.
- **Stricter**: a backup missing its end, or with anything added, is refused.

## C2.1 closed: Tauri selected (11 Dec 2026)

- **Decided**: Tauri is the permanent foundation (D157). Physical Android testing is deferred, not waived (D158). The desktop assessment is closed with its qualifications, and a repeated cancellation of a serving becomes a service regression requirement (D159). Record: `c2.1/SELECTION.md`.
- **Proposed**: the F1 plan (`F1_PLAN.md`), for review. Nothing built; the experiments are preserved and unmodified.

## F1: permanent native foundations (11–12 Dec 2026)

- **Built**: the Rust storage core (SQLite, preconditions decided again from fresh reads, checked upgrades, content-addressed files), the Tauri app shell, streamed backups and checked restores through native dialogs, recorded notebook switches, installation identity, two clocks and the elapsed-time rule, closing that waits for saves, renderer recovery, durable jobs (the stored-file check), recorded builds for Windows and Android.
- **Installations**: production, development and test kept apart on Windows (own identifiers and folders) and on Android (own application ids); isolation shown by attempted access across them.
- **Android**: the project is committed (`src-tauri/gen/android`); test and development packages built and checked **on the emulator only**: no device evidence (D158).
- **Retired**: browser storage (Dexie) in the app, the web deployment (L-2), the stored-key probe.
- **Not done**: Louis's manual check (F1-16), the production Android package (needs Louis's key, L-4), physical Android, foreground-only checks (DEVICE_CHECKS §13). Full list: `reports/F1.md`.
- **Dependencies added this round** (earlier F1 additions are in `Cargo.toml` with their reasons in the commits):
  - `tauri-plugin-dialog`: native file dialogs, called from Rust only;
  - `getrandom`: the installation identity;
  - `jni`, `libc` (Android only): the boot count and boot-time clock;
  - `windows-core` (Windows only): showing the "stopped" page after repeated renderer failures.
- **Report**: `reports/F1.md`, for independent review before F2.

## F1 review response (12 Dec 2026)

- **Decided**: F1 provisionally accepted; its seven implementation decisions approved with qualifications (D161); the verification schedule amended, nothing deferred passed (D162).
- **Fixed**: the chef can open another window (Ctrl+N, Settings).
- **Found**: media bytes loaded whole by backup, check and restore (proposed blocker); the sweep ignores recovery copies (latent). Responses: `reports/F1-REVIEW.md`.
- **Prepared**: the focused manual session (DEVICE_CHECKS section 14).

## F1 correction (12 Dec 2026)

- **Media memory (fixed)**: rows of `blobs` carry metadata only; bytes come from an explicit per-file `getBlob`. Integrity checks read file presence and size from the file system, and when deep hash each file in the core, streamed. Backup, check, restore, cleanup and the Mep import's recovery copy fetch no media bytes (`mediaMemory.test.ts`).
- **Recovery copies (fixed)**: cleanup counts every database file, `gus.pre-upgrade-…` and `gus.before-restore-…` included, and removes nothing if one can't be read (`cleanup-refused`). Retention policy scheduled in F2 (D163).
- **Zip64 (fixed)**: the core's reader reads Zip64 records; every backup is read back structurally before it replaces an earlier one or reports success; the in-page reader refuses Zip64 as `too-large`. Real archive of 5.0 GB restored.
- **Coordination**: Web Locks shown to exclude across an installation's windows; what the core enforces is listed in `reports/F1-CORRECTIVE.md` §4. No new locking.
- **Decided**: D163. **Report**: `reports/F1-CORRECTIVE.md`. No new dependency.

## F1 manual acceptance: multiline paste (12 Dec 2026)

- **Incident**: the window flickered and stopped responding after six ingredient lines were pasted (installer A, 0.1.2); everything pasted was saved. **Unreproduced**: off-screen, with two windows, and with a genuine clipboard paste in an activated window, the original build stayed responsive. Kept as a qualification.
- **Fixed**: pasting several lines into the empty row showed the first line in the row that had become the last ingredient, hiding it (`IngredientEditor.tsx`).
- **Tests**: `e2e/paste-responsiveness.spec.ts`; the 24-line paste checks every row.
- **Installers**: 0.1.4 (`dca0a55`) and 0.1.5 (`05fb624`). **Report**: `reports/F1-PASTE.md`. No new dependency.

## F1 completion (12 Dec 2026)

- **Manual session**: resumed with 0.1.4 and 0.1.5; every check passed; the paste freeze didn't recur (unreproduced, retained). Install, paste, two windows, update and reopening independently corroborated by the saved data; backup, check, restore and free exploration user-confirmed without retained evidence. F1-16 met with that qualification (D164).
- **Design finding** (non-blocking): fluid layout foundations, for F2 planning with the Library.
- **Report**: `reports/F1-COMPLETION.md`, for independent review before F2.

## F1 accepted; F2 planned (12 Dec 2026)

- **Decided**: F1 accepted at phase level with its qualifications; obligations carried forward; F2 planning authorised (D165).
- **Proposed**: `F2_PLAN.md`, for review before implementation: Library completeness (menus, editing, archive), search, migration accounting and native bounded import, recovery-copy retention, fluid layout foundations, desktop input and accessibility. Estimate about 3.4–5.1 units.
- **Found**: F1's planned F9 feasibility note wasn't written; scheduled first in F2.

## F2 plan amended (12 Dec 2026)

- **Decided**: the independent review's amendments (D166): W7 split into foundations before the Library work and refinement after search; bounded processing through the whole import pipeline; a field-level migration register; per-kind archive semantics and stricter deletion; indefinite recovery-copy retention; search freshness and input-to-visible latency; layout invariants; F9 note scope.
- **Added**: Notebook release reconciliation for F3 and F9 (§9); F9 to be re-estimated at the W4 checkpoint.
- **Estimate**: F2 about 3.7–5.6 units (was 3.4–5.1); Notebook release about 12–15 units in all.

## F2 W0–W4: migration checkpoint (12 Dec 2026)

- **W0**: build records with built and packaged hashes and an installed-binary check; install and isolation journeys refuse to run while a kept session folder exists; journey failures classified (worker, application, assertion). F9 feasibility note (`feasibility/F9_AUTHORITY_TRANSFER.md`) and the Notebook release reconciliation (`reports/F2-NOTEBOOK-RECONCILIATION.md`).
- **W1**: interleaved-writer tests on every guarded data-layer operation; clearing a formulation choice decided in one transaction.
- **W2**: the storage core reads Mep exports itself, streamed into a scratch database, and refuses bad input as the reference reader does; the import commits by the recorded switch, keeping the notebook as a recovery copy; files added from disk are read by the core; the page sends bytes in 4 MiB pieces when it must; a room check before reading.
- **W3**: recovery copies listed in Settings with reason, date, size and what removing each would free; removed only when confirmed.
- **W4**: the migration register (`GUS_MIGRATION.md` §7.1) for all 43 Mep tables, every field and settings key, kept in step by a test; menus, menu dishes and section assignments imported (schema 6); fields the mapping doesn't place kept as legacy; legacy records carry their planned step and resolved links; photo links checked; per-field accounting in the report.
- **Found and fixed**: a put-back rewound the device counter (dots could repeat); the importing window never showed its outcome (the switch reloads it); the W2 rewrite had dropped the import's room check.
- **Found, for decision**: importing the structured-data fixture peaks at about 2.1 GB in the app (WebView2's renderer), above F2-6's limit; see the checkpoint report.
- **Report**: `reports/F2-CHECKPOINT-W4.md`. No new dependency.

## F2 W4 review corrections (12 Dec 2026)

- **Recovery identity**: putting a recovery copy back now renews the notebook's epoch and the device identity inside the copy, durably, before the switch is recorded, so no interruption leaves the earlier notebook writable with counters already used. Kill-tested at every step.
- **Accounting**: material the register doesn't name is kept as "not yet classified", reported apart, never described as permanent.
- **F2-6, Option A**: the storage core builds the legacy records of tables kept whole and the import-map records from TypeScript's plan, so their rows no longer pass through the page; it also checks records' change metadata and reads only ids and links for integrity's first pass. Same records on every fixture as the TypeScript path. Structured import without instrumentation: 604 → 461 MB, 516 → 203 s; still above the 426 MB limit (decision in `reports/F2-CHECKPOINT-W4-SUPPLEMENT.md`).
- **F9 constraints** carried into W5 and W6.

## F2 W4 supplementary review: B1 and B2 (13 Dec 2026)

- **B1, verified once and bound**: the import seals its candidate (a digest of every stored row but the run records) before and after the one deep verification; the core seals it again at the switch and refuses a candidate that changed; a durable gate refuses ordinary writes to the switched-in notebook until the run ends, across restarts; after the switch the notebook must have the run's seal and its media are re-hashed, or it is put back. Start-up recovers imports before anything else writes. Runs without a seal get the full verification as before.
- **B2**: the core checks every exported row's key while reading the file and cuts rows down to the fields the cross-table rules read, where no frozen row fix changes the table. Refusals, their order and words, row fixes and rules stay in TypeScript.
- **F2-6**: structured import without instrumentation 461 → 444 MB peak (limit 426), 197 s; the 1 GB media journeys 264 and 269. The remaining excess is the core's per-piece buffer for tables kept whole; options in `reports/F2-CHECKPOINT-W4-SUPPLEMENT-2.md`. No new dependency.

## F2 W4 supplementary review 2: kept-whole rows one at a time (13 Dec 2026)

- **Option 2**: the core writes each kept-whole row's legacy and import-map records straight into the piece's single transaction as it reads the row, instead of holding the piece; still one synced commit a piece, all or nothing, same records and ids. The core's highest memory while keeping tables whole 43 → 21 MB.
- **F2-6 met, narrowly**: structured import without instrumentation 425, 420, 420 MB in three runs (limit 426), 196 to 204 s; 1 GB media journeys 263 and 270. Report: `reports/F2-CHECKPOINT-W4-SUPPLEMENT-3.md`. No new dependency.

## F2 W4 closed (13 Dec 2026)

- F2-6 accepted as passed, with limited headroom. Final integrity confirmation recorded (`reports/F2-W4-CLOSURE.md`): while an import waits to be checked, the core now also refuses storage-version changes, restore switches and removing a recovery copy.

## F2 W7a: fluid composition foundations (14 Dec 2026)

- **Composition rules** (`GUS_DESIGN.md` §7): each region has a minimum, a comfortable and a maximum width in rem, stated once in `src/ui/compositions/bounds.ts`. Two regions sit side by side only at their comfortable widths, measured on the composition, never the window; beyond that, space goes by each region's room to grow, and past the maximums it is margin.
- **Library**: the list and a record together from 71 rem of composition (about 1,383 px), so the record always reads ingredients beside a method of comfortable line length; below that, a focused record. 1,133 × 744 now folds (it kept a 17 rem list beside a record whose method lines held about 21 characters).
- **Recipe**: ingredients beside the method from 40.75 rem of record (15 + 1.75 + 24), sharing the width 18 : 45, so the method's lines lengthen first.
- **Editor**: its two sides together from 61.75 rem (34 + 1.75 + 26); the working side gets most of the extra width.
- **Navigation**: a bottom bar below 900 px, a 5 rem rail to 1,480 px, then a sidebar as wide as its labels (10.3 rem, was 14), only where the Library still sits side by side beside it. Widening the window no longer takes the recipe apart (1,200 → 1,300 px did).
- **Resizing is not navigation**: crossing a transition keeps the route, record, list selection and scroll, reading position, drafts, focus, caret and selection, and an IME composition; a region holding the focus stays shown when the composition folds.
- **Viewport rules**: outside the shell, they became container queries (main area, region, record); the method comparison measures its own space; `useWide` removed. A guard lists the six remaining width media queries with their reasons and fails on a new one or on code reading the window's size.
- **Found and fixed**: absolutely positioned content in a long record lengthened the whole page, so it had a second scroll bar beside the main area's (pre-existing); adjacent `max-width`/`min-width` queries left a gap at fractional window widths.
- **Tests**: the continuous sweep (`e2e/composition-sweep.spec.ts`, 320–1,600 px at 20 px intervals and a pixel either side of every transition, 100 % and 200 % text); resize journeys (`e2e/resize-continuity.spec.ts`); the composition guard; a synthetic fixture with long culinary names and substantial methods. Report: `reports/F2-W7A.md`. No new dependency.

## F2 W7a corrections (14 December 2026)

- **Scroll ownership when regions unfold** (A): side by side, the page around the regions goes back to its top before each region's reading position is restored inside it, and a field being typed in is kept in view by scrolling only its region. Previously, unfolding (for example at 1,383 px) left the page scrolled, the heading out of view and a band of background below the regions, in the Library and the editor alike.
- Found while adding coverage, and corrected in the same shared mechanism: the reading position was lost when unfolding at the Library's threshold. A recipe read in two columns was anchored on an ingredient, the browser clamping a region's scroll while the new composition settled was taken for the chef's own, and the chef's scroll shortly after a resize was ignored.
- **Navigation at large text** (B): the bottom bar never shortens or hides a label. Where five whole labels don't fit in one row, the places wrap into an even grid in the same order. Previously labels were cut with an ellipsis at 200 % text, and below 22em of window (320 px, or real system text at 200 %) the words were hidden, leaving icons alone. The header lets Settings wrap at the largest sizes.
- Checks: the sweep now fails on a page scrolled around side-by-side regions, on any navigation label not whole and on screen, and on places out of order; a new resize journey folds and unfolds at 1,382/1,383 px; the composition guard forbids shortened or hidden navigation labels.

## H: Gus consolidation (14 December 2026)

- **Decisions**: W7a accepted with its qualifications and carried obligations (D167); Gus is the primary project and Mep compatibility is retired (D168). The superseded Mep parts of D117, D120, D143, D150, D152, D165 and D166 are annotated, not rewritten.
- **Preserved**: local tags `mep-final` (a99a7c5), `gus-w7a-accepted` and `gus-mep-migration-final` (084078b); local branch `mep`. Nothing pushed.
- **Removed** (dead code, not hidden): the Mep import and its navigation (From Mep, Settings), the archive and native readers, the legacy writer, the field register and accounting, the sealed import switch and its gate, import-run recovery, the native space check, Mep fixtures v1–v14 and their tests, the real-backup rehearsal and Mep scale test, `dexie` and `fake-indexeddb`, and the store's `libc` dependency.
- **Kept**: native file intake, backup and restore, recovery copies, put-back with identity renewal, preconditions, the recorded switch, multi-window locking, media cleanup, restriction and provenance, the deployment-data and isolation guards.
- **Native fixtures** (`tests/fixtures/notebooks`): synthetic Gus backups made by Gus's own data layer (library, composition, states), checked on every run (restore, deep integrity, counts, nothing imported); an opt-in large structured notebook (`scale.test.ts`). The journeys restore them through Settings as a chef would.
- **Schema**: unchanged at v6. Mep-shaped fields stay until a schema decision is approved (`reports/H-CONSOLIDATION.md` §5).
- **Documents**: a new README and documentation index; the F2 plan's criteria and estimate reclassified (§11); the roadmap, migration contract, architecture and F9 note marked; a repository transition procedure prepared (`REPOSITORY_TRANSITION.md`), not carried out. Gus's checks now also run on `main`.

## H disposition: schema v7, unfinished imports, notebook size (14 December 2026)

- **Schema v7** (D169): `formulationChoiceSuggestions`, `legacyRecords`, `importMap` and `Formulation.legacy` removed by a versioned upgrade; the storage core drops retired tables in the upgrade's own commit, after the checked pre-upgrade copy, which can be put back. What Mep's rule kept in force becomes a choice with `madeBy: 'upgrade'`, shown as kept by an update and not the chef's choice; Mep provenance becomes a source ("An earlier notebook (Mep)"). Revisions untouched. Older backups upgrade on restore the same way. The v6 native fixtures are kept as older Gus backups.
- **Unfinished imports** from earlier builds: a run that may already have replaced the notebook and was never verified stops start-up before anything is written, offering the recovery copy or a deep-checked keep; abandoned runs are ended and their staging dropped.
- **Notebook size**: a profile at 100 to 5,000 preparations (`profile.test.ts`) found that reading a preparation and adopting loaded every culinary table (6.3 s and 7.3 s at 5,000). They, the dish page and the editor's preview now read only what the recipe or dish reaches, with the same preconditions: about 5 ms and 15 ms at every size. A checked generator (`bulk.ts`) makes the 5,000-preparation notebook in about a minute.
- **Documents**: the F2 plan says what is done, retired and outstanding (§0); the repository transition is revised (Pages retired before the rename, worktrees, pre-publication checks) and records a disclosure finding that blocks it; the architecture and backup format describe schema 7.

## H closure and acceptance (14 December 2026)

- **Backup** (D170): the storage core streams `data.json` from rows as stored, in one read transaction, and checks it on read-back as it streams. The storage core's peak while backing up is about 4 MB at 1,000, 2,000 and 5,000 preparations (2,303 MB before at 5,000). These are storage-core figures, not the whole app's. The format is unchanged. Restore is still proportional; bounding it is a pre-adoption obligation.
- **Targeted reads** recorded as a development principle (`DEVELOPMENT.md` §4).
- **End-to-end evidence** per run, in `e2e-runs/<run>/`, so a rerun never replaces earlier evidence.
- **Acceptance** (D171): H accepted with recorded qualifications, including the two v7 resolution exceptions as they are. The recovery-copy Put back… is approved for before adoption. The obligations carried are in `F2_PLAN.md` §0.5.
- **Documents**: the README's introduction and accuracy amendments; the development guidance (`DEVELOPMENT.md` §1–3, §8) and the F2 plan's §0 now say what is done, retired and outstanding.

## F2 W5: the editable Library (14 December 2026)

- **Schema 8**: `archivedAt` on ingredients, products, suppliers, dishes and menus (a row fix; v7 backups restore and upgrade).
- **Every kind of Library record** is created, edited, archived, restored and, when nothing relates to it, deleted with Undo: preparations (name, other names, type, tags), formulations, ingredients (allergens "not recorded" distinct from "none of the 14", density, unit weights, loss), products (always workplace; prices kept, not shown), suppliers (no ordering administration), dishes and their lines, menus (courses, order, days, type, workplace status; section assignments shown as a count until F5).
- **Archiving**: one field change, reversible; archived records are left out of lists (unless Show archived) and pickers, and stay resolvable and marked wherever they are named, comparison included. Archiving a formulation in force asks, per kitchen, to keep it in force, use another, or leave it to the rules (with what the rules would then pick); nothing is picked silently. Archiving a preparation takes its formulations only when confirmed, and keeps what was in force as recorded choices.
- **Deletion**: refused, with the reasons, while anything relates; archiving offered instead. Taking a line off a dish or a dish off a menu takes its section assignments with it, and Undo brings both back.
- **Aggregates** (F9 C1): new dish lines join their dish's aggregate and new menu dishes their menu's; nothing existing moves.
- **Collection reads**: the Library list, pickers, editor name lists, supplier page and comparison read field projections or by key; the storage core finds what names a record (`rowsContaining`) instead of sending every revision and draft across. The core also projects fields in SQLite rather than parsing whole rows. At 5,000 preparations: Library list 337 ms (1,528 before), ingredient page 1.5 ms (814), editor 123 ms (767), drafts list 267 ms, a full deletion check 243 ms.
- **Fixtures**: the large notebook now has revision histories, archived records, 1,000 dishes, 50 menus, suppliers and products; the library fixture an archived ingredient, dish and menu, and a supplier.
- **Journeys**: `e2e/w5-library.spec.ts`. Final build a63449d: 160 passed, 6 refused by design, 0 failed. Report: `reports/F2-W5.md`.

## F2 W6: search (14 December 2026)

- **One search** from the Library field across preparations, formulations, ingredients, products, suppliers, dishes and menus: names and other names, then what formulations say (lines as written, method, cues, done when, storage, note), dish descriptions and plating, supplier contacts.
- **Ranking with reasons**: exact name, exact other name, names holding the words, then contents by field; accents, case and plurals folded; the best five lead whatever their kind, the rest grouped; each row says why it matched, with the words marked; restriction marks; archived records only when asked, with the count left out. What uses an ingredient or preparation named exactly is listed apart, from the recorded relationships only.
- **Schema 9**: `searchEntries`, a derived table, never backed up, kept in step by a new commit hook (`Database.beforeCommit`) in the same commit as the records; rebuilt after every restore and by the upgrade. The storage core keeps an FTS5 index of the declared text fields in step with each commit and rebuilds it on opening if it disagrees (a departure from architecture §9's in-house index, for Louis to confirm).
- **Latency** at 5,000 preparations: keystroke to rendered results in the app p95 124 ms (max 156); storage and TypeScript alone p95 77 ms while typing. Writes cost about 1–2 ms more.
- **Journeys**: `e2e/w6-search.spec.ts`; the latency measurement on request (`GUS_W6_LARGE`). Report: `reports/F2-W6.md`.
- **After review** (accepted 14 Dec): FTS5 recorded (D172); types and tags searched (schema 10), ranked below names and above contents; between equal name matches the fuller one leads, before the kitchen. In the app at 5,000: p95 119 ms.

## F2 W7b: composition refinement (14 December 2026)

- **Search uses the room**: with nothing chosen the results take the composition alone (up to 71 rem, in columns of at least 22 rem); a chosen result brings its record beside them where both fit, the result kept in view. One search; only the composition changes, keeping what's in view, focus and caret as a resize does.
- **Side by side, only the regions scroll**: the screen becomes a frame the height of the main area (marked by the composition, sized from the room there is); no outer scroll bar around the regions'.
- **The collection leads**: search with "New …" beside it, the list switch on fewer rows, drafts in progress folded into one remembered row, "Show archived" at the list's end. On a 320 px phone the first record starts at 482 px (533 before).
- **Reading first, editing close by**: a dish's lines, a menu's dishes, an ingredient's products and a preparation's formulations show their change controls after the section's own "Edit" (one more tap to change; none to read).
- **Compact and wording**: the phone record header drops the repeated title; no column of dashes for lines without amounts; large-text overflows wrap. "Draft in progress", "not adopted yet", an archived formulation in force says "(archived)", archive consequences listed, a refused deletion leads with "Archive instead…", "Add to the dish…".
- **Verification**: the W7b journey (seven widths, 200 %, dark, the kitchen fixture with sixteen drafts) and an internal-overflow check in it and the composition sweep. Final build 3b00857: 163 passed, 1 worker termination, no assertion failures; latency p95 125 ms. Report: `reports/F2-W7B.md`.
- **After review** (14 Dec): browsing with nothing chosen uses the room as searching does (the list alone, up to 71 rem, in columns); choosing a record brings it beside the list, and returning keeps the list's place. An archived formulation kept in force reads "archived, still in use". Final build 1aa90ac (with W8): 183 passed, none failed; latency p95 127 ms.

## F2 W8: desktop input and accessibility, automated part (14 December 2026)

- **Corrected**: Enter during an IME composition only ends it everywhere text is added (steps, guidance, tags, list values; Escape in search, Ctrl+Enter in the editor); a pressed button that becomes disabled keeps the focus nearby (`ui/keepFocus.ts`); removing an ingredient or a step puts the focus on the row that takes its place, and adding a list value returns it to the list; "Remove ingredient" and "Remove step" say which.
- **Journeys**: `e2e/w8-input.spec.ts`: dead-key accents and Japanese composition saved as composed (CDP emulation), formatted paste arriving plain, the caret kept while another window saves, focus kept, removal names, keyboard alone through the Library with rings and 48 px targets, one main heading and window titles naming the record, and a long recipe typed, pasted, corrected and navigated while another window keeps saving.
- **Not yet**: the foreground session (DEVICE_CHECKS §15: real keyboards and input method, clipboard, window activation, Narrator) awaits Louis's agreement. Report: `reports/F2-W8.md`.

## F2 final verification and closure (15 December 2026)

- **Bounded restore**: the storage core streams a backup's records straight into the staging notebook, as their exact text, in one transaction that commits only after the whole archive is checked. The page applies row fixes, identity, indexes and search in batches. At 5,000 preparations the whole app peaks at 666 MB (4,232 MB before), the core at 133 MB (1,348 MB), in about 24 s (93 s). The backup format is unchanged.
- **Large files**: the 1 GB synthetic failure is the Testing tools sending files through the page (F1's finding); adding chosen files, which the core streams from disk, takes 1 GB with a rise of 6–54 MB, then backs up and restores it. Adding a file is kill-tested.
- **Put back…** in Settings → Recovery copies, with H-CLOSURE §6's wording and confirmation; refused with another window open; the replaced notebook kept.
- **Resume**: the screen to resume on is remembered before it is shown (the intermittent resume failure's cause).
- **W8 accepted** on Louis's general assessment; no individual outcomes recorded.
- **Verification**: recorded build 63143e7, unit 1,030 passed, core 40, journeys 180 passed with 4 worker terminations (passed when run on their own) and 6 refused by design; latency p95 140 ms. Report: `reports/F2-FINAL.md`.

## F2-S: working quantities (15 December 2026)

- **Scale…** on a preparation's reading page: from what I have (a line's amount, including a direct nested preparation such as 750 ml of a 1 l stock line), to make (a yield), or any multiplier from 0.01 to 1,000. ×½ ×1 ×2 ×4 stay as one-tap shortcuts.
- **Anchors** (D174): exact amounts directly; approximate ones by their nominal amount, marked approximate; ranges only through an amount the chef enters; fixed, adjust, not-scalable and non-computable lines refused with the reason. Density, own weights, rounding and exceptions as before, through the existing walker (no new engine).
- **Kept** per formulation in local app state (method and input, with the revision); another revision shows as written, with "Use it on this revision". Change, Show as written, Forget it.
- **Dish portions**: theoretical totals from the amounts per portion, labelled as such.
- **Non-destructive**: nothing writes to the notebook; a data test compares every table before and after.
- **Decisions**: D173 (F2 closure accepted with qualifications), D174 (working quantities; maps Mep DECISION 43). Roadmap §23, FPU reconciliation §3.2 and the F2 survey corrected.
- **Verification**: recorded build 712a5e0, unit 1,055 passed, journeys 196 passed with 1 worker termination (passed when run on its own) and 6 refused by design; latency p95 124 ms. Report: `reports/F2-S.md`.

## F3: Capture and evidence (15 December 2026)

- **Records** (schema 11): captures and links between records (associations), media provenance (origin, file name, captured-at or not known). Backup format updated.
- **Capture and the Inbox**: words kept in two taps from any screen; photos, files, a camera on touch screens, voice notes kept as audio; what's being written survives closing. The Inbox opens from Capture and the Library, with no counts. Capture pages with links, workplace status, set aside, edit, delete with Undo. Captures shown on the records they're linked to.
- **Evidence and interpretation**: use as evidence for a recipe's current version, a line or step, and a part. Whether it is still current or what changed is shown on both ends. Work from this beside the draft. Outcomes (worked in, which tightens the recipe; kept separate; set aside) with Undo. New recipe from a capture, never less restricted, with repeats pointed out by name and never merged.
- **Folder import** (A-11): a chosen folder may be listed and read, nothing outside it. Every file becomes a capture with its original, its source path and last-changed date, and an unknown captured date. Each file is imported whole or not at all; an import can be stopped and carried on.
- **Fixed**: typing straight after the capture dialog opened could be lost. Retained-data guard: an empty test folder (which every test launch creates) no longer refuses install and isolation.
- **Verification**: recorded build c843183, unit 1,091 passed, journeys 212 passed with 1 worker termination (not rerun into a pass) and 6 refused, then isolation passed after the guard change. Latency p95 125 ms. Report: `reports/F3.md`.

## F3 corrections and F3-C: evidence and uncertainty (15 December 2026)

- **Import identity** (D176): an unfinished import carries on only for the same folder, matched by its canonical location kept on this device only. A folder with the same name is a new import, and says so; a file changed since is imported again as a new capture, the earlier one kept as it was.
- **Uncertainty and disagreement** (schema 12, `uncertainties`): "Not sure about…" on a capture or a recipe (whole, or a line or step of its current version); "Disagrees with…" on evidence. Shown together under Uncertain, resolved or reopened by the chef, deleted with Undo; resolving never changes the captures or evidence. Backup format updated.
- **Fixed**: a dialog opened again straight after closing could be shut by the browser's late close event (lost keystrokes after Keep, then Capture); the phone bar's Capture label lacked contrast on hover.
- **Verification**: recorded build 4e80b8a, unit 1,111 passed, journeys 222 passed with no failures or worker terminations, isolation passed. Search latency p95 156–159 ms against 150, with the previous build at 162 ms under the same conditions (`reports/F3-C.md` §6).

## F9 checkpoint 1: transfer packages (15 December 2026)

- **Packages**: a transfer package has the backup format's layout under its own name, written and read back by the storage core. It is either complete, or holds only the records a base vector doesn't cover, with their media. Restore refuses a package, and receive refuses a backup.
- **Receipt**:
  - decided by version vectors alone: adopt, apply, or refuse as duplicate, older, needing a complete package, two writers, another notebook or another epoch;
  - applied in one commit, with derived state made on the receiver, then the integrity check;
  - every refusal changes nothing.
- **Verification**: two independent storage cores; every record table at schema 12 crosses exactly; device-local state and a folder import's location stay behind. Unit tests: 1,128 passed. At 5,000 preparations on the optimised core: a complete package is written in 2 s and received in 17 s; a changes-only package is received in 6 s.

## F9 checkpoint 2: handover, editing authority and recovery (15 December 2026)

- **Authority**: device-local, enforced by the storage core (record writes refused unless this device holds the notebook). It is carried by restore, receipt and put-back, so restored contents never bring it, and a new installation restoring a backup is read-only until authority is taken deliberately. Handover turns stop replays.
- **Receipt**: applied to a copy of the notebook, checked by the integrity checker, and switched in by the recorded switch only if the notebook is unchanged, keeping a recovery copy. Interrupted at six points, it leaves the notebook as it was or wholly received. A complete package replaces a notebook restored on one side only with agreement, and the refusal counts what would be left only in the recovery copy.
- **Captures without authority**: kept in a capture store, sent by capture-only packages, and incorporated when authority returns, with associations assessed.
- **Disclosure**: `checked-transfer`, with a per-device, revocable confirmation; without it the whole handover is refused.
- **Interface**: Settings → Transfer (hand over, receive, code, save again, cancel, agreed replacement, send captures, exceptional recovery), a read-only notice on every screen, and captures routed when read-only.
- **Verification**:
  - unit tests: 1,147 passed;
  - two-installation journeys at three widths;
  - the whole handover at 5,000 preparations: out in 4.9 s + 11.7 s, back in 3.9 s + 4.5 s.

## F9 checkpoint 3: divergence and reconciliation (15 December 2026)

- **Detection**: a concurrent package is `diverged` (or needs a complete package) by vectors alone; never by time, turn or arrival.
- **Keeping both** (schema 13, `branchRecords`): the notebook stays as it is, and every differing record of the other branch is kept beside it exactly, with its media bytes, through restart, backup, restore and handover.
- **Settling**: Versions to settle (`/reconcile`), by preparation, dish, menu or capture, with what differs, what is affected and what is kept. One version is used or this notebook's kept, as a change covering every version; new captures come across together. Stale choices are refused; dependencies come along or the choice is refused; uncertainty resolutions are all kept; restriction never loosens.
- **Verification**: two- and three-device unit tests, the S-13 journey in the real app, and 100 photos of 2.5 MB handed over, back and diverged on the optimised core. Report: `reports/F9-FINAL.md`.

## F10 stage A: the release candidate verified (15 December 2026)

- **Candidate**: `23f1df2`, version 0.2.0; production, test and development installers recorded from a clean tree. The production installer was inspected, never run.
- **Correction**: a restore interrupted at `restore:staged` left its staging database behind; restore and verify staging is now cleared at start under the write lock, shown at four interruption points.
- **Verification**: unit tests 1,172 passed; storage core 40 passed; end-to-end 231 passed, no termination in that run; search p95 138 ms after the suite and 130 ms alone; update in place from 0.1.5 kept the notebook.
- **Diagnostic phase 1**: 2,000 launches, one worker termination reproduced and traced to the first connection attempt; not classified. Reports: `reports/F10-STAGE-A.md`, `reports/F10-WORKER-DIAGNOSTIC.md`.
- **Afterwards (D181)**: a real older program (0.1.5, schema 12) refuses a schema 13 notebook, says why and changes nothing. Diagnostic phase 2: 6,000 launches under ProcDump without a termination, so no dump; the failure stays unclassified.
