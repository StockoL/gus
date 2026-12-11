# 06B desktop session: results

11 Dec 2026, Windows 11. **Accepted with its qualifications and closed (D159), 11 Dec 2026.** Tauri was then selected (D157). Its outstanding items are carried into `../F1_PLAN.md` §8; the Flutter questions are closed unresolved. *As written for review:* no technology was selected or rejected. No experiment was run and no candidate was changed to produce this report: it reads what Louis reported, what the two apps saved during his session, and Flutter's public source.

Louis agreed to shorten the session. **Every check he left out is untested, not an inferred pass.**

## 1. What was reported

These are Louis's own observations, made by hand.

| | Tauri | Flutter |
| --- | --- | --- |
| A1–A6 typing | **Y** (A1 after adding UK Extended, see §2) | untested |
| A7–A8 | untested | untested |
| C1–C4 book | **Y** | **Y** |
| C5–C6, C7 overall | untested | untested |
| B1–B9 Narrator: service and recipe | untested | untested |
| B10 headings | **Y** | **N**: Narrator announced only the Flutter window and didn't recognise the page's structure |
| B11 word and line | **Y** | **Y**, after moving into the text with the keyboard |
| B12–B13 library | untested | untested |
| B14 book read by Narrator | **Y** | **Y**, after moving into the text with the keyboard |
| B15 overall | not given | not given |
| **Tally (28 checks)** | **13 passed, 15 untested** | **6 passed, 1 failed, 21 untested** |

Supplementary, Flutter: moving by Tab worked.

## 2. Independent verification

### What was saved

Each start of an app copies the invented data into a fresh folder, so what Louis typed can be checked. The folders are `tauri-20261211002718` and `flutter-20261211004456`. I read copies of them; the originals are untouched. Evidence: `F:\gus-06b\results\b11-desk\persisted.txt`. The final record shows only the last state, so I also recovered earlier saves from SQLite's write-ahead log. Some versions are missing from the log (34, 36–38 and 40–42), so that history is incomplete.

| Check | Reported | What the Tauri data shows |
| --- | --- | --- |
| A1 accents | Y, after UK Extended | **Partly supports it.** The test row was saved as ``cr`eme``: this was the first attempt, before UK Extended, when the grave-accent key typed an ordinary character. Attempts with AltGr followed (`cr¦`, ``cr`eme é``). Later a new row briefly held `èw`: the dead key made è *once*, without doubling, and the row was then removed. The word `crème` itself was never saved |
| A2 emoji | Y | **Supports it.** `lemon 🍋💕` and then `lemon 🍋`: Backspace removed one whole emoji, with no broken half left |
| A3 dictation | Y | **Supports it.** It was saved in steps (`200`, `200 grammes`, … `200 grammes of butter and some salt`). Both parts appear once, in one row |
| A4 Japanese | Y | **Not supported, and not contradicted.** No Japanese text appears in any version recovered. If it was typed and later removed, that happened in the versions missing from the log. *Louis to confirm* |
| A5 copy out | Y | Nothing is saved for this check (only the clipboard is used) |
| A6 copy in | Y | **Supports it.** Three rows appeared together (`150g caster sugar`, `2 large eggs`, `50ml double cream`) and are gone from the final record. Whether one Ctrl+Z removed all three can't be seen |
| C1–C4 | Y | The book was left at page 20. Selections and copying aren't saved |

Not counted as evidence:
- Rows that were saved for a short time and are untested checks: `Freshly ground black pepper` (like A7) and a second `250g cold butter`.
- The Tauri service window has six events from the session: a serving cancelled twice, a ticket reopened, and a new ticket opened, moved to advance and sent. B1–B4 weren't reported, so none of this counts.
- **One defect seen in passing.** The second cancel of a serving that was already cancelled was recorded as a new event, not refused. It's minor. It's noted for whichever candidate goes forward, not counted against Tauri.

Flutter: the recipe has only the three seed rows (no typing, consistent with A untested). The book was left at page 81, consistent with scrolling in C4.

### Which builds were tested

The launchers start fixed files, and none of them changed between 8 Dec and the session.

| | File | Built | Revision |
| --- | --- | --- | --- |
| Tauri | `cache/target/release/gus-tauri.exe`, sha256 `95c40827…` | 8 Dec 12:59 | **No record made when it was built.** The working tree had uncommitted changes at the time: the compatibility build of pdf.js, committed at 13:08 |
| Flutter | `apps/flutter/build/windows/x64/runner/Release/`, `app.so` sha256 `1411306e…` | 8 Dec 12:46 | **No record made when it was built** |

D146's clean reconstruction from `8e161a3` (Part B) compared these same files with its recorded rebuilds:
- **Tauri:** the page files the app uses are identical. The differences are folder paths in compiled Rust and five page files from earlier builds that are never opened.
- **Flutter:** 13 files are identical. The rest differ only in folder paths, build identifiers and compiler-generated names.

So **both tested builds match `8e161a3` by reconstruction, not by a record made when they were built**. That's strong evidence but not proof: compiled code wasn't compared instruction by instruction. The physical tablet tests have no such gap, because the harness refuses any package without a build record. Desktop results from now on should use recorded builds too (§5).

## 3. The PDF findings, automatic and manual

| | Automatic test (8 Dec) | Louis (11 Dec) |
| --- | --- | --- |
| Flutter: double-click selects a word | Nothing selected | Selected (C2 Y) |
| Flutter: selection across two pages | Last and first words joined with no space | A gap where the pages meet (C3 Y) |
| Flutter: extend a selection with Shift and the arrows | Doesn't | Not in the session; **stands** |

The two sets of findings measured different things, so both can be true. Neither is dismissed.

- **How the automatic test acted.** It didn't use Windows input. It put made-up pointer events straight into Flutter's own input stream, as a mouse with an invented device number and time stamps from the wall clock. Louis's clicks went through Windows and Flutter's ordinary mouse handling. The real double-click working, and the simulated one not, points to the simulation, most likely its timing or device information. *That's the likely explanation, not a shown one.* The manual result is the stronger evidence for what a user gets. The automatic test of double-clicking is invalid until it uses real Windows input.
- **How the automatic test read the selection.** It asked pdfrx for the selected text directly. Louis used Ctrl+C and pasted into Notepad, which goes through pdfrx's copy action and the Windows clipboard. These may join pages differently. If they do, both findings stand: what's copied is right, but anything in the app that reads the selection directly (Find, or a future "quote this passage") would join the words. *Not yet shown which.*
- **Unchanged:** Flutter doesn't extend a selection by keyboard, and both viewers mix up two-column pages.

**Corrected comparison:** for a user with a mouse, Flutter's selecting and copying now look comparable to Tauri's. Tauri is still ahead on extending a selection by keyboard and on what it offers screen readers.

## 4. Flutter's heading failure (B10)

### The cause: Flutter's Windows layer, not Gus's code

1. **Gus's code asks for headings.** The Flutter recipe, library and book screens mark *Recipe*, *Ingredients*, *Method*, *Library* and *Book* with `Semantics(header: true, headingLevel: n)`, Flutter's documented way to do it.
2. **Windows receives them as something else.** The automatic UI Automation reading (8 Dec, `b3-w6-flutter.json`, `uia-flutter.txt`) shows each of them as a *Group* with no heading level. The same screens in Tauri are headings with levels.
3. **Flutter's source explains why.** Flutter's current public source on the `master` branch, read on 11 Dec:
   - In `engine/src/flutter/shell/platform/common/accessibility_bridge.cc`, a node marked as a header gets the Chromium role `kHeader`, not `kHeading`. `kHeader` means a page *banner*.
   - The heading level is passed in from the framework (`heading_level` in `embedder.h`), but nothing in the bridge uses it.
   - In Flutter's copy of Chromium's Windows code (`third_party/accessibility/ax/platform/ax_platform_node_win.cc`), `kHeader` becomes UIA control type Group, ARIA role "banner" and a custom landmark. `UIA_HeadingLevelPropertyId` is marked "Not currently implemented".
   
   Narrator's heading keys look for headings, so they find none.

I didn't check this against the exact Flutter version tested (3.50.2): `master` is later. Nothing found suggests an earlier version did better. Other parts of Flutter's Windows layer weren't read.

**Conclusion:** a limitation of Flutter on Windows. Gus's code can't correct it. The only remedies are:
- a fix in Flutter itself (upstream, at an unknown date);
- Gus carrying its own patched Flutter engine, which is a lasting maintenance cost;
- or accepting it.

It says nothing about Flutter on Android or iOS, which have their own bridges. TalkBack and VoiceOver headings are untested.

### What it means

- **What still works:** Tab reaches every control, and B11 and B14 passed once the keyboard had moved into the text. A Narrator user *can* reach the content.
- **What's lost:**
  - on a long page (a recipe with many components, the library, a book passage), jumping by heading is the usual way to find a section without listening through everything before it;
  - "the page's structure" isn't announced, so the user has no outline.
  
  This weighs on WCAG 1.3.1 (structure given to assistive technology), which the specification ties to tasks A2 and A3.
- **Landmarks are untested:** Flutter's "headings" may be reachable as landmarks instead. This wasn't tested, so it must not be assumed.
- **How much it counts:**
  - Gus's first user is sighted, and W6.2 (the A1–A4 tasks with Narrator) is still untested for *both* candidates. On this evidence alone the failure doesn't fail a criterion of kind M;
  - it's a lasting, platform-level gap on Windows that Gus can't close itself. That matters more for a later move to open source or a shared kitchen than for Louis on shift.

## 5. Evidence for selection, now

| Question | State |
| --- | --- |
| Typing on Windows (W3.7) | **Tauri:** A1–A6 passed by report. A2, A3 and A6 are supported by the saved data, A1 partly. A4 is still to be confirmed. **Flutter: untested** (only automatic evidence) |
| Book on Windows | Both passed C1–C4. Flutter's earlier automatic faults in double-clicking and selecting across pages are reconciled in §3 |
| Keyboard alone (W6.1) | **Untested for both** (B1–B9 left out) |
| Narrator (W6.2) | **Untested for both** on tasks A1–A4. On structure: Tauri passed B10, B11 and B14; Flutter failed B10 for a framework reason and passed B11 and B14 |
| Android in long use, page death | **Outstanding**: the Pixel Tablet (06B5) |
| Buildable by someone else (D146) | Shown on this machine (clean reconstruction). Independent reconstruction deferred |

### Outstanding before selection

1. **The physical Android assessment (06B.5)**: the tablet owner's permission, the exact model and ADB serial, the agreed times, and authorisation to prepare. Before it begins, the safeguards in `06B5_PROPOSAL.md` §8.
2. **W6.1 and W6.2**: B1–B9 by keyboard and with Narrator, in both apps. These are criteria of kind M, and neither candidate has evidence for them.
3. **W3.7 for Flutter**: A1–A8 by hand. So far only automatic evidence exists.
4. **Louis to confirm A4 in Tauri**: whether Japanese composition was done and removed.
5. **Desktop builds with records.** Any further desktop session uses builds made by `build.mjs` from a committed revision, with their record. This removes the gap in §2.
6. **Two questions in the PDF findings** (§3): a real-input check of Flutter's double-click, and whether pdfrx's selected text joins pages differently from what it copies.

Items 2 to 6 need approval before anything is run or changed. **Nothing has been started.** Items 2 and 3 can be done by Louis by hand on the existing builds, if a second shortened session is acceptable. Its results would carry the same caveat as §2.

## 6. Comparison after this session

| | Tauri | Flutter |
| --- | --- | --- |
| Headings for Narrator on Windows | **Yes** | **No: Flutter's Windows layer, can't be fixed in Gus** |
| Reading text with Narrator | Yes | Yes, once the keyboard is in the text |
| Selecting and copying in the book, by mouse | Yes | Yes (manual) |
| Extending a selection by keyboard | Yes | No (automatic) |
| Typing with accents, emoji, dictation | Yes (manual, mostly supported by the data) | Untested by hand |
| Page death on Android | Recovers; frequency unknown | Doesn't arise |

**Nothing in this session rules out either candidate.** It strengthens Tauri on desktop accessibility and confirms one lasting Flutter weakness on Windows. The deciding Android evidence is still outstanding.
