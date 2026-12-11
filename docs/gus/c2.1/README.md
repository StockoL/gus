# C2.1: technology architecture reassessment — plan and progress

**Start here after a context loss or in a new session.** This file records what's authorised, done and next.

## Authorisation (Louis, 7 Dec 2026)

**C2.1 is closed (11 Dec 2026). Tauri is selected** (D157–D159): `SELECTION.md`. Physical Android testing is deferred, not waived (D158). The experiments are preserved and not modified. The next step is F1 (`../F1_PLAN.md`), waiting for review and authorisation. Everything below is the history of C2.1.

**Earlier (11 Dec 2026)**: Louis's shortened desktop session is recorded in `../reports/06B_DESKTOP_RESULTS.md`.

**Now**: Reviews 06B.2–06B.4 are **accepted as substantial preliminary evidence** (8 Dec 2026). Start with `../reports/06B-FOLLOWUP-2.md`. The backup defect is fixed, locally. Tauri and Flutter continue provisionally; **the PWA's experiments are concluded** (W7.1 failed under simulation; no more PWA work); Compose is in reserve and not to be installed; Avalonia is excluded. *No 06B.5, 06B.6 or 06C, implementation, selection, purchases, accounts, push or deployment.*

**Authorised earlier, and complete**: Review 06B.1 (accepted); closing the corrective patch; consolidating requirements; Review 06A (repository audit, desk technology investigation, report, proposed 06B scope).

**Not authorised**: Review 06B.5 onwards, more prototypes, installing toolchains or dependencies, selecting a technology, migration, reconstruction, S3, N1, any new feature, accounts, purchases. Pushing and deployment need approval too (DEVELOPMENT.md §7). A push to `gus` deploys.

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
| `../reports/06A.md` | Review 06A's report. Its §7–8 are replaced by the three below |
| `SELECTION.md` | **The selection record**: decision, evidence, what isn't shown, deferral of physical Android, preserved material, reopening |
| `../reports/06B_DESKTOP_RESULTS.md` | **The last report**, accepted (D159): Louis's desktop session (shortened), verified against saved data and builds; the PDF findings reconciled; Flutter's Windows headings; what's outstanding |
| `../reports/06B-FOLLOWUP-2.md` | Tauri files, web view, sleep, what still decides it |
| `../reports/06B_PDF.md` | The PDF viewers compared |
| `../reports/06B-FOLLOWUP.md` | Follow-up tests, first part |
| `../reports/BACKUP_CORRECTION.md` | The backup defect: cause, fix, verification |
| `../reports/D146_COMPLETION.md` | Repository correction, clean rebuild and tablet safeguards: results |
| `D146_REPOSITORY.md` | What version control lacks, the proposed correction, and the tablet safeguards' results |
| `06B_DESKTOP.md` | Louis's desktop session, with his answers (11 Dec 2026) |
| `PLATFORM_AMENDMENTS.md` | Platform priorities, **approved** (D144–D147), and what they mean for each candidate |
| `06B5_PROPOSAL.md` | The borrowed Pixel Tablet: prepared. **Await permission before installing** |
| `../reports/06B.2-4.md` | Comparison of the candidates |
| `../reports/06B.2.md`, `06B.3.md`, `06B.4.md` | Each stage |
| `../reports/06B.1.md` | Feasibility results |
| `../reports/EARLY_ACCESS.md` | Early professional use: accepted and **closed** (D143). Revisit the delivery sequence only after architecture selection |
| `06B1_NARRATOR.md` | Louis's Narrator assessment: instructions and answers |
| `06B_SPECIFICATION.md` | **06B**: rules, operation contract, measurement, workloads, acceptance criteria |
| `06B_FIXTURES.md` | **06B**: data and expected results |
| `06B_PLAN.md` | **06B**: stages, effort, stopping rules, scope of 06B.1, open questions |

## Progress

| Stage | State |
| --- | --- |
| 1. Close the corrective patch | Done, 7 Dec 2026 (M-1, M-2 passed on `3fdd847`) |
| 2. Consolidate requirements | Done |
| 3. Reconcile with decisions | Done; settled by D137–D140 |
| 4. This plan | Done |
| 5a. Repository audit | Done |
| 5b. Candidates: Tauri, Flutter, Avalonia, Compose | Done (desk evidence) |
| 5c. Platform and cost facts | Done |
| 6. Report and 06B scope | Done; accepted with amendments |
| 7. Review 06B.0: specification | Done; accepted as the working basis |
| 8. Review 06B.1: feasibility | Done; accepted |
| 9. Reviews 06B.2–06B.4 | Accepted as preliminary; Louis's desktop session done, shortened (11 Dec 2026). W6.1, W6.2 and Flutter's W3.7 still untested |
| 10. Reviews 06B.5–06B.6 | Not authorised; 06B.5 replaced by D158's deferred physical testing |
| 11. Selection | **Done: Tauri, 11 Dec 2026 (D157). C2.1 closed** |

**Next**: Louis's desktop session; the tablet owner's permission, then dates. *No more experiments are authorised meanwhile.*

**Product direction, 10 Dec 2026**: First Professional Use and a staged permanent release are approved (D148–D156; `../FPU_RECONCILIATION.md`). Technology selection is unchanged and still separate; no saving in those estimates may waive a selection requirement.

## Unresolved items

Kept open by Louis, 8 Dec 2026. Evidence: `../reports/06B-FOLLOWUP-2.md`.

| Item | State |
| --- | --- |
| **Web view compatibility** (Tauri) | One instance found and worked around. No lowest version is set, or tested against |
| **Missed reminder** (Tauri) | One of two, after a device restart. Unexplained |
| **Android's file picker** (both) | Not built into either prototype. Opening a chosen file is unproven |
| **Reproducible builds** (both; D146) | **Accepted by independent review**, 8 Dec 2026; nothing more is needed before selection: `../reports/D146_COMPLETION.md`. Another developer on another machine: deferred |
| **Tap times on the emulator** (Tauri) | An observation, *not a failure or a benchmark*. Nine taps, to saved: Tauri's median was 312 ms in one run and 46 in another; Flutter's 6 and 14. The physical tablet must show the real figures |
| **Two-column pages** (both) | Text comes out mixed. To be made right when literature is permanently built |
| **Apple** | After provisional selection (D145) |
| **Desktop editing and accessibility; physical Android** | Planned; both needed before provisional selection |

**Independent review of the follow-up, 8 Dec 2026**: findings accepted, neither candidate selected or rejected. The reviewer's *provisional preference* is Tauri, subject to the mandatory evidence outstanding. No more broad comparisons.

**For permanent implementation, if Tauri is selected.** The Rust file experiment is evidence, not production code. Still to do:
- cancelling and progress that belong to one operation (the experiment shares one switch between all);
- safe file access (it opens any path it's given);
- documents that can't be read twice or out of order (its import reads twice, and a ZIP's index is at the end);
- limits on size and memory;
- clearing up after an interruption (an unfinished backup file is left behind until the next one);
- a web view compatibility policy;
- Android's file picker, *early in the foundation work* if still unproven.

## Method and evidence labels

- **Measured**: run here, on this repository. **Documented**: official source. **Reported**: third party or issue tracker. **Inferred**: reasoning. **Unverified**: not established.
- **In 06A**, no candidate was installed, built or run. No benchmark figure is given unless a source publishes it.
- The present PWA is the control, not a fifth candidate.

## Standing limitations

- The CI log for `cb2e000` is recovered (`../reports/S2.1.md` → "The original CI log"). The Playwright report isn't examined; Louis will try to keep it before it **expires on 12 Dec 2026**.
- Why `cb2e000` was never served is unexplained.
- Reviews 01–05 aren't in the repository (`RECONCILIATION.md` §1).
- Physical Android tablet and iPad checks are outstanding. Louis has an iPad Pro 12.9-inch (3rd generation, iPadOS 26.7.2) and an iPhone. No Android tablet, hardware purchase or Apple spending is available or authorised (7 Dec 2026).
