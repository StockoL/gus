# Gus: development instructions

**Status**: approved governance, 1 Dec 2026 (D119; C0 authorisation §3). This file is the version-controlled record of how Gus is built.

Each worktree's local `CLAUDE.md` is git-ignored by this project's convention. It points here and may add only machine-local notes. **If they disagree, this file wins.** Mep's own development instructions keep governing `main`.

## 1. What Gus is, and what it must never touch

- Gus is the reconstruction of Mep, built on the `gus` branch, in the worktree `../mep-chef-notebook-gus`.
- **Mep on `main` stays the working app** until the controlled professional trial (S10c).
- From Gus work, never:
  - deploy to `stockol.github.io`;
  - edit Mep's `deploy.yml`;
  - open Mep's `'mep'` database;
  - change Mep's data.

## 2. Read first

1. `docs/GUS.md`: product requirements.
2. `docs/gus/GUS_ARCHITECTURAL_APPROVAL.md`: the approval directive.
3. `docs/gus/README.md`: the documentation hierarchy and labels.
4. `docs/gus/GUS_DECISIONS.md`: decisions D97–D120, open questions and their decision points, and assumptions to verify.
5. `docs/gus/GUS_ARCHITECTURE.md`, `GUS_MIGRATION.md`, `GUS_ROADMAP.md`.

Mep's documents (`docs/*.md`) are historical reference and describe the behaviour Gus keeps.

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
- No total-time estimates until the S0 investigations have run.

**Every slice** meets the cross-cutting criteria in GUS_ROADMAP §7, and passes the C3 migration rehearsal.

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
npm install
npm run dev            # http://localhost:5174 (Mep's dev server is 5173: a different origin)
npm test               # Vitest: domain, data, app and the architecture guards (tests/guards)
npm run typecheck      # app (tsconfig.json) and Node-side files (tsconfig.node.json)
npm run tokens         # compile design/gus-tokens.json → src/styles/gus-tokens.css
npm run tokens:check   # fail if the compiled tokens are stale or any contrast pair fails
npm run build          # type check, tokens check, production build (a `test` build unless VITE_GUS_DEPLOYMENT says otherwise)
npm run preview        # serve dist/ on http://localhost:4174 with the same CSP as the host
npm run e2e            # Playwright journeys with axe at 320, 390 and 1400 px (builds first)
#   each run keeps its evidence in e2e-runs/<run>/ (summary, timeline, worker output, app logs, traces);
#   a later run never replaces it. GUS_APP=<gus.exe> picks the build.
npm run measure        # desk measurements → docs/gus/feasibility/measurements-desk.json
```
- **Deployment kind**: `VITE_GUS_DEPLOYMENT` is `development`, `test`, `preview` or `production`. It picks the database (`gus-test`, `gus-preview`, `gus`). Production is never built by a workflow without approval; a guard checks this.
- **Testing host: none.** Gus no longer deploys to the web (D160). The former Cloudflare Pages testing origin (`gus-test.pages.dev`, from the removed `gus-deploy.yml`) is obsolete; its retirement, with its secrets, is prepared in `REPOSITORY_TRANSITION.md` §4a and not yet carried out.
- **Mep's pure modules** waiting for their slice live in `src/core` with their tests. A slice moves what it adopts to `src/domain`; nothing new imports `src/core`.
- **On this Windows machine**, run Vitest from PowerShell. Git Bash's `F:` drive letter makes Vitest load twice, and every file fails with "reading 'config'".
- **Learning log**: a short `docs/LEARNING.md` entry per slice (concepts, files to read first, three questions). LEARNING.md stays local, as in Mep.
