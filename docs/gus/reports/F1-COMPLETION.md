# F1 final completion report

**12 Dec 2026.** For independent review before F2. It closes F1 after the manual acceptance session and brings together `reports/F1.md` (completion), `F1-REVIEW.md` (review responses), `F1-CORRECTIVE.md` (correction) and `F1-PASTE.md` (the paste defect). Nothing in F2 has been started. Nothing has been pushed, launched in production or migrated.

## 1. Summary

- **Implementation**: complete on Windows, with the correction (D163) and the paste correction. Android is built and tested on the emulator only (D158).
- **Manual session (F1-16, G-1, G-2)**: Louis reports every check performed as passed. Compared with the saved data (as F1_PLAN §8 requires), installation, the paste, two windows, the update in place and reopening are **corroborated**. **Backup, its check, the restore and the free-use recipe left no trace** in the test installation or on any drive, so they are **not yet corroborated** (§3.2). This needs Louis's account before F1-16 is recorded as fully met.
- **Unreproduced incident**: the multiline paste freeze of the first attempt. It didn't recur and stays a qualification (§5).
- **Design finding** (non-blocking): the responsive layout needs fluid foundations; scheduled for F2 planning (§7).
- **Deferred**: foreground checks G-3 to G-7, physical Android, production Android signing, sustained service reliability, W11.4 (D162). None is passed.

## 2. Passed acceptance criteria

From `reports/F1.md` §2, with the correction and the session.

| # | Criterion (abridged) | Status now |
| --- | --- | --- |
| F1-2 | Domain and core tests pass unchanged | Met: Vitest 957 passed, 1 skipped |
| F1-3 | Record, metadata, integrity, media and backup tests against the core | Met |
| F1-5 | Two windows on one draft | Met (automated); two windows also used in the session |
| F1-6 | Backup round trip, refusals, interrupted restore, low storage | Met (automated; simulated full disk). Zip64 now read by the core, every backup read back before it's kept (D163) |
| F1-7 | Newer refused; older backed up, then upgraded | Met |
| F1-8 | Device identity survives restart and update; not copied by restore | Met; the session's update kept the installation identity (§3.2) |
| F1-13 | Journeys with axe on the Windows app | Met: 147 passed, 107 skipped by design; one Playwright worker crash (Windows fail-fast in the test runner, not the app), passed three in three on its own |
| F1-14 | Clean-clone build by someone else | Met (documentation gaps fixed) |
| F1-15, F1-17, F1-18, F1-20, F1-21 | Guards; preconditions; structure in Rust and SQLite; interruption semantics; recoverable upgrades | Met |
| G-1 | First Tab in an activated window | Passed in the session (observation; not recorded in data) |
| G-2 | Window activation and keyboard input | Passed in the session (observation) |
| Review §2.1 (media memory), §2.5, recovery copies | Corrected | Resolved (`F1-CORRECTIVE.md`) |

## 3. Qualified acceptance criteria

| # | Criterion | Qualification |
| --- | --- | --- |
| F1-1 | Recorded production builds, Windows and Android | No production Android package (needs Louis's key, L-4). Windows installers unsigned. Build records hash the program before Tauri writes its bundle-type marker into the packaged copy (§3.2); to be fixed in F2 |
| F1-4 | No confirmed write lost when killed | Met on Windows; on the emulator only a kill after confirmation |
| F1-9 | Lifecycle; renderer recovery | Real sleep, reboot and clock change not run (G-3 to G-5) |
| F1-10, F1-19 | Durable jobs | Met on Windows; W11.4 (Android background work) not measured |
| F1-11 | Update in place | Met on Windows (now also by Louis, recorded installers) and the emulator; physical W8.2 outstanding |
| F1-12 | Separate installations side by side | Partial: production side by side not run (G-7); development beside test on Windows (G-6) not run |
| **F1-16** | **Louis's manual check on Windows** | **Met for every step the saved data can confirm; backup, check, restore and free use reported passed but not corroborated (§3.2)** |

### 3.1 The session

Two attempts on 12 Dec 2026, recorded test installers, synthetic recipe (DEVICE_CHECKS §14):

1. **0.1.2 (`31749b7`)**: installation, G-1 and build identity passed; ordinary entry satisfactory; the multiline paste saved everything but the window flickered and stopped responding. Suspended (`F1-PASTE.md`).
2. **Resumed with 0.1.4 (`dca0a55`) and 0.1.5 (`05fb624`)**, which include the correction of the paste display defect: Louis reports every remaining check as passed, including the genuine paste and continued responsiveness, two windows, cross-window refresh, activation, update in place, backup creation, check and restore, and free exploration.

### 3.2 Comparison with the saved data

The test installation was copied before anything was read (`F:\gus-06b\evidence\session-final-20261212\`, with checksums). The installation itself is kept, untouched.

| Step | Saved evidence | Result |
| --- | --- | --- |
| Install A | `uninstall.exe` created 11:17:22; new notebook and installation identity 11:17:29 | Corroborated |
| Paste, write | Draft of *Session beurre blanc* (created 11:18:04): the six lines exactly as written, in order; then `1 tsp chives, chopped`. One window's session id; no alternative versions; no adopted revision (none was asked for) | Corroborated |
| Second window adds chives | The chives line saved (last save 11:20:42) | Corroborated; the refresh itself is an observation |
| Update to B | `uninstall.exe` rewritten 11:22:06; Windows lists Gus Test 0.1.5. Installation identity unchanged (`5bc6410d…`, created 11:17:29, the same id in the device record); notebook and recipe kept. The installed `gus.exe` equals B's built program except for Tauri's three-byte bundle-type marker (`UNK` → `NSS`), which the record's hash predates | Corroborated |
| Reopen after update | Gus Test 0.1.5 running from 11:27:06 to about 11:33, opened on that notebook | Corroborated |
| **Back up, check** | No `session-backup.zip` in `Downloads\Gus-F1-session\`, and no zip of any name written after 11:15 on drives C, D, E or F | **Not corroborated** |
| **`AFTER THE BACKUP`, restore** | The line isn't in the notebook. A completed restore always leaves `gus.before-restore-<time>.sqlite` beside the notebook (nothing in F1 removes it); there is none. The notebook file was last written at 11:21:29, before the update, and not after | **Not corroborated**: the evidence says no restore completed in this installation |
| **Free use** | No other recipe, ingredient or draft change after 11:20:42. Reading and opening windows leave no trace; writing a recipe would | **Not corroborated** for writing; consistent for reading |

Possible explanations, none assumed: the backup was saved somewhere I didn't search and the restore was done elsewhere, or steps 10 to 13 were done in another way, or not completed. **Louis's account is needed.** If they weren't completed, repeating steps 10 to 13 on the kept installation takes about five minutes and is the only check this report needs from the session. Automated evidence for backup, check and restore is unaffected (F1-6, `e2e/backup.spec.ts`).

## 4. Corrections since the first report

| Item | Outcome | Report |
| --- | --- | --- |
| Media memory | Resolved: no media bytes reach the page for metadata, checks, cleanup, backup, check, restore or the Mep recovery copy; 1 GB backup peak 1,654 MB → 284 MB | `F1-CORRECTIVE.md` |
| Recovery copies and cleanup | Resolved: every database file counted; nothing removed if one can't be read | `F1-CORRECTIVE.md` |
| Zip64 | Resolved: read by the core; structural read-back of every backup; 5.0 GB archive restored | `F1-CORRECTIVE.md` |
| Opening another window | Fixed (Ctrl+N; Settings) | `F1-REVIEW.md` §4.1 |
| Paste display defect | Fixed (`d8a25a9`): the row that becomes the last pasted line now shows it, not the first line | `F1-PASTE.md` |

## 5. Unreproduced incident

**Multiline paste freeze** (first attempt, 0.1.2): the window flickered and stopped responding after six lines were pasted; everything was saved; closed by hand. No crash, hang event or dump; three saves only, no conflict. Not reproduced off-screen at any size, with two windows, or by a genuine clipboard paste in an activated window with 0.1.2 (authorised): the window stayed responsive, the screen still, typing worked. **Didn't recur** in the resumed session with the corrected build. The display defect found in the same path is corrected, but nothing shows that it caused the freeze. **Recorded as unreproduced, not diagnosed or resolved**, and retained as a qualification. Evidence: `F:\gus-06b\evidence\session-paste-20261212\`, `…\paste-foreground-20261212\`; the incident notebook kept unchanged at `%LOCALAPPDATA%\io.github.stockol.notebook.test.paste-incident-20261212`.

## 6. Deferred platform and physical-device verification (D162; none passed)

| Requirement | Point |
| --- | --- |
| G-3 real sleep, G-4 reboot | Before the applicable release |
| G-5 clock change | Before timing-feature acceptance |
| G-6 development beside test (Windows) | Before permanent adoption; automated where valid |
| G-7 production side by side | Before permanent adoption |
| Production Android signing (L-4) | Before Android release |
| Physical Android: W1.7–W1.9, W6.3, W7.3–W7.6, W8.2, renderer deaths, oldest WebView | As D158; W1.9 before professional service use |
| W11.4 Android background work | Before dependent features are accepted |
| Memory with many entries, measured on Android | Before Android adoption |
| Apple feasibility on physical hardware (D145) | When Mac access exists |

## 7. Outstanding design refinements

- **Fluid layout** (session finding, non-blocking): obvious, unsatisfying breakpoint transitions; not responsive in the LooseLeaf sense; the Library at intermediate desktop widths shows constrained controls, unevenly shared space and rigid proportions. For F2 planning, with the Library: distinguish necessary structural transitions from continuous adaptation within a layout; prefer content-driven sizing, flexible proportions and meaningful minimum and maximum widths; don't compensate with more breakpoints. Not a redesign authorised in F1. (Related observation from the paste investigation: the editor's side-by-side threshold falls 6 px inside the default window width, a sign of the same rigidity.)
- Desktop A7, A8, B5–B13 and 06B.3 §4 accessibility and input checks on the permanent build (F1_PLAN §8), F2.

## 8. Mandatory before permanent adoption or professional service use

Before **permanent adoption** (Windows):
- G-6 and G-7 (production side by side, under Louis's authorisation).
- Recovery-copy retention policy (D163).
- Build records hashing the program as installed.
- The backup and restore steps of F1-16 corroborated (§3.2).

Before **real Mep migration**: Mep import without holding the export whole; files added natively, not through the page (D163).

Before **Android adoption or release**: physical Android verification (D158), production signing, Android memory with many entries, W11.4 for dependent features.

Before **professional service use**: sustained physical service reliability (D162), W1.9 on a physical device, the service accessibility checks (F6), the repeated-cancellation regression (F6), and the paste incident still unrecurred in real use or explained.

## 9. Evidence and installations kept

- Test installation Gus Test 0.1.5 and its notebook (`%LOCALAPPDATA%\io.github.stockol.notebook.test`), untouched since the session; copy with checksums in `F:\gus-06b\evidence\session-final-20261212\`.
- Earlier test data, moved aside, not deleted: `…notebook.test.kept-20261212`, `…e2e-20261212`, `…e2e-20261212-2`, `…paste-incident-20261212`.
- Installers and records: `Downloads\Gus-F1-session\` (current pair; `superseded-paste-defect\`, `superseded-before-correction\`).
- Clean clone `F:\gus-f1-14`; preservation bundle `F:\gus-preservation-20261211`; review archives in `Downloads`.

## 10. Commits since the corrective report

`d8a25a9` paste display fix and journeys; `dca0a55`, `05fb624` versions 0.1.4 and 0.1.5; `2dcf40e` paste report and session resumption; this report and the F2 schedule entries (F1_PLAN §8). No storage schema, backup format or dependency change.
