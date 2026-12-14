# H: review disposition

*14 December 2026; branch `gus`, not pushed.* This covers the disposition of the consolidation review (D167 and D168 accepted): schema v7, unfinished import state, notebook-size performance, the F2 plan, the README and documentation index, and the revised repository transition. Work then stops before any remote change and before W5. Nothing was pushed, renamed or deployed. No retained manual-session notebook was upgraded, reset or overwritten. Synthetic data only. Evidence is in `F:\gus-06b\evidence\f2-checkpoint\h-disposition\`.

## 1. Commits

| Commit | What |
| --- | --- |
| 0da5eea | The storage core can retire tables in an upgrade's own commit, and put back a pre-upgrade copy |
| c2fc702 | The schema 6 native fixtures kept as older Gus backups (`tests/fixtures/notebooks/v6/`) |
| 24259b1 | Schema 7: Mep compatibility retired, keeping what was in force and where formulations came from |
| c472a60 | Unfinished imports: refuse one switched in and never verified; end abandoned runs |
| 2837f0d | D169 recorded |
| 76e13cf | The notebook-size profile, and a checked native generator |
| ee4df56 | Reading a preparation and adopting read only what the recipe reaches |
| c6b0af7 | The dish page and the editor's preview do the same |
| 48d2047, 58de99c | The profile covers the dish page and the preview; the scale test can use the generator and records the core's peak per stage |
| b7e462e, 9e0585a, 77f752e, 5af667a and the results commit | Documents and this report |

## 2. Schema v7 (§1 of the directive; D169)

### 2.1 What the upgrade does

A versioned upgrade (`src/data/upgrades/v7.ts`), not a reset. The older upgrade paths (v1 to v6) are unchanged.

1. **Before anything is written**, the storage core makes the checked pre-upgrade copy (`gus.pre-upgrade-v6-<time>`), as for every upgrade.
2. **A plan is made from the raw v6 rows**, before any row fix (`planV7`). The plan is pure and deterministic, with ids derived from what they record (`v7-choice:<kitchen>:<preparation>`, `v7-source:<formulation>`). So the database upgrade and the restore of an older backup produce the same records.
3. **The row fixes run** (`rowFixes.ts`, version 7). `Formulation.legacy` is removed where it recorded nothing; every existing choice gains `madeBy: 'chef'`.
4. **The plan is applied**:
   - **What was in force is kept.** The frozen v6 rule (`v6InForce`) is evaluated for every preparation and kitchen. Where the retired Mep rule decided the formulation in force, and the v7 rules wouldn't decide the same, a choice is recorded with `madeBy: 'upgrade'`. An existing chef's choice is never replaced by an upgrade choice; where the v6 rule depended on a chef's choice that is still valid, nothing is made.
   - **Provenance is kept.** A `legacy` field that records something becomes a Source: kind unknown, titled "An earlier notebook (Mep)", with the recorded text ("Recorded there as a house recipe. Marked ready. Attribution as recorded: …") and the formulation's restriction. It is linked from the formulation's `sourceRefs` as a recorded change. Deleted formulations get theirs too, so their history stays explained.
5. **The retired tables are dropped** in the same commit: `formulationChoiceSuggestions`, `legacyRecords`, `importMap`. The core does this only in an upgrading commit and only for a table the new schema no longer declares (`WriteOp::Drop`).
6. **A local upgrade report** is written to meta `upgrade-v7`: when, how many choices were kept, sources made, and the two cases below.

**Historical revisions aren't rewritten.** `changeKind: 'import'` and the yield provenance `mep-variation-level` stay as recorded. The page words them neutrally: "Imported from an earlier notebook"; "Yield recorded for the recipe as a whole rather than this revision".

**Shown to the chef.** A choice the upgrade made appears on the preparation page as a muted note: "Kept in force in {kitchen} by an update to Gus… You haven't chosen it." It offers "Choose this one for {kitchen}" (which records the chef's choice) and "Stop using this one in {kitchen}".

**Older backups** (schema 1 to 6) restore through the same plan. The core's reader is given the retired tables so it can read them. A backup at schema 7 or later holding a retired table is refused.

### 2.2 Verification (synthetic fixtures)

| Required by the directive | Test | Result |
| --- | --- | --- |
| Ordinary native v6 upgrade | `v7.test.ts` → "an ordinary native v6 notebook": choices are the chef's, no source made, no record changed, retired tables dropped in the upgrade commit | Passed |
| v6 notebook with Mep-derived records | "a v6 notebook with Mep-derived records" over the difficult cases with Mep fields set | Passed |
| Effective resolution kept | Every preparation × kitchen resolves to the same formulation after the upgrade as `v6InForce` did before, except the newly resolved case (§2.3) | Passed |
| Provenance and restrictions kept | Sources carry the recorded text and the formulation's restriction; revisions and restrictions unchanged | Passed |
| Older Gus backups restored through the upgrade | The three v6 native fixtures (`notebooks.test.ts`) and the Mep-derived v6 backup, through both the page and the core readers: same resolutions, choices and sources as the database upgrade | Passed |
| Recovery after an interrupted upgrade | A commit failure injected before the upgrade's commit leaves the v6 notebook exactly as it was; the next open finishes the upgrade. Core kill tests: an upgrade that retires a table, killed at every point, keeps the table or finishes without it, never a mixture | Passed |
| Recovery identity and causal integrity | Same notebook id; changed records get this device's new dots, each used once (5 choices + 8 sources + 8 formulations at the fixture). The pre-upgrade copy put back gives the v6 notebook, retired tables included, under a new epoch and device | Passed |
| Conservative media cleanup | A photo only a retired record pointed at is kept by the next cleanup | Passed |
| Plan determinism | The same rows give the same plan; the input is unchanged | Passed |

### 2.3 Limitations, for review

- **Newly resolved.** A preparation that was *undecided* under v6 (several eligible formulations, one of them only by Mep's rule) can have a single eligible formulation once the rule goes. It then resolves by the ordinary rules, without a choice being recorded. The upgrade report lists each case (`newlyResolved`). The fixture has one (`p-several`). Recording a choice here would fabricate a decision no one made, so it isn't done.
- **No kitchen.** The no-kitchen context can't hold a choice, so where Mep's rule decided the formulation with no kitchen, it isn't kept. These are listed in the report (`noKitchenChanges`).
- **Put-back accepts pre-upgrade copies.** Before, only recovery copies could be put back. A pre-upgrade copy is now accepted too, so that a chef can return to the notebook before the upgrade. This needs a decision on how it is offered in the app (there's no screen for it yet).
- **Retained manual-session notebooks** weren't upgraded. The e2e runner uses temporary data folders and refuses the retained test installation folder, so a v7 build can't touch them. Upgrading them needs separate authorisation.

## 3. Unfinished import state (§1)

An earlier build's Mep import could have stopped part-way. The full import machinery stays retired; a bounded check runs at start-up instead (`src/app/recovery/unfinishedImport.ts`).

| Run status found | What it means | Treatment |
| --- | --- | --- |
| `preparing`, `staged`, `verified`, `committing` | Abandoned before the switch: the notebook in place is the chef's | The run is marked failed; its staging and scratch databases are dropped |
| `verified-after` | Switched and verified; only the final step is missing | Marked complete |
| `committed` | **Switched in and never verified**: the notebook in place may be the import's, unchecked | **Refused before any write**, the v7 upgrade included (a `beforeWrites` hook reads runs through the core) |

On refusal, start-up shows a screen with two choices:
- **Put back the notebook from before the import**: closes the notebook, puts back the run's recovery copy (named on the run, or the newest import copy since the run started), and reloads.
- **Keep this notebook**: accepted only after a deep integrity check, and the run records the keep. A failed check refuses with a reason. Keeping one never lets another unverified run through.

Seven tests cover classification, each case, the refusal before the upgrade, the checked keep, and an ordinary start. Nothing ambiguous is accepted silently.

## 4. Notebook-size performance (§2)

### 4.1 Method

`tests/fixtures/notebooks/profile.test.ts` (opt-in: `GUS_PROFILE=100,500,1000,2000,5000`, 5 runs, the median reported).
- **Measured**: engine calls by kind; rows read and written per table; whole-table reads; preconditions (rows and tables); bytes each way; time split between the core (its own handling time, `ns` on each reply), the bridge (engine busy time less core time) and TypeScript (the rest).
- **Operations**: create a preparation, read it, create a draft, edit it, the editor's preview, adopt, rename, read a dish, read the collection.
- **The notebook** is made by `bulk.ts`. The first preparation goes through the real operations (create, save the draft, adopt, mark established). The rest are cloned from it with their own ids, names and content, stamped with this device's change metadata, written in batches, with indexes rebuilt in batches. Then the deep integrity check runs, and every record's fields are compared with the template the real operations wrote. The profiled operations themselves are the real ones.
- `largeSpec(n)`: n preparations of 8 lines and 5 steps over 300 ingredients, every tenth nesting an earlier one. It has no dishes yet (dish editing is W5), so the profile makes five through `createRecord` for the dish-page measurement.

### 4.2 Results: median wall time (ms)

| Operation | 100 | 500 | 1,000 | 2,000 | 5,000 |
| --- | --- | --- | --- | --- | --- |
| Read a preparation, before | 144 | 616 | 1,228 | 2,470 | 6,253 |
| Read a preparation, after | 5.3 | 5.5 | 5.3 | 5.4 | 5.3 |
| Adopt, before | 190 | 737 | 1,390 | 2,840 | 7,312 |
| Adopt, after | 14.4 | 14.4 | 14.5 | 14.4 | 14.8 |
| Create a preparation | 3.8 | 4.0 | 4.1 | 4.2 | 4.0 |
| Create a draft | 9.0 | 9.1 | 9.2 | 9.1 | 9.2 |
| Edit a draft | 6.5 | 7.0 | 6.8 | 6.8 | 7.0 |
| Rename | 2.5 | 2.5 | 2.5 | 2.6 | 2.4 |
| Read the collection (unchanged) | 53 | 131 | 229 | 454 | 1,208 |

Measured after the dish page and the preview were scoped (`profile-after-2.json`, a second run; the other rows repeat within a millisecond):

| Operation | 100 | 500 | 1,000 | 2,000 | 5,000 |
| --- | --- | --- | --- | --- | --- |
| Editor preview (what the draft reaches) | 3.4 | 3.4 | 4.4 | 3.4 | 3.2 |
| Read a dish (3 lines) | 4.8 | 4.8 | 4.7 | 4.5 | 4.5 |

Before the correction, both read every culinary table, as reading a preparation did; the preview did so on every change to the notebook.

At 5,000, before and after:

| | Read a preparation | Adopt |
| --- | --- | --- |
| Rows read | 15,314 → 7 | 25,635 → 16 |
| Whole-table reads | 10 → 2 (kitchens, list values) | 13 → 1 (kitchens) |
| Data through the bridge | 42.6 MB → 24 KB | 49.6 MB → 41 KB |
| Core / bridge / TypeScript (ms) | 2,827 / 3,419 / 6.6 → 2.4 / 2.7 / 0.2 | 3,327 / 3,963 / 21.9 → 8.0 / 5.8 / 1.1 |
| Preconditions (rows, tables) | none | 6, 9 → 7, 9 |

Index maintenance isn't a measurable cost: create, edit and rename stay flat at every size.

Generating the notebook takes 1.5, 6.8, 13.3, 26.6 and 69.3 s for 100 to 5,000 (linear).

### 4.3 Diagnosis

Reading a preparation and adopting both called `loadCulinaryData`, which reads every revision, formulation, preparation, choice, ingredient and product, content included, to walk one recipe. So each cost grew with the notebook, almost all of it in the core and the bridge (TypeScript was under 22 ms). Building a notebook by adopting each preparation in turn was therefore quadratic: the old builder's 687 s at 1,000 equals the sum of its adoptions. **The quadratic cost was in the application's adoption path, not in fixture generation.**

### 4.4 Correction (small; no architectural change)

`culinary.ts → loadCulinaryDataFor(db, roots, kitchens)` walks the closure of what the roots reach:
- formulations by the preparation index;
- choices by `[contextId+preparationId]`;
- adopted revisions, ingredients and products by key (`bulkGet`, one engine call, a per-row precondition each);
- nested preparations and pinned formulations, followed until nothing new.

In a transaction it **watches the six culinary tables** (`Table.watch()`: a whole-table precondition through `engine.count`, without reading rows). So a change anywhere in them still makes the transaction decide again, exactly as the whole-table reads did. The test commits an unrelated ingredient change between read and commit and sees the retry.

Used by reading a preparation, adoption's integrity and cycle checks, the dish page and the editor's preview. The preview reloads when the set of things the draft names changes, not on every keystroke.

**Equivalence**: `culinaryScope.test.ts` compares the scoped and the whole readings for every formulation × kitchen (and no kitchen) × revision, and every dish × kitchen, over the difficult cases and the library, composition and states fixtures. It compares the walk, the formulation in force, allergens, cost and dish allergens. All equal.

**Not weakened**: transaction preconditions (whole-table watches kept), durability, restriction checks, causal integrity and domain validation are unchanged. Behaviour tests pass unchanged.

### 4.5 The 5,000 target and W6

- The large structured notebook at 5,000 preparations now builds, backs up, restores and passes the deep integrity check (`scale-5000.json`): build 70 s with the generator, backup 25 s (6 MB), restore 51 s, deep check 16 s, nothing lost. The target stays at 5,000 and isn't reduced.
- W6's latency target (under 150 ms at the 95th percentile, input to visible results) is measured at this size. Search isn't built, so there's no latency to report yet. The single-record paths it will lead to now take about 5 ms, and the profile is the measurement method.
- **Still proportional to the notebook** (F2 plan §0.3, for W5 and W6): the collection list (1.2 s at 5,000), the ingredient page, history and comparison, and matching a new ingredient by name.

### 4.6 Finding: the core's memory while writing a backup

The scale run records the core's peak after each stage:

| Preparations | After building | After backup | After restore and deep check |
| --- | --- | --- | --- |
| 1,000 | 133 MB | 448 MB | 448 MB |
| 5,000 | 641 MB | 2,307 MB | 2,307 MB |

Writing the backup holds every table of the snapshot as JSON values, copies them into one document, then serialises it whole (`src-tauri/store/src/backup.rs → write_backup`), so the peak grows with the notebook: about 0.35 GB per 1,000 preparations for a 6 MB backup. Media are streamed, so this is the structured data only. The same figure was in the consolidation (451 MB at 1,000), so it is not new. It matters for the tablet and for F2-6's replacement criterion. The behaviour is unchanged; it is reported here because a fix changes the backup writer, which is beyond a small correction.

| Option | What | Effort |
| --- | --- | --- |
| a. Stream the writer | Write `data.json` table by table, straight from SQLite to the zip, with no in-memory document (the format is unchanged) | Moderate: Rust only, with the existing backup, kill and read-back tests |
| b. Remove the copy only | Move the rows instead of cloning them | Small; roughly halves the peak; still proportional |
| c. Defer | Record it against F2-6 and the tablet, and fix before adoption | None now |

Restore has the matching shape: the core returns the whole data to the page. It is bounded by the same size and belongs to the same decision.

## 5. F2 guidance and estimate (§3)

`docs/gus/F2_PLAN.md` gains **§0, the current guidance, which overrides the rest**:
- what is done (W0, W1, W2's native intake, W3, W4, W7a, schema v7, the performance correction), retired, outstanding (W5, W6, W7b, W8, verification: not yet authorised), and cancelled (the rehearsal);
- what must not be built or verified any more;
- the notebook size and the remaining whole-notebook paths;
- the estimate.

Sections 1 to 10 stay as approved, with the Mep-only parts marked *Historical* in place: W2, W4, the retired criteria, F2-Q3, F2-Q7, the old estimate and the risks. W5's deletion conditions, W6's search scope, freshness and latency size, and the final verification no longer name import maps, legacy records or imports. §11 is kept as the record of the reclassification.

**Estimate**: unchanged, about **2.0 to 3.0 units remain in F2**. The latency risk to W6 is reduced, and the remaining whole-notebook paths fit inside W5 and W6. The backup memory finding (§4.6), if option a is chosen, adds about 0.1 to 0.2 units, inside the ±50 % range. The Notebook release stays about 12 to 15 units.

## 6. README and documentation index

`README.md` (the H consolidation's, updated): a notebook that imported Mep is upgraded without losing what mattered (D169). `docs/README.md`: the F2 plan's §0, the revised transition and this report. The architecture (`GUS_ARCHITECTURE.md` §4.4) and backup format (`GUS_BACKUP_FORMAT.md`: schemas 6 and 7, the tables) describe schema 7; the changelog has an entry. Both files are in the archive.

## 7. Repository transition (§4)

`docs/gus/REPOSITORY_TRANSITION.md` is revised:
- the target agreed in principle: name `gus`, default `main`, `mep` and every tag kept, `gus` kept for now, no licence change, no release;
- **Pages retired explicitly before the rename** (Option B);
- the worktree arrangement (the Gus worktree on `main`, the Mep worktree on `mep`), done by switching only between branches at the same commit, so ignored and untracked files stay put and nothing destructive is used;
- **pre-publication checks** in step 0: remote state, name availability, the authenticated Pages configuration, triggers and secrets;
- the description and topics.

**Read-only checks made** (unauthenticated public API and `git ls-remote`):
- The remote refs are as recorded.
- `StockoL/gus` isn't a public repository; a private one needs an authenticated read.
- Pages is enabled; its settings need an authenticated read.
- The registered workflows include an old `gus-deploy.yml` (Cloudflare, from `a2b5859`). No push in the procedure triggers a deployment. A manual dispatch from the old `gus` tip could, if the Cloudflare secrets remain; the Cloudflare testing project and secrets are listed for Louis.

**Disclosure review** (§3 of the procedure):
- No credentials, private notebook data or new restricted material in the 126 unpublished commits.
- **Material concern**: real workplace menus (`seed/`) and 24 files naming that workplace are in the tree, already public on `origin/main` since 24 Nov. The transition would keep publishing them.
- As directed, nothing was rewritten or pushed. Options a (accept), b (remove from the tree going forward) and c (rewrite history) are set out for Louis. **This blocks remote execution.**

## 8. Results

Final build **5af667a** (recorded: `Gus-Test_0.1.5_x64-setup-5af667a.exe`, SHA-256 `e46c3d4f7919e73d82a07b0ec1d93162ed74a127c1eeefcecfce8f1128403597`). Later commits change only this report. Logs are in the evidence folder.

| Check | Result |
| --- | --- |
| Typecheck (app, tests, config) | Clean |
| Vitest | **958 passed, 5 skipped** (the fixture writers and the opt-in scale and profile tests), 69 files. After the consolidation: 936 passed, 4 skipped. The difference is the v7, unfinished-import, scope and fixture tests |
| Rust (`gus-store`, test hooks) | **33 passed, 2 ignored** (the measurements). After the consolidation: 31 and 2. The new tests are the retire-table kill test and the put-back of a pre-upgrade copy |
| Large structured notebook, 5,000 preparations | **Passed**: built, backed up, restored, deep integrity check clean, nothing lost (§4.5). Core peak 2,307 MB (§4.6) |
| Profile | Before and after, 100 to 5,000 (§4.2) |
| **Normal end-to-end suite, run once on 5af667a** | **148 passed, 2 failed, 117 skipped, 6 refused**, 10.5 min, one worker. Refused: the install and isolation journeys on each project, by design (retained manual-session data present). The two failures are below |

**The two end-to-end failures**, kept as failures; neither was rerun into a pass:

1. **Worker terminated** (`design.spec.ts`, "focus moves to the new heading…", desk-1400): exit 0xC0000409, the same signature as at W7a (D167). This is a further recurrence, so it needs the focused investigation W0 requires. No `node.exe` crash dump was written (`%LOCALAPPDATA%\CrashDumps` holds none). The per-test app logs in `test-results\` were then replaced by my investigation run of the other failure, because Playwright clears that folder on each run. That is an evidence loss of my own making: only the runner's classification in the full log survives. **Not investigated further; recorded as an open obligation.**
2. **Assertion failure** (`shell.spec.ts`, "resumes where you left off", phone-390): after reopening `/`, the app stayed on `/` instead of returning to `/kitchen`. The same journey passed on phone-320 and desk-1400 in the same run. Investigation: the journey alone, 5 times on each project (15 runs), **passed every time** (`e2e-resume-investigation.log`). The resume logic (`App.tsx`, local storage) is unchanged by this work; start-up now settles import runs before the first render, which doesn't touch the resume key. So the failure is intermittent and its cause is not established. **Recorded as a failure, not explained.**

The retained manual-session notebooks were not opened, upgraded or changed.

## 9. Remaining decisions, failures and limitations

**Decisions for Louis**
1. The disclosure finding (§7): option a, b or c (or b now and c later), and whether to ask the workplace.
2. The backup writer's memory (§4.6): option a, b or c.
3. How a pre-upgrade copy is offered for put-back in the app (§2.3).
4. Authorisation, separately, to upgrade the retained manual-session notebooks.
5. The Cloudflare testing project and secrets (procedure §2): keep or remove.
6. The final technical and README review, then authorisation of the transition's remote steps.

**Failures**
- The end-to-end suite ran with 2 failures (§8): a worker termination (a further recurrence, needing investigation; its per-test logs lost to my rerun) and an intermittent resume failure not reproduced in 15 runs.

**Limitations**
- Newly resolved and no-kitchen cases after the v7 upgrade are reported, not kept (§2.3).
- The large notebook has no dishes, menus or revision histories yet; W5 adds them before W6 measures search.
- The remaining whole-notebook paths (§4.5) are recorded for W5 and W6, not corrected.
- Restore at 5,000 takes 51 s; acceptable for a rare operation, recorded with §4.6.

**Carried obligations**: unchanged from D167 and the consolidation (`H-CONSOLIDATION.md` §11). The installation and isolation journeys refuse by design while retained manual-session data is present.
