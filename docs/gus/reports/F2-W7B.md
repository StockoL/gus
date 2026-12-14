# F2 W7b: composition refinement and verification, for review

**Status**: W7b is **complete and submitted for review** (14 Dec 2026). W8 hasn't begun and isn't authorised. Nothing has been pushed (main is local only). The retained manual-session notebooks, the test installation folder and production data were not touched. All evidence is synthetic.

**In one line**: the Library now gives its space to the current activity. Searching with nothing chosen uses the room the list and a record would share. Side by side, only the regions scroll. On a phone the collection starts higher. A record reads cleanly, with each section's changes one "Edit" away. The W5 wording findings are resolved without changing what the words mean.

Commits, oldest first:

| Commit | What it holds |
| --- | --- |
| `5fcfede` | The kitchen fixture |
| `69353ff` | Compositions: a region alone; side-by-side screens as frames |
| `333c596` | The Library's collection, record sections and wording |
| `95d7694` | The W7b journey and the internal-overflow check |
| `5b3ba74` | Design document |
| `00c1a68` | Frame regions as containing blocks; the typed-in field kept in view while settling |
| `f9a4600` | The paste button wraps at large text. The commit message also mentions New's label, but that change is in `333c596` |
| `72a618e` | Journeys follow the shared menu rows and the phone's hidden title |
| `b4ffb66` | The frame sized from the room there is, marked by the composition (the latency regression, §3); results as a grid |
| `3b00857` | The cause stated correctly in the design document and code |
| (the report's commit) | This report and its screenshots, the changelog and the plan's status |

Final recorded build: `Gus-Test_0.1.5_x64-setup-3b00857.exe`, SHA-256 `4171290f3400ee6f2acd84236a89d18fb2f6b13b2e3773a2962ec8c2297a95b9`.

## 1. What changed, against the directive

| Directive | Finding | Change |
| --- | --- | --- |
| §5 Search | At the desk, results were confined to the 18 rem list column beside an empty record pane | With nothing chosen, the results take the composition alone, up to 71 rem (the list and a record together), set in columns of at least 22 rem. Choosing a result brings the record beside the results where both fit (71 rem), with the chosen result kept in view; narrower, the record shows alone and "Back to library" returns to the results as they were. One search implementation; only the composition changes (§2.1) |
| §6 Collection priority | Drafts and the list's controls pushed the collection down, worse with many drafts | Order: search with "New …" beside it; the list switch; "Drafts in progress (n)" as one row; the list; "Show archived (n)" at its end. The list switch's counts sit beside the names, so it takes two rows from 390 px (three at 320 px, where the 48 px targets can't fit five in two rows). Drafts open by themselves only while there are three or fewer; the chef's choice is remembered (§2.3) |
| §7 Consultation and authoring | Change and "Add a line" dominated a dish read | Each changeable section has a quiet "Edit" right after its heading, which shows that section's change controls and "Add …" until "Done". It applies to a dish's lines, a menu's dishes, an ingredient's products and a preparation's formulations. An empty section offers "Add …" at once. Nothing global, no other screen (§2.4) |
| §8 Compact | Dashes on lines of their own; space before the first content; tall dish lines; header density; overflow at 320 px and 200 % | The phone record header drops the repeated "Library" title (kept as the page's heading for screen readers), so the kitchen and "Back to library" lead. Lines without an amount drop the dash where the record is narrow, and a dish whose lines have no amounts drops the column entirely. Formulations, a record's actions and the editor's paste button wrap at the largest text instead of overflowing. W7b clips and truncates nothing, and no target is smaller (§2.5; one earlier clipping remains, §5) |
| §9 Scrolling | Outer, list and record scrollbars at once | Side by side, a screen whose own composition it is becomes a frame the height of the main area: only the regions scroll, and the page around them never does (§2.2). W7a's anchors, focus and caret are kept, and the journeys check them |
| §10 Language | See §2.6 | "Draft in progress"; "not adopted yet"; an archived formulation in force says "(archived)"; archive consequences as a list; a refused deletion leads with "Archive instead…"; "Add to the dish…"; menu dish rows styled as every list's |
| §11 Verification | | §3 |

## 2. Composition decisions

### 2.1 A region may take the composition alone (search)

`Regions` takes `alone`: a region shown on its own whatever the width, up to its `alone` bound. The Library passes `alone="collection"` while searching with nothing chosen, with the search bound (`bounds.ts → SEARCHING`: the collection's, but alone up to `LIBRARY_PAIR`, 71 rem). Going alone or back is treated as a change of composition, like a resize: what's in view, the focus and the caret are noted before and kept after. Search state lives in the Library screen, so query, results, selection and scroll survive every change. Results with the room to themselves sit in a grid of columns at least 22 rem wide, reading across each row (the order the keyboard and screen readers meet them), so a wide window shows more results rather than longer lines.

When a result is chosen side by side, the chosen result is scrolled into view inside its own region (only that region scrolls).

### 2.2 Side by side, the screen is a frame

Before, side-by-side regions were sticky inside a scrolling main area, so the page scrolled around them: three scrollbars. Now, when a screen's own composition is side by side, the composition marks the main area (`data-frame`) and it stops scrolling. The screen becomes a flex column the main area's height, and the regions fill what's left, each scrolling on its own. What comes after the regions (the editor's draft bar) stays below them. A screen with more than one composition (the layouts check) and dialogs in the main area (Capture) are excluded. The regions stay positioned, so content positioned inside them can't lengthen the frame. The screen and the regions are sized from the room there is (a flex basis of 0), never first from their content (§3, latency). Measured: the page around side-by-side regions has **0 px** to scroll at every desk width, text size and theme, with at most two scrollers (list and record).

### 2.3 The collection leads

"New …" moved beside the search field: on a 320 px phone the first record starts at **482 px** from the top, against 533 px before, with sixteen drafts; at 390 px, 376 px. Visibly the button reads "New" in a narrow list (under 26 rem) and "New preparation…" where there's room. Its accessible name is always the full one, which contains the visible "New" (label in name). The search placeholder became "Search" so it stays whole beside the button; the field's label is still "Search the Library".

The list switch stays a segmented control (one tap to change list), not a select.

### 2.4 Reading first, editing close by

A local distinction per section, not a mode: `SectionHead` (an h3 and a ghost "Edit"/"Done" button whose hidden text names the section, for example "Edit what goes on the dish") and `useSectionEditing` (reset when another record opens). Tap counts on the common paths:
- reading a dish, a menu or a preparation: unchanged;
- changing a dish line or a menu's dish: one more tap (Edit), then each further change as before;
- adding to an empty dish or menu: unchanged;
- adding to one with lines: one more tap;
- managing formulations (new, details, archive, delete): one more tap. Choosing which formulation to read, and "Use this one in …", stay in reading, with no extra tap.

### 2.5 Compact composition

At 320 px the record's header now starts with the kitchen chooser, then "Back to library", then the record. The "—" for a missing amount is `aria-hidden` (screen readers never heard it), and the column it sat in goes when no line has an amount. The internal-overflow check (§3) found three overflows at 200 % text, now wrapping: formulation cards, the formulation actions and the editor's "Add these ingredients". The editor's paste button predates W7b.

### 2.6 Language and consistency (W5 findings)

| Finding | Before | Now | Meaning kept |
| --- | --- | --- | --- |
| Drafts | "Drafts not adopted"; "Draft not adopted." | "Drafts in progress"; "**Draft in progress.** Changes saved … aren't part of the recipe until you adopt them." | A draft is still not adopted; adoption stays the act that makes it the recipe |
| Editor status | "Draft saved · not adopted" | "Draft saved · not adopted yet" | Same state; "yet" says it's the normal next step |
| Archived in force | "In force in X: Blender" | "In force in X: Blender (archived)", and "· archived" on the badge | Archived but kept in force by decision, distinguishable from both ordinary use and retirement |
| Archive consequences | One sentence | A list: it stays and reads in full, marked archived; what uses it keeps it; not offered for anything new; Restore brings it back | Unchanged semantics |
| Deletion refused | A disabled Delete as the main control | "**Butter is still in use**", the relationships listed, "Archive instead…" as the main action, Close | Deletion still only with no relationship |
| "Add a line" | "Add a line…" | "Add to the dish…" | The same dish-line rules |
| Menu links | Plain links in a list | Record rows, as in every list, with "archived" as the row's detail | |

Light and dark were checked in the journey's screenshots at 390 and 1,400 px; no inconsistency was found beyond §5.

## 3. Verification

**Builds.** The recorded build `3b00857` was made from a clean tree; the journeys ran against it.

**Unit tests and checks.** Typecheck clean; the composition and width guards pass (the new container queries, 19 rem and 26 rem, match no bound); **1,026 unit tests pass** (6 skipped).

**The W7b journey** (`e2e/w7b-compositions.spec.ts`, kitchen fixture). It browses, searches (before and after choosing a result) and reads a dish and a preparation:
- at 320, 390, 768, 1,024, 1,280, 1,400 and 1,600 px;
- also at 200 % text (320, 390, 1,400 px) and in dark (390, 1,400 px).

At each step it records:
- overflow outside and inside the page;
- where the first item of the collection starts;
- whether the page scrolls around side-by-side regions;
- how many areas scroll.

Screenshots are taken once the interface has settled. All three variants pass, with **no problems in any of the 60 measurements**: no overflow outside or inside the page. Side by side (12 cases), the page has 0 px to scroll around the regions, with at most two scrollers. The first item of the collection starts at:

| Width | 320 | 390 | 768 | 1,024 | 1,280 | 1,400 | 1,600 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| First item (px from the top) | 482 (533 before) | 376 | 352 | 259 | 260 | 360 | 310 |

At 1,400 and 1,600 px the list sits beside the record, below the search, the list switch and the drafts row. (`e2e-runs/w7b-full-3b00857/w7b-measures-*.json`)

**The composition sweep** (F2-13) now also checks overflow inside the page at every width; the resize journeys (F2-14) cover focused, sequential and parallel transitions. Both pass in the final run.

**The full suite** on `3b00857`: **163 passed, 1 worker termination, no assertion failures**, 6 refused by design (the install and isolation journeys refuse while the retained test installation folder exists), 145 skipped (projects a journey doesn't apply to). The termination (0xC0000409) was in `resize-continuity.spec.ts` "unfolding: the page around the regions returns to its top…", which passed in the targeted runs on the same code before (`w7b-fix2`, `w7b-fix3`); it wasn't rerun (§7). Not every run passed: the full runs on `5b3ba74` and `72a618e` failed, for the reasons in "What verification found" below. Their evidence is kept (`e2e-runs/w7b-full-5b3ba74`, `w7b-full-72a618e`).

**Latency** (W6's measurement, a regression check after the results' new layout; no optimisation): in the final run, **p50 58 ms, p95 125 ms, max 149 ms** at 5,000 preparations (79 keystrokes; W6 accepted p95 124 ms; the criterion is 150 ms). `e2e-runs/w7b-full-3b00857/w6-latency.json`.

**What verification found during W7b**, all fixed before the final build:
- **A latency regression.** The full run on `72a618e` measured W6's latency at **p95 155 ms**, past F2-12's 150 ms. The first keystroke of a search was about 40 ms slower. It's W7b's own regression, so fixing it isn't the further optimisation the directive rules out. One change at a time, on the same machine, against the pre-W7b build re-measured as a control (`4909379`: p95 121 ms):
  - results as a grid instead of CSS columns: p95 151 ms (not the cause; kept for reading order);
  - the search composition switched off: 143 ms (not the cause);
  - the frame's rules removed: 130 ms (the cause);
  - the frame found by a mark instead of `:has()`: 144 ms;
  - and its items given a zero flex basis: **118 ms**.

  With a basis of auto, the 5,000-row list was laid out at its full height on every change, then shrunk into the frame. The temporary experiments were never committed. Runs are in `e2e-runs/w7b-latency-*`.
- **Capture over the Library.** The first version of the frame styled every child of the main area, including the closed Capture dialog, which then showed over the Library side by side. The W7b journey's click was intercepted. This was never committed.
- **The editor's field.** The full run on `5b3ba74` found the field being typed in out of view after the editor unfolded. The frame's regions were no longer positioned (sticky had made them containing blocks), and the field's kept place was noted before its region could scroll. Fixed in `00c1a68`; the journey passes.
- **Three overflows at 200 % text** (§2.5), one of them predating W7b.
- **A deliberately hidden heading.** The sweep counted the phone's visually hidden "Library" heading as a clipped name; the check now skips text clipped on purpose.

**The settle step.** The W7b journey's first version waited for animations to finish. In the hidden test window, transitions can stall (240 ms transitions still running after 2 s), and the test timed out. Settling now finishes finite animations outright and bounds each frame wait. The W5 screenshot helper does the same.

## 4. Screenshots

Kept in `docs/gus/w7b-review/` (JPEG). "Before" is the pre-W7b build (W5/W6 evidence or the W7b journey run against the earlier build); "after" is the final recorded build.

| What | Before | After |
| --- | --- | --- |
| Search at the desk, nothing chosen (§5) | `before-search-1400.jpg` (W6) | `after-search-1400.jpg`; at 1,024 px `after-search-1024.jpg` |
| Search with a result chosen (§5) | | `after-search-chosen-1400.jpg`, dark `after-search-chosen-1400-dark.jpg`; phone `after-search-chosen-320.jpg` (before `before-search-chosen-320.jpg`) |
| The collection on a phone (§6, §8) | `before-browse-320.jpg` | `after-browse-320.jpg`; 768 px `after-browse-768.jpg`; 200 % `after-browse-320-200.jpg` |
| Reading a dish (§7, §8) | `before-dish-320.jpg`, `before-dish-1400.jpg` (W5) | `after-dish-320.jpg`, `after-dish-1400.jpg` |
| A preparation | | dark `after-preparation-390-dark.jpg`; 200 % at 320 px `after-preparation-320-200.jpg` |
| Deletion refused (§10) | `before-delete-refused-1400.jpg` (W5) | `after-delete-refused-1400.jpg` |
| A menu's dishes, editing (§10) | `before-menu-390.jpg` (W5) | `after-menu-390.jpg` |

## 5. Limitations

- **Browsing at the desk** still shows "Choose something from the list" beside the list when nothing is chosen. The directive asked this of search; giving browsing the same treatment is a decision (§6).
- **Phone list switch.** At 320 px the five lists take three rows, because two rows can't hold five 48 px segments with their names and counts. The collection starts 51 px higher than before, not more.
- **The phone search measurement.** At 320 px the search screenshots before and after are identical, but the journey's measurement of the first result's position differs by 53 px. I haven't explained the difference; the screenshots are the evidence.
- **Two kinds of "Edit" on a preparation.** The recipe's existing "Edit" links beside Ingredients and Method open the editor (navigation, styled as links); the new section "Edit" shows controls in place (a quiet button). The behaviours differ, so the styles do.
- **The kitchen chooser at the largest text.** At 320 px and 200 % the chooser shows "Example": a native select can't wrap its value. This predates W7b; fixing it needs a custom control, beyond this refinement.
- **Responsive emulation only.** Widths are the desk app's window resized, not devices; no foreground manual verification was done (it needs separate agreement). Narrator and keyboard review of the new controls belong to W8.

## 6. Decisions for Louis

1. **Browsing at the desk with nothing chosen**: give the list the room as searching does (columns, up to 71 rem), or keep the empty record pane as the place a record will open? Choosing a record would then change the composition each time, as it does when searching.
2. **The extra tap for changes** (§2.4): keep section editing as it is, or show a dish's Change buttons in reading at the desk, where there's room?
3. **The list switch on a phone**: keep the segmented control (one tap, three rows at 320 px) or use a select (one row, two taps)?

## 7. Diagnostics and boundaries

- **Worker terminations and the resume failure.**
  - **Worker terminations:** unresolved. Across W7b's full runs: none on `5b3ba74`; three on `72a618e` (navigation focus, reduced motion, writing); one on `3b00857` (resize continuity). All exited 0xC0000409, in journeys that pass on their own. As in W6, no crash dump was written for any of them (the dump folder still holds only the earlier probe's dump). None was rerun into a pass or investigated.
  - **Resume failure:** the intermittent "resumes where you left off" (`shell.spec.ts`) recurred in the run on `5b3ba74`, this time on phone-320 (it was phone-390 before). The journey reopened `/` and stayed there instead of returning to `/kitchen`. Nothing in W7b touches resume. Its cause is still not established. It wasn't rerun into a pass or investigated further. It passed on all three projects in the final run, which doesn't make it fixed.
- **Crash-dump configuration.** The authorised LocalDumps configuration is retained for the continuing exercise, with dumps in `F:\gus-06b\evidence\crash-dumps`, outside Git; `F:\gus-06b\evidence\wer-config\disable-localdumps.ps1` restores it when the exercise concludes. No machine-wide WER change was made. No extended diagnostic investigation was started.
- **Tests stayed hidden.** All automated runs used hidden, off-screen windows, one at a time; nothing interrupted the desktop.
- **Nothing beyond W7b.** No W8 work, no new culinary features, no push, release or adoption.

## 8. Completion after review (14 Dec 2026)

The review accepted the build, the performance and the 60 measurements, and asked for three completion items. They're in `eacf682`, `4eba235` and `6c81dd5`, verified on the recorded build `1aa90ac` (which also holds W8).

**Browsing with nothing chosen** (decision 1 in §6, as directed). The list now takes the composition alone when nothing is chosen, browsing as well as searching: up to 71 rem, in columns of at least 22 rem, read across each row and then down. Choosing a record brings it beside the list where both fit, with the chosen row in view; narrower, the record shows alone and "Back to library" returns to the list as it was. It's the same component and the same composition rules at every size (`bounds.ts → LIBRARY_COLLECTION`, `LibraryScreen.tsx`, `library.css`); GUS_DESIGN §7 says so. Choosing from the list alone is now a change of composition, with the usual 400 ms settling; two resize journeys that scrolled programmatically inside that moment now wait it out, as the unfolding journey already did.

Focused journeys (`e2e/w7b-compositions.spec.ts`, "browsing with the room, and editing that lasts"):
- at 1,400 px the list is alone, in more than one column, with no overflow;
- choosing the list's last row brings the record beside the list, with that row in view;
- back keeps the list where it was, and so does "Back to library" at 1,000 px;
- a dish's section Edit allows consecutive changes without Edit again;
- the editing state and the focused control survive 1,400 → 1,000 → 1,400 → 1,000 px, through which the composition folds and unfolds.

**Section editing and the list switch** were already as the review asked (section-local Edit at all sizes, consecutive changes, five direct buttons with three rows at 320 px); the journey above confirms the first two.

**The W6 refinements** are confirmed: types and tags are searched (unit tests from `c044525`); a new journey tags a preparation in the interface and finds it with "Tag:" and the matched word as the reason; fuller name matches precede the kitchen (W6 journey); latency p95 127 ms on `1aa90ac`.

**Archived but still in use.** The summary read "In force in Example Kitchen (archived)" and the badge "In force in Example Kitchen · archived". Both now say "archived, still in use", so they can't be read as retired. This is wording only: nothing in the domain changed. One limitation remains: a search result for an archived formulation says "archived" without its continuing use, because the search index doesn't know what's in force. The page it opens says so. Adding it to the index would be a change to search, so it wasn't made.

**Verification on `1aa90ac`.** Full suite: **183 passed, 165 skipped (including the install and isolation journeys, refused by design while the retained installation exists), 0 failed, no worker terminations in that run**. Latency: p50 61 ms, **p95 127 ms**, max 152 ms (`e2e-runs/w8-latency/w6-latency.json`).

**Intermittent failures, unchanged.** A worker termination (0xC0000409) recurred in a targeted run before the final one: `e2e-runs/w8-affected`, paste-responsiveness on phone-390. It passed on rerun, and the log is kept with the run. No crash dump was written. W7b's final suite in §3 had one termination too, so it wasn't an entirely clean run. Neither the terminations nor the resume failure is fixed or explained; a clean final run doesn't change that.

