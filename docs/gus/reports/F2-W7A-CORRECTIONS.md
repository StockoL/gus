# F2 W7a corrections A and B, for review

*14 December 2026; branch `gus`, not pushed. Final build 916837d (later commits change only tests and docs).* Both corrections are done, and work has stopped for review. Bounds and transition thresholds are unchanged: the sweep finds the same five transitions at the same widths, and no region width differs at any of the 348 measurements. W5, W6, W7b, W8 and repository housekeeping haven't begun. The Playwright worker investigation and the install and isolation obligations stay open; no environmental investigation was started.

## A. Vertical composition and scroll ownership

**The fault.** When the Library unfolded into list and record (for example at 1,383 px), the page around the regions kept the scroll it had while the record was alone, clamped to its new range of about 60 px. That clipped the heading and left a band of background under the regions (`before-reading-100-1383`, `before-reading-100-1600`, `before-list-100-1600`). The editor has the same mechanism and showed the same state (`before-editor-100-1226`, `-1600`). The comparison screen's steps use `useRoomFor` but have no regions of their own, so they aren't affected.

**The change** is in the one shared place, `Regions` in `src/ui/compositions/Compositions.tsx`, so it applies to every multi-region composition (collection and detail, record and context, the parallel editor). When the regions unfold, in this order:
1. **The page around them goes back to its top.** Side by side, each region scrolls on its own, so the page's scroll is no longer anyone's reading position; it was only the single region's.
2. **Each region's reading position is restored inside the region,** as before.
3. **A field being typed in is kept in view by scrolling only its own region,** within the part of it on screen. This replaces `scrollIntoView`, which also scrolled the page and undid step 1. Where that moves the region, the new place becomes the region's kept position, so the settling that follows (see below) can't push the field back out of view.

The focus is never moved, and no reading position is reset: only the page's own scroll, which side by side holds none.

**Found while adding coverage, and fixed in the same mechanism.** The new journey, folding and unfolding at the Library's own threshold (1,382 ↔ 1,383 px), found that the reading position itself was being lost there. The cause was three faults, each traced in the running app:
- **A two-column recipe was anchored on an ingredient.** The search for what is being read walked the document in order and stopped at the first element below the view. In a recipe read in two columns, the document runs down the ingredients before the method, so an ingredient row lower in the left column ended the search before any method step was looked at. It now looks past it.
- **The browser's clamping was taken for the chef's scrolling.** For a frame or two after a change of composition, a region's content is still settling: its scroll height went 20,669 → 2,443 → 2,290 px. The browser clamping its scroll in that time fired scroll events that were recorded as the chef's, replacing what they were reading. Now:
  - for 400 ms after a change of composition, the kept positions are put back each time the regions' content changes size;
  - in that time, a scroll counts as the chef's only after their own input (wheel, touch, pointer or key).
- **The chef's own scroll just after a resize was ignored.** The composition told its own scrolls from the chef's by a 150 ms window after each one, so a real scroll inside that window was dropped. It now recognises its own scrolls by where it left each scroller.

**Why the top is the right structural position.** It is where the page is when a side-by-side composition is opened by navigation, and what the W7a sweep before these changes showed at every wide width. The editor's sticky draft bar then sits over the foot of the regions exactly as it did before W7a (`pre-w7a-editor-100-1400`).

## B. Navigation at enlarged text sizes

**The fault.** At 200 % text on a phone the bar's labels were cut with an ellipsis (`before-reading-200-0390`). Below 22em of window (320 px at the default size, or 200 % system text on most phones), a media query hid the words visually and left icons alone (`before-reading-100-0320`, `before-reading-200-0320`).

**The composition.**
- **Where five whole labels fit in one row,** the bar is as before: five equal places, Capture's raised circle at the centre. At the default text size that is now true from 320 px up, so 320 px gains its words.
- **Where they don't,** the places wrap into an even grid in the same order, left to right and then down: Today, Library, Capture, then Journal, Kitchen.
  - Each place is a stacked icon and word, as in the rail.
  - Capture becomes a filled place in the action colour, as in the rail and sidebar, without the circle. The circle alone would add about 60 px to a row at 200 %.
  - Every place is at least 48 px. Nothing is shortened or hidden, and nothing is reduced in size.
- **The deciding width** is a container query on the bar itself, measured in the labels' own size: `@container nav (width < 22em)`, in em of `--step--2`. That is five places of 4.4em, the widest label (Capture) being 3.8em. It follows the text size the chef chose and the bar's real width, never the device or the window, and it replaces a window media query.
- **The header** lets Settings go below the wordmark when the two don't fit in one row, rather than run off the screen. At 200 % text that happens at 320 px.

**Result, measured in the sweep:**

| Text | Window | Bar |
| --- | --- | --- |
| Default | 320–899 px | One row (circle), all labels whole |
| 200 % | 320 px | Three rows: 2, 2 and 1 places |
| 200 % | 390 px | Two rows: 3 and 2 places |
| 200 % | 600 px and wider | One row (circle) |

**The cost** is content height at the largest text on the narrowest screens. In the harness at 390 px and 200 %, the bar is 174 px against 129 px before, when four labels were cut. At 320 px and 200 % it is three rows, and the header takes a second line for Settings. Fewer rows would mean words beside icons (wider places, so more rows), a menu that hides destinations, or icons alone. Each of those is ruled out or worse.

## Screenshots (`docs/gus/w7a-corrections-review/`)

All from the synthetic composition fixture, light, taken by the sweep. `before-` is 7c71238 (W7a as reviewed), `after-` is 916837d, `pre-w7a-` is 81478eb. Names are `<screen>-<text %>-<window px>`.

| What | Files |
| --- | --- |
| A: the Library unfolding, heading back in view, no band | `before-` and `after-reading-100-1383`; `before-` and `after-reading-100-1600`; `before-` and `after-list-100-1600`; `before-` and `after-reading-100-1382` (one pixel narrower, record alone, unchanged) |
| A: the editor | `before-` and `after-editor-100-1226`; `before-` and `after-editor-100-1600`; `pre-w7a-editor-100-1400` (the draft bar's place before W7a) |
| B: 200 % text | `before-` and `after-reading-200-0320`, `-reading-200-0390`, `-list-200-0390`, `-editor-200-0390`; `after-reading-200-0600` (one row again) |
| B: default text at 320 px | `before-` and `after-reading-100-0320` (icons alone before, whole labels now) |

## Regression assertions and results

**New and changed assertions**
- **Resize journey: unfolding at the Library's threshold** (`e2e/resize-continuity.spec.ts`). The chef reads down the record at 1,382 px, then the window goes to 1,383 and back, twice. Each time:
  - the page around the regions is at 0;
  - its heading is in view;
  - the unused band under the regions is at most 2 px;
  - the step being read is within 40 px of its place, and the list keeps its place within 40 px;
  - folding again, the same step is in the same place;
  - the focus stays where it was.
- **Resize journey: editing.** On unfolding with a field focused, the page is at 0, the field is in view inside the visible part of its region, and there are still no blur events.
- **Sweep, at every width and both text sizes:**
  - side by side (list and record, or the editor's two sides), the page is never scrolled;
  - every navigation label is whole and on screen (not clipped, not hidden, not cut short);
  - the bar's places read in their order.
- **Guard** (`tests/guards/composition.test.ts`):
  - a navigation label is never given `text-overflow`, `clip-path` or `display: none` (shown failing on planted rules first);
  - whether the places fit is decided by the bar's container query;
  - the removed 22em window query is gone from the width-query list.

**Results, on the final build (916837d)**
- **Focused journeys** (resize continuity, shell with navigation, axe and 200 % reflow, design): 65 passed, 0 failed. The continuity journeys were repeated three times: 15 of 15.
- **Composition sweep:**
  - 348 measurements, no problems;
  - the five transitions identical to 7c71238;
  - no region width changed;
  - the page scrolled around side-by-side regions at 0 widths.
- **Vitest:** 1,094 passed, 2 skipped (the one new test is the guard). **Rust:** 40 passed, 2 ignored. **Typecheck:** clean.
- **The normal end-to-end suite, run once:** 153 passed, 115 skipped, 6 refused (install and isolation, by design), 2 failed.
  - **The composition sweep failed on a fault in its own new order check.** It sorted the bar's places by their top edge, and Capture's raised circle starts 10 px higher than the others. Rows are now read by their bottom edge (0d49b42, test only), and the sweep, rerun alone on the same build, passed with no problems. The first run's measurements, showing no other problem, are kept as `sweep-916837d-order-check-fault`.
  - **The design journey with native scroll bars failed when the Playwright worker crashed (0xC0000409),** the existing open environmental fault. It wasn't rerun, and no investigation was started. The same journey passed in the focused run on this build.
- **The intermediate builds' focused runs are kept**, failures included (40a7e53/7d4c82c, 70866bb, 340c520, 22802f9), with the traces that found the faults above.
- **The original W7a results and the lock correction evidence** are unchanged in `w7a\regression\`.

## Remaining limitations

- **Near the end of a record,** a region can't always scroll as far as the page could while the record was alone: beside the list, the record has less below it. The region then goes as far as it can, and the intended place is kept for a later change. The journey reads at a step the region can reach.
- **For 400 ms after a change of composition,** a scroll that follows no input of the chef's isn't taken as reading. A script or assistive technology that scrolls without input in that moment isn't noted. Input from the chef (wheel, touch, pointer, key) always is.
- **At 320 px and 200 % text,** the main area shows a horizontal scroll bar inside it on a record (`before-` and `after-reading-200-0320`). It was there before these corrections, isn't navigation, and wasn't changed; the page itself doesn't overflow. The sweep's overflow check covers the page, not areas inside it.
- **Content height at 200 % on the narrowest phones** is reduced by the wrapped bar (see B).
- **200 % text is emulated** by doubling the root size, as in earlier phases; the bar's container query answers to it. Real system text scaling changes the em of window media queries too, which the bar no longer uses. Everything is Windows WebView2 at emulated sizes: not device evidence.
- **The heading's place when the chef scrolls the page themselves** side by side is unchanged. The page can still be scrolled down a little: the regions then stick at the top and the background shows below them, as before W7a. Only the composition's own move into side by side is corrected.

## Files

- **A:** `src/ui/compositions/Compositions.tsx`.
- **B:** `src/styles/blocks/shell.css`, `src/styles/blocks/exceptions.css`, `scripts/widthQueries.ts` (22em entry removed).
- **Tests:** `e2e/resize-continuity.spec.ts`, `e2e/composition-sweep.spec.ts`, `tests/guards/composition.test.ts`.
- **Docs:** `GUS_DESIGN.md` §7 (shell; resizing is not navigation), `CHANGELOG.md`, this report.
- **Commits:**
  - 40a7e53 (A: order of page, anchors, focus);
  - 7d4c82c (B);
  - 70866bb (own scrolls by position; focus kept while settling);
  - 340c520 (settling on content size);
  - 22802f9 (anchor search past the ingredient column);
  - 916837d (input during settling);
  - 0d49b42 (sweep order check);
  - the docs commit.

## Evidence (`F:\gus-06b\evidence\f2-checkpoint\w7a-corrections\`)

- `sweep-916837d\`: the final sweep, `sweep.json` and 247 screenshots.
- `sweep-916837d-order-check-fault\`: the first sweep on 916837d.
- `regression\`:
  - Vitest, Rust, typecheck;
  - the full end-to-end log and its summary;
  - the sweep rerun;
  - the focused runs on each build;
  - the continuity journeys repeated.
- `design-shots-916837d\`: the design journeys' screenshots from the full run.
- `..\build-<sha>.log` for each build.
