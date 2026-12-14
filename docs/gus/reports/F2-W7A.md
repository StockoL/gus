# F2 W7a: fluid composition foundations, for review

**Status**: W7a is done, and work has stopped for review. W5, W6, W7b and W8 haven't begun. The carried obligations stay open:
- the install and isolation journeys, before F2 completes;
- the worker termination;
- the structured backup restore measurement, before adoption;
- the import confirmation lock checks.

The restrictions on real culinary data, foreground interaction, production launch, permanent adoption and remote pushes are unchanged. All evidence is synthetic.

**In one line**: Gus now composes by the work and the room it's given. Each region has a minimum, a comfortable and a maximum width. Two regions share the screen only when both are comfortable. Space beyond that goes by purpose. Resizing never interrupts reading or writing.

## What was wrong before (measured, build 81478eb)

The same sweep was run on the build before W7a (evidence `w7a/baseline/`). Widths in rem (17 px a rem); line lengths in characters.

| Window | Before | Problem |
| --- | --- | --- |
| 1,200 px (rail) | List 17.5, record 40.2. Method column 17.4 rem, about 21 characters a line. | Two regions at their bare minimums: a cramped multi-pane composition. |
| 1,300 px (sidebar) | List 16.5, record 38.0. The recipe *stacked*. | Widening the window by 100 px *removed* the recipe's columns: the 14 rem sidebar took more than the window gained. |
| 1,400 px (sidebar) | Method 19 rem, about 24 characters a line. | The desk width still read cramped. |
| 1,000–1,100 px (record alone) | Ingredients 21–24 rem, method 25–28 rem. | Fixed 6 : 7 columns gave the ingredient list nearly half the width. |
| 1,200–1,300 px (editor) | Edit pane 27–29 rem. | Ingredient lines below the width at which each is one row. |
| Any width, long record | The whole page also scrolled, beside the main area. | Pre-existing defect: absolutely positioned content (visually hidden labels) lengthened the document. |

## The composition rules, and why these proportions

These are written into `GUS_DESIGN.md` §7, which is canonical. The numbers live once, in `src/ui/compositions/bounds.ts`.

**Three widths per region** (rem):

| Region | Minimum | Comfortable | Maximum |
| --- | --- | --- | --- |
| Library list | 15 | 18 | 28 beside a record; 44 alone |
| Record being read | 15 | 51.25 | 69.25 |
| Editor, working side | 15 | 34 | 56 |
| Editor, "How it reads" | 15 | 26 | 38 beside the editor; as the record alone |
| Navigation | – | – | rail 5; sidebar as its labels need (10.3 measured, at most 14) |

**Why these numbers:**
- **The record is built from what reading a recipe needs**:
  - ingredients at least 15 rem: the quantity column, a name and a short note, wrapping;
  - a method at least 24 rem (about 30 characters a line), comfortably 30 (about 37), at most 45 (about 56; the method text itself is also held to the reading measure);
  - plus the gap and the record page's padding.

  Comfortable is therefore 15 + 1.75 + 30 + 4.5 = 51.25. The maximum is 18 + 1.75 + 45 + 4.5 = 69.25.
- **The list**:
  - at 18 rem, long realistic names wrap to two lines at most;
  - at 28 rem, a name and its supporting detail sit on one line, with room for F6's search results (a snippet beneath the name) without crowding the record;
  - alone it is the focus, so it may take up to 44 rem.
- **The editor's working side is comfortable at 34 rem** because that is where each ingredient line becomes one row (input, its reading, Details). That threshold was already in `development.css`. Past 56 rem, fields drift too far from their labels.

**Minimum is not preferred.** The list and a record share the screen only from 18 + 1.75 + 51.25 = **71 rem** of composition, not the old 55 rem of minimums. Below that, the record is shown alone: a focused composition in which ingredients sit beside a method of 37 to 47 rem.

**Proportions beyond comfortable.** Side by side, each region starts at its comfortable width, then grows by its remaining room (maximum − comfortable), so both reach their maximums together:
- **List and record, 10 : 18**: about two thirds of any extra width goes to reading. Both reach their useful widths at 99 rem of composition (a window of about 1,950 px). Past that, the extra is margin.
- **Ingredients and method, 18 : 45** (CSS grid fractions of the whole width): the ingredients stay at 15 rem, close to their quantities, until the method has about 37 rem. The method's lines lengthen first.
- **Editor, 22 : 12**: the working side takes most of the extra width; "How it reads" stays near a reading measure.

**Navigation by its purpose and its neighbours:**
- **A bottom bar below 900 px**: the main area there cannot take a second region, so a rail would only take width from the record.
- **A 5 rem rail from 900 px.**
- **A sidebar with full labels from 1,480 px**: that is exactly where the Library still has its 71 rem beside it (71 + 4.5 padding + 0.9 scroll bar + 10.3 sidebar, at 17 px a rem, is 1,474 px). Widening the window therefore never takes a composition apart. A guard test keeps that arithmetic true.

## Structural transitions, as built

At the default text size, measured on the final build (7c71238); each was bisected to the pixel and measured either side.

| Window | Change | Decided by | Either side |
| --- | --- | --- | --- |
| 744 px (record 40.75 rem) | recipe stacked → side by side | the record (container query) | 743: record 40.7 rem, stacked; 744: record 40.76, ingredients 15 beside a method of 24.2 rem |
| 900 px | bottom bar → rail | the window (shell, 56.25em) | 899: bar; 900: rail, record 42.7 rem, recipe side by side |
| 1,226 px | editor tabs → both sides | the editor's width, 61.75 rem | 1,225: editor alone at its 56 rem maximum; 1,226: working side 34.0, "How it reads" 26.0 |
| 1,383 px | Library: record alone → list and record | the Library's width, 71 rem | 1,382: record alone at its 69.25 rem maximum; 1,383: list 18.0, record 51.25 (50.4 inside its own 15 px scroll bar) |
| 1,480 px | rail → sidebar | the window (shell, 92.5em) | 1,479: rail, list 20.0, record 54.0; 1,480: sidebar 10.3 rem, list 18.2, record 50.7, still side by side |

Every other width adapts continuously. The sweep checks that **within each structure no region ever narrows as the window widens**: the only discontinuities are the transitions in the table.

Two of those transitions do give the content less room as the window widens, because navigation takes it:
- **At 900 px** the rail takes 7.1 rem from the record (49.8 → 42.7 rem). The recipe stays side by side on both sides of it, with a method of 33 → 26 rem.
- **At 1,480 px** the sidebar takes about 3.4 rem from the list and the record together. Both stay at or above comfortable.

These are deliberate (labelled navigation is worth more there than the width it costs), but they are the places to look at first if the trade seems wrong.

## Context across transitions (F2-14)

The rule is that resizing is not navigation (`Compositions.tsx`):
- **Nothing is remounted or navigated**: the route, the record, the list's selection, drafts and editor state carry on.
- **The region holding the focus stays shown when the composition folds.** Searching the list beside a record keeps the search field visible, focused and with its caret, until the chef chooses something. In the editor, the Edit tab is shown.
- **The reading position is kept through any change of width**, with or without a change of composition. What the chef was looking at when they last scrolled (the widest element starting near the top of the view, or the field being typed in) returns to the same place in whatever area now scrolls it. Positions are noted only from the chef's own scrolling, so where a page cannot scroll far enough, the intended place is kept for a later resize. The browser's own scroll anchoring is switched off inside compositions, where it fought this.
- **A region hidden by a fold** gets its place back if it is beside the other again first.

**Journeys** (`e2e/resize-continuity.spec.ts`; all pass):
1. **Reading**:
   - 1,500 → 1,300 → 1,000 → 760 → 1,500 px, crossing the fold, the rail and the bottom bar;
   - the route never changes;
   - the step being read stays within 40 px of its place in the view at every width;
   - the list returns to its scroll position, with the record still marked.
2. **Searching the list beside a record**:
   - typing, then folding to 1,000 px;
   - the field stays visible, focused, with its text, and the caret at the same offset;
   - typing continues;
   - choosing another record shows it.
3. **Editing**:
   - a method step with a selection, folded to tabs: still focused, no blur event, the selection intact, the Edit tab shown;
   - an IME composition (かつお) is started at 1,000 px, carried through 1,500 px and back, then committed (鰹): it arrives once, with exactly one `compositionend`;
   - the draft saves;
   - the preview shows it once side by side again.
4. **Navigation**: a focused place stays focused through bar, rail, sidebar and back, with its accessible name and current state.

## Verification

- **The continuous sweep** (`e2e/composition-sweep.spec.ts`):
  - Library list, reading and editor;
  - every 20 px from 600 to 1,600 px, plus 320, 390, 480 and 540;
  - every structural transition bisected to the pixel, measured 1 px either side;
  - 200 % text at 320, 390, 600, 800, 1,000, 1,200, 1,400 and 1,600, with its own transitions;
  - 348 measurements in all, with 247 screenshots.

  At each width it checks:
  - no horizontal overflow, and no overlap between regions, recipe columns, or navigation and content;
  - every control at least 48 px and on screen;
  - names wrap rather than clip;
  - method lines between 28 and 70 characters;
  - every region within its stated bounds;
  - the sidebar only where the Library stays side by side;
  - the continuity rule above.

  **Result: no problems** (`w7a/sweep-7c71238/sweep.json`).
- **Representative screenshots**, synthetic notebook, light: `docs/gus/w7a-review/` (index below). All 247 sweep screenshots are in the evidence folder.
- **The guard** (`tests/guards/composition.test.ts`):
  - lists the six remaining width media queries, all the shell's, each with a reason;
  - fails on a new one, on code reading the window's size, and on a container-query threshold that no longer matches `bounds.ts`;
  - checks the sidebar arithmetic;
  - each check is first shown failing on a planted violation.
- **Regression on the final build (7c71238)**:
  - Vitest: 1,093 passed, 2 skipped. Rust (gus-store, test hooks): 40 passed, 2 ignored. Typecheck clean.
  - End to end, the full suite: 153 passed, 112 skipped, 6 refused, 2 failed. The skips are the measurement-only journeys and one-width journeys on other projects (the two new W7a journeys are desk-only, hence 7 more than W4's 105). The six refusals are the install and isolation journeys, refusing by design while the kept test installation exists.
  - **Failure 1, the memory journey on phone-390**: the Playwright worker process crashed (0xC0000409) before the journey began; it would have been skipped at that width. The same crash appears in the W4 regression log (8ea7209), on another journey, so it predates W7a. On a rerun it struck a different journey once, which then passed twice.
  - **Failure 2, the notebook lock journey on desk-1400**: after the first window releases the Web Lock, the second window asked once, immediately, whether it was free. Release is asynchronous, so that single check could arrive first. On 20 + 8 repeats the build before W7a never lost that race; the W7a build lost it 7 times in 40, its second window being idle sooner. A diagnostic showed the lock always excluded the other window while held and was free by the next check (5–11 ms) every time on both builds. The journey now waits up to 2 s for the lock to become free (commit 1569d02, test only): 20 of 20 passed on the W7a build. The app's locking is unchanged.

**Not proof of good design.** The absence of overflow was the least of what was checked. The sweep fails on cramped regions, overlong lines and any width at which widening makes something narrower. The screenshots show the result.

## Changes to recorded behaviour, for review

1. **Compact landscape (D124)**:
   - **What changed**: 1,133 × 744 now folds the list while a record is open. D124's option 2 folds "under about 1,100 px"; the measured composition at 1,133 px was a 17 rem list beside a record with 21-character method lines.
   - **The new rule**: it folds below 71 rem of composition (about 1,383 px with the rail).
   - **What stays the same**: 960 × 600 behaves as before. The recipe still sits side by side in the record at both sizes.
2. **The icon rail extends from 1,200 px to 1,480 px**, so the desk at 1,400 px has the rail. The full sidebar appears where the Library can stay side by side beside it.
3. **The recipe's two-column threshold rose from 34 to 40.75 rem of record.** 960 × 600 keeps both columns and 600 × 960 stacks, as before. The iPad mini portrait (744 px) keeps both columns, but only just: 744 px is exactly where they begin.
4. **The sidebar narrowed from 14 rem to its labels' width (10.3 rem).**

Nothing in typography, colour, surfaces, the wordmark, controls or branding changed.

## Screenshots (`docs/gus/w7a-review/`)

All from the synthetic composition fixture, light, captured by the sweep. `before-` is build 81478eb, `after-` is 7c71238. Names are `<screen>-<text size>-<window width>`.

| What to look at | Files |
| --- | --- |
| The cramped multi-pane composition, before and after | `before-reading-100-1200`, `after-reading-100-1200`; `before-reading-100-1400` |
| Before: widening removed the recipe's columns | `before-reading-100-1300` |
| Narrow reading, stacked | `after-reading-100-0600` |
| Recipe stacks → side by side (743 / 744) | `after-reading-100-0743`, `after-reading-100-0744` |
| Bottom bar → rail (899 / 900) | `after-reading-100-0899`, `after-reading-100-0900` |
| A focused record with room | `after-reading-100-1000` |
| Library folds → list and record (1,382 / 1,383) | `after-reading-100-1382`, `after-reading-100-1383` |
| Rail → sidebar (1,479 / 1,480) | `after-reading-100-1479`, `after-reading-100-1480` |
| The widest | `after-reading-100-1600`, `after-list-100-1600` |
| The list alone, as a working surface | `after-list-100-1000` |
| Editor: tabs → both sides (1,225 / 1,226), and at its widest | `before-editor-100-1200`, `after-editor-100-1225`, `after-editor-100-1226`, `after-editor-100-1600` |
| 200 % text | `after-reading-200-0390`, `after-list-200-0390`, `after-reading-200-1200` |
| The heading scrolled away after unfolding, against the same width before W7a | `after-reading-100-1382`, `after-reading-100-1383`, `after-reading-100-1600`, `before-reading-100-1600` |
| Bar labels cut short at 200 %, before and after | `before-reading-200-0390`, `after-reading-200-0390` |

## Limits of this evidence

- **Emulation, not device evidence.** Everything is Windows WebView2 at emulated sizes. On Windows, a region that scrolls on its own gives its 15 px scroll bar from what's inside it; phones and tablets draw scroll bars over the content.
- **The IME journey** drives a composition through the DevTools protocol, not a real input method.
- **200 % text is emulated** by doubling the root size, as in earlier phases. The compositions answer to it, since they work in rem. The shell's window queries, in em, follow real system text scaling but not that emulation, so at emulated 200 % a 1,480 px window shows the sidebar beside a folded Library. Nothing overflows or overlaps.
- **Keeping the reading position applies inside compositions** (Library, editor, comparison). Single-column screens such as Settings rely on the browser's own scroll anchoring.
- **Observed in the screenshots, not yet corrected** (corrected 14 December 2026: an earlier version of this report said both predate W7a; the first does not):
  - **The heading scrolled away, with a band of background under the regions, after widening into side by side (W7a).** The mechanism is older: side by side, each region sticks near the top with a height of the window less 4 × `--space-l`, so whenever the main area is scrolled down a little the page heading leaves the view and the background shows below the regions. What W7a adds is how the page gets into that state: the record alone at 1,382 px is scrolled by the reader (`after-reading-100-1382`), and when it unfolds at 1,383 px the main area keeps as much of that scroll as it still has, about 60 px (`after-reading-100-1383`, and it persists to `after-reading-100-1600`, `after-list-100-1600`). The sweep before W7a, at the same widths, shows the heading in place and no band (`before-reading-100-1600`). Scrolling up brings the heading back; nothing is lost. A likely correction, not made: on unfolding, return the main area to its top, since each region then keeps its own place.
  - **At 200 % text on a phone, the bottom bar's labels are cut short ("Libra…") (predates W7a**, `before-reading-200-0390`). The truncation is CSS (`text-overflow: ellipsis`), so the text and the accessible names are whole.

## Upstream candidates for LooseLeaf (F2-Q9)

These are for Louis to decide; nothing was changed in LooseLeaf.
- **A "bounded split" composition**: two regions, each with a comfortable and a maximum width. They sit side by side only when both are comfortable, and grow by their remaining room. LooseLeaf's `sidebar` has a target width and a 50 % minimum, but no maximum and no "both comfortable" rule.
- **Range-syntax media queries** in LooseLeaf's own blocks, where it uses adjacent `max-width`/`min-width` pairs.

## Files

- **Compositions**: `src/ui/compositions/bounds.ts` (new), `Compositions.tsx` (bounds, `useRoomFor`, context keeping); `src/ui/hooks/useWide.ts` removed.
- **Styles**: `regions.css`, `library.css` (recipe columns, narrow record), `shell.css` (navigation, main area), `development.css` and `page.css` (container queries), `exceptions.css` (range syntax).
- **Screens**: `LibraryScreen.tsx`, `FormulationEditor.tsx`, `CompareScreen.tsx`.
- **Guard**: `scripts/widthQueries.ts`, `tests/guards/composition.test.ts`.
- **Journeys**: `e2e/composition-sweep.spec.ts`, `e2e/resize-continuity.spec.ts`; `e2e/design.spec.ts` updated to the new rules.
- **Fixture**: `tests/mep-fixtures/make-composition-fixture.ts`, which makes `mep-v14-composition-synthetic.zip`: the showcase plus 27 preparations with long names and substantial methods.
- **Docs**: `GUS_DESIGN.md` §7, `CHANGELOG.md`.

## Evidence (`F:\gus-06b\evidence\f2-checkpoint\`)

- `w7a\baseline\`: the sweep on the build before W7a, with screenshots.
- `w7a\run1` … `run7`: the sweeps during the work, kept as found.
- `w7a\sweep-7c71238\`: the final sweep and its screenshots.
- `w7a\regression\`: Vitest, Rust and end-to-end logs, and the journey summary.
- `build-<sha>.log` for each build.
