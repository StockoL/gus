# Repository transition: `main` becomes Gus

*H6, 14 December 2026. Prepared for review; **nothing here has been done remotely**.* No push, rename, default-branch change, remote deletion or hosting change is authorised until this procedure is reviewed and explicitly authorised (directive H6). Local, non-destructive preparation only: the local branch `mep`, the local tags, and Gus's checks set to run on `main` (b323b1e).

## 1. Target

- `main` holds Gus.
- Mep is preserved: the tag `mep-final` and the branch `mep`, both at `a99a7c5`.
- Every existing reference is kept: `mep-baseline-2026-12`, `gus-s1-accepted`, `gus-s2-accepted`, `gus-web-final`, `gus-w7a-accepted`, `gus-mep-migration-final`, and the branch `gus`.
- The migration implementation stays reachable at `gus-mep-migration-final` (084078b).
- The repository is renamed `gus`, subject to §4.
- The two development lines are **not merged**: `main` is moved forward to Gus, which already contains Mep's history.

## 2. State reviewed (read-only, 14 Dec 2026)

| Item | State |
| --- | --- |
| Remote | `origin` = `github.com/StockoL/mep-chef-notebook`, **public**. No description, no topics, no licence |
| Default branch | `main` |
| Remote branches | `main` at `a99a7c5` (Mep's final commit); `gus` at `a2b5859` (the local `gus` is well ahead and has never been pushed since) |
| Remote tags | `mep-baseline-2026-12`, `gus-s1-accepted`, `gus-s2-accepted` |
| Local-only tags | `mep-final`, `gus-web-final`, `gus-w7a-accepted`, `gus-mep-migration-final` |
| Local-only branch | `mep` at `a99a7c5` (made in H6) |
| Ancestry | `main` is an ancestor of `gus` (`gus` is 255+ commits ahead, 0 behind): **`main` can be fast-forwarded to Gus without a merge or a force push** |
| Worktrees | `F:\Working Vault\vscode-projects\mep-chef-notebook` on `main`; `F:\Working Vault\vscode-projects\mep-chef-notebook-gus` on `gus` |
| Workflows on `main` | `deploy.yml`: on push to `main`, tests, builds and publishes Mep to GitHub Pages (`stockol.github.io/mep-chef-notebook/`) |
| Workflows on `gus` | `gus-ci.yml` only: checks, never deploys (D160). It now runs on `main` too. `deploy.yml` isn't in Gus's tree |
| GitHub Pages | Enabled (`has_pages: true`), serving Mep's last deployment from Actions. Its settings need an authenticated read to confirm the source |
| Package metadata | `package.json` name `gus`, no `repository` field; the Rust crates are `gus` and `gus-store`. Nothing names the repository |
| Installation identity | `io.github.stockol.notebook` (with `.test` and `.dev`), data in `%LOCALAPPDATA%\<identifier>`. **Independent of the repository's name**, so a rename changes nothing for installed apps or their data |
| Signing | Android's permanent key is held outside Git (D160 L-4); nothing in the repository depends on its name |
| Docs naming the repository | `docs/GUS.md` §1 (historical brief; GitHub redirects it), `docs/gus/BUILDING.md` §2 (`git clone --branch gus`; to change to `main` after step 3) |

## 3. What each step does to Mep's deployment

- **Moving `main` to Gus** runs the workflows in Gus's tree, which has no `deploy.yml`, so **Pages isn't redeployed and keeps serving Mep's last build**. Mep's site and its installed copies are unaffected.
- **Renaming the repository** moves a project Pages site to the new name's path (`stockol.github.io/gus/`), and GitHub doesn't redirect the old Pages path (to be confirmed against GitHub's documentation at the time). Mep's address would stop serving. An installed Mep keeps its offline copy and its data (stored per origin, `stockol.github.io`), but can't update, and opening the old address fails once its cache is gone. Since there's no valuable Mep notebook (D168), that amounts to **retiring Mep's deployment**, which needs its own explicit decision (§4).
- A **new repository later named `mep-chef-notebook`** would take over the old name and break GitHub's redirects to `gus`. Avoid reusing the name.

## 4. Decision needed before the rename: Mep's deployment

| Option | What happens | Consequence |
| --- | --- | --- |
| **A. Retire it with the rename** (recommended, given D168) | Rename; Pages moves with the repository. Then unpublish Pages, since Gus doesn't deploy to the web | Mep's address stops serving. Its code stays at `mep-final` and `mep` |
| B. Retire it first, explicitly | Unpublish Pages before renaming | The same, with the retirement as a separate, visible step |
| C. Keep Mep at its address | Move Mep's deployment to a separate repository called `mep-chef-notebook` before or instead of renaming | Mep stays reachable, but the old name is taken again and GitHub's redirects to `gus` stop. A hosting change, not authorised here |
| D. Don't rename | Steps 1–4 only | Nothing about Mep changes; the repository keeps Mep's name |

## 5. Procedure

Each step is run only after the previous one is verified. Remote steps need the authorisation above.

| # | Step | Command or action | Verify | Recovery |
| --- | --- | --- | --- | --- |
| 0 | Preconditions | Both worktrees clean; the commit to publish has passed typecheck, Vitest, Rust and the journeys; record `git rev-parse gus main mep-final` | Recorded SHAs; `git fsck` clean | Nothing to undo |
| 1 | Publish the preservation references | `git push origin mep refs/tags/mep-final refs/tags/gus-w7a-accepted refs/tags/gus-mep-migration-final` (and `refs/tags/gus-web-final` if it should be public; it has been local by choice) | `git ls-remote origin` shows each at the recorded SHA | A wrongly pushed tag: `git push origin :refs/tags/<tag>`, only with approval |
| 2 | Publish Gus on its own branch | `git push origin gus` (fast-forward from `a2b5859`) | `ls-remote` shows `gus` at the recorded SHA; Gus checks run in Actions and pass | `gus` can't be wrongly rewound by a fast-forward; a bad commit is fixed by a new commit |
| 3 | Move `main` to Gus | `git push origin gus:main` (a fast-forward: **no force**) | `ls-remote` shows `main` = `gus`; Actions shows Gus checks on `main` and **no Pages deployment**; Mep's address still serves Mep | `git push --force-with-lease=main:<gus sha> origin mep-final:main` puts Mep back (force, with approval). That runs `deploy.yml` again, which redeploys the same Mep |
| 4 | Default branch | No change: it stays `main` | Repository settings show `main` | — |
| 5 | Mep's deployment | As decided in §4 | Pages settings and the address behave as decided | Re-enable Pages from `mep` (Actions, `deploy.yml`) if needed |
| 6 | Rename to `gus` | Repository settings → rename | The old URL redirects; `git ls-remote https://github.com/StockoL/gus.git` works | Rename back; GitHub's redirects follow |
| 7 | Local remote | `git remote set-url origin https://github.com/StockoL/gus.git` in either worktree (they share one repository) | `git fetch` works; `git remote -v` | Set it back |
| 8 | Description and topics | Settings: description *"A local-first culinary notebook and working environment for cooks and chefs, connecting culinary knowledge, practical experience and professional development."*; topics such as `culinary`, `chef`, `recipes`, `notebook`, `local-first`, `tauri`, `rust`, `sqlite`, `typescript`, `preact` | Shown on the repository page | Edit |
| 9 | Documents | `BUILDING.md` §2: clone `main`; check the README's links on GitHub | Links resolve | New commit |
| 10 | Local worktrees | Leave both. The Mep worktree on `main` updates only when someone runs `git pull` there; it holds ignored and untracked local files (`CLAUDE.md`, `LEARNING.md`, `AGENTS.md`), so switch it with care or check out `mep` there instead | `git worktree list` | `git checkout mep` in that worktree |

**Not part of the procedure**: deleting the remote `gus` branch (keep it until `main` is established, then decide), any change to installed apps, signing or identifiers, and any production deployment.

## 6. Outstanding before the rename

- Trademark and domain clearance for "Gus" (O-1; D74's checks) are outstanding. The name is provisional, and renaming the repository doesn't settle it.
- A licence hasn't been chosen. The repository is public with no licence file, so all rights are reserved; nothing here changes that.
