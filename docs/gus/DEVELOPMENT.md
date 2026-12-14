# Gus: development instructions

**Status**: approved governance, 1 Dec 2026 (D119; C0 authorisation §3). This file is the version-controlled record of how Gus is built.

Each worktree's local `CLAUDE.md` is git-ignored by this project's convention. It points here and may add only machine-local notes. **If they disagree, this file wins.** Mep's own development instructions keep governing `main`.

## 1. What Gus is, and what it must never touch

- **Gus is the primary project** (D168). Mep is its historical predecessor: its last version is the tag `mep-final` and the branch `mep`, kept as history. Mep compatibility is retired (D168, D169); **requirements written for Mep, or for importing Mep, are history, not instructions** (`F2_PLAN.md` §0.2).
- **Branches** (D171): after the repository transition, Gus is developed on `main` in the worktree `../mep-chef-notebook-gus`, and the original worktree `../mep-chef-notebook` holds `mep`. That folder also holds the repository's `.git` directory: never delete or move it. Until the transition is complete, Gus is on `gus`. The `gus` branch is kept until a later decision removes it.
- From Gus work, never:
  - deploy anything (Gus has no web deployment, D160; Mep's Pages site and the Cloudflare testing project are retired in the transition);
  - open or change Mep's data, or a real notebook (the production data folder `io.github.stockol.notebook` is guarded);
  - upgrade, reset, overwrite or remove the retained manual-session notebooks (D171).

## 2. Read first

1. `docs/GUS.md`: product requirements.
2. `docs/gus/GUS_ARCHITECTURAL_APPROVAL.md`: the approval directive.
3. `docs/gus/README.md`: the documentation hierarchy and labels.
4. `docs/gus/GUS_DECISIONS.md`: decisions D97–D171, open questions and their decision points, and assumptions to verify.
5. **`docs/gus/F2_PLAN.md` §0: the current guidance**. It says what is done, retired and outstanding, the order of the remaining work, and the obligations carried. Where it differs from older plans, it wins.
6. `docs/gus/GUS_ARCHITECTURE.md`, `GUS_ROADMAP.md`. `GUS_MIGRATION.md` is historical (D168).

Mep's documents (`docs/*.md`) are historical reference. Where Gus keeps a Mep behaviour, its own documents say so.

## 3. How to work (D119; roadmap §10)

**Scope**
- Work only within a slice that has been **explicitly authorised**.
- Auto Mode is fine for routine engineering: edits, tests, refactors, debugging, small utilities.
- Auto Mode never widens the authorised scope.

**Before a slice**, write a short preparation covering:
- scope;
- dependencies;
- the requirements involved (GUS.md sections, decisions);
- acceptance criteria;
- unresolved decisions.

**After every slice: stop.**
- Write the standard completion report (GUS_ROADMAP §10).
- Update the traceability table (GUS_ROADMAP §11).
- Never start the next slice automatically.
- A slice isn't complete just because its files exist.

**Escalate immediately** before any material change to:
- scope;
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

Escalate too when a browser or platform limitation blocks an agreed capability.

**When escalating**, present the problem, evidence, alternatives, recommendation and consequences.
- Never weaken a requirement, remove a feature or change a test to make work look complete.
- Never reclassify a consequential defect to finish the roadmap (GUS_ROADMAP §9).

**Documentation**
- Document consequential decisions in `GUS_DECISIONS.md`. Ordinary decisions live in code, tests and commit history.
- No new broad proposal before each slice.
- Estimates are provisional planning ranges (`F2_PLAN.md` §0.4); change them only when a material change is shown.

**Every slice** meets the cross-cutting criteria in GUS_ROADMAP §7 that still apply. The C3 migration rehearsal and the Mep import criteria are retired (D168).

## 4. Architecture rules (summary; detail in GUS_ARCHITECTURE)

**Local-first**
- Local-first, not local-only (D97).
- Network services only when the chef enables them, each kind of disclosure with its own permission.

**Isolation (D109)**
- A separate origin from Mep.
- Databases:
  - `gus`: the authoritative trial and production notebook;
  - `gus-test`: disposable engineering testing;
  - `gus-preview`: ephemeral previews.
- Every storage key starts `gus.`.
- Gus's own service-worker scope, cache names and deployment workflows.
- Guards enforce all of this. Once the trial begins, experimental builds and destructive tests never reach the production origin.

**Vocabulary**: preparation, formulation, revision, draft and the rest of D98 and D99, used everywhere.

**Dependency boundaries** (GUS_ARCHITECTURE §15):
- `domain → data → app` and `features → app / data queries / ui`.
- `ui` never imports features.
- These are checked by a test.

**Restrictions**
- Automatic operations only preserve or tighten.
- `canDisclose(payload, purpose)` on every exit.
- Encrypted continuity is a separate permission (D112).

**Data**
- Explicit, atomic adoption; drafts are never adopted by autosave or sync (D101).
- Evidential references stay fixed (D111).
- Originals are kept (D114).
- Every schema change has a versioned upgrade path.
- Backups use the documented format (D118).

**Targeted reads (D170)**
- Operations concerning a particular culinary record should retrieve and process the records and relationships necessary for that operation. Whole-notebook reads require an independently justified purpose.
- Justified examples: the integrity check, rebuilding derived indexes, upgrades, and backups (which stream; they never hold the notebook whole). A list of everything (the Library collection) is justified only until it can be paged or indexed (W5, W6).
- How: `data/culinary.ts → loadCulinaryDataFor` reads what a recipe or dish reaches. In a transaction, keep the same preconditions, using `Table.watch()` for a table the decision depends on without reading it.
- Evidence: an equivalence test against reading everything (`culinaryScope.test.ts`), and the profile at 5,000 preparations (`tests/fixtures/notebooks/profile.test.ts`) for any screen or operation changed.

**Restraint**
- No AI providers, credentials, agent infrastructure or embedding stores (D107).
- No speculative infrastructure.
- No new dependency without a one-line reason in the slice report.

## 5. Interface rules

- **Styling**: LooseLeaf, with the Gus v0.4 tokens compiled by its own CLI.
  - Semantic tokens only in blocks.
  - Self-hosted fonts with their licence notices.
  - No network references in CSS.
- **Action colour**: restrained, with a clear primary action in context. Not an absolute "one filled action per screen" rule (D103).
- **Accessibility**:
  - WCAG 2.2 AA target;
  - 48 px touch targets;
  - 320 px reflow;
  - 200 % text;
  - light and dark;
  - keyboard operation.
  - A clean axe run is not a conformance claim.
- **Reading pages hold no inputs.** Editing happens in edit mode or a sheet. This is Mep's rule, kept.
- **Tap counts**: state the count for the common path of every new flow.
- **Writing**: UK English, metric units, °C.

## 6. Privacy and fictional identities (C0 authorisation §2)

- **Public material uses fictional kitchen identities.** That covers test fixtures, screenshots, design specimens and documentation examples. The standard name is **"Example Kitchen"**.
  - Never use a real workplace's name, house recipes or internal material in anything committed.
  - The public Dumbleton menus in `seed/dumbleton-hall.json` are existing Mep seed data. New Gus fixtures don't build on real workplace names.
- **Real notebook backups, migration reports and workplace screenshots stay outside the repository and local.**
  - Never send them to external services, issue trackers or public CI artefacts.
  - Development diagnostics are synthetic or redacted (GUS_MIGRATION §12).
- **Ignore rules are a safeguard, not proof.** Inspect the staged changes (`git diff --cached`) before every commit, for real names, notebook content and backups.
- If a privacy concern turns up, **resolve it before committing** the affected material.

## 7. Git

- Small, descriptive commits in the imperative.
- **No Claude attribution**: no `Co-Authored-By` trailers, no "generated with" footers in commits or pull requests.
- `.claude/` stays untracked. Each worktree's `CLAUDE.md` stays local.
- **Pushing branches or tags, and any deployment, needs explicit approval.**

## 8. Commands and environment

```
npm ci
npm run app:dev              # the development app (Gus Development, its own data folder)
npm run typecheck            # app, tests and config
npm test                     # Vitest: domain, data against the real storage core, guards
npm run test:rust            # the storage core with its kill tests (test hooks)
npm run tokens               # compile design/gus-tokens.json → src/styles/gus-tokens.css
npm run tokens:check         # fail if the compiled tokens are stale or any contrast pair fails
npm run build:windows:test   # a recorded Windows test build (clean tree; GUS_TOOLS)
npx playwright test          # the journeys in the test app (GUS_APP = its gus.exe)
#   each run keeps its evidence in e2e-runs/<run>/ (summary, timeline, worker output, app logs,
#   results, Node reports); a later run never replaces it. GUS_E2E_RUN names a run.
```
- **Builds**: the test, development and production apps each have their own identifier and data folder. A production build is never made by a workflow without approval; a guard checks this. **A recorded build needs a clean, stable tree: don't edit or commit while it runs** (it stops with "the source changed during the build" and records no installer).
- **Testing host: none.** Gus no longer deploys to the web (D160). The former Cloudflare Pages testing origin (`gus-test.pages.dev`, from the removed `gus-deploy.yml`) is obsolete; it is retired, with its secrets, in the repository transition (`REPOSITORY_TRANSITION.md` §4a).
- **Mep's pure modules** waiting for their slice live in `src/core` with their tests. A slice moves what it adopts to `src/domain`; nothing new imports `src/core`.
- **On this Windows machine**, run Vitest from PowerShell. Git Bash's `F:` drive letter makes Vitest load twice, and every file fails with "reading 'config'".
- **Learning log**: a short `docs/LEARNING.md` entry per slice (concepts, files to read first, three questions). LEARNING.md stays local, as in Mep.
