# H: final technical closure

*14 December 2026; branch `gus`, not pushed.* This covers the final technical closure of H (D170): workplace material, the two schema v7 exceptions, targeted reads, bounded backup, the recovery-copy workflow, the Cloudflare retirement, regression evidence and the worker terminations, and the final repository transition. Work then stops. Nothing was pushed, renamed or deployed, and no remote or system setting was changed. The retained manual-session notebooks were not opened, upgraded or changed. Synthetic data only. Evidence is in `F:\gus-06b\evidence\f2-checkpoint\h-closure\`.

## 1. Commits

| Commit | What |
| --- | --- |
| caed65c | Backups are streamed from rows as stored, in one read transaction; the read-back checks `data.json` as it streams |
| d60fcd3 | The scale test measures backup and restore in separate cores, can use the release core, and records the test process's peak |
| 0fd5cc1 | Each end-to-end run keeps its logs, results, timeline and Node reports in its own folder |
| 117b932 | D170; `DEVELOPMENT.md` (targeted reads), `GUS_BACKUP_FORMAT.md`, `REPOSITORY_TRANSITION.md` (§4a Cloudflare) |
| This report's commit | The F2 plan's §0 (backup corrected, restore before adoption) and this report |

## 2. Workplace material (directive §1)

Recorded as D170 (1) and in `REPOSITORY_TRANSITION.md` §3 and step 0(f): common, non-confidential knowledge, not a publication blocker. History, branches and tags are kept and nothing is rewritten. The repository may stay public, and no notification is made. Synthetic content is preferred from now on. The ordinary checks (credentials, genuinely confidential material, private notebook data, personal information) remain in step 0(f). There is no separate remediation workstream.

## 3. Schema v7 exceptions (directive §2)

The v7 upgrade is unchanged. Its pre-upgrade copy and verification are kept (`reports/H-DISPOSITION.md` §2; `src/data/upgrades/v7.test.ts`, which also puts the copy back). Both examples below are the synthetic ones in that test (`kitchen-1` and `kitchen-2`; a formulation's defaults are `development: null`, `personalPractice: null`, adopted). The upgrade lists both cases in the local report (meta `upgrade-v7`: `newlyResolved`, `noKitchenChanges`), which **nothing shows to the chef today**.

**Exposure.** Only formulations imported from Mep carry `legacy`, so only notebooks that went through a Mep import can be affected. D168 records that none is valuable. The retained manual-session notebooks may hold one and are left as they are (§7). **No change was made: neither case has an unambiguous correct behaviour**, so both are presented for decision.

### 3.1 A previously undecided preparation now resolves

| | |
| --- | --- |
| Preparation | `p-several` |
| Formulations | `f-several-own`: kitchen-1, `development: 'established'`, written in Gus. `f-several-mep`: kitchen-1, `development: null`, `legacy: { sourceCategory: 'house' }`, imported from Mep |
| Other records | A Mep suggestion for kitchen-1 pointing at `f-several-mep` (a suggestion, not a choice) |
| v6 outcome in kitchen-1 | **Undecided** (`several`): both were eligible, the established one natively and the imported house recipe by the compatibility rule, so Gus asked the chef to choose and showed the suggestion |
| v7 outcome in kitchen-1 | **Resolved to `f-several-own`**: only an established formulation is eligible; the imported one isn't, and the suggestion table is gone |
| Why | The retired rule made an imported house recipe eligible without a development state. Without it, one candidate is left |

**Assessment: meaningful culinary uncertainty.** There were two operational recipes for the same preparation in the same kitchen, and the import suggested the opposite one from the one now in force. That the chef never chose is a fact about the kitchen, not an accident of the rule. The upgrade turns it into certainty with no visible notice.

| Option | What | Effort |
| --- | --- | --- |
| **A (recommended)** | Accept the resolution and **disclose it**: on the preparation page, a muted note like the existing "Kept in force by an update" note: "Since an update, {f} is used in {kitchen}: it's the only one marked established. Before, you hadn't chosen between it and {other}." It offers "Choose this one" (records the chef's choice) and "Choose {other} instead". The note reads `newlyResolved` from the upgrade report and goes once the chef chooses | Small: UI only, no data shape. One component test and an e2e step |
| B | Keep it undecided: record a choice that says "undecided" (for example `formulationId: null`, `madeBy: 'upgrade'`) so the kitchen stays unresolved until the chef chooses | A data-shape change to choices and to resolution; needs a decision and a schema note |
| C | Accept silently, as now | None; contrary to the directive's "do not silently turn meaningful uncertainty into certainty" |

### 3.2 A no-kitchen context can't keep its previous outcome

| | |
| --- | --- |
| Preparation | `p-mine` |
| Formulation | `f-mine`, the only one: `personalPractice: true`, `restriction: 'personal'`, `development: null`, `legacy: { sourceCategory: 'mine' }` |
| v6 outcome, no kitchen | **Resolved to `f-mine`** through the personal-practice tier: the compatibility rule made it eligible |
| v7 outcome, no kitchen | **Unresolved** (`none-eligible`): it isn't established, and the no-kitchen context can't hold a choice. In kitchen-1 and kitchen-2 the outcome *is* kept, by upgrade choices |
| Why | Choices belong to a kitchen. Kitchens could be given an upgrade choice; "no kitchen" (the Library picker's default) has nowhere to hold one |

**Assessment: an incidental consequence of the retired rule.** There is no culinary uncertainty: one personal formulation, which the chef marked as their own. It simply never received a development state because it came from Mep. Two treatments are not available: setting `development: 'established'` would invent a chef decision, and inventing a kitchen or a global preference is excluded.

| Option | What | Effort |
| --- | --- | --- |
| **A (recommended)** | Accept the native semantics and **disclose**: with no kitchen chosen, the preparation page says "Not in force without a kitchen since an update: {f} isn't marked established. Mark it established" (the existing About editor, a chef decision in one tap) | Small: UI only, reading `noKitchenChanges` |
| B | Accept silently. The kitchen contexts are kept, the no-kitchen view shows "none in force", and the chef can mark it established | None |
| C | A no-kitchen choice store | A domain change (where a personal choice lives, how it syncs); not justified by this case |

**Decision for Louis**: one option for each case. If A is chosen for both, they are one small change sharing a component, made in a later authorised step, not now.

## 4. Targeted reads (directive §3)

The principle is recorded verbatim in `DEVELOPMENT.md` §4 ("Targeted reads (D170)"): operations concerning a particular culinary record retrieve and process the records and relationships needed for that operation, and whole-notebook reads require an independently justified purpose. It also gives the justified broad reads (integrity check, upgrades, index rebuilds, backup and restore, listing a whole collection), the means (`loadCulinaryDataFor`, `Table.watch()` preconditions) and the evidence. Equivalence stays as verified in the disposition: `culinaryScope.test.ts` shows that scoped and whole reads give the same results for preparations, adoption, dishes and the preview. That test passes in this run (§8). Collection and search scalability (the Library list, ingredient page, history, matching by name, the search index) are carried into W5 and W6 in `F2_PLAN.md` §0.3, not implemented.

## 5. Bounded backup, Option A (directive §4)

### 5.1 What changed

Only the core's writer and read-back (`src-tauri/store/src/backup.rs`). The format, manifest, entry order, media handling and the page's side are unchanged.

- **One snapshot.** The writer opens a read transaction before reading anything. Notebook identity, the media list and every table come from it, and it's held until the archive is written and read back. Writes wait as before (the core serialises requests), so the backup is coherent.
- **Rows as stored.** `data.json` is written row by row from `select k, json … order by k`, each record's JSON text **exactly as stored**: causal metadata, original text, restrictions, provenance and tombstones are copied byte for byte, never re-serialised.
- **Two passes, same bytes.** The manifest comes first in the zip and records the data's SHA-256, size and counts. So pass 1 streams the data to a hashing counter (checking each row parses), and pass 2 streams it into the zip through the same counter. If the two differ the backup fails ("the records changed while the backup was written"); in one transaction they can't.
- **Read-back without holding it.** The structural read-back streams `data.json` through a hash and a JSON reader that counts the rows of each table without keeping them, then checks size, hash, notebook id, tables and counts against the manifest.
- **Interruption safety unchanged.** The archive is still written to `<out>.partial`, read back and only then renamed over the target; an unreadable one is removed and the earlier backup stays. `Store::snapshot` (the in-memory copy) is removed.
- **Restore unchanged.** A restore still parses `data.json` whole and passes it to the page, which plans and writes into staging (§5.3).

Tests: a new Rust test (`every_record_comes_back_exactly_as_stored_from_the_streamed_records`) puts unicode, floats, a tombstone and unusual key order through a backup and compares every row byte for byte. It also checks that the manifest's hash is the hash of the `data.json` entry. The existing backup, kill-point, damaged-file and read-back tests pass unchanged, as do every Vitest backup, restore and upgrade test (§8). The large-media backup journey is run on the new build (§8).

### 5.2 Measurements

`tests/fixtures/notebooks/scale.test.ts`, release core, bulk generator, each stage in its own core process (`GUS_SCALE_BUILD=bulk GUS_STORE_RELEASE=1`). The figures are the core's whole-process peak working set (private) and wall time. "Before" is the previous writer (6b04d0e), measured with the same harness.

| Preparations | Backup file | Backup peak, before | after | Backup time, before | after |
| --- | --- | --- | --- | --- | --- |
| 1,000 | 1 MB | 446 MB | **4 MB** | 1.1 s | **0.2 s** |
| 2,000 | 2 MB | 885 MB | **4 MB** | 2.2 s | **0.5 s** |
| 5,000 | 6 MB | 2,303 MB | **4 MB** | 5.4 s | **1.2 s** |

Before, the peak grew by about 0.45 GB per 1,000 preparations. After, it is flat across sizes, so the correction removes the growth rather than lowering one peak. The test process (the page's stand-in) peaked at 276, 385 and 699 MB before; after, 633 MB at 5,000, which is the building stage and the restore, not the backup. Files: `backup-before-*.json`, `backup-after-*.json`.

### 5.3 Finding carried: restore is still proportional

| Preparations | Restore and deep check, core peak | Restore time |
| --- | --- | --- |
| 1,000 | 273 MB | 3.9 s |
| 2,000 | 542 MB | 6.9 s |
| 5,000 | 1,348 MB | 16.9 to 17.9 s |

Restore holds the parsed data and passes it whole to the page. This doesn't compromise integrity (it writes into staging, verifies, and only then switches) and blocks neither the transition nor W5. It is what F2-6's replacement measures, so it must be bounded **before adoption** (`F2_PLAN.md` §0.3). Doing it means streaming rows from the core to the page's restore plan in batches, a moderate change touching both sides and the upgrade path for older backups. It was not attempted here.

## 6. Recovery-copy workflow: proposal (directive §5)

Today, Settings → Recovery copies lists every copy with what it is, when, its size and what removing it would free, and offers only **Remove…**. The storage core can already put back any recovery copy, pre-upgrade copies included (`switch.rs → put_back`): it gives the copy a new epoch and device identity, then switches it in, and keeps the notebook it replaces as a "before put-back" copy. Copies stay until the chef removes one; that doesn't change.

**The smallest change**: add **Put back…** beside Remove… on each copy. Common path: Settings → Put back… → confirm = 3 taps. The confirmation depends on the copy:

| Situation | What the chef does | What the confirmation says |
| --- | --- | --- |
| **Restoring an earlier notebook** (a "before restore", "before put-back" or "before import" copy) | Put back… → "Put back this notebook" | "Your notebook goes back to how it was on {date}. The notebook you have now is kept here as a recovery copy." Gus reloads on it |
| **Recovering from an interrupted upgrade** | Nothing | An upgrade is one transaction after a checked copy (kill-tested); an interrupted one leaves the notebook as it was, and the next start upgrades it again. If start-up fails, the existing start-error screen could offer "Put back the copy from before the update" for the newest pre-upgrade copy (optional; not needed for safety) |
| **Restoring an older-schema notebook through the current upgrade** (a "before an update" copy) | Put back… → "Put back and update it" | "Your notebook goes back to how it was before the update on {date}, then this version of Gus updates it again. Gus keeps working as it does now: putting back the notebook doesn't bring back how the earlier version worked." The re-upgrade makes its own checked copy, so nothing is lost |
| **Rolling back the application and schema** | Not offered in the app | Needs the earlier Gus installed. Gus doesn't distribute earlier builds, so this stays a documented procedure: install the earlier build, then put back the pre-upgrade copy with "Put back and close Gus" (no reload, so the current version doesn't upgrade it again). Until there are releases, it's a developer operation |

Wording rules: never "undo the update" or "go back to the earlier version"; always "your notebook as it was", and say which version of Gus will open it. Not implemented. It is a W3 follow-up and needs authorisation (about 0.1 units: one section, two confirmations, the existing core call, a component test and an e2e step).

## 7. Retained manual-session notebooks (directive §6)

Untouched: not opened, upgraded, reset, overwritten or removed. The install and isolation journeys still refuse to run while they are present (6 refusals by design in the disposition's full run). The obligation stands: run those journeys on a clean machine or after Louis decides what to do with the notebooks.

## 8. Regression evidence and results (directive §8)

### 8.1 Run-specific evidence

Each end-to-end run now writes to `e2e-runs/<ISO time>/` (git-ignored): `results/` (Playwright's output), `app-logs/app-<port>-<journey>.log`, `timeline.log` (worker, test, status, duration, errors), `worker-output.log` (stdout and stderr per worker), `e2e-summary.json`, and `node-reports/` (Node's `--report-on-fatalerror` reports for the runner and workers). A targeted rerun gets its own folder, so it can't overwrite the original. Set `GUS_E2E_RUN` to name a run.

### 8.2 The worker terminations

| Run | Project | Spec at the boundary |
| --- | --- | --- |
| 8ea7209 | phone-320 | navigation-focus |
| 7c71238 | phone-390 | memory |
| W7a rerun | desk-1400 | shell (touch targets) |
| 916837d | desk-1400 | design (native scrollbars) |
| 5af667a | desk-1400 | design (focus) |

What the evidence shows:
- All five end with exit 0xC0000409 (fail-fast or a stack-buffer overrun check) in the **Playwright worker** (Node v24.15.0). The test before it had passed, and the failure is reported at 0 ms, between tests.
- There is nothing on stderr before it; the replacement worker's first output follows.
- They span specs, projects and builds, and none involves an app error. The app's own process isn't the one that ends.

So it is infrastructure, not Gus. It doesn't compromise integrity, block the transition or block W5; it is carried. Every one so far was reported as a failure, never rerun into a pass.

Why there is no dump: Windows Error Reporting is **disabled machine-wide** (`HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting`, `Disabled = 1`; the WER service is stopped). There is no `LocalDumps` key for `node.exe`, and no Application Error events. Node's own fatal-error report (now enabled per run) catches V8 fatal errors but not every fail-fast, so it may or may not catch the next one.

**Proposal, needing permission (not done)**: a narrow, reversible local-dump arrangement for `node.exe` only.
- Create `HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\node.exe` with `DumpFolder` = `F:\gus-06b\evidence\crash-dumps`, `DumpType` = 1 (mini dump) and `DumpCount` = 5.
- Local dumps may need `Disabled` set to 0 while it is in place; the previous value is recorded first.
- To reverse: delete the `node.exe` key and restore `Disabled = 1`.
- Mini dumps hold stack and module information, not page contents; they stay in the evidence folder and go in no archive.
- After that, the next ordinary full run either captures a dump (to read with WinDbg) or the problem stays unexplained; there are no repeated runs to provoke it.

**The resume failure** (`shell.spec.ts`, "resumes where you left off", phone-390, run 5af667a) stays recorded as an intermittent failure whose cause isn't established. It wasn't rerun here.

### 8.3 Results

Build **117b932** (`npm run build:windows:test`; log `build-117b932.log`). The app was built from the clean snapshot of 117b932, but the build's final guard then stopped ("the source changed during the build") because I edited this report and the F2 plan in the working tree while it ran. So no installer was recorded for 117b932. The journeys below used its `gus.exe`, built from the committed source, which is what they need.

| Check | Result |
| --- | --- |
| Typecheck (app, tests, config) | Clean |
| Vitest (debug core) | **958 passed, 5 skipped**, 69 files (`vitest.log`); as at the disposition |
| Rust (`gus-store`, test hooks) | **34 passed, 2 ignored** (the measurements); the new streamed-records test is the difference |
| Scale, 1,000 / 2,000 / 5,000 preparations | Built, backed up, restored, deep check clean, before and after (§5.2) |
| Large media in the core (`store/tests/measure.rs`, the two ignored runs, release) | **Passed**. 500 MB (100 × 5 MB): back up 1.4 s, peak 7 MB; restore 1.5 s, peak 5 MB. Over 4 GiB (one 4,600 MB entry, one 400 MB entry past 4 GiB, 66,000 small entries; 5,021 MB zip): back up and read-back 22.7 s, peak **234 MB** (441 MB in F1); restore 427 s, peak 222 MB (221 MB in F1). Every hash verified (`rust-measure-large-media.log`) |
| End-to-end `backup.spec.ts`, once (phone-390) | **4 passed** (`e2e-backup.log`; run folder `e2e-runs/h-closure-backup-117b932/`) |
| End-to-end media backup journey, 100 × 1 MB, once (desk-1400) | **Passed**: back up 2.4 s, whole-app peak 262 MB (core 7 MB); deep check 2.9 s, 261 MB; restore 3.0 s, 298 MB (`e2e-memory-backup-100mb.log`) |
| End-to-end media backup journey, 1 GB (100 × 10 MB), once (desk-1400) | **Failed, before any backup**: adding the synthetic media through the Testing tools stopped after about 108 s with "Target page, context or browser has been closed". **The same failure on the previous build 5af667a**, run once for comparison, so it is not this change (§8.4) |

The full end-to-end suite was not run again (directive §8). The targeted journeys cover what changed: the backup writer and read-back, and the run folders. Each run's evidence stayed in its own folder; the comparison run didn't touch the first.

### 8.4 Finding: the 1 GB synthetic-media journey fails before backing up

On both 117b932 and 5af667a, the journey's first step stops after about 108 s: the Testing tools' **Add 100 × 10 MB (1 GB)**, which generates the files in the page and sends each through the bridge. The results log still says "Nothing yet". The connection to the app then closes, with no panic in the app's log and no Windows Application or System event; WER is disabled (§8.2). The journey is opt-in (`GUS_MEASURE_MEMORY`), so the full runs skip it; its last recorded pass was F1's correction. The temporary notebooks were removed when the runs ended, so how many files were added isn't known.

- **Not this change**: it happens before any backup, and identically on the earlier build.
- **The large-media backup is still verified**: in the core at 500 MB and over 4 GiB, and through the app at 100 MB (§8.3).
- **Not established**: whether the app or the WebView ends, and whether it is the synthetic generator (10 MB buffers made in the page) or the bridge. The chef's path for adding files streams from disk in the core (`addFile`) and is a different path; its 1 GB journey (`add-files`) wasn't run here.
- **Class**: carried, but it must be explained before adoption, because F2-6 measures a 1 GB media backup and adding 1 GB of files. Investigating it means keeping the run's notebook and sampling the processes until they end; the local-dump proposal (§8.2) would also catch a crash of `gus.exe` if `gus.exe` were added to it.

## 9. Cloudflare and the repository transition (directives §7, §9)

**Cloudflare** (`REPOSITORY_TRANSITION.md` §4a): dependencies are listed first.
- The `gus-test.pages.dev` project answers and was last deployed on 11 December.
- An iPhone test PWA depends on it.
- There are repository secrets, the `gus-test` environment (32 deployments) and the workflows that deploy.
- There is an API token of unknown scope, which may be shared with other projects.

Steps:
- **C0**: establish whether the token or account is shared (Louis, in the Cloudflare dashboard).
- **C1**: disable the deploying workflows.
- **C2**: delete the repository secrets.
- **C3**: delete the Pages project.
- **C4**: delete the token only if it is used nowhere else; otherwise leave it.
- **C5**: keep or delete the environment.

Nothing remote was touched.

**Transition** (`REPOSITORY_TRANSITION.md` §1, §5): the target is as agreed.
- The repository is renamed `gus`, with `main` as its default branch; `mep` and every tag are kept.
- `gus` is kept for a while; `main` moves by fast-forward only.
- Mep's Pages deployment is retired before the rename, and Cloudflare with it (step 5a).
- The Gus worktree becomes `main` and the Mep worktree `mep`; metadata and remotes are updated and local files preserved.
- No licence, identity or signing change.

Authenticated GitHub checks (step 0) are Louis's. **No step was executed.**

## 10. Findings classified (directive §11)

| Finding | Class | Action |
| --- | --- | --- |
| v7 newly resolved, not shown to the chef (§3.1) | Not integrity or safety (the resolved recipe is one the chef wrote and marked established; nothing is lost; the upgrade report records it). Blocks neither | **Decision** (A recommended); carried |
| v7 no-kitchen outcome (§3.2) | Same | **Decision** (A recommended); carried |
| Backup memory grew with the notebook | Would have blocked adoption; fixed now under the directive | **Done** (§5) |
| Restore memory grows with the notebook (§5.3) | Not integrity (staged and verified); blocks neither | Carried, **before adoption** (F2-6) |
| Worker terminations (§8.2) | Infrastructure; blocks neither | Carried; dump proposal needs permission |
| Resume intermittent failure | Not established; blocks neither | Carried, recorded |
| The 1 GB synthetic-media journey closes before backing up (§8.4) | On the earlier build too; large-media backup verified otherwise; blocks neither | Carried, explained **before adoption** |
| Collection and search scalability | Blocks neither | Carried into W5 and W6 |
| Recovery-copy put-back in the app (§6) | Not safety (the core already does it; start-up offers it for imports) | Proposal; W3 follow-up |

No finding compromises integrity or safety, blocks the transition or blocks W5.

## 11. Remaining obligations and decisions

**Decisions for Louis**
1. §3.1 and §3.2: an option for each.
2. §6: whether to add Put back… (W3 follow-up).
3. §8.2: permission for the `node.exe` local-dump arrangement (and whether to include `gus.exe`, for §8.4).
4. §9: C0 (whether the Cloudflare token is shared), then authorisation of the transition's remote steps after the final review.
5. Separately, what to do with the retained manual-session notebooks.

**Obligations carried**
- W5 (with dishes, menus and revisions added to the 5,000 notebook) and W6 (search), each profiled at 5,000. Both unauthorised until the final review.
- W7b and W8.
- Restore bounded before adoption (F2-6).
- The install and isolation journeys on a machine without retained data.
- Physical-device checks.
- The worker terminations, the resume failure and the 1 GB synthetic-media journey (§8.4).
- Every pre-adoption gate (F1's qualifications, D162).

**Estimate**: unchanged (`F2_PLAN.md` §0.4: F2 remaining about 2.0–3.0 units). The backup correction was done inside H; bounding restore fits the pre-adoption verification already estimated.
