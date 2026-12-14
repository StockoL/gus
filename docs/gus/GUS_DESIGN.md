# Gus design system

**Status**: *Canonical* (D125, 2 Dec 2026). Contemporary Editorial, as refined in S1.1 (A′) and approved on the iPhone, is the visual and compositional foundation of Gus. Compact tablets are a first-class target (D124). The exploration that led here is in `reports/S1.1-design-exploration.md` and `reports/S1.1-composition-review.md`. Screenshots: `s1.1-review/` (exploration) and `s1-final/` (as consolidated).

**Ambition**: quiet craftsmanship. The authority of a well-typeset culinary reference with the precision of a professional instrument. Personality comes from the quality of type, material and interaction, not from conspicuous style.

## 1. Three tiers

| Tier | What | Where |
| --- | --- | --- |
| Foundations | Compiled tokens (colour, type scale, space, radii, fonts); Gus extension tokens (type roles, structure colours, elevation, motion, quantity column) | `design/gus-tokens.json` → `src/styles/gus-tokens.css` (`npm run tokens`); `src/styles/global/foundation.css`; `src/styles/fonts.css` |
| Components | Buttons, segmented control, fields, grouped list, notices, dialogs; shell and navigation | `src/styles/blocks/controls.css`, `shell.css`, `regions.css`, `page.css` |
| Culinary patterns | Library, recipe identity, formulation chooser, operational status, quantities and units, recipe lines, nested preparations, method | `src/styles/blocks/library.css`; markup in `src/features/library/` |

Motion is its own layer (`blocks/motion.css`, `src/ui/motion/entrances.ts`). Blocks use semantic tokens only, never literal colours, except the documented foundation values.

## 2. LooseLeaf relationship and intentional departures

Gus builds on LooseLeaf 2.5.1: its layers, compositions, primitives and token compiler. Departures are recorded here, not silently replaced:

1. **Semantic colours are literal approved values** for both schemes, not ramp references. The neutral hue is warmed to 85, chroma 0.01, for anything still drawn from the ramp. `npm run tokens:check` keeps all 22 contrast pairs.
2. **Extension tokens LooseLeaf has none for** (`foundation.css`):
   - **Type roles**: `--font-reading`, `--font-ui` and `--reading-size`.
   - **Structure**: `--color-rule`, `--color-selected`, `--color-marker` and `--radius-group`.
   - **Elevation**: `--edge`, `--edge-highlight`, `--elevation-recessed`, `--elevation-raised` and `--elevation-floating`. LooseLeaf's `--shadow-*` tokens are unused; Gus needs recessed and edge-highlighted surfaces.
   - **Motion**: `--motion-quick`, `--motion-base`, `--motion-ease` and `--press`.
   - **Quantities**: `--quantity-column`.

   Colours use `light-dark()`.
3. **Touch target**: Gus sets `--target-min: var(--tap)` (48 px) on `:root`. LooseLeaf's own 2.75rem value on `:root` outranked the earlier `html` override, so buttons measured 46.75 px until 2 Dec 2026.
4. **Exceptions in LooseLeaf's utilities layer**: `blocks/exceptions.css` holds only icon sizes, because LooseLeaf sizes `.icon` in `utilities`, which outranks blocks.
5. **Fonts**: no web-font import (unchanged). The heading font is Newsreader, not LooseLeaf's default.
6. **Upstream candidates** (added to GUS_ARCHITECTURE §10): a recessed and edge elevation scale, and a segmented-control component.

## 3. Typography

| Role | Face | Use |
| --- | --- | --- |
| Reading | **Newsreader** (variable, optical sizes, 200–800, roman only) | Titles, record names, recipe lines, method, list names, the wordmark |
| Interface | **DM Sans** (variable) | Controls, labels, metadata, quantities, navigation, notices |

- **Page titles**: step 3, weight 450, tracking −0.015 em.
- **Record names**: step 4 (capped at 10 vw), weight 500, balanced wrapping.
- **Reading text**: step 0 × 1.08. In two-column recipes, step 0.
- **Section labels**: on pages, Newsreader step 1 at 500. Inside a record, DM Sans small capitals (step −1, 600, +0.06 em).
- **Names never hyphenate automatically** (`hyphens: manual` on headings, record and formulation names, ingredient names and the wordmark). Prose may.
- **No faked styles**: `font-synthesis: none`, and no italic is shipped for Newsreader.
- **Self-hosted and precached**:
  - Newsreader: Latin and Latin-extended files;
  - its metric-matched fallback is Georgia at `size-adjust` 92.65 %, ascent 79.33 %, descent 28.6 %, measured with fontTools;
  - licences are in `public/fonts/OFL-*.txt`.
- **Text size**: follows the device (DECISION 26). Everything is in rem.

## 4. Colour

| Role | Light | Dark |
| --- | --- | --- |
| `surface` | `#f6f3ec` | `#171614` |
| `surface-raised` | `#fffdf8` | `#201e1b` |
| `surface-sunken` | `#eee9df` | `#12110f` |
| `text` | `#211f1b` | `#ece7dd` |
| `text-muted` | `#665f54` | `#a7a094` |
| `border` / `border-strong` | `#e5dfd3` / `#a39c8f` | `#2f2c27` / `#6d675d` |
| `rule` (hairlines in groups) | `#ebe5da` | `#2a2723` |
| `selected` | `#f3eee4` | `#262420` |
| `action`, `link`, `marker` | `#2e5a43` | `#9cc8ad` |
| `action-hover` | `#234634` | `#b8dcc6` |
| `action-text` | `#ffffff` | `#12110f` |

Status colours are unchanged (ramp-derived). The action colour marks the one decisive action on a screen, the chosen state's marker, links in prose and the current place. Light mode is the reference for bright kitchens. Computed WCAG contrast ratios:

| Pair | Ratio |
| --- | --- |
| Text on the surface | 14.85:1 |
| Muted text on the surface | 5.69:1 |
| Action on the surface | 7.12:1 |
| White on the action colour | 7.9:1 |
| Dark mode, text | 14.67:1 |
| Dark mode, muted text | 6.97:1 |

## 5. Surfaces, elevation and shape

- **Three levels**:
  - **recessed**: tracks, fields, the nested well; a sunken tone and an inner shadow;
  - **page**: the surface;
  - **raised or floating**: controls and the chosen segment are raised; grouped lists, the record page beside a list and dialogs float.
- **Depth means structure or interactivity, never decoration.** No glass and no card per item.
- **Radii**: controls 8 px, surfaces 10 px, groups 10 px, pills fully round.
- **Grouped collections**: one floating surface with hairline dividers. The current row is tinted, with a 3 px marker bar.

## 6. Interaction and motion

- **States**:
  - **press**: 1 px in, with the shadow turning inward; segments scale to 0.97;
  - **hover**: a tone shift;
  - **focus**: always visible from the keyboard (3 px offset, rounded);
  - **selected**: a neutral tint plus a marker;
  - **primary**: the action colour (`data-variant="primary"`).
- **Motion is subordinate to interaction**:
  - transitions are 140 ms (state) and 240 ms (disclosure, entrance), easing `cubic-bezier(0.25, 0.1, 0.25, 1)`;
  - an **arriving record** fades in from 35 % with a 14 px slide (phone) or 6 px rise (beside the list), by Web Animations started before the first frame;
  - **never view transitions**, and nothing waits on or blocks an animation (the S1.1 fault: ~4 s stalls and lost taps);
  - changes inside a record (scale, formulation, revision) have no screen animation; their controls acknowledge them;
  - disclosures open smoothly where the browser supports animating `::details-content`;
  - a confirmation settles in place;
  - all motion is off with reduced motion.
- **Focus management**:
  - after navigation, focus moves to the new page heading, so screen readers announce it;
  - the ring is shown for keyboard users and hidden after a tap (`src/ui/inputModality.ts`).
- **Budgets** (regression-tested): a tap opens a record and changes the scale within 500 ms in the browser tests, including a tap made while a record is still arriving.

## 7. Composition and responsive behaviour

**Working contexts** (D124): phone, compact tablet and desktop, with the full feature set in each. Gus adapts its **composition to the work and the space available** (W7a), not its appearance to the size of the device. Nothing is decided by device identity.

**Principles** (W7a):
- **A few deliberate structural transitions**, each stated in content terms: what has to fit for the composition to change. Everything else adapts continuously: intrinsic widths, `minmax`, flex-basis and grow, `clamp`, and container queries where a component decides.
- **Three widths per region**, in rem, so larger text asks for more room (`src/ui/compositions/bounds.ts`, the single source):
  - *minimum*: the narrowest it still works at, reflowing inside, nothing cut off;
  - *comfortable*: what it needs before it shares the space with another region;
  - *maximum*: past this, more width makes it worse (lines too long to read, fields far from their labels).
- **A minimum is never a preferred width.** Two regions sit side by side only when both have their comfortable width. Otherwise one shows at a time: an excellent focused composition rather than a cramped one.
- **Space by purpose.** Side by side, each region starts at its comfortable width, and the space beyond is shared in proportion to the room each still has to grow (maximum − comfortable), so both reach their maximum together. Past that, the space is left as margin; nothing is stretched to fill.
- **Screens answer to the room they're given**, never the window: the main area, each region and each record are containers. Only the shell decides by the window, because it owns the whole window.
- **No breakpoint added to compensate.** A guard (`scripts/widthQueries.ts`, `tests/guards/composition.test.ts`) lists every width media query with its reason and fails on a new one, on code that reads the window's size, and when a container query's threshold no longer matches `bounds.ts`.

**Region bounds** (rem; 17 px a rem at the default text size):

| Region | Minimum | Comfortable | Maximum | Why |
| --- | --- | --- | --- | --- |
| Collection (the Library list) | 15 | 18 | 28 beside a record; alone, 71 (the room the list and a record would share) | Long culinary names wrap to two lines at most at 18; at 28 a name and its supporting detail sit on one line, with room for F6's search results; alone, with nothing chosen, it's the focus, so it takes the room in columns. |
| Record being read | 15 (a 320 px phone) | 51.25 | 69.25 | Comfortable: ingredients 15 + gap 1.75 + method 30 (about 37 characters a line) + the record's padding 4.5. Maximum: ingredients 18 + method 45 (about 56 characters a line, the method text itself is held to the reading measure) + padding. |
| Editor, working side | 15 | 34 | 56 | At 34 each ingredient line is one row (input, reading, Details); past 56 fields drift too far from their labels. |
| Editor, "How it reads" | 15 | 26 | 38 beside the editor; as the record alone | A recipe read stacked at a comfortable measure beside the work; on its own, as wide as the record it will become. |
| Navigation | – | – | 5 (rail), as its labels need up to 14 (sidebar; 10.3 measured) | Only the room its purpose justifies. |

**Proportions.** Beside a record, the list and record grow 10 : 18 (their room to grow), so about two thirds of any extra width goes to reading, and the list reaches its useful width (28 rem) as the record reaches its own (69.25 rem): at 99 rem of composition, about a 1,950 px window. In a record, ingredients and method share the width 18 : 45 above their minimums, so the ingredients stay at 15 rem, close to their quantities, until the method has about 37 rem; the method's lines lengthen first. The editor's two sides grow 22 : 12, so most extra width goes to the work.

**Structural transitions** (at the default text size; each also tested a pixel either side):

| Width | What changes | Decided by |
| --- | --- | --- |
| 744 px of window (a record of 40.75 rem) | A record's ingredients and method stack → side by side | The record (container query: ingredients 15 + gap 1.75 + method 24). |
| 900 px (56.25em) | Bottom bar → icon rail | The window (shell): below it the main area can't take a second region, so a rail would only take from it. |
| 1,226 px | Editor: tabs → its two sides together | The editor's width: 34 + 1.75 + 26 = 61.75 rem. |
| 1,383 px | Library: one region at a time → list and record together | The Library's width: 18 + 1.75 + 51.25 = 71 rem. |
| 1,480 px (92.5em) | Icon rail → sidebar with full labels | The window (shell), set so the Library still has its 71 rem beside the sidebar: widening never takes a composition apart. |

With larger text everything is in rem, so the same compositions fold and stack sooner; the shell's window queries are in em.

**Shell**:
- **Phone (below 900 px)**:
  - a compact header (wordmark, Settings) and a bottom bar of five equal places;
  - **Capture** is a raised round action at the bar's centre, in the action colour, inside the bar;
  - the current place takes the action colour;
  - every label is always whole: never shortened, hidden or left as an icon alone. Where five whole labels don't fit in one row (large text on a narrow screen), the places wrap into an even grid in the same order (left to right, then down), each a stacked icon and word as in the rail, with Capture filled in the action colour and no circle. Whether they fit is a container query on the bar, in the labels' own size (`@container nav (width < 22em)`, em of `--step--2`: five places of 4.4em, the widest label being 3.8em), so it follows the text size and the bar's width, never the device. At 200 % text that is two rows at 390 px and three at 320 px; at the default size, one row from 320 px up (W7a correction B);
  - the header lets Settings go below the wordmark at the largest text sizes rather than off the screen.
- **900–1,480 px**: an **icon rail** with short labels, 5 rem.
- **From 1,480 px**: the sidebar with full labels, as wide as its labels need (fit-content, never more than 14 rem), Capture first. It keeps room for its scroll bar, so at large text the bar coming and going can't move the main area.
- Width queries use the range syntax (`width < 56.25em`, `width >= 56.25em`), so neighbouring ranges meet exactly at fractional window widths.
- The main area keeps its scroll bar's room (`scrollbar-gutter: stable`), and is the containing block for anything positioned inside a screen, so a long record never gives the whole page a second scroll bar.
- **Safe-area padding** comes from `env(safe-area-inset-*)` through LooseLeaf's `--safe-*`; the topmost row takes the top inset once.
- **The top rows are sticky** at the top (D126). There's no visual change; it gives iOS's installed-web-app top edge a solid colour instead of a blur over the top row.

**Collection and detail (the Library)**:
- The list and the open record sit side by side only when both have their comfortable width (71 rem of composition). Below that, even on a wide screen, the list **folds away** while a record is open. "Back to library" returns to it with its search, list, kitchen and scroll position intact.
- **Every return path** keeps the place: history back and forward (iOS swipe-back), and "Back to …". Positions are kept per screen and restored before paint, while going forward starts at the top (`src/ui/scrollMemory.ts`).
- At the default text size: 960 × 600 and 1,133 × 744 fold, with the recipe side by side in the record; 1,400 × 900 and wider keep both. (Changed by W7a: 1,133 × 744 kept a 17 rem list beside a 40 rem record, whose method lines held about 21 characters.)

**Resizing is not navigation** (W7a; `Compositions.tsx`):
- Crossing a transition changes no route and remounts nothing: the record, the list's selection, drafts, the focus, the caret and selection, and an IME composition all carry on.
- A region holding the keyboard focus stays shown when the composition folds (searching the list beside a record keeps the search field), until something else is chosen.
- The reading position is kept through any change of width, with or without a change of composition: what the chef was looking at when they last scrolled (the widest element starting near the top of the view, or the field being typed in) returns to the same place in whatever area scrolls it now. Positions are noted only from the chef's own scrolling, so where a page can't scroll far enough the intended place is kept for later; the browser's own scroll anchoring is left out of compositions.
- A region hidden by a fold gets its place back if it's beside the other again first.
- **Side by side, the regions own the scrolling** (W7a correction A). When they unfold, in this order:
  1. the page around them goes back to its top, its heading in view (the single region's scroll was the page's, and isn't a reading position any more);
  2. each region's reading position is restored inside the region;
  3. a field being typed in is kept in view by scrolling only its own region, within the part of it on screen; that becomes the region's kept position, so nothing pushes it out of view again.
  
  For the moment after a change of composition (400 ms) the regions' content is still settling, and the kept positions are put back each time it changes size; a scroll then counts as the chef's only after their own input (wheel, touch, pointer or key), so the browser clamping a region's scroll is never taken for reading. The composition's own scrolls are recognised by where they left each scroller. The focus is never moved.
- **What is being read** is the widest element starting near the top of the view, looked for past the ingredient column in a recipe read in two columns (the document runs down the ingredients first).
- Where a region can't scroll as far as the place being read (near the end of a record), it goes as far as it can; the intended place is kept for a later change.

**Recipe**:
- Ingredients and method sit **side by side when the record's content is at least 40.75 rem** (a container query on the record: ingredients 15 + gap 1.75 + method 24); otherwise they stack.
- 600 × 960 portrait stacks; 744 × 1,133 (iPad mini portrait) and 960 × 600 keep them side by side.

**Phone and narrow record header** (W7b): "Back to library" says where the chef is, so the page title stays only for screen readers (still the page's heading) and the kitchen chooser keeps the row. "Back to library" sits close above the record, inside its region.

**The collection leads** (W7b, with a working kitchen's notebook of sixteen drafts):
- The order is search with "New …" beside it, the list switch, drafts, the list, and "Show archived (n)" at the list's end, where archived records appear.
- **"New …" shares the search row**: it reads "New preparation…" where the list has room and "New" in a narrow list (under 26 rem), its full name kept for screen readers. The search field's placeholder is "Search" so it stays whole beside it; its label names the Library. At large text the two wrap rather than squeeze the search.
- **The list switch**: each segment's name and count on one line, the segments wrapping by their own widths with every row filled: two rows on a phone rather than three. Hidden while searching (the results cover every kind).
- **Drafts in progress** fold into one row with their count (a disclosure). It opens by itself while there are three or fewer; otherwise the chef opens it, and Gus remembers the choice. Each draft is a record row (name, when it was saved) that opens the editor where it was left.

**Browsing and searching use the room** (W7b, extended to browsing after review): with nothing chosen, the list or the search results take the composition alone, up to the width the list and a record would share (71 rem), and set long lists in columns of at least 22 rem, read across each row and then down, so a wide window shows more of the collection rather than an empty record pane. Choosing an item brings the record beside the list where both have their comfortable width, with the chosen item kept in view in the list; narrower, the record shows alone and "Back to library" returns to the list or the results as they were. One collection, one order: only the composition changes, the same component at every size. Going alone or back beside the record is a change of composition like a resize, and keeps what's in view, the focus and the caret the same way.

**Side by side, the screen is a frame** (W7b): when a screen's own composition sits side by side, the screen is the height of the main area and only the regions scroll. There is no outer scroll bar around theirs, and anything after the regions (the editor's draft bar) stays below them. A screen holding more than one composition (the layouts check) keeps sticky regions inside a scrolling page. The composition marks the main area (`data-frame`), and the frame's screen and regions are sized from the room there is (a flex basis of 0). With a basis of auto, a long list was laid out at its full height on every change before being shrunk into the frame: about 40 ms on the first keystroke of a search at 5,000 preparations, enough to take W6's p95 past 150 ms.

**Verification** (W7b): the composition sweep and the W7b journey also look inside the page: nothing may reach past its region, record or dialog, and nothing may scroll sideways, at every width and text size checked.

## 8. Culinary patterns

- **Recipe identity**: kind (small), then the name (Newsreader), then one summary line, for example "Makes 2 kg · In force in Example Kitchen", or with several formulations "… : its own formulation". An archived formulation kept in force says so: "In force in Example Kitchen: Blender (archived)" (W7b), so it is never mistaken for one in ordinary use, nor for one retired.
- **Formulation chooser**:
  - **Layout**: one grouped surface with a radio-like marker for the formulation **being read**. The name comes first; beneath it, smaller, only what tells it apart (kitchen, your practice, experimental, no adopted revision, a copy, or the Mep category).
  - **In force**: shown separately, as a badge with a check ("In force in Example Kitchen"), and in the summary line.
  - **One formulation**: no marker, no badge.
  - **Full metadata**: kitchen, workplace status, personal practice, development, source, labels, Mep category and derivation, in one "About this formulation" disclosure.
- **Operational status**:
  - **Notices are compact**: a coloured edge, step −1, the key fact first in bold.
  - **Unresolved**: "**Not in force in Example Kitchen.** More than one could be: choose one." (or "None can be used here automatically: choose one to use it here."; or "None has an adopted revision yet.").
  - **Mep's earlier pick**: always "a suggestion, not a choice".
  - **The decisive action**: "Use this one in Example Kitchen" is the primary button.
- **Quantities and units**:
  - the amount in DM Sans 600 with tabular figures, the unit smaller (0.82 em) and muted, 0.2 em apart, right-aligned in a 4.5 em column (3.9 em in two-column recipes);
  - presentation only: the text read aloud and copied is the stored expression ("2.5kg");
  - an unrecorded amount shows "—".
- **Recipe lines**: ingredient names as text with a faint underline (WCAG 1.4.1); the state muted; notes small.
- **Nested preparations**: "What goes in" opens across the whole line into a recessed well.
- **Method**: numbered steps with hanging Newsreader numerals in the action colour and hairline separators. The list keeps `role="list"` (Safari).
- **Reading first, editing close by** (W7b): a record reads cleanly. A section that can be changed (a dish's "Per portion", a menu's dishes, an ingredient's products) has a quiet "Edit" right after its heading; it shows the section's change controls and "Add …" until "Done". A preparation's formulations work the same way: choosing which one to read, and "Use this one in …", stay in reading; "New formulation…", "Edit details…", archiving and deleting come with Edit (or straight away when there is none). Nothing global changes, no other screen opens, and the section's name is read with the button ("Edit what goes on the dish"). An empty section offers its "Add …" straight away.
- **Unrecorded amounts on a narrow record**: where the record is under 19 rem, a line with no amount drops the "—" rather than give it a line of its own (screen readers never heard it).
- **A refused deletion leads with what can be done**: "Butter is still in use", the relationships listed, and "Archive instead…" as the main action; no disabled Delete.
- **Wordmark**: lowercase **gus.** in Newsreader 500, the full stop in the action colour. Screen readers hear "Gus".

## 9. Accessibility rules

- **Touch targets**: every control is at least 48 px (`--tap`), regression-tested. Links inside a line of text are exempt (WCAG 2.5.8, inline).
- **Automated checks**: axe is clean (WCAG 2.2 A and AA rule sets) on phone, compact tablet and desk compositions, in light and dark. A clean run is not a conformance claim.
- **Reflow**: no horizontal scrolling at any tested size, or at 200 % text on a phone.
- **Colour**: words before colour (notices, badges, the in-force state).
- **Screen readers**: VoiceOver verified on the iPhone for navigation and the Library at S1 (DEVICE_CHECKS §5). The consolidated design needs re-checking on the device (DEVICE_CHECKS §9).
