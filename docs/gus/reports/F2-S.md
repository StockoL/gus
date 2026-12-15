# F2-S: working quantities

15 December 2026, branch `main` of the Gus worktree, nothing pushed. The directive is "F2 review and working quantities correction". This report stops for review before F3.

Evidence classes, as in `F2-FINAL.md`:
- **Automated**: unit, core or end-to-end tests run here.
- **Emulated**: end-to-end in the built app at emulated sizes (Windows WebView2), not on a device.
- **Directly verified**: checked here by reading the machine's state.
- **User-confirmed**: Louis's own report. None is claimed for F2-S.

## 1. What the directive asked, and where it stands

| Item | State |
| --- | --- |
| §1 F2 closure accepted, with qualifications | Recorded as **D173** (`GUS_DECISIONS.md`), with F2_PLAN's status rows |
| §2 Crash-dump exercise concluded | **Done, directly verified** (§6) |
| §3 Retained-notebook proposal | **Prepared, nothing moved** (`reports/RETAINED-NOTEBOOKS-PROPOSAL.md`; §7) |
| §4–§10 F2-S working quantities | **Built and verified** (§2–§4) |
| §11 Verification | Automated and emulated (§4); screenshots in `F:\gus-06b\evidence\f2-s\shots-712a5e0\` |
| §12 Traceability | Corrected (§5) |

## 2. What the chef can do now

On a preparation's reading page, beside the Recipe heading:
- **×½ ×1 ×2 ×4**: one tap. ×1 is the recipe as written.
- **Scale…**: a dialog with three ways, the last one used offered first ("From what I have" the first time):
  - **From what I have**: tap the line, type what you have ("350g", "0.35 kg", or just "350" in the line's own unit), Enter. Lines that can't set the others are shown, not offered, with the reason beside them ("same at any batch size", "adjusted to taste", "can't be scaled reliably", "no amount to scale from"). A direct line naming a nested preparation is offered like any other ("1 l Chicken stock").
  - **To make**: the yield as written is shown; type the amount ("1.2 l", "40 portions"). A recipe without a yield, or with a range, says so and suggests the other two.
  - **Multiply**: any multiplier from 0.01 to 1,000 ("1.75", "1,5", "1½").
  - Before confirming, the dialog says what it comes to ("That's ×1.75.") or why it can't ("That's a different kind of measure, and no density or weight is recorded…"); Scale stays disabled until it can.

While scaled:
- **Above the ingredients**, in the information colour: "Working quantities from 350g dill (×1.75)." then "Times and temperatures aren't scaled. The recipe itself is unchanged." and, where any, "One line needs your judgement; it's marked." With **Change…** and **Show as written**.
- **Each line** shows its working amount, and beneath it what was written ("400g as written"). Fixed, adjusted, not-scalable, to-taste and unworkable lines keep their existing marks.
- **The yield** in the summary: "Makes 790ml at working quantities (450ml as written)".
- **Nested preparations** ("What goes in") follow at the share of their yield the scaled line asks for, as before.
- Method text, temperatures and times are never changed.

On a dish: **Portions…** asks how many; the section becomes "For 40 portions", each line shows the total with "150g per portion" beneath, a line without an amount says so, and the notice says these are theoretical amounts from the amounts per portion (trim, waste and what's already made not accounted for). **Show per portion** goes back. While the dish's lines are being edited, they show per portion.

**Tap counts** (common path): ×2 = 1. From what I have = Scale… (1) + the line (1) + the amount + Enter: 2 taps and typing, Mep's Phase 5 target. Reset = 1. Portions = 1 + number + Enter.

**The direct route from a line** (directive §9) was considered and not built: making each quantity a control would put a control on every line of a reading page, against W7b's reading clarity and the 48 px rule, for one tap saved. The dialog lists the lines in the same order with the same amounts, so the line is one tap away there.

## 3. How it works

| Piece | Where | Reuse |
| --- | --- | --- |
| Intentions and anchors (pure) | `src/domain/scaling/intent.ts` | `scaling.ts → yieldFactor, convertAmount` (Mep's, with density and own weights); the recipe reader for typed amounts |
| Working quantities | unchanged: `walk.ts`, `format.ts → scaleLine` | One factor through the existing walker: exceptions, rounding (DECISION 42), nested shares, ranges kept as ranges |
| Kept intention | `src/app/scaling/workingQuantities.ts` | `platform/storage` (localStorage, `gus.` keys) |
| Applied to the view | `src/data/library.ts → preparationView({ scaleOf })` | Resolves only against the revision it was asked of |
| Interface | `src/features/library/Scaling.tsx`; `PreparationPage.tsx`; `OtherPages.tsx` (dish) | `ActionDialog`, segmented control, `Notice` colours |

No parallel engine: the only new calculation is turning an intention into the factor, and that calls the existing conversions.

**Anchor semantics** (directive §5, D174):
- exact amounts directly; approximate ones by their nominal amount, and the scale is then marked "Approximate: worked out from an approximate amount";
- a range only through an amount the chef enters within it; "Use the middle, 75g" fills it in but nothing is assumed; the range itself stays a range at working quantities ("120–180g"); no interval propagation;
- qualitative, unknown and relative amounts, and fixed, adjust and not-scalable lines, never anchor;
- across mass and volume only with a recorded density; counts only with the chef's own weights; a tin's stated contents count ("2 × 400g tins": 1200 g is ×1.5);
- 0.01 to 1,000 is the accepted multiplier, whatever the way of asking.

**State** (directive §7, D174):
- kept per formulation (per dish for portions), as asked: method and input ("from 350 g of line X"), plus the revision it was asked of. Never the multiplier alone.
- local to this installation (localStorage), so never in the notebook, a backup, a revision, a transfer or a conflict; the 300 most recent are kept. Every window follows a change (the `storage` event).
- **On another revision** (a new one adopted, or an earlier one opened from Revisions): shown as written, with "Last time you worked from 350g dill, on revision 1. This revision is shown as written." and **Use it on this revision**, which works it out again from the same input (350 g of a 250 g line is ×1.4, never the old ×1.75), **Change…** or **Forget it**.
- **Can't be worked out** on the same revision (an ingredient's density removed since, say): shown as written, with the reason.
- A formulation never scaled shows its own quantities. Mep's saved scale choices are not read (no Mep compatibility).

**Non-destructive**: nothing in F2-S writes to the notebook. `src/data/workingQuantities.test.ts` compares every row of every table before and after a scaled reading; the journeys check the revision list is unchanged after scaling and resetting.

## 4. Verification

| Check | Class | Result |
| --- | --- | --- |
| Domain: intentions and anchors | Automated | `intent.test.ts`: 17 tests. The dill oil (350 g → ×1.75 → 700 g oil, the stored lines unchanged); multipliers and refusals; yields, approximate yields, ranges and other measures; exact, approximate and range anchors; qualitative, unknown, relative, fixed, adjust and not-scalable refused; density, own weights and tins; 750 ml of the 1 l stock line; typed amounts |
| Data layer | Automated | `workingQuantities.test.ts`: 7 tests on the scaling fixture. Applied; another revision; problems shown as written; density; the nested stock line (velouté ×0.75, the stock's share 0.375); approximate and range anchors; yields; **every table unchanged** |
| Fixture | Automated | `scaling.zip` (synthetic) restores and passes the deep integrity check (`notebooks.test.ts`) |
| Unit suite | Automated | **1,055 passed, 7 skipped** (79 files); typecheck clean (app, tests, config) |
| Journeys: scaling | Emulated | `e2e/scaling.spec.ts`, **13 passed** at 320, 390 and 1400 px (11 skipped: desk-only or phone-only by design). The dill oil from 350 g dill to 700 g oil, kept through another page and an app restart, back to as written; ×2, Multiply 1,5, a refused 0, Cancel, ×1; to make 1.2 l and a refused other measure; the sugar range from the middle; the approximate cream; refused lines and a refused measure; the egg-yolk weight; a recipe with no yield; the velouté from 750 ml of stock, its stock's bones at 750 g; a new revision shown as written then worked out again (×1.4); the earlier revision as written; dish portions and back; another window following; axe light and dark, scaled and in the dialog; 200 % text; 48 px controls and no overflow on phones |
| Changed journeys | Emulated | `library.spec.ts`, `design.spec.ts`: 28 passed (scaling now by buttons and kept, so each sweep resets with ×1). The 500 ms budget for ×2 during a record's entrance holds |
| Recorded build | Automated | `Gus-Test_0.1.5_x64-setup-712a5e0.exe`, SHA-256 `413fe48d6975d0a77d930dfee0056e2c127b2a5d1d91029024259f5ce713c1e6` (`F:\gus-06b\evidence\f2-s\build-recorded-2.log`) |
| Full suite on the recorded build | Emulated | Run `f2s-full-712a5e0`: **196 passed**, 172 skipped by design, 6 refused (install and isolation: retained data present), **1 unexecuted: worker terminated** (0xC0000409, desk-1400, `continuity.spec.ts` › "returns to the same place: history back"), no assertion failures. That journey run once more on its own (`f2s-full-712a5e0-unexecuted`, recorded separately, the original run left as it is): 1 passed. This is an unresolved test-worker termination with no demonstrated corresponding application failure, as in F2-FINAL. The earlier recorded build, 601d204, found one real defect: at 320 and 390 px with 200 % text the scale shortcuts ran past the record (composition sweep). Fixed in `712a5e0`, which is why the build was recorded again |
| Search latency at 5,000 after restore | Emulated | p50 57 ms, **p95 124 ms**, max 144 ms over 79 keystrokes (F2-FINAL: p95 140; W6 accepted: 124). Meets F2-12 (under 150 ms). Search is unchanged by F2-S; the spread across single measurements (119 to 140 ms) means this is not an improvement to read anything into |
| Screenshots | Emulated | `F:\gus-06b\evidence\f2-s\shots-712a5e0\` (from the recorded build; earlier fast-build ones in `shots\`): desk dill oil scaled, the crème anglaise dialog, a revised recipe, dish portions; phone 320 and 390 scaled, the dialog, portions |

Rust: no change in F2-S; the core's 40 tests stand from F2-FINAL.

## 5. Traceability corrected

- `GUS_ROADMAP.md` §11, §23: was "Implemented" on the strength of `walk.ts` and ×½–×4. Now separates the **domain** (S1: the walker; yield and anchor factors present but unused by any screen) from the **user workflow** (F2-S), names the evidence, and gives prep-sheet requirements and batch counts to **F4**. It notes the earlier iPhone confirmation covered ×½–×4 only.
- `FPU_RECONCILIATION.md` §3.2: "Met, built" → corrected, with the same split.
- `F2_PLAN.md` §2 survey: "scaling" annotated as only ×½–×4 at the time; §0.1 gains F2-S; the final verification row is accepted (D173).
- `GUS_DECISIONS.md`: Mep DECISION 43 now maps to **D174** (it was unmapped).

No wider traceability audit was undertaken.

## 6. Crash-dump exercise concluded

Directly verified, 15 Dec 02:05, with your approval at the administrator prompt:
- `disable-localdumps.ps1` removed the three keys the exercise added (`node.exe`, `gus.exe`, `failfast-probe.exe`) and nothing else.
- The LocalDumps section is identical to the original export; `Disabled` is 1, as before; HKCU was never changed.
- The only other differences in the WER key are `TermReason` entries Windows writes for ordinary process exits.
- Kept: the exports, both scripts, the transcript (`disable-localdumps-run.log`), the probe and its dump; summary in `F:\gus-06b\evidence\wer-config\RESTORED.md`.

## 7. Retained notebooks

`reports/RETAINED-NOTEBOOKS-PROPOSAL.md`, for your approval; nothing moved. Two corrections to what F2-FINAL said:
- the four dated folders **don't** block anything; only the test installation's own folder (`io.github.stockol.notebook.test`, the F1 manual-acceptance notebook) does;
- the install journey also **uninstalls Gus Test**, so running it is an installation change.

All five notebooks pass `integrity_check`; manifests with every file's SHA-256 are in `F:\gus-06b\evidence\retained-notebooks\`.

## 8. Limitations and what's left

- **Not built, by the directive**: scaling from prep-sheet requirements, batch counts against equipment capacity (`batchLimit` is still never set or shown), stock, production, combined menu requirements, deep-tree anchors, interval propagation through a whole recipe. F4 or later.
- **A dish's preparation lines** show their total ("400ml Dill oil") but don't open the preparation scaled to it; that is the prep-sheet route (F4).
- **Yield ranges** can't be scaled to; the chef is pointed to the other two ways.
- **The kept scale is per installation**: the desk and the tablet each remember their own. That is what D174 asks (local application state); a chef switching devices starts as written.
- **The method used last** is remembered for the session only, not across restarts.
- **Emulated only**: no phone or tablet device check of the new controls yet; the Notebook release's device checks should include them.

## 9. Decisions and permissions for you

1. **Accept F2-S**; F3 needs its own authorisation.
2. **The retained notebooks**: approve the proposal as A (all five) or B (the blocking folder only), and separately whether I may **uninstall Gus Test** (step 3), an installation change.

## 10. Estimate to permanent Notebook adoption

F2-S is done, so the remainder is as in F2-FINAL §10, plus a little verification:

| Step | Units |
| --- | --- |
| F3 Capture (tablet capture, captures and Inbox) | 2–2.5 |
| F9 Checked transfer | 2.25–3 |
| F10 Verification and the professional trial (now including working quantities on the devices) | 1.5–2 |
| **Remaining** | **about 5.75–7.5** |

- **Elapsed**: about 6 to 9 weeks of sessions with reviews, before the trial's own length.
- **Louis**: about 10 to 14 hours, plus the trial.

## 11. After acceptance (D175)

Option B carried out, and the outstanding installation journeys run, on 15 December 2026.

**Preserved** (directly verified; `F:\gus-retained-20261215\VERIFIED.md`):
- `io.github.stockol.notebook.test` re-checked against this morning's manifest (280 of 280 files equal), copied to `F:\gus-retained-20261215\io.github.stockol.notebook.test` keeping file times, and the copy checked: every file's SHA-256, size and time equal; the notebook passes `integrity_check`, reads (1 preparation, 1 formulation, 1 draft) and has the same SHA-256 as the F1 copy; the installation identity kept. The destination is outside every installation location. Nothing else depended on the original.
- **Gus Test uninstalled** silently; the original re-checked afterwards (unchanged), then removed. The four dated copies re-checked (0 differences) and left in place.

**Installation and isolation journeys** (recorded build `712a5e0`, desk-1400, hidden):
| Journey | Result |
| --- | --- |
| Install and update in place | **Passed**: 0.1.4 (`dca0a55`, F1 installer A) installed, 0.1.5 (`712a5e0`) over it; the notebook, its record and the installation identity kept; uninstalled and removed afterwards. WebView2's temporary folder reported as left behind (still in use), as before |
| Installation isolation | **Passed** (the other two projects skip it by design) |

A first install run **failed by my choice of inputs**, not the app: both installers were 0.1.5, and the journey rightly requires a newer version (`e2e-install-712a5e0-same-version-inputs.log`). It cleaned up after itself.

**Installation state now**: no Gus Test installed; no `io.github.stockol.notebook.test` folder; the four dated copies in `%LOCALAPPDATA%`; the preserved copy on F:. Logs: `F:\gus-06b\evidence\f2-s\e2e-install-712a5e0.log`, `e2e-isolation-712a5e0.log`.

