# F10 plan: Notebook release verification, trial and adoption

*Planning (DEVELOPMENT.md, "Before a slice"). 15 Dec 2026, at `c76e1e1`. Authorised by D179 (planning only; no execution before review).*

**Status (15 Dec 2026)**: accepted (D180), with M-1 to M-8 decided as recommended and the qualifications recorded there. Diagnostic phase 1 and stage A are done (`reports/F10-WORKER-DIAGNOSTIC.md` §7, `reports/F10-STAGE-A.md`); stage A is accepted (D181). Phase 2 ran once, with no termination and no dump (§9 of the diagnostic report): the investigation is closed with the failure unexplained, and the uncertainty is carried into the trial and the adoption assessment (D182). Stage B is prepared (`DEVICE_CHECKS.md` §16; two sittings of about 45 minutes rather than one of 75, because the checklist came to about 90 minutes) ; sitting 1 is done (16 Dec; `reports/F10-STAGE-B.md`), with its proposed corrections for review. Sitting 2 and stages C to E wait for their own approvals.

## 0. What F10 is

F10 is the roadmap's **"Notebook release: verification, acceptance, adoption"** row (`GUS_ROADMAP.md` §5a; S10 adapted to the installed application). It is not FPU's verification, although `FPU_RECONCILIATION.md` §7 uses "F10" for that. FPU gets its own verification after F4–F8, and this plan uses F10 for the Notebook release only.

S10's text predates Tauri, and this plan reads it as follows (no new decision; each follows from a recorded one):

| S10 text | Read as | Because |
| --- | --- | --- |
| "Intended production origin" (O-1) | The production **installation**: `io.github.stockol.notebook`, with its own data folder | L-1 (D160); browser delivery deferred (D144) |
| "Trial notebook created from the verified final Mep backup" | A **new** notebook in the production installation, which the chef fills during the trial | Mep compatibility retired (D168) |
| "Promote the trial installation itself" (S11) | The trial installation becomes the permanent one. Later builds update it in place; nothing is re-imported | S11 §2; F1-11 update in place |
| "Mep kept unlocked-ready" during the rollback window | Mep stays as it is (its deployment and `main` are untouched). There is no Gus-to-Mep path | D168, `GUS_MIGRATION.md` §13 |
| Real installations "iOS, Android phone and compact tablet, desktop" | Windows and Android (D144). iOS follows FPU (D145) | D144, D145 |

## 1. Scope

**In F10**:
- the release candidate: a recorded production build and a recorded test build of the same revision;
- **automated verification** of the release candidate (§3, stage A);
- the **worker-termination diagnostic**, as an entry requirement (§5; `reports/F10-WORKER-DIAGNOSTIC.md`);
- **user-assisted verification on Windows** in one grouped session (stage B);
- the **production installation** and the **controlled professional trial** on Windows, only after explicit approval (stage C);
- the **release assessment** and the adoption decision (stage D);
- the **Android track** (stage E), as far as hardware and authorisation allow; it never holds up a Windows-first decision.

**Not in F10** (D179 §9):
- functional refinement of F1–F3 or F9;
- F4–F8;
- automatic synchronisation;
- a transitional notebook;
- remote publication;
- the repository transition.
- Corrections are made only for release-blocking defects (`GUS_ROADMAP.md` §9) or demonstrated failures of an existing requirement, each reported.

## 2. Settled at planning (D179's points)

| Point | Finding | Disposition |
| --- | --- | --- |
| Causally established deletions against genuinely divergent records, in a complete package | Record tables are never emptied: a deletion is a tombstone, which a complete package carries like any record (the only physical removal of records is the receipt's own move, `package.ts`, and test tools). So a record here that a complete package lacks was never seen by the sender: it can't be a deletion. On receipt, such a record is moved into a kept version only if a version already kept covers it (`isKept`). Otherwise it stays in the notebook. A deletion that did happen arrives as a tombstone and is applied normally, or kept as a competing version when it is concurrent. Shown by `reconcile.test.ts` → "versions still to settle … travel in a handover" (the receiver's own records are moved into kept versions, and both devices end identical). | **No defect. No correction.** |
| Zip local headers not cross-checked | Gus's reader takes each entry's method, sizes and CRC-32 from the central directory. From each local header it checks the signature, the name and where the bytes start, and it requires entries to follow each other exactly. All content is then verified: CRC-32 for every entry, SHA-256 for `data.json` and for every media file. So a damaged local header can never change what Gus restores or receives. Gus writes local headers that agree with the index. | **No meaningful integrity gap. No correction**: refusing such a file would make content that verifies unrecoverable. Written into `GUS_BACKUP_FORMAT.md` §8 (`c76e1e1`). |
| Media derivatives | Derivatives are reproducible representations of the original (GUS_ARCHITECTURE §7.1). None is made yet, and the writer doesn't carry their blobs. | **Documentation corrected** (`c76e1e1`): derivatives are not carried, and one whose blob is absent is treated as absent. The original always travels. A copy kept as the only one by the chef's deliberate choice becomes the original. No derivative generation. |
| Checkpoint 2 clarifications | <ul><li>**Inspecting and correcting waiting captures**: `ac6f5e1`; `handover.test.ts` → "a capture waiting on the device can be reread, corrected or deleted before it joins"; `e2e/transfer.spec.ts` first journey.</li><li>**Revocation**: "is per device and revocable, and refuses the whole handover without it".</li><li>**Capture-only disclosure**: "a capture-only package needs it too; it changes no restriction".</li><li>**Authority across interrupted receipt**: the six kill-point cases, "an interruption at … leaves the notebook either as it was or wholly received". They check authority state, turn, identity, switch record and recovery copies (`reports/F9-CHECKPOINT-2.md` §6).</li></ul> | **Addressed. Nothing repeated.** |
| The five F3-C transfer obligations | Exercised by F9: completeness at schema 13; alternatives kept; uncertainty resolutions kept; original media; restriction. | **Closed by F9's evidence.** Later reports stop listing them as carried. |

## 3. Work by kind, platform and stage

### 3.1 Platform matrix

| Obligation | Universal | Windows | Android | Apple |
| --- | --- | --- | --- | --- |
| Data guarantees: integrity, backup and restore, recovery copies, transfer, reconciliation, restriction | ✓ (automated, both platforms' cores) | | | |
| Search latency (150 ms p95 at 5,000, D177) | | ✓ measured on the desk | measured on the device | |
| FTS5 in the packaged core (D172) | | ✓ recorded build | ✓ device | later |
| Installation, update in place, isolation, side by side (F1-11, F1-12, G-6, G-7) | | ✓ | ✓ device | later |
| Unsigned installer (accept or sign) | | ✓ decision | production signing key (L-4) | later |
| Foreground input, Narrator, sleep and reboot (W8 A/B items; G-3, G-4) | | ✓ user-assisted | TalkBack (W6.3) on the device | later |
| Microphone and camera permission flows | | ✓ real Windows prompt | manifest declarations missing (F3 report §9) | later |
| File access for backup, restore and transfer | | ✓ works | **gap**: content URIs from the system picker aren't usable by the core (`BUILDING.md` §5) | later |
| Tap latency, cold start, renderer death, oldest WebView, four-hour session (W1.7–W1.9, W7.3–W7.6, W8.2) | | | ✓ device only (D158) | later |
| Handover between the tablet and Windows; "under a minute" (FPU §5.1) | | ✓ shown between two Windows installations | ✓ device | |
| Professional trial; release assessment; adoption | per platform adopted | ✓ | ✓ | |

**Windows verification is never mobile verification**: no Android item is passed on Windows or emulator evidence (D158, D179).

### 3.2 Stages and what each needs

**Entry (E0)**:
- this plan reviewed;
- the diagnostic proposal approved, or otherwise disposed of (§5).

**Stage A: automated verification of the release candidate.** Non-disruptive: hidden windows and test folders only. No user time.
1. **Release candidate**: one revision, built as recorded production and test installers (`npm run build:windows`, `build:windows:test`). Both records are kept. The production installer is **built, not run** (G-7 waits for stage C).
2. **Regression** on the recorded test build: unit, Rust and the full end-to-end suite, once. Any worker termination is recorded and classified, never rerun into a pass (D165 (5), D179).
3. **Search latency**: the D177 measurement on the recorded build, under the recorded conditions, twice (after the suite and alone, as at F3-C). If p95 is still over 150 ms, investigate. The threshold and the method don't change.
4. **Acceptance journeys and scenarios that apply** (`GUS_ROADMAP.md` §8; FPU §9):
   - journeys 1, 2, 8 (limited form) and 9;
   - S-1 (in part), S-8 (backup part), S-9 to S-13, and S-14 b and c.

   Each is mapped to the existing journeys and unit tests that show it, in one table. A missing journey is written only where nothing shows the scenario.
5. **Recovery drills (automated)**:
   - interrupted restore, including the missing `restore:staged` kill point (`reports/F2-FINAL.md` §3);
   - interrupted receipt and interrupted handover (existing);
   - put back;
   - an older build refusing a newer notebook without damage (application rollback, `GUS_MIGRATION.md` §13).
6. **Installation, on the test identity**:
   - install;
   - update in place from the previous recorded test build;
   - isolation;
   - uninstall keeping the notebook.

   The existing journeys are run on the release candidate's test installer.
7. **Accessibility, offline and integrity**: the existing axe, offline and integrity journeys are part of item 2, so nothing is added.
8. **Evidence**: logs and reports in `F:\gus-06b\evidence\f10\`; a stage A report.

**Stage B: one user-assisted Windows session (about 75 minutes, Louis at the desk).** It runs on the release candidate's **test** installation with synthetic data. Everything that can be checked hidden has been checked in stage A first. It groups:
- **Install from the recorded test installer**: SmartScreen once, the first window, Settings → About this build names the record.
- **Input and Narrator**: the W8 A and B items whose individual outcomes weren't established (D173). The saved notebook is compared with what was typed afterwards.
- **Capture with the real devices**:
  - the Windows microphone permission prompt (allow; deny, then allow from Settings);
  - a recording;
  - a photo by file chooser;
  - dictation by the system.
- **Sleep and reboot**: G-3 (5 minutes of sleep) and G-4 (restart with Gus closed).
- **Backup and recovery drill, by hand**:
  1. back up to a USB stick or another folder;
  2. check the saved backup;
  3. restore on the test installation;
  4. put back.
- **Transfer between two test installations**, observed in front of Louis: the hand-over, read-only and confirmation wording read as a chef would.
- **G-6**: the development build beside the test build.

Its checklist is added to `DEVICE_CHECKS.md` before the session, with the builds' hashes. The notebook is copied as evidence afterwards, as at W8.

**Stage C: the production installation and the trial (Windows), only after explicit approval following A and B (S10c).**
1. **G-7**: the recorded production installer, installed beside the test installation. Check:
   - its name, folder and identity;
   - that neither can reach the other's notebook;
   - that it holds no test hooks (the record shows it).

   If `%LOCALAPPDATA%\io.github.stockol.notebook` already exists, nothing is installed until Louis decides what happens to it (§6, M-4).
2. **The trial**: Louis uses the production installation for real work, and all new work is kept. Daily backup reminders apply during the rollback window (O-12). After any update, the receipt is checked.
3. **During the trial**:
   - an update in place to a later recorded build, if a defect is corrected;
   - one restore drill from a real backup into the **test** installation, never over the production notebook;
   - recovery-copy use by Put back only if needed.
4. Defects are classified against `GUS_ROADMAP.md` §9. A blocking one stops the trial until it is corrected.

**Stage D: release assessment (S10d).**
- Blocking defects resolved.
- The trial notebook verified: integrity (deep), backup round trip into the test installation, and counts.
- The rollback window reviewed (O-12).
- Then the **adoption decision**, by Louis (D150): Windows-first permanent adoption, or not yet.

**Stage E: Android (separate track; hardware-dependent).**
- **Implementation gaps** to close before any Android session: file access by content URI for backup, restore and transfer; the `RECORD_AUDIO` and `CAMERA` declarations. They are demonstrated gaps against existing requirements, not refinement, and each needs authorisation (§6, M-2).
- **Then, on a physical tablet** (D158):
  - W1.7–W1.9;
  - W6.3 TalkBack;
  - W7.3–W7.6;
  - W8.2 update in place;
  - FTS5 and search latency;
  - permissions;
  - transfer with Windows in both directions.
- **Production signing** with Louis's key (L-4).
- Android adoption is its own decision. Until then, captures made on shift reach the Windows notebook as files imported by hand (F3's folder import). D144 accepts iPhone photographs imported by hand.

## 4. Adoption gates

| Gate | Evidence needed | Decided by |
| --- | --- | --- |
| **E0**: start F10 | Plan reviewed; diagnostic disposed of (§5) | Review |
| **A → B** | Stage A report: regression (no unexplained application failure), search measured, journeys and scenarios mapped, recovery drills, installation journeys, release candidate records | Review |
| **B → C** (S10c) | Stage B results, step by step, with the notebook compared; no open blocking defect; M-3 and M-4 decided | Louis's explicit approval of the trial and of installing the production build |
| **C → D** | Representative trial evidence (no fixed length; M-6), defects classified, backups taken | Louis, with the assessment |
| **Windows-first adoption** | <ul><li>Every universal and Windows obligation in §3.1 met.</li><li>Stage D's verification.</li><li>Practical continuity: a working route for captures from shift to the Windows notebook, and the backup routine.</li><li>No transitional notebook.</li></ul> | Louis (D150, D160, D179) |
| **Android adoption** (later) | Stage E, all of it, on a physical device | Louis |

Not gates for the Notebook release:
- G-5 (clock change, before timing features: F4);
- W11.4 (Android background work);
- Apple feasibility (D145);
- the four-hour tablet session (W1.9). That one is required before professional **service** use on the tablet.

## 5. Worker-termination diagnostic (E0)

The bounded proposal is `reports/F10-WORKER-DIAGNOSTIC.md`. It covers:
- the evidence reviewed;
- what is and isn't established;
- the proposed changes and their scope;
- the original settings;
- the procedure, stopping condition, duration and restoration.

Nothing in it is executed without separate explicit approval. Stage A may begin before it is run, if review agrees. Any termination in stage A is then recorded under the same rules.

## 6. Material decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| **M-1** | The release route | **Windows-first** Notebook adoption (D160's option), with Android adopted separately after stage E. No Android hardware is scheduled (D158), and Android has two implementation gaps. `F1_PLAN.md` §10 says the Notebook release "includes capture on the tablet (D144)". That is the Android adoption's condition, not Windows-first's: D160 and D179 keep Windows-first open on its own guarantees. |
| **M-2** | Closing the Android gaps (content-URI file access; microphone and camera declarations) | Authorise them as the first part of stage E once a physical tablet is available. They aren't needed for Windows-first, so they don't hold it up. |
| **M-3** | The unsigned Windows installer | **Accept** for personal use (L-4, no spending). SmartScreen warns once per installer, and the build record's hashes identify it. Revisit before any distribution to others. |
| **M-4** | The production notebook | <ul><li>The trial starts a **new** notebook in the production installation, which becomes the permanent one (S11).</li><li>Before installing, check (by listing only) whether `%LOCALAPPDATA%\io.github.stockol.notebook` exists. If it does, Louis decides whether to keep it as it is, move it aside or use it. Nothing is assumed.</li></ul> |
| **M-5** | The rollback window (O-12) | Keep **4 weeks** from the start of the trial. Rollback is application rollback: the previous recorded installer, with the backup taken before the update. A Gus notebook isn't moved back to Mep. |
| **M-6** | What counts as representative trial evidence | At least **two weeks of shifts** with the notebook in daily use, including: <ul><li>new preparations and formulations;</li><li>captures from shift brought in;</li><li>search and scaling in service;</li><li>a weekly backup checked;</li><li>one restore drill into the test installation.</li></ul>No fixed end: it ends when that evidence exists (S10d). |
| **M-7** | O-1's remaining part: name clearance | Not needed for personal adoption. "Gus" stays provisional (Mep DECISION 74; D98). Clearance comes before any publication. |
| **M-8** | The diagnostic's machine changes | As in `reports/F10-WORKER-DIAGNOSTIC.md`: separately approved, or the terminations carried as a known risk with the rule unchanged. |

## 7. Estimate

Kept at **1.5 to 2 units** for the Windows route (D179). The planning findings don't justify a change. Stage E's implementation (Android file access and permissions, about 0.5 units) and its device sessions aren't included, because they depend on hardware (as `F1_PLAN.md` §10 excluded physical Android).

| Part | Units |
| --- | --- |
| Stage A: release candidate, regression, search, journeys and scenarios table, recovery drills, installation | 0.6–0.8 |
| Worker-termination diagnostic, if approved (run, analysis, report) | 0.2–0.3 |
| Stage B: checklist, session support, comparison, report | 0.2–0.3 |
| Stage C and D: production installation, trial support, defect corrections, assessment | 0.5–0.6 |
| **Total** | **1.5–2** |

**Elapsed**: about 1 to 1.5 weeks of sessions, with reviews, before the trial. Then the trial (M-6: at least two weeks). Then about 2 or 3 days for the assessment. In all, about 4 to 5 weeks from approval, most of it the trial.

**Louis's time** (not counting the trial's own working use):

| When | What | About |
| --- | --- | --- |
| Before stage A | Reviews: this plan and the diagnostic, and the decisions M-1 to M-8 | 1 h |
| Diagnostic (if approved) | Approving the elevation prompt, and being present at the start and at restoration | 15 min |
| After stage A | Reading the stage A report | 30 min |
| Stage B | The grouped Windows session | 75 min |
| Stage C start | Installing the production build (G-7) with the checks | 20 min |
| During the trial | A weekly backup check (10 min); one restore drill (15 min) | about 45 min over two weeks |
| Stage D | The assessment and the adoption decision | 1 h |
| **Total** | | **about 5 hours** (within 4 to 6), plus the trial |

Routine verification stays non-disruptive throughout. Only stage B, the diagnostic's approval and the production installation need Louis in front of the screen.
