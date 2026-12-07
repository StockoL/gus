# C2.1: technology architecture reassessment — plan and progress

**Start here after a context loss or in a new session.** This file records what's authorised, done and next.

## Authorisation (Louis, 7 Dec 2026)

**Authorised**: closing the corrective patch; consolidating requirements; Review 06A (repository audit, desk technology investigation, report, proposed 06B scope).

**Not authorised**: Review 06B, prototypes, installing toolchains or dependencies, selecting a technology, migration, reconstruction, S3, N1, any new feature, accounts, purchases. Pushing and deployment need approval too (DEVELOPMENT.md §7). A push to `gus` deploys.

**Fixed**: `e84e318` is the accepted behavioural reference. The tags `gus-s1-accepted` and `gus-s2-accepted` don't move. No application code changes.

## Documents

| Document | Holds |
| --- | --- |
| `../PROFESSIONAL_REQUIREMENTS.md` | Section and service requirements (**canonical**) |
| `RECONCILIATION.md` | Conflicts with existing decisions |
| `REPOSITORY_AUDIT.md` | What exists, how coupled, what's reusable |
| `candidates/*.md` | Evidence per candidate; `PLATFORM_FACTS.md` applies to all |
| `DEPENDENCY_ASSESSMENT.md` | Read-only dependency security findings (7 Dec 2026) |
| `../reports/06A-evidence.md` | Findings from building S2 |
| `../reports/06A.md` | **The report**: findings, proposed 06B, decisions needed |

## Progress

| Stage | State |
| --- | --- |
| 1. Close the corrective patch | Done, 7 Dec 2026 (M-1, M-2 passed on `3fdd847`) |
| 2. Consolidate requirements | Done |
| 3. Reconcile with decisions | Done; conflicts await Louis |
| 4. This plan | Done |
| 5a. Repository audit | Done |
| 5b. Candidates: Tauri, Flutter, Avalonia, Compose | Done (desk evidence) |
| 5c. Platform and cost facts | Done |
| 6. Report and 06B scope | **Done: `../reports/06A.md`. Stopped for review** |

**Next**: nothing, until Louis answers the decisions in the report (§9). Then record the answers in `GUS_DECISIONS.md`, and prepare 06B only if it's authorised.

## Method and evidence labels

- **Measured**: run here, on this repository. **Documented**: official source. **Reported**: third party or issue tracker. **Inferred**: reasoning. **Unverified**: not established.
- No candidate is installed, built or run. No benchmark figure is given unless a source publishes it.
- The present PWA is the control, not a fifth candidate.

## Standing limitations

- The CI log for `cb2e000` is recovered (`../reports/S2.1.md` → "The original CI log"). The Playwright report isn't examined; Louis will try to keep it before it **expires on 12 Dec 2026**.
- Why `cb2e000` was never served is unexplained.
- Reviews 01–05 aren't in the repository (`RECONCILIATION.md` §1).
- Physical Android tablet and iPad checks are outstanding. Louis's only tablet is an older iPad, model and version to be confirmed. No Android tablet, hardware purchase or Apple spending is available or authorised (7 Dec 2026).
