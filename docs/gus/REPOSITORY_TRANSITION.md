# Repository transition: `main` becomes Gus

*H6, 14 December 2026; revised in the H disposition and the H closure.* **Carried out on 14 December 2026 (D171); results in §7.** The sections below are the procedure as approved, kept as the record.

## 1. Target (agreed in principle)

- The repository is renamed **`gus`**. Its default branch stays **`main`**, which holds Gus.
- Mep is preserved: the tag `mep-final` and the branch `mep`, both at `a99a7c5`. Every existing tag is kept:
  - `mep-baseline-2026-12`;
  - `gus-s1-accepted` and `gus-s2-accepted`;
  - `gus-web-final`;
  - `gus-w7a-accepted`;
  - `gus-mep-migration-final` (084078b), where the migration implementation stays reachable.
- The branch `gus` is kept **for now**. It is removed only by a later decision, once `main` is established.
- **Mep's GitHub Pages deployment is retired explicitly, before the rename.** This is Option B of the earlier §4; the other options are no longer open.
- The description and topics are applied (step 9). **No licence change and no release.**
- The two development lines are **not merged**. `main` is moved forward to Gus, which already contains Mep's history: a fast-forward, with no force.
- Locally, the **Gus worktree becomes the `main` worktree** and the Mep worktree moves to the `mep` branch (§5, steps L1 to L3).
- **The obsolete Cloudflare testing deployment is retired**, with its secrets (§4a, steps C0 to C5).
- Repository metadata and the local remote are updated (steps 7 and 9). Application identity and signing are unchanged.

## 2. State reviewed (14 Dec 2026)

Read-only. "Unauthenticated" means read through GitHub's public API without credentials; anything that can't show needs an authenticated read (step 0).

| Item | State |
| --- | --- |
| Remote | `origin` = `github.com/StockoL/mep-chef-notebook`, **public**. No description, no topics, no licence (unauthenticated) |
| Default branch | `main` |
| Remote refs (`git ls-remote`) | `main` and `HEAD` at `a99a7c5`; `gus` at `a2b5859`; tags `mep-baseline-2026-12` (→ `a99a7c5`), `gus-s1-accepted` (→ `8958d11`), `gus-s2-accepted` (→ `e84e318`) |
| Local-only | Branch `mep` at `a99a7c5`; tags `mep-final`, `gus-web-final`, `gus-w7a-accepted`, `gus-mep-migration-final`; the local `gus`, far ahead of the remote's |
| Ancestry | `main` is an ancestor of `gus`, so **`main` can be fast-forwarded to Gus without a merge or a force push** |
| Name `gus` | `StockoL/gus` returns *Not found* unauthenticated. That rules out a public repository but **not a private one**; confirm with an authenticated read (step 0) |
| GitHub Pages | `has_pages: true`. The Pages settings return *Not found* unauthenticated, so the **source and build type need an authenticated read** (step 0). Pages serves Mep's last deployment at `stockol.github.io/mep-chef-notebook/` |
| Registered workflows | `deploy.yml` (Mep: Pages), `gus-ci.yml` (checks), `gus-deploy.yml` and `gus-secrets-check.yml`, all *active* |
| Worktrees | See the two rows below |
| Mep worktree | `F:\Working Vault\vscode-projects\mep-chef-notebook`, on `main`. It holds the repository's `.git` directory. Ignored or untracked local files: `CLAUDE.md`, `AGENTS.md`, `docs/LEARNING.md`, `docs/PHASE0_KICKOFF.md`, `dist/`, `node_modules/` |
| Gus worktree | `F:\Working Vault\vscode-projects\mep-chef-notebook-gus`, on `gus`. Ignored: `CLAUDE.md`, `docs/LEARNING.md`, `.builds/`, `dist/`, Android and Rust build output |
| Package and installation identity | `package.json` name `gus`, no `repository` field. Identifiers `io.github.stockol.notebook` (`.test`, `.dev`). **Independent of the repository's name**: renaming changes nothing for installed apps or their data |
| Signing | Android's permanent key is held outside Git (D160 L-4) |
| Docs naming the repository | `docs/GUS.md` §1 (historical brief; GitHub redirects it). `docs/gus/BUILDING.md` §2 (`git clone --branch gus`, to become `main`) |

### Deployment triggers

GitHub decides which workflows run from the files **in the commit pushed**, on the branch pushed.

| Push | Workflows in that commit | Deploys? |
| --- | --- | --- |
| `gus` (to the current Gus) | `gus-ci.yml` only. `gus-deploy.yml` and `gus-secrets-check.yml` were removed in Gus's history | **No**: checks only |
| `gus:main` | `gus-ci.yml` only; `deploy.yml` isn't in Gus's tree | **No**: checks only. Pages keeps serving Mep's last build until it is retired |
| `mep` | `deploy.yml`, which runs only on pushes to `main` and on manual dispatch | **No** on push. A manual dispatch from `mep` would redeploy Mep while Pages is enabled |
| Manual dispatch of `gus-deploy.yml` | Exists only in the remote `gus` at `a2b5859` and earlier | Would deploy an old Gus web build to the Cloudflare testing host, **if** the repository's Cloudflare secrets still exist. Once `gus` moves forward, no branch tip carries it |

The Cloudflare testing deployment that `gus-deploy.yml` fed is retired in §4a.

## 3. Disclosure review of the public-bound history (14 Dec 2026)

What would become public:
- every commit on the local `gus` that isn't yet on `origin` (126 since `a2b5859` at this review);
- the four local tags;
- the branch `mep`, which is already public as `main`.

| Check | Result |
| --- | --- |
| Credentials | None found in the unpublished commits: no tokens, keys, private keys, passwords or `.env` files (pattern search over the diff from `a2b5859`) |
| Private notebook data | None. Fixtures, screenshots and reports use synthetic notebooks ("Example Kitchen"). The retired real-backup rehearsal never held data and is deleted |
| Local evidence | Reports name local folders (`F:\gus-06b\…`, the Downloads folder, `F:\gus-f1-14`), with no user name. Minor: no data is published with them |
| Commit metadata | Author name and email on every commit, as on the history that is already public |
| Workplace material | A seed file of workplace menus (`seed/`) and passages naming that workplace or its dishes (24 files in the Gus tree), public on `origin/main` since 24 Nov |

**Workplace material: settled, not a blocker (D170).** Louis has clarified that it is common knowledge and non-confidential culinary information, and that Gus is an independent personal project, not a product of the workplace. So:
- history, branches and tags are kept as they are; no history is rewritten;
- the repository may stay public; no workplace notification is needed on these facts;
- continuing development, fixtures and public screenshots use synthetic culinary content; existing references may be replaced where convenient, with no retrospective cleanup.

The ordinary checks in step 0(f) still apply to every publication: credentials, genuinely confidential material, private notebook data and personal information.

## 4. What retiring Mep's deployment means

- Pages is **unpublished before the rename** (step 5), as its own visible step. Mep's address stops serving.
- An installed Mep keeps its offline copy and data, which are stored per origin. It can't update, and it fails to open once its cache is gone. There's no valuable Mep notebook (D168).
- Mep's code stays at `mep-final` and on the branch `mep`. Its deployment could be recreated from `mep` (enable Pages, dispatch `deploy.yml`) if it is ever needed.
- After the rename there's no Pages site, so nothing moves to `stockol.github.io/gus/`.
- **Don't create a new repository named `mep-chef-notebook`** later: it would break GitHub's redirects to `gus`.

## 4a. Retiring the Cloudflare testing deployment

Gus no longer deploys to the web (D160), and the testing origin is no longer needed (D170).

**What exists and what depends on it** (read-only, 14 Dec 2026):

| Item | State | Depends on it |
| --- | --- | --- |
| Cloudflare Pages project `gus-test` | Serves `https://gus-test.pages.dev` (answers 200). Last deployed 11 Dec 2026 from the remote `gus` | A test PWA installed from it on an iPhone (the C1 device runs, `DEVICE_CHECKS.md`) holds disposable test data at that origin. Nothing else in the repository uses it: the verification script and the workflow are gone from Gus's tree |
| Repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Probably present (write-only; can't be read) | Only `gus-deploy.yml`, in the remote `gus` at `a2b5859` and earlier |
| GitHub environment `gus-test` | Exists, no protection rules, 32 deployment records from `gus` | Records only |
| Registered workflows `gus-deploy.yml`, `gus-secrets-check.yml` | Listed as active; in no future branch tip | Nothing once `gus` moves forward (step 2) |
| **The API token itself** | Unknown scope | **It may be shared** with other Cloudflare projects or repositories. Its value can't be seen from here, so its other uses must be checked in Cloudflare (C0) before anything is revoked |

**Steps C0 to C5** run after step 2 (so no branch tip carries the deploy workflow) and before the rename. They're remote and need the same authorisation.

| # | Step | Action | Verify | Recovery |
| --- | --- | --- | --- | --- |
| C0 | Find shared credentials | In Cloudflare, My Profile → API Tokens: find the token used for `gus-test`, record its permissions and resources, and whether anything else uses it (other Pages projects, Workers, other repositories' secrets). Record the account's other Pages projects | Recorded | Nothing changed |
| C1 | Disable the obsolete workflows | Actions → `gus-deploy.yml` → Disable workflow; the same for `gus-secrets-check.yml` | Shown as disabled | Enable again |
| C2 | Remove the repository secrets | Settings → Secrets and variables → Actions: delete `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` | Neither listed | Add them again (the values are in Cloudflare) |
| C3 | Delete the Pages project | Cloudflare → Workers & Pages → `gus-test` → Settings → Delete project | `https://gus-test.pages.dev` no longer serves Gus | A new project can be made, but the deployment history goes: export anything wanted first |
| C4 | The token | **Only if C0 shows it is used by nothing else**: delete it in Cloudflare. If it is shared **or its use can't be established**, leave it; removing the GitHub secret (C2) is enough, and this doesn't hold up the transition (D171) | Recorded | A new token |
| C5 | The GitHub environment `gus-test` | **Keep it** with its deployment records (D171) | Still listed | — |

After C3, the test PWA on the iPhone can't update; its disposable data stays on the phone until the app is removed there.

## 5. Procedure

Each step runs only after the previous one is verified. Steps 1 to 9 are remote and need explicit authorisation. Steps L1 to L3 are local: they can be done at any time after step 0, because they don't depend on the remote.

**Step 0, preconditions and pre-publication checks.** Nothing here changes anything, so there's nothing to undo. Record every result in the evidence folder.
- (a) Both worktrees are clean, and the commit to publish has passed typecheck, Vitest, Rust and the journeys. Record `git rev-parse gus main mep mep-final^{}` and run `git fsck`.
- (b) **Remote state**: `git ls-remote origin` matches §2 (`main` at `a99a7c5`, `gus` at `a2b5859`). Stop if anything else has changed.
- (c) **Name**: signed in, confirm the account has no repository named `gus`, including private and archived ones.
- (d) **Pages**: signed in, read Settings → Pages and record the source (branch or Actions), any custom domain and the `github-pages` environment.
- (e) **Triggers**: under Settings → Actions and Secrets, record the workflows and secrets listed in §2.
- (f) The ordinary publication checks (§3) are run again over what will be pushed: credentials, genuinely confidential material, private notebook data, personal information.

| # | Step | Command or action | Verify | Recovery |
| --- | --- | --- | --- | --- |
| 1 | Publish the preservation references | `git push origin mep refs/tags/mep-final refs/tags/gus-w7a-accepted refs/tags/gus-mep-migration-final`. `gus-web-final` stays local (D171) | `git ls-remote origin` shows each at the recorded SHA | A wrongly pushed tag: `git push origin :refs/tags/<tag>`, only with approval |
| 2 | Publish Gus on its own branch | `git push origin gus` (a fast-forward from `a2b5859`) | `ls-remote` shows `gus` at the recorded SHA; the Gus checks run and pass; **no deployment runs** | A bad commit is fixed by a new commit |
| 3 | Move `main` to Gus | `git push origin gus:main` (a fast-forward: **no force**) | `ls-remote` shows `main` = `gus`; Actions shows Gus checks on `main` and **no Pages deployment**; Mep's address still serves Mep | `git push --force-with-lease=main:<gus sha> origin mep-final:main` puts Mep back (a force push, only with approval) |
| 4 | Default branch | No change: it stays `main` | Settings show `main` | — |
| 5 | **Retire Mep's Pages** | Settings → Pages → unpublish (or `gh api -X DELETE repos/StockoL/mep-chef-notebook/pages`) | The Mep address returns 404; Settings → Pages shows it disabled; the deployment list shows no new deployment | Re-enable Pages with the source recorded in 0(d), and dispatch `deploy.yml` from `mep` |
| 5a | Retire the Cloudflare testing deployment | Steps C0 to C5 (§4a) | As there | As there |
| 6 | Rename to `gus` | Settings → rename | The old URL redirects; `git ls-remote https://github.com/StockoL/gus.git` works | Rename back; GitHub's redirects follow |
| 7 | Local remote | `git remote set-url origin https://github.com/StockoL/gus.git`, once (both worktrees share one repository) | `git fetch` works; check `git remote -v` | Set it back |
| 8 | Documents | `BUILDING.md` §2: clone `main`. A new commit, pushed as a fast-forward of `main` and `gus` | Links resolve on GitHub | A new commit |
| 9 | Description and topics | See below the table | Shown on the repository page | Edit them |

For step 9:
- Description: *"A local-first culinary notebook and working environment for cooks and chefs, connecting culinary knowledge, practical experience and professional development."*
- Topics: `culinary`, `chef`, `recipes`, `notebook`, `local-first`, `tauri`, `rust`, `sqlite`, `typescript`, `preact`.

### Local worktrees

Neither worktree is removed, moved or cleaned. None of `git worktree remove`, `git clean`, `git reset --hard` or `git checkout -- .` is used. Ignored and untracked files stay where they are: switching to a branch at the **same commit** doesn't touch the working files, which is why the steps are in this order.

| # | Step | Command | Verify | Recovery |
| --- | --- | --- | --- | --- |
| L1 | Mep worktree to `mep` | In `F:\Working Vault\vscode-projects\mep-chef-notebook`: `git switch mep`. `mep` and `main` are both `a99a7c5`, so no files change | `git status --short --ignored` lists the same local files as before; `git worktree list` shows it on `mep` | `git switch main` |
| L2 | Move the local `main` to Gus | From either worktree: `git fetch . gus:main`, which refuses anything but a fast-forward | `git rev-parse main gus` gives the same commit twice | `git update-ref refs/heads/main a99a7c5 <gus sha>` |
| L3 | Gus worktree to `main` | In `F:\Working Vault\vscode-projects\mep-chef-notebook-gus`: `git switch main` (the same commit as `gus`, so no files change). Once step 3 is done, `git branch -u origin/main` | `git status --short --ignored` is unchanged; `git worktree list` shows it on `main` | `git switch gus` |

Notes:
- The repository's `.git` directory stays in the **Mep folder**, `F:\Working Vault\vscode-projects\mep-chef-notebook`. Git's primary worktree can't change without moving that directory, and that isn't needed. **Don't delete or move the Mep folder** while the Gus worktree depends on it.
- Renaming the folders, if wanted, is a separate step (`git worktree move` for the Gus one), not part of this procedure.
- After L3, new Gus commits go on `main`. `gus` stops moving and is kept until its removal is decided.

**Not part of the procedure**:
- deleting the remote or the local `gus` branch;
- any history rewrite;
- a licence or a release;
- any change to installed apps, signing or identifiers;
- any production deployment.

## 6. Not settled by the rename

- The final review and authorisation: **done** (D171).
- Trademark and domain clearance for "Gus" (O-1; D74's checks). The name is provisional; renaming the repository doesn't establish commercial clearance.
- No licence has been chosen. The repository is public with no licence file, so all rights are reserved; nothing here changes that.

## 7. Results (14 December 2026)

Evidence: `F:\gus-06b\evidence\f2-checkpoint\h-acceptance\`.

| Step | Result |
| --- | --- |
| 0 | Candidate 6d24228: typecheck, Vitest (958 passed), recorded build `Gus-Test_0.1.5_x64-setup-6d24228.exe` (built and packaged hashes and their relationship checked). Remote state as in §2; every move a fast-forward; fsck clean. Publication checks clean over the 138 commits. Louis, signed in: the name `gus` was free; Pages was deployed by GitHub Actions with no custom domain; secrets `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`. Workflow inventory: `gus` and its tags carry only `gus-ci.yml` (checks, read-only); `mep` carries Mep's `deploy.yml` (push to `main` or manual dispatch only) |
| 1 | `mep`, `mep-final`, `gus-w7a-accepted`, `gus-mep-migration-final` published at their recorded objects. `gus-web-final` stays local |
| 2 | `gus` a2b5859 → 6d24228; Gus checks passed; no deployment |
| 3 | `main` a99a7c5 → 6d24228 by fast-forward, no force; Gus checks passed; no Pages deployment, no new deployment record |
| 4 | Default branch `main` |
| 5 | Mep's Pages unpublished (Louis). The address returns 404 (`has_pages` stays true: the configuration is kept, nothing is served) |
| 5a | C0: the token's exclusive use wasn't established, so it is kept. C1: `gus-deploy.yml` and `gus-secrets-check.yml` disabled. C2: both secrets deleted. C3: the Cloudflare project `gus-test` deleted; `gus-test.pages.dev` no longer resolves. C4: token kept. C5: the `gus-test` and `github-pages` environments and their records kept |
| 6 | Renamed to `StockoL/gus`; the old name redirects |
| 7 | `origin` = `https://github.com/StockoL/gus.git` (one repository, both worktrees) |
| 8 | This commit: `BUILDING.md` clones `StockoL/gus`; `DEVELOPMENT.md` §1 and this section. Pushed to `main` and `gus` as a fast-forward |
| 9 | Description and topics as agreed; no website, no licence |
| L1–L3 | Mep worktree on `mep` (tracks `origin/mep`); Gus worktree on `main` (tracks `origin/main`); untracked and ignored files unchanged in both. The `.git` directory stays in the Mep folder |

The name stays provisional: the rename doesn't establish trademark or domain clearance. From here, `gus` stays where it is until a decision removes it.
