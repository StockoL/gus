# F1 manual acceptance: the multiline paste defect

**12 Dec 2026.** For Louis and the independent reviewer. This answers "F1 manual acceptance: blocking defect". Nothing in F2 has been started. Nothing has been pushed, launched in production or migrated.

## 1. Summary

| Item | Outcome |
| --- | --- |
| Flicker and unresponsiveness after pasting six lines (installer A, 0.1.2) | **Unreproduced, not resolved.** No crash, hang report or dump. Off-screen reproduction at the window's own size and with two windows, and a genuine clipboard paste in an activated window (authorised) with the original 0.1.2 build: the page settled within a second, Windows never classed the window as not responding, the screen didn't change after settling, and real typing afterwards worked. Kept as a qualification on the acceptance |
| Defect found in the same path | **Corrected** (`d8a25a9`). Pasting several lines into the empty "Add ingredient" row made that row the *last* pasted ingredient while it went on showing the *first* line. With the session recipe the last row showed "50ml white wine vinegar" again; "salt and white pepper, to taste" was saved but not shown. Editing that row before leaving it would have overwritten the last ingredient. Reproduced by the genuine paste with 0.1.2; absent with the correction |
| Persistence | Not affected. The incident notebook holds all six lines as written, in order |
| Regression coverage | `e2e/paste-responsiveness.spec.ts` (new, 5 journeys) and a stricter check in `e2e/writing.spec.ts`. They fail on the original build at exactly this defect and pass with the correction |
| Remaining session | Corrected installers A (0.1.4, `dca0a55`) and B (0.1.5, `05fb624`). Passed checks kept; only the paste and the identity of the new build are repeated, then the suspended steps (DEVICE_CHECKS §14) |

## 2. Evidence preserved

- The test installation's data folder as it was after the incident, with its WebView2 profile, copied with checksums (195 files): `F:\gus-06b\evidence\session-paste-20261212\`. The original folder was later moved aside, unchanged (same `gus.sqlite` hash), to `%LOCALAPPDATA%\io.github.stockol.notebook.test.paste-incident-20261212`, so the resumed session starts on a clear folder and can't alter it.
- Foreground runs: `F:\gus-06b\evidence\paste-foreground-20261212\` (`original-0.1.2\`, `corrected-d8a25a9\`: log, screenshots; the script; the renderer-cost probe).

## 3. Investigation

### 3.1 What the incident left

- **Native**: no Windows Error Reporting entry, no Application Hang or Application Error event after 10:00, no Crashpad dump (only its settings files). The window closed when Louis closed it.
- **Notebook**: the draft holds the six lines, `written` exactly as pasted, in order. Three saves after the preparation was created (device counter 6 → 9; draft `contentVersion` 4), the last at 10:29:18; `gus.sqlite` last written 10:29:23. No save storm, no retries, no alternative versions (`alternatives: []`), one window's session id.

So there was no write loop and no cross-window draft conflict, and Windows didn't see a hung message loop.

### 3.2 Code read

- Paste handler (`IngredientEditor.tsx → IngredientRow.onPaste`): only multiline text is intercepted; lines are split on CR/LF, trimmed, empty ones dropped; commas never split. One `change()` for all lines, so one draft update and one save after a 400 ms pause (`useDraft`).
- Row creation: the ready row's input carries on as the last created line (`rows.assign`), so focus isn't moved; this is where the display defect was (§4).
- Autosave: one save at a time, in order; no retry loop (a failure waits for the next change or Retry).
- Live refresh: each commit re-reads the editor view once (`useLiveQuery`), in every window; it never writes, and the editor's own content isn't replaced by it.
- Layout: the editor's two regions sit side by side only when the container is at least 54 rem (918 px at Gus's 17 px root size). The default window (1100 × 860) gives 924 px: 6 px to spare, so a scrollbar appearing could have flipped the layout back and forth. Measured: it doesn't (§3.3).

### 3.3 Reproduction

| Run | Paste | Result |
| --- | --- | --- |
| Off-screen, desk width and the window's own 1100 × 860, widths 900–1200 px, heights 500–1050 px | script-made `ClipboardEvent`, CRLF | Settled within a second at every size: no long tasks, worst event-loop delay about 15 ms, no layout flips, no further DOM changes. Display defect at every size |
| Off-screen, two windows on the same draft | same | Both windows settled; the other window refreshed once |
| **Foreground, original 0.1.2** (authorised) | genuine: recipe on the Windows clipboard, Gus activated and checked as the foreground window, Ctrl+V by Windows | Not hung at any sample (`IsHungAppWindow` false, 17 samples over 30 s); frames steady (about 145 a second); one layout shift (the rows arriving); screen identical in every capture from 3 s on; Tab, typing a line, Enter and ↑↑ after the save all worked. **Display defect present** |
| **Foreground, corrected** | same | Same, without the defect |

The foreground runs differed in one figure: the WebView2 processes used about 0.33 CPU-seconds a second after the paste with 0.1.2, and about 0.1 with the correction, while the screen didn't change. Chromium's own counters, off-screen, show the page did no work after settling in either build (10 s: 0 layouts, 0 style recalculations, 0 script time). The difference was outside the page (the runs' screenshot capture and the first run's WebView2 start-up are the likely causes); it isn't attributed to the defect or the correction.

### 3.4 How the automated tests differed from the incident

The earlier journey pasted 24 lines and checked the number of filled rows and one row in the middle, not the last row, so it passed with the defect. It used a script-made paste in an off-screen window with emulated focus. The foreground run removed those differences (Windows clipboard, real activation, keystrokes from Windows) and found nothing more.

## 4. Correction

`d8a25a9`, `src/features/library/IngredientEditor.tsx`: `onPasteLines` returns the text of the line the focused row now holds, and the row shows that. Pasting into the ready row: the row is the last pasted line and shows it. Pasting into a written row: the row keeps the first line (with any text around the selection) and the rest follow it, as before. Wording, line order, undo of "Use this wording again", and autosave are unchanged. No dependency, schema or format change.

## 5. Regression evidence

- `e2e/paste-responsiveness.spec.ts`, at the window's own size and at 1100 × 860: six lines pasted into the ready row, and three over a written row; then every row shows its own line in order, the focused row is the right one, it saves, the page stops changing and its event loop wasn't held up (under 250 ms), and afterwards real typing lands, Enter moves on, it saves again, and the recipe reopens intact. Plus two windows on one draft: both settle. Against the original build the ready-row journeys fail on the duplicated first line; with the correction all pass.
- `e2e/writing.spec.ts`: the 24-line paste now checks every row in order.
- Full results with the correction (`d8a25a9`; the version commits after it change nothing else): typecheck clean; Vitest 957 passed, 1 skipped; e2e 147 passed, 107 skipped (other widths or device checks), 1 failed: the Playwright worker process itself stopped (Windows fail-fast, 0xC0000409) during a design journey at phone width; that journey then passed three times in three. The install check passed.

## 6. The resumed session

Kept: installation, G-1, build identity (0.1.2), ordinary entry. Repeated: the identity check for the new build, and the multiline paste, now with an explicit check that every row shows its own line and that the window still responds after saving. Then the suspended steps 5–15, with installer B (0.1.5) for the update. If the freeze comes back, DEVICE_CHECKS §14 says what to note before closing the window, so it can be examined.

## 7. Installers

In `Downloads\Gus-F1-session\`, each with its record (`.json`) beside it. The pair before this correction is in `superseded-paste-defect\`.

| Installer | Version | Revision | sha256 |
| --- | --- | --- | --- |
| A: `Gus-Test_0.1.4_x64-setup-dca0a55.exe` | 0.1.4 | `dca0a55` | `20c6d610ec22d8aef85cd61297f7039570af28b1e304d54bbcee5e29fea178cb` |
| B: `Gus-Test_0.1.5_x64-setup-05fb624.exe` | 0.1.5 | `05fb624` | `3f5d62b304617c9162eee65430f816790058aa17c07d0f1163c0ee0fefb08902` |
