# Gus: device checks

**Status**: created in S0 (1 Dec 2026), as GUS_ROADMAP §6 requires. **No device check has been run yet.** Browser automation (Playwright) isn't device evidence. These checks are run by hand on real devices.

> **D144 (8 Dec 2026)**: Windows and Android come first. These checks belong to the accepted web application. The iOS checks return, for the native app, when iOS is delivered.

**When**:
- at C1;
- at C4;
- after S9;
- at S10b;
- whenever a slice touches the platform.

**Where**: the testing origin on Cloudflare Pages (`gus-test`, disposable data). Never Mep's address, and never with real notebook or workplace material.

**How to record**: copy the checklist for the checkpoint into §3 with:
- the date;
- device and OS version;
- browser;
- build version (Settings → About this build);
- pass / fail / not possible, with a note.

## 1. The checklist

### 1.1 iOS installed PWA (Safari → Share → Add to Home Screen; launch from the icon)

| # | Check | Covers |
| --- | --- | --- |
| I-1 | Installs; opens from the icon in standalone mode; Settings shows build `test`, database `gus-test` | §2 isolation |
| I-2 | Opens offline (airplane mode) after the first visit; every destination opens | Offline |
| I-3 | A new build arrives on next open without losing anything; nothing reloads mid-task | Updates |
| I-4 | Settings → Storage: whether storage is kept (`persist()`); "Ask to keep storage" result | V-2, V-11 |
| I-5 | Largest text size (Settings → Accessibility → Larger Text): every screen reflows; nothing cut off; navigation usable | §98–103 |
| I-6 | VoiceOver: destinations, Capture, Settings announced; each new screen's heading announced | Accessibility |
| I-7 | Back up now (download path) → saved to Files; Check a saved backup → "complete and can be restored" | Backup |
| I-8 | V-9: backup and check with 100 MB and 1 GB of synthetic media (BACKUP_STREAMING.md §3) | V-9 |
| I-9 | Lock the phone during a backup and during a check; reopen | Interruption |
| I-10 | "Clear website data" for the testing origin: what's lost (expected: everything; Mep unaffected) | §2 isolation |
| I-11 | Web Locks available (Settings → About this build) | V-11 |
| I-12 | Camera and microphone permissions, wake lock, suspension and timers | From S3 and S6 |
| I-13 | Continuity sign-in and sync after opening | From S9 (CONTINUITY.md P1–P3 before then) |
| I-14 | Large documents | From S8 (LITERATURE.md §6) |

### 1.2 Android Chrome installed PWA

Same as 1.1 (A-1 to A-14), installing through Chrome's "Install app".

### 1.3 Desktop Chrome or Edge (installed)

Same as 1.1, plus:
- D-15: keyboard-only use of every screen;
- D-16: streaming a backup to a file (File System Access), 1 GB;
- D-17: the evidence workspace (from S3);
- D-18: literature consultation (from S8).

### 1.4 Kitchen conditions (on the phone, during or after a real shift)

| # | Check |
| --- | --- |
| K-1 | One-handed use of the navigation and Capture |
| K-2 | Wet or gloved hands: targets hit reliably (48 px minimum) |
| K-3 | Low light and bright light, light and dark themes |
| K-4 | No accidental taps next to completion actions (from S6) |
| K-5 | Interrupted mid-edit: nothing lost on return (from S2) |

## 2. C1: what to run, and how (about 45 minutes on the iPhone, 15 on the desk)

**Before you start**:
- The testing origin is live: you've added the Cloudflare project and secrets, and `npm run verify:deployment -- https://gus-test.pages.dev` passes.
- Use **synthetic data only**. Settings → About this build must say build `test`, database `gus-test`.
- Write what you saw, even when something "nearly" works.

**On the iPhone** (Safari, latest iOS):

1. **Install** (I-1). Open the testing address in Safari → Share → Add to Home Screen → open Gus **from the icon**.
   - Settings → About this build shows `test`, `gus-test`.
   - There's no Safari address bar: it's running standalone.
2. **Screen and scrolling** (I-5, viewport).
   - On Settings and on Testing tools (Settings → Testing tools), scroll to the bottom. The content scrolls; the bottom bar and header stay put and never cover the last item.
   - Rotate the phone and check the same.
   - Check that nothing sits under the notch or the home indicator.
3. **Keyboard** (viewport). Settings → Check the screen layouts → choose any item → tap the "Unsaved note" box.
   - The keyboard opens and the box stays visible above it; you can scroll to it while typing.
   - Close the keyboard: the layout returns with no gap.
4. **Draft state and navigation** (compositions, resume).
   - With text in "Unsaved note", tap "Back to items", then the same item again. The text and both scroll positions are still there.
   - Go to Kitchen, swipe Gus away, reopen from the icon: it opens on Kitchen.
   - (Unsaved text in that test box is *not* expected to survive closing the app; drafts that persist arrive in S2.)
5. **Fonts** (I-2). Headings are in the serif (Instrument Serif) and body text in DM Sans, not Times or Helvetica.
6. **Offline launch** (I-2).
   - Turn on Airplane Mode, swipe Gus away, open it from the icon. It opens.
   - Visit all five destinations and Settings. Fonts are unchanged.
   - Airplane Mode off.
7. **Storage** (I-4, V-2). Settings → Storage: note whether "This browser has agreed to keep Gus's storage". If not, tap "Ask to keep storage" and note the result.
8. **Backup and recovery** (I-7).
   - Settings → Back up now → save to Files. Note the time shown.
   - Check a saved backup → choose that file. It should say "complete and can be restored", with a time.
9. **Size and memory** (I-8, V-9). Testing tools:
   - Add 100 × 1 MB, then back up and check it (step 8). Note the times and whether it completed.
   - Then Add 100 × 10 MB (1 GB) and repeat. Note anything slow, any reload or crash, and the storage figures.
   - Finally, Remove all synthetic media, and confirm storage use drops.
10. **Interruption** (I-9). Start a backup with the 1 GB loaded, then lock the phone for 30 seconds and unlock. Note what Gus says. It must never claim a backup it didn't make.
11. **Continuity probe P1** (Testing tools).
    - Time unlocking and note the milliseconds.
    - Make and store a key; swipe Gus away; reopen; Check the stored key. PASS or FAIL, with its text.
    - Remove the key.
    - Copy the results into §3.
12. **VoiceOver** (I-6). Turn it on (triple-click the side button if set up). The five destinations, Capture and Settings are announced by name, and moving to a new screen announces its heading.
13. **Largest text** (I-5). Settings → Accessibility → Display & Text Size → Larger Text: maximum. Reopen Gus. Every screen still reads; nothing is cut off; the bar is usable.
14. **Clear website data** (I-10; last, because it deletes the test notebook).
    - iPhone Settings → Apps → Safari → Advanced → Website Data → remove the testing origin's data, or delete the home-screen app.
    - Mep, on its own icon, must be untouched.
15. **Camera and microphone** (I-12): *not applicable at C1*. Gus has no capture yet (S3). Mark "not applicable", not "pass".

**On the desk** (Chrome or Edge):
- Install from the address bar.
- Repeat steps 1, 2, 5, 6, 8 and 11.
- Then back up with 100 × 10 MB loaded (D-16): the save-file dialog appears and the file streams to disk. Note the time and the tab's memory in the browser's Task Manager (Shift+Esc).
- Keyboard only (D-15): Tab through the shell, open Capture with Enter, close it with Escape, use the layout tabs with the arrow keys.

**Android** (if you have one): steps 1–14 in Chrome, installing with "Install app".

**Recording** (in §3, one table per device):

| Check | Automated (browser emulation, not device evidence) | On this device | Notes |
| --- | --- | --- | --- |
| … | Passed in Playwright on <date>, or "not automated" | Pass / Fail / Not possible / Not applicable | What you saw |

Only "On this device" counts as device evidence. An unperformed check stays empty.

## 3. Results

**Automated runs so far** (Playwright, Chrome on Windows and Chromium on Linux CI, *not device evidence*):
- step 2: content scrolls in `<main>` and the bar covers nothing (axe target size, 48 px check) at 320, 390 and 1400 px;
- step 4: draft text and scroll survive switching panels; resume reopens the last destination;
- steps 5–6: offline reload and navigation, with both fonts loaded from the cache;
- step 8: back up, then check the saved file; a tampered copy is refused;
- step 9: a 25 MB synthetic backup and check (sizes on a phone not automated);
- step 11: the probe key survives a page reload in Chrome (not an app restart, and not iOS);
- step 13: reflow and axe at 200 % text (emulated by root font size, not iOS Larger Text).

**Not automated at all**: install, the on-screen keyboard (step 3), the storage grant (7), interruption (10), VoiceOver (12), clearing website data (14).

**Testing origin verified** (`npm run verify:deployment`, 1 Dec 2026, 17:54 UTC; also in the deploy workflow's run summary): **https://gus-test.pages.dev**, 25 of 25 checks passed.
- HTTPS, not Mep's origin, test build;
- `gus-test` is the only database;
- the service worker's scope is the origin root, and the only cache is `gus-precache-…`;
- only `gus.` keys stored;
- opens and navigates offline, with both fonts from the cache;
- CSP with `connect-src 'self'`, nosniff, no-referrer, noindex; `sw.js` revalidated;
- only app assets deployed (21 precached files, no backups or data; fixtures, design and docs not served);
- Mep's site still answers as Mep;
- no console errors or CSP violations.

This is browser automation against the real host, not device evidence.

### C1 device run: iPhone 14 Pro, iOS 27.0.1, installed PWA at gus-test.pages.dev (reported by Louis, 1 Dec 2026)

Results as reported. No timings, storage figures or impressions were supplied, and none are recorded or inferred here.

| # | Check | Automated (browser emulation, not device evidence) | On this device | Notes |
| --- | --- | --- | --- | --- |
| 1 | Installation | Not automated | **Pass** | |
| 2 | Scrolling and safe areas | Scrolling passed in Playwright. Safe areas weren't automated before C1 | **Qualified pass** | The testing-build message was partly hidden in portrait; in landscape the camera cut-out hid page content. Defect: corrected in `0e0cacc` (§4); **retest needed** |
| 3 | Keyboard | Not automated | **Pass** | |
| 4 | State restoration | Passed in Playwright | **Pass** | |
| 5 | Typography | Fonts confirmed loaded in Playwright | **Pass** | |
| 6 | Offline launch | Passed in Playwright and on the host | **Pass** | |
| 7 | Persistent storage | Not automated | **Pass** | |
| 8 | Basic backup | Passed in Playwright | **Pass** | |
| 9 | 100 MB backup | 25 MB in Playwright only | **Pass** | |
| 10 | 1 GB backup | Not automated | **Pass** | |
| 11 | Interrupted backup | Not automated | **Pass** | |
| 12 | Encryption probe (P1, local only) | Key survived a reload in Chrome | **Pass** | Local device crypto only. **Not** evidence of cross-device sync; that's the relay investigation, then S9 |
| 13 | VoiceOver | Not automated | **Not tested** | Remains open |
| 14 | Maximum text size | 200 % emulated in Playwright | **Pass** | |
| 15 | Data isolation | Passed on the host (`verify:deployment`) | **Pass** | |
| 16 | Camera and microphone | n/a | **Not applicable** | No capture until S3 |

**Still to confirm on the iPhone**:
- the safe-area correction (§4);
- VoiceOver (not tested, so not passed).

## 4. Safe-area correction (C1 corrective work)

**Cause**:
- **Portrait**: the top inset (`safe-area-inset-top`) was applied to the header, the shell's *second* row. The testing notice, the first row, sat under the status bar and Dynamic Island.
- **Landscape**: no left or right insets were applied anywhere, so content ran under the camera cut-out.
- The viewport was already correct (`viewport-fit=cover`).

**Correction** (`src/styles/blocks/shell.css`, central to the shell; `page.css` for the dialog):
- Uses LooseLeaf's own `--safe-top/right/bottom/left`, its single definition from `env(safe-area-inset-*)`.
- Whichever row is topmost takes the top inset, once.
- Sides and bottom use `max(spacing, inset)`, so nothing is doubled and nothing is added where there's no cut-out.
- Backgrounds (notice, header, bar) still reach the screen edges; text and controls stay clear.
- The desk layout and the Capture dialog are covered too.
- Scrolling, keyboard and composition behaviour are unchanged; all earlier journeys pass.

**Regression coverage**:
- Simulated: `e2e/safe-area.spec.ts` sets iPhone-like insets in Chromium: 59 px top in portrait, 59 px each side in landscape, and the home indicator.
  - Text and controls clear the insets on every screen; backgrounds reach the edges; the dialog clears the cut-out; nothing is added without insets.
  - Against the old CSS, the portrait and landscape tests fail as the device did (notice text 5 px from the top; heading 18 px from the edge).
- Guards: the viewport keeps `viewport-fit=cover`, and no stylesheet reads `env(safe-area-inset-*)` directly.
- **These are simulations, not device evidence.**

**Retest on the iPhone**:
1. Portrait, on Today and Settings: the whole "Testing build: data here is disposable." line is visible below the status bar.
2. Rotate both ways. In each landscape orientation:
   - the page heading and text, the header (Gus and Settings) and the bottom bar's buttons are all clear of the camera cut-out;
   - the bar and header colours still run to the screen edges.
3. Landscape: open Capture. The dialog is clear of the cut-out; close it.
4. Portrait and landscape: the bottom bar's buttons sit above the home indicator.
5. Settings → Check the screen layouts → tap "Unsaved note" in landscape. The keyboard still behaves as before (regression check of step 3).

### C1 retest: safe-area correction (iPhone 14 Pro, iOS 27.0.1, installed PWA; reported by Louis, 1 Dec 2026)

| # | Check (§4 retest) | On this device | Notes |
| --- | --- | --- | --- |
| 1–5 | Portrait notice fully visible; both landscape orientations clear of the cut-out; Capture dialog clear; bar above the home indicator; keyboard unchanged | **Pass** | Reported as "all good" for the retest. Item 2 in the C1 table moves from qualified pass to pass |

**Still open, carried forward**: VoiceOver (not tested, not passed). It goes on the S1 device checklist.

## 5. S1: Library reading and Mep import (to run at the S1 stop)

On the iPhone (installed PWA, testing origin), with a **Mep backup made from synthetic or test data** (Mep's App settings → Back up now on a test notebook, or `src/data/mepImport/fixtures/mep-v14-synthetic.zip` saved to Files). Not the real notebook: the real-data rehearsal stays local (GUS_MIGRATION §11).

| # | Check | Covers |
| --- | --- | --- |
| L-1 | Settings → Import from Mep → choose the backup from Files. It says "Imported: …", with a link to the report | Import on the device; file picker |
| L-2 | Settings → What came from Mep: the report reads clearly; the decisions to review come first; one kept item can be copied as text | From Mep area |
| L-3 | Library: the three lists; finding by name with the on-screen keyboard; opening a preparation; Back to library returns to the same place in the list | Library reading, keyboard, composition state |
| L-4 | A preparation: formulations with their kitchen and "Recorded in Mep as…"; tap ×2 and the quantities double; "What goes in" opens a nested preparation | Working quantities, nested |
| L-5 | Choose a formulation with "Use this one in [kitchen]", then reopen the app: still in force | Choice persists |
| L-6 | Landscape and largest text on a preparation page: nothing cut off; quantities above their ingredient at the largest text | Reflow |
| L-7 | Airplane mode: the Library still opens and reads | Offline |
| L-8 | **VoiceOver** (carried forward from C1): navigation, a Library list, a preparation's ingredient list read in order | Accessibility |
| L-9 | Settings → Import from Mep → `mep-v14-states-synthetic.zip` (replace when asked). **Pickled shallots** says "Nothing has been recorded" and offers no "Use this one"; **Brown butter** says no revision is adopted, shows revision 2, and Revision 1 opens; **Smoked tomato** (an idea) isn't in force, says Mep used it as a suggestion, and "Use this one in Example Kitchen" makes it in force | Unadopted, empty and idea states (D122) |

### S1 results (iPhone 14 Pro, iOS 27.0.1, installed PWA, testing origin; reported by Louis, 1 Dec 2026)

| # | Check | Result |
| --- | --- | --- |
| L-1 | Import | **Pass** |
| L-2 | Import report | **Pass** |
| L-3 | Library browsing | **Pass** |
| L-4 | Recipe reading and scaling | **Pass** |
| L-5 | Formulation selection | **Pass** |
| L-6 | Responsive layout | **Pass** |
| L-7 | Offline Library | **Pass** |
| L-8 | VoiceOver | **Pass**, for the contexts tested: navigation, a Library list and a preparation's ingredient list. *Not* a claim of accessibility for the whole application |
| L-9a | Empty recipe (Pickled shallots) | **Pass** |
| L-9b | Unadopted recipe (Brown butter) | **Pass** |
| L-9c | Idea (Smoked tomato) | **Pass** |

**Functional S1 device checks: complete.**

**Also reported at this stop**:
- **C1 safe-area correction: partial success.** Landscape is correct. In **portrait, the testing banner is still partly concealed** above the header. This differs from the C1 retest reported as "all good" (§4); both reports are kept as given. Investigation: §6.
- **Interface observation**: "The UI is still in transformation but looks somewhat underdeveloped." A focused visual review against the approved Gus design specifications will follow separately. No redesign is made before it.

**Final presentation acceptance: outstanding.**

## 6. Portrait safe-area investigation (S1, open)

**Reported**: in portrait on the installed app, the testing banner is partly concealed above the header. Landscape is correct.

**Why simulation and device can differ (fact, not cause)**: `e2e/safe-area.spec.ts` sets LooseLeaf's `--safe-*` properties directly in Chromium. It never exercises:
- the value iOS actually supplies through `env(safe-area-inset-*)`;
- the installed app's display mode;
- the status-bar style (`apple-mobile-web-app-status-bar-style: default`);
- whether the phone is running the current build and stylesheet.

**No cause is assumed.** Evidence is collected first.

**Temporary diagnostic** (testing builds only): Settings → Testing tools → **Screen diagnostics**. "Read the screen" reports:
- the running build (commit and build time; also on Settings → About this build → Built from);
- stylesheets, service-worker control, registration, update and cache state;
- display mode, `navigator.standalone`, orientation, and the viewport, theme-colour and status-bar meta tags;
- window, document, visual viewport and screen sizes, plus scroll position;
- the measured `env(safe-area-inset-*)`, LooseLeaf's `--safe-top` and `--safe-bottom`, and `100dvh`, `100svh`, `100lvh` and `100vh`;
- the bounding rectangle and computed padding of `html`, `body`, the shell, the testing notice (and its text), the header, main and the bottom bar.

"Copy the diagnostics" copies it as text.

**Steps on the iPhone**:
1. Open the installed Gus test app. Settings → About this build: note "Built from". It should match the latest deployed commit; if it doesn't, close Gus completely, reopen it and look again.
2. Settings → Testing tools → Screen diagnostics → **Read the screen** in **portrait**, then **Copy the diagnostics**, and send the text.
3. Rotate to landscape, **Read the screen** again, copy, and send.
4. A screenshot of the portrait banner, if convenient.

**Then**: the cause is identified from the readings. The correction stays central to the shell, uses no device-specific padding or notch dimensions, and keeps landscape as it is. The diagnostic panel is removed once the defect is closed.


### Device evidence (iPhone 14 Pro, iOS 27.0.1, installed standalone; supplied by Louis, 2 Dec 2026, 10:47–10:48 UTC)

**Build**:
- `0.1.0 · a47cd4f` (testing), the documentation-only commit after `43e708c`;
- stylesheet `/assets/index-CZ16z7oH.css`;
- the service worker controls the page; no update waiting.

**Screenshot**: a portrait screenshot was supplied in the review conversation. It is **not in the repository**; add it under `docs/gus/device-evidence/` if it should be kept here.

**Visual observation**: in portrait, the testing banner is **visibly blurred, but its whole text is present**. The `gus.` wordmark, the Settings control and the content below are sharp. This is blurring, not clipping. Landscape was earlier reported unaffected.

**Configuration**:
- display-mode standalone: true; `navigator.standalone`: true;
- viewport: `width=device-width, initial-scale=1, viewport-fit=cover`;
- `apple-mobile-web-app-status-bar-style`: `default`;
- `apple-mobile-web-app-capable`: absent; `mobile-web-app-capable`: yes;
- theme colours: `#fffdf8` light, `#201e1b` dark.

**Portrait readings**:

| Measure | Value |
| --- | --- |
| Screen | 393 × 852 CSS px |
| Window, document and visual viewport | 393 × 793 |
| Device pixel ratio | 3 |
| Visual viewport offsetTop and pageTop; scale | 0; 1 |
| Window and document scroll | 0 |
| `env(safe-area-inset-*)` | top 0, right 0, bottom 34, left 0 |
| Gus `--safe-top`, `--safe-bottom` | 0, 34 |
| `100dvh`, `100svh` | 793 px |
| `100lvh`, `100vh` | about 852 px |
| `html`, `body`, shell | top 0, bottom 793 |
| Notice | top 0, bottom 30.8, height 30.8; padding 4.25 px vertical, 17 px horizontal |
| Notice text | top 4.9, bottom 24.9, height 20 |
| Header | top 30.8, bottom 79.8, height 49 |
| Main | top 79.8, bottom 684.2 |
| Navigation | top 684.2, bottom 793, including 34 px bottom padding |

**Landscape readings**:

| Measure | Value |
| --- | --- |
| Window, document and visual viewport | 852 × 393 |
| Visual viewport offsets; scale | 0; 1 |
| Window and document scroll | 0 |
| `env(safe-area-inset-*)` | top 0, right 59, bottom 20, left 59 |
| Gus `--safe-top`, `--safe-bottom` | 0, 20 |
| All four viewport height units | 393 px |
| `html`, `body`, shell | top 0, bottom 393 |
| Notice | top 0, bottom 32.6, height 32.6; padding about 4.59 px vertical, 59 px horizontal |
| Notice text | top 5.8, bottom 25.8, height 20 |
| Header | top 32.6, bottom 81.6, height 49 |
| Main | top 81.6, bottom 297.8 |
| Navigation | top 297.8, bottom 393, including 20 px bottom and 59 px horizontal padding |

**What the readings establish**:
- The portrait viewport is 59 px shorter than the screen, and the top inset is 0: iOS reserves the status-bar region outside the page.
- The shell's geometry is internally consistent. There's no overlap between banner and header, and no non-zero inset that Gus fails to apply.
- **No application layout defect is shown.**

### Investigation, 2 Dec 2026

**1. Computed styling (code inspection)**:
- Gus's stylesheets put **no** `filter`, `backdrop-filter`, `opacity`, `mask`, `transform`, `will-change` or blend mode on the banner, the shell, `body` or `html`. The only transforms are on navigation buttons while pressed.
- LooseLeaf sets only `text-size-adjust` at the root.
- The diagnostics now report these computed values on the device, to confirm.

**2. Status-bar configuration and the leading hypothesis** (third-party evidence, *not* Apple documentation, and *not yet confirmed on this device*):
- **The reported blur**: developers report that since iOS 26, installed web apps show a system top-edge blur (WebKit's "scroll edge effect"). One write-up reads WebKit's source and reports the following, from WebKit `main`; shipping iOS may differ:
  - the blur is replaced by a solid colour only when the element 4 px below the top centre is, or sits inside, a **fixed or sticky** box that spans nearly the full width and has an opaque background;
  - `theme-color` and the status-bar tag play no part in that choice;
  - with the `default` style and no qualifying element, the blur still reaches into the top of the page.
- **Why it fits Gus**: Gus's banner and header are ordinary grid rows (only the main area scrolls), so **nothing at the top qualifies**. That fits a blurred banner (0–30.8 px) above a sharp header.
- **Sources**:
  - [rexdotsh/ios-pwa-top-blur](https://github.com/rexdotsh/ios-pwa-top-blur);
  - [taOS #3427](https://github.com/jaylfc/taOS/pull/3427);
  - [planestro #558](https://github.com/gravesisme/planestro/issues/558);
  - [yuvomi #2399](https://github.com/ulsklyc/yuvomi/pull/2399);
  - [opencode #56969](https://github.com/anomalyco/opencode/issues/56969).

**3. Reinstalling**:
- Gus already uses the recommended `default` status-bar style, and the experiments below **don't change it**. They are CSS-only and need only a reload, which Testing tools does.
- The sources report that a status-bar **tag** change is captured when the icon is added, so testing one would need the app removed and re-added. On iOS that may also remove the installed app's local storage (the disposable test notebook). No tag experiment is proposed.

### Experiments (testing builds only; Settings → Testing tools → Screen diagnostics)

| # | Do this, in portrait | Then | It tells us |
| --- | --- | --- | --- |
| S-1 | Read the screen (no experiments), copy | Send the text | The computed effects on the device, the element at the top sampling point, and "Nearest fixed or sticky box: none" |
| S-2 | Tick **Banner below the header**, Gus reloads; look at the top of the screen | Is the **header** now blurred and the banner sharp? Read and copy the screen | Blur that follows the screen position (platform) or the element (Gus) |
| S-3 | Untick it; tick **Sticky top row**, Gus reloads; look at the banner | Is it **sharp**, with a solid band above it? Read and copy | Whether a qualifying sticky top element replaces iOS's blur |
| S-4 | Repeat S-1 and S-3 in **dark mode**, and S-1 in **landscape** | Note any difference | Scheme and orientation |
| S-5 | Open https://gus-test.pages.dev in an ordinary **Safari tab** | Is the banner blurred there? | Installed standalone against the browser |
| S-6 | Untick all experiments afterwards | The default shell is restored | |

**Disposition, once the evidence is in**:
- **If S-2 shows the blur staying at the top**, it's platform rendering, not a Gus layout defect.
- **If S-3 makes the banner sharp**, the proportionate fix is to make the shell's topmost row (the header in production; the banner in testing builds) `position: sticky` at the top. That has no visual change, and needs regression checks of portrait, landscape and bottom safe areas and the axe and reflow journeys.
- **If nothing helps**, the testing-only banner could move below the header, since only testing builds show it.

**Not to be done**: no device-specific padding, no assumption that the zero top inset is wrong, no change to landscape or bottom safe areas, and no design change to hide the symptom. The diagnostics and experiments stay until this is concluded.

### Experiment results (iPhone 14 Pro, iOS 27.0.1, build 73b0455; reported by Louis, 2 Dec 2026)

| # | Result |
| --- | --- |
| S-2 Banner below the header | **The blur moved to the header**: it follows the top of the screen, not the banner |
| S-3 Sticky top row | **The blur was resolved** |
| S-1, S-4 (dark mode, landscape), S-5 (ordinary Safari) | **Not reported**; no result is recorded or inferred |

These strongly support the explanation: native iOS top-edge compositing in installed web apps, replaced by a solid colour when a qualifying sticky top element exists. They do not independently establish every detail of WebKit's implementation.

**Decision (D126)**: the shell's top rows are permanently `position: sticky` at the top, in every build, with no visual change.
- In production, without the testing banner, the header is the top row.
- No banner relocation, device-specific padding, viewport change or status-bar change.
- The experiment switches are removed. The screen diagnostics stay until the retest below confirms the fix.

**Verified (browser emulation and desktop WebKit, not device evidence)**:
- **Testing build**: the banner is the sticky top box at the sampling point, at full width and opaque, with the geometry unchanged (banner at 0, header below, navigation clear of the home indicator) in portrait and landscape with simulated insets.
- **Production build** (Chrome and WebKit, 393 × 793 and 852 × 393, light and dark): the header is the sticky box at the sampling point, at the top, opaque, with no overflow.
- **Every journey still passes**: safe areas, larger text, navigation and scroll restoration, focus, compositions, latency.
- **Limitation**: on wide layouts (900 px and up: desktop, iPad landscape) Gus has no top header; the sidebar sits beside the content. Nothing qualifies at the top edge there. Desktop browsers don't apply this blur, but an **installed iPad web app might**. That's unverified, as there's no iPad (see §8).

### Final retest (iPhone, installed app, build with the permanent fix)

| # | Check |
| --- | --- |
| R-1 | Settings → About this build → Built from is the latest commit. Testing tools has no experiment switches |
| R-2 | Portrait, light: the testing banner is **sharp**; the header and content below unchanged |
| R-3 | Portrait, dark: the same |
| R-4 | Landscape, both ways: banner and header clear of the camera cut-out; nothing moved |
| R-5 | The bottom bar sits clear of the home indicator in both orientations |
| R-6 | Library → open a record → swipe back: the place is kept (regression check) |
| R-7 | Testing tools → Screen diagnostics → Read the screen in portrait: "Nearest fixed or sticky box: p.shell__notice". Copy and send |

**After a successful retest**: C1's safe-area investigation closes. The screen diagnostics are removed; this evidence and the regression journeys (`e2e/safe-area.spec.ts`) are kept.

### Final retest result (iPhone 14 Pro, iOS 27.0.1, build e26f611; reported by Louis, 2 Dec 2026)

| # | Result |
| --- | --- |
| R-1 | **Pass**: the correct build; the experiment switches are removed |
| R-2 | **Pass**: portrait, light; the banner is sharp; the header and content are unchanged |
| R-3 | **Pass**: portrait, dark; the same |
| R-4 | **Pass**: landscape both ways; clear of the camera cut-out; the layout is correct |
| R-5 | **Pass**: the bottom bar is clear of the home indicator in both orientations |
| R-6 | **Pass**: Library swipe-back restores the previous scroll position |
| R-7 | **Pass**: the diagnostics reported "Nearest fixed or sticky box: p.shell__notice", confirmed explicitly; the full copied readings were not supplied |

No other problems were reported. **D126 is accepted on physical-device evidence. The C1 safe-area investigation is closed.**
- **Removed**: the temporary screen diagnostics (Testing tools) and their journeys.
- **Kept**: the build identifier in Settings → About this build, all the evidence above, and the regression journeys in `e2e/safe-area.spec.ts`.
- **Still outstanding (not an S1 blocker)**: wide layouts (900 px and up) have no top header, so an **installed iPad web app** may still blur the top of the content beside the sidebar. That's a physical-tablet check (§8); no speculative correction.

## 7. S1.1 interaction performance (to retest on the iPhone)

Settings → About this build: "Built from" must be the latest deployed commit (close and reopen Gus if not). In Testing tools, switch on **Original S1.1 transitions** only for step 3. Leave it off otherwise.

| # | Check | Expected |
| --- | --- | --- |
| P-1 | **Current S1**: open Romesco sauce, ×2, a formulation, Back, quickly. Then Testing tools → Interaction timing → Copy the timings | The baseline: no delay |
| P-2 | **A** (all layers on): the same, including tapping ×2 *while* the record is still sliding in | Feels at least as quick as Current S1; no tap lost; copy the timings |
| P-3 | **A with Original S1.1 transitions** (fault reproduction): the same | Expected to reproduce the ~4 s delay, with the timings showing `error TimeoutError` (confirms the cause). Switch it off afterwards |
| P-4 | **A with Interactions and motion off**, then with **Depth and controls off** | Each feels like Current S1 |
| P-5 | **Reduce Motion** on (iOS Settings → Accessibility → Motion), A | No animation; everything immediate |
| P-6 | Paste the copied timings for P-1 to P-4 | Recorded here |

### S1.1 performance retest (reported by Louis, 2 Dec 2026)

**Qualitative acceptance**: the corrected S1.1 interface "now behaves satisfactorily" on the iPhone 14 Pro. The individual results of P-1 to P-6 and the copied timings were not supplied, so none is recorded or inferred here.

## 8. Compact tablets (D124)

**Physical verification: outstanding.** No Android tablet is available. Also outstanding: on an installed iPad web app, whether the top of the content beside the sidebar (wide layouts have no top header) shows iOS's top-edge blur (D126; DEVICE_CHECKS §6). When one is, it joins the programme, and the checks in GUS_ROADMAP §6 apply.

**Responsive browser emulation, 2 Dec 2026** (Chrome, Playwright). *Not device evidence.* Braised short rib on the showcase notebook:

| Viewport | Interface | Record width | Ingredients and method side by side | Horizontal overflow |
| --- | --- | --- | --- | --- |
| 600 × 960 (8″ Android, portrait) | Current S1 / A′ | 33.2 rem / 33.2 rem | No / No | None |
| 960 × 600 (8″ Android, landscape) | Current S1 / A′ | 21.9 rem / 30.4 rem | No / No | None |
| 600 × 1000 (8.7″ Android, portrait) | Current S1 / A′ | 33.2 rem / 33.2 rem | No / No | None |
| 744 × 1133 (iPad mini, portrait) | Current S1 / A′ | 41.6 rem / 41.6 rem | No / **Yes** | None |
| 1133 × 744 (iPad mini, landscape) | Current S1 / A′ | 30.6 rem / 38.9 rem | No / **Yes** | None |

**Tap latency with the CPU slowed 4×** (a rough stand-in for modest hardware), 600 × 960, three runs:
- opening a record: Current S1 84–104 ms, A′ 145–154 ms;
- ×2: 24–146 ms in Current S1 and 24 ms in A′.

**Touch targets**:
- LooseLeaf's buttons measured **46.75 px**, not 48, in every interface since S0. LooseLeaf's `:root` value outranked Gus's `html` override. This is fixed in `root.css` and guarded by a new journey (every control on a recipe page at least 48 px, in Current S1 and A′).
- Ingredient-name links inside recipe lines are 16–26 px tall: inline links, exempt under WCAG 2.5.8, and the same in Current S1.

## 9. S1 final review: the consolidated design (D125), to run on the iPhone

Testing origin, installed PWA. "Built from" must be the latest deployed commit. Import `mep-v14-showcase-synthetic.zip` (Settings → Import from Mep; replace when asked).

| # | Check | Covers |
| --- | --- | --- |
| F-1 | The interface is the approved one by default: `gus.` wordmark, Newsreader titles, warm paper; Settings has no interface previews | Consolidation; nothing experimental left |
| F-2 | Library: kitchen beside the title; Preparations / Dishes / Ingredients with counts; search; open Braised short rib and go back; search, list, kitchen and scroll position are kept | Library composition and continuity |
| F-3 | Recipe: name, summary, ingredients and method; ×2 changes at once; "What goes in" on the chicken jus opens the nested recipe | Reading, scaling, nesting |
| F-4 | Hollandaise: two formulations; the badge shows which is in force; "About this formulation" lists the details; choose "Your practice" and its badge moves | Formulations, in force |
| F-5 | Shaved fennel salad: "Not in force in Example Kitchen", and Mep's pick shown as "a suggestion, not a choice" | Unresolved operational state |
| F-6 | Tap quickly between records and ×2: nothing lags and no tap is lost | Interaction performance |
| F-7 | No focus ring on the Library heading after tapping into a record | Focus presentation |
| F-8 | Names don't break with hyphens at the largest text size; quantities read as "2.5 kg" with the unit smaller | Typography |
| F-9 | Largest text size (Settings → Accessibility → Display & Text Size), portrait and landscape: nothing cut off; Capture's round action and the bar's labels fit | Reflow at large text |
| F-10 | Reduce Motion on: records appear without animation | Reduced motion |
| F-11 | Airplane mode after one visit: the Library opens in Newsreader and DM Sans, not fallback fonts | Offline and fonts |
| F-12 | VoiceOver: wordmark read as "Gus"; formulation list, badge and the "Not in force" notice read sensibly | Screen reader on the new composition |

**Compact tablets**: physical verification is outstanding (no device). Emulated results are in §8 and the S1 report, addendum 5.

**F-13 (navigation continuity defect, added 2 Dec 2026)**: in the Library, switch to Ingredients, type a letter in the search, scroll well down the list, and open an ingredient. Return with the **iOS swipe-back gesture**: the list is where it was, with the same search, list and kitchen, and with no visible jump to the top first. Repeat with **Back to library**, and with swipe-back after opening a recipe from Preparations. Required before the defect is closed.

**Status at 2 Dec 2026**: the consolidation was accepted on the reported evidence. **Pending**: F-1 to F-12 on the new build (it supersedes 766d751), F-13, and the safe-area readings (§6). The compact Android tablet is outstanding and not a prerequisite for S1.

**F-13 result (iPhone 14 Pro, build 43e708c; reported by Louis, 2 Dec 2026)**: **retest successful**, a qualitative report. The navigation continuity correction is accepted and **the defect is closed**. No individual measurements or sub-step results were supplied, and none is recorded. F-1 to F-12 on this build and the safe-area readings (§6) are still outstanding.

**S1 final result (iPhone, installed PWA, testing origin, build f2c1c8a; reported by Louis, 2 Dec 2026)**:
- **Setup**: the synthetic showcase fixture was imported first.
- **Result**: Louis reported that **everything works**. F-1 to F-12 are recorded as **collectively confirmed** on this build. This is a single qualitative confirmation covering the whole review. No per-check result, measurement or screenshot was supplied, and none is recorded.
- **Recorded separately**: the safe-area readings passed earlier, in the final retest R-1 to R-7 (§6), which closed C1.
- **Outcome**: **S1 is accepted**.
- **Deferred, non-blocking requirements**: the compact Android tablet and the physical iPad (§8).

## 10. S2: formulation development (to run on the iPhone and the desk)

Testing origin. "Built from" (Settings) must be the latest deployed commit. Import `mep-v14-showcase-synthetic.zip` first (replace when asked).

| # | Where | Check | Covers |
| --- | --- | --- | --- |
| E-1 | Desk | Open Hollandaise → Edit. Type into ingredient rows with Enter and ↑/↓; paste three lines; add a step and a "Ready when" cue. The preview beside it keeps up; the bar says "Draft saved · not adopted" | Desk data entry, section editors, preview |
| E-2 | Desk | Ctrl+Enter → Adopt: Adopt stays disabled until "A correction" or "A revision" is chosen. Adopt as a revision; the recipe shows it, and Revisions lists it | D128, adoption |
| E-3 | Desk | Recipe → Revisions → an earlier one → Compare with the current one; then Same yield and By ingredient. Then Restore this revision: a new revision appears, and the old ones are unchanged | Comparison, restore |
| E-4 | Desk | Library → New preparation…: "Not sure yet" is already chosen; create it, then New formulation… → "A new preparation based on this one" from Hollandaise: it keeps the workplace status | D130, derivation |
| E-5 | iPhone | Romesco (or any recipe) → Edit → change one quantity → leave it. The bar says "Draft saved · not adopted". Switch to another app for a minute, come back: the change is there | Autosave, interruption |
| E-6 | iPhone | Close Gus completely (app switcher) and reopen: it reopens in the editor with the change | Restart survival |
| E-7 | iPhone | Swipe back to the recipe: "Draft not adopted" notice; Continue editing returns to the work | Navigation never loses work |
| E-8 | iPhone | Adopt… → A correction → Adopt: "Adopted as revision N". Read the recipe: the history says "correction" | Small correction on mobile |
| E-9 | iPhone | In the editor, switch Edit / How it reads: each keeps its place. Discard… → Discard draft → Undo brings it back | Narrow composition, discard |
| E-10 | iPhone | Largest text size: editor, adopt dialog and Compare reflow with nothing cut off; the draft bar's buttons fit | Reflow |
| E-11 | iPhone | VoiceOver: the ingredient rows are announced as "Ingredient line"; the adopt choices read with their explanations; the bar's status is announced after a change | Screen reader |

**Status at 2 Dec 2026**: not run. Automated equivalents pass (e2e/development.spec.ts); they aren't device evidence.

## 11. S2.1: writing a recipe (to run on the desk and the iPhone)

Testing origin, latest build in Settings. Synthetic recipes only (for example the beurre blanc in `e2e/recipes.ts`).

| # | Where | Check | Covers |
| --- | --- | --- | --- |
| W-1 | Desk | Library → New preparation… → type the beurre blanc straight into "Add ingredient", pressing Enter between lines, without waiting. Every line is there as typed | Writing flow, no lost keystrokes |
| W-2 | Desk | At your usual window size, count the ingredient rows you can see with a long recipe (paste 20+ lines from a note with Ctrl+V into "Add ingredient"); one row per line, commas kept | Density, paste |
| W-3 | Desk | The salted butter line reads "200g · salted butter · cubed and left to soften at room temperature"; the shallots read "2 · shallots · large, finely chopped" | Interpretation |
| W-4 | Desk | "Butter, unsalted" shows “unsalted” as kept-as-written. Details → "It's preparation: move it there" changes the row to Gus's wording; Backspace in an empty row removes it | Correction, wording |
| W-5 | Desk | "N not linked yet · Review": link one to a close match, add one as a new ingredient (edit the name), leave one | Review |
| W-6 | Desk | Open the same draft in two browser tabs; change it in both. The second says "Saved as this window's version"; the first shows both versions; Adopt waits; "Make it the draft" swaps; Remove → Undo; then adopt | Two windows |
| W-7 | Desk | Keyboard only: Tab to a row's Details (the ring is fully visible), open it with Enter, change "Amount measured", close it | Keyboard, focus |
| W-8 | iPhone | Edit a recipe: rows are compact, the reading sits under each line, Details opens beneath the row; the draft bar doesn't hide what you're typing | Mobile editing |
| W-9 | iPhone | Largest text size and VoiceOver: rows wrap instead of hiding; each row is announced as "Ingredient: …", and Details as "Details for …" | Accessibility |

**Status at 2 Dec 2026**: not run. Automated equivalents pass (e2e/writing.spec.ts); they aren't device evidence.

**S2.1 final amendments (5 Dec 2026)**: additional checks, which can be combined with W-4 to W-6.

| # | Where | Check | Covers |
| --- | --- | --- | --- |
| W-10 | Desk | Type "200 g butter, a little soft"; Details → "It's preparation: move it there". Details now shows "Originally written: “200 g butter, a little soft”" and how Gus would read it; "Use this wording again" brings it back, and Undo reverses that | D134 |
| W-11 | Desk | Two tabs, one draft, both edited; remove the other tab's version; reload: "Removed versions · 1 · Bring back" is still there. Adopt…: the dialog says the removed version will be deleted, "Review removed versions" leads to it, and the button reads "Adopt and delete removed versions" | D135 |
| W-12 | iPhone and desk | **Close every Gus tab first.** Open Gus so it updates (Settings → "Built from" is the new build). The notebook and any draft are as before | D136, upgrade |

**Before any S2 or S2.1 check (required)**:
1. **Close every Gus tab and every installed instance**: on the iPhone, close Gus in the app switcher; on the desk, every browser tab and any installed Gus window.
2. Then open Gus once, so it updates.
3. In Settings, confirm that **"Built from" is `e84e318`**. If it isn't, close Gus completely again and reopen it.

The builds `7b7cc56` and `ca5a11c` are superseded. They must not be used against an updated notebook: they don't recognise the newer storage version and would work on it regardless (D136, accepted as a pre-release testing limitation).

**Before production (not part of this round)**: a targeted check of the blocked-upgrade notice ("Gus is updating how it stores your notebook…").

**Results for §10 and §11 (build `e84e318`; reported by Louis, 5 Dec 2026)**:
- **Result**: Louis reported that the checks are **OK**. E-1 to E-11 and W-1 to W-12 are recorded as **collectively confirmed** on this build.
- **What isn't recorded**: no per-check result, measurement, screenshot or device-specific observation was supplied, and none is recorded.
- **Outcome**: S2 and S2.1 are accepted.
- **Still outstanding**:
  - the compact Android tablet and the iPad (§8);
  - the blocked-upgrade notice, a targeted check before production (D136).


## 12. Corrective maintenance: focus after navigation (7 Dec 2026)

Close every Gus tab and installed instance first, then open Gus and check "Built from" in Settings against the build in the maintenance report.

| # | Where | Check | Covers |
| --- | --- | --- | --- |
| M-1 | iPhone | Library → open a draft (or New preparation… → Create and edit) and, as soon as it appears, tap "Add ingredient" and type a full line. Do it five times, at least once straight after closing and reopening Gus. The keyboard stays up and every character is there | The focus defect |
| M-2 | iPhone | VoiceOver on: open a recipe from the Library, then Edit. Each new screen is announced by its heading | Heading focus is kept |

**Results (physical iPhone, build `3fdd847`; confirmed by Louis, recorded 7 Dec 2026)**: **M-1 passed. M-2 passed.** No attempt counts, iOS version, screenshots or other observations were supplied, and none is recorded. The corrective-patch verification is **closed**.


## 13. F1: checks that need the foreground or the machine itself (Windows test installation)

Automated F1 checks run hidden and off-screen (the test build's `GUS_QUIET`), so they never take the focus. That makes some things impossible to check validly in them: what happens when a window really is in front and receives the first key press, and anything that needs the machine to sleep, restart or change its clock. Simulating these would not be evidence, so they wait for a session Louis authorises and runs in front of him.

Use the **test installation** ("Gus Test", `io.github.stockol.notebook.test`, installed from a recorded test installer in `.builds/`). Synthetic data only. Never the production installation or its folder.

| # | Check | Why it can't run hidden | Covers |
| --- | --- | --- | --- |
| G-1 | Open Gus Test from the Start menu and press Tab once, before anything else. The first stop is "Skip to content" and its ring is fully visible; Enter moves to the page's heading | Off-screen test windows are never activated. The automated skip-link failure was traced to that: for a moment after loading, keys sent to such a window are dropped before the page sees them. The journeys now wait until keys arrive (e2e/helpers.ts → keysArrive), and production focus was not changed. What an activated window does with its first Tab can only be seen in front of someone | Focus on opening, skip link |
| G-2 | With two Gus Test windows side by side, click into one and type: the keys go to that window only; Alt+Tab between them keeps each one's place and draft | Activation and window switching need real foreground windows | Window management |
| G-3 | Note the time in a running timer (when there is one) or the job progress; put the computer to sleep for 5 minutes; wake it. Gus says how long it was away, and doesn't treat the sleep as work | Needs real sleep (W7.1) | Elapsed time across sleep |
| G-4 | Restart Windows with Gus Test closed; reopen it. The notebook is as before, and an interval spanning the restart is called uncertain rather than given a length | Needs a real reboot (W7.2) | Boot identity, elapsed time |
| G-5 | Change the Windows clock by an hour (Settings → Time and language), then back. Gus doesn't reorder saved work or report a negative or hour-long interval | Changes the machine's clock for everything running | Wall clock moved |
| G-6 | Install the dev build and the test build at the same time and open both. Each shows its own name and folder in Settings; data written in one isn't seen in the other | The dev build has visible windows (no `GUS_QUIET`) | Side by side (F1-12) |
| G-7 | Production installation side by side with the test one | Production builds must not be launched in this phase (L-1, no production deployment) | Deferred: not to run until authorised |

**Status at 12 Dec 2026**: complete. First attempt (0.1.2) suspended at the paste (`reports/F1-PASTE.md`); resumed with 0.1.4 and 0.1.5, every check passed. Steps 1–9 independently corroborated by the saved data; steps 10–14 (backup, check, restore, free exploration) user-confirmed, without retained evidence. F1-16 met with that evidential qualification (D164, `reports/F1-COMPLETION.md` §3.2). The installation is kept. *15 Dec 2026 (D175): its notebook was preserved in `F:\gus-retained-20261215\` and Gus Test uninstalled; see `reports/F2-S.md` §11.*

## 14. F1 focused acceptance session on Windows (F1-16, G-1, G-2; D161)

**About 25 minutes**, at the desk, in front of the screen. This is the one session where Gus's windows are meant to appear and take the focus. Synthetic data only: type the recipe below, nothing real. Write down anything that surprises you, even if it isn't on the list.

**Builds** (recorded test installers, in `Downloads\Gus-F1-session\`):

| Installer | Version | Revision | sha256 |
| --- | --- | --- | --- |
| A: `Gus-Test_0.1.4_x64-setup-dca0a55.exe` | 0.1.4 | `dca0a55` | `20c6d610ec22d8aef85cd61297f7039570af28b1e304d54bbcee5e29fea178cb` |
| B: `Gus-Test_0.1.5_x64-setup-05fb624.exe` | 0.1.5 | `05fb624` | `3f5d62b304617c9162eee65430f816790058aa17c07d0f1163c0ee0fefb08902` |

Both include the paste correction (`reports/F1-PASTE.md`) on top of the F1 correction (`reports/F1-CORRECTIVE.md`); B differs from A only in its version. Each has its record (`.json`) beside it. Earlier pairs: 0.1.2 `31749b7` and 0.1.3 `e1a65f3` (before the paste correction) in `Gus-F1-session\superseded-paste-defect\`; 0.1.0 `46b929e` and 0.1.1 `ec92761` in `superseded-before-correction\`. Don't use them.

They install "Gus Test" for you only, into `%LOCALAPPDATA%\Gus Test`, with its notebook in `%LOCALAPPDATA%\io.github.stockol.notebook.test`. That folder has been cleared for the session (earlier automated test data was moved, not deleted, to `io.github.stockol.notebook.test.kept-20261212`; the notebook from the first attempt, with the paste incident, to `io.github.stockol.notebook.test.paste-incident-20261212`, where it stays as evidence).

**Resuming after the paste defect (12 Dec 2026).** The first attempt, with 0.1.2, passed steps 1–3 and the typed part of step 4, and stopped when pasting made the window flicker and stop responding (`reports/F1-PASTE.md`). Those results stand. Gus Test 0.1.2 is still installed, so resume like this, then carry on from step 5:

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| R1 | Run installer **A** (0.1.4) over the installed Gus Test (accept reinstall or update). Open Gus Test | It opens on Today, on an empty notebook | Install of the corrected build |
| R2 | Settings → About this build | "Gus Test", version 0.1.4, built from `dca0a55`, test build | Right build |
| R3 | Copy the six lines of the recipe below (select them here or in Notepad, Ctrl+C). Library → **New preparation…** → *Session beurre blanc* → answer the one question → **Create and edit**. Click "Add ingredient" and press **Ctrl+V** | Six rows straight away, each showing its own line, in order: the last row reads *salt and white pepper, to taste* (not the first line again). "Saved" appears. No flicker | Multiline paste |
| R4 | Once it says Saved: press Tab, click a row and press ↑ and ↓, open one row's Details (•••) and close it, then click "Add ingredient", type a letter and delete it with Backspace | Every key and click acts at once; the window never greys out or says "Not Responding" | Responsiveness after saving |

**If the window flickers or stops responding again**: don't close it straight away. Note the time, whether the title bar says "(Not Responding)", whether the mouse pointer is busy, and whether other programs still respond. Wait about a minute (does it recover?), then close it. Don't open Gus Test again until I've copied its folder. Neither installer is signed: Windows SmartScreen will say "Windows protected your PC". Choose **More info → Run anyway**.

**The recipe to type** (synthetic):

```
50ml white wine vinegar
50ml dry white wine
2 large shallots, finely chopped
1 tbsp double cream
200g salted butter, cubed and left to soften
salt and white pepper, to taste
```

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| 1 | Run installer **A**. Then open **Gus Test** from the Start menu | It installs without questions about other users; Gus Test opens on Today | Install |
| 2 | **Before touching anything else**, press **Tab** once. Then press **Enter**, then **Tab** again | The first Tab shows "Skip to content" with a clearly visible focus ring. Enter jumps past the sidebar: the next Tab lands on something in the page's content, not in the sidebar | G-1 |
| 3 | Settings → About this build | "Gus Test", version 0.1.4, built from `dca0a55`, test build | Right build |
| 4 | Library → **New preparation…** → name it *Session beurre blanc* → answer the one question → **Create and edit**. Type the recipe into "Add ingredient", pressing Enter after each line, without waiting | Every line is there as typed; "Saved" appears | F1-16: write |
| 5 | Press **Ctrl+N** | A second Gus window opens | F1-16, G-2 |
| 6 | In the **second** window: Library → *Session beurre blanc*, then Edit, and add `1 tsp chives, chopped` | It shows the same recipe; the chives line saves. Within a moment the **first** window shows the chives line too, without reloading | F1-16: two windows |
| 7 | Click back and forth between the two windows, then use **Alt+Tab**. In each, type a letter into a search box or an empty "Add ingredient" (then delete it) | The window you click or Alt+Tab to comes to the front and receives your keys; the other doesn't. Each keeps its own page and scroll position | G-2 |
| 8 | Close the second window (its ×), then the first | Both close promptly; no Gus Test is left in the taskbar | F1-16: close |
| 9 | Run installer **B** over it (it may ask to reinstall or update: accept). Open Gus Test again | Settings → About: version 0.1.5, revision `05fb624`. *Session beurre blanc* is there with all seven lines, including the chives | F1-16: update, reopen |
| 10 | Settings → **Back up now** → save as `session-backup.zip` in `Downloads\Gus-F1-session\`. Then **Check a saved backup** → choose that file | "Backup saved as session-backup.zip in … s", then "session-backup.zip is complete and can be restored" | F1-16: back up |
| 11 | Add one more line to the recipe: `AFTER THE BACKUP` | It saves | Sets up the restore |
| 12 | Press Ctrl+N for a second window. In the first: Settings → **Restore from a backup** → **Choose backup and restore** | Refused: "Close Gus's other windows first…". Nothing changes | Restore safeguard |
| 13 | Close the second window. Again: Restore from a backup → Choose backup and restore → `session-backup.zip` | Gus starts again and says "Restored from session-backup.zip: … The notebook as it was before is kept…". The recipe has the chives line and **not** `AFTER THE BACKUP` | F1-16: restore |
| 14 | **Free use, about 5 minutes.** Move around the Library, write or edit another short recipe of your own invention, open another window, close Gus and open it again | Whatever you notice: speed, focus, anything that felt wrong or right | Experience |
| 15 | Close Gus Test. **Don't uninstall yet** | | |

**Afterwards**: tell me each step's result (pass, fail, or what happened instead) and anything else you noticed. I'll then read the session notebook and the backup, and compare them with what you report (F1-16), before anything is removed.

**Clean-up** (after the comparison, not before): Settings → Apps → Installed apps → *Gus Test* → Uninstall (or run `%LOCALAPPDATA%\Gus Test\uninstall.exe`). I then remove the session notebook, with your OK, and put the earlier test data back where it was.

**Status at 12 Dec 2026**: first attempt (0.1.2): steps 1–3 passed, typed entry in step 4 satisfactory, paste saved everything but the window flickered and stopped responding; suspended (`reports/F1-PASTE.md`). Resume with R1–R4, then steps 5–15.

## 15. F2 W8 focused session on Windows (F2-Q8, F2-16)

**About 40 minutes**, at the desk, in front of the screen, **only once Louis has agreed to it** (W8 directive §7). Synthetic data only: the library fixture, and the words below. Everything that could be checked validly off-screen was checked first (`reports/F2-W8.md` §2); this session covers what can't be: the real keyboard layouts and input method, the real clipboard, real window activation, and Narrator as heard.

**Build**: the recorded W8 test build `1aa90ac` (installer `Gus-Test_0.1.5_x64-setup-1aa90ac.exe`, SHA-256 `cee891d34fc854dc5dfaf90877cf4a4e895e9cedf456e13835aeaee25bdce8de`; its program `.builds\src-1aa90ac-20261214231936\target\release\gus.exe`, SHA-256 `2b3588d0f127007f7bcd1cd068d512e429b39cc66c471d3befc212bc5b7bd6df`), run straight from that folder, **not installed**. Its notebook is a session folder of its own, `F:\gus-w8-session\notebook`, prepared beforehand with the synthetic library fixture; the Gus Test installation and its notebook (which hold the retained F1 session notebook) are not used or touched. Open it with `F:\gus-w8-session\open-gus.cmd` (it sets `GUS_DATA_DIR` and the WebView2 folder to the session folder, then starts the build).

**Before the session** (done 14 Dec, nothing changed): the original settings are recorded in `F:\gus-w8-session\original-settings` (the keyboard list, exported as `language-list.xml`; Narrator's and accessibility's user settings as `.reg` exports). The keyboard list was *English (United Kingdom)* with **United Kingdom** and **United Kingdom Extended** already installed. The session notebook was prepared hidden: the recorded build reported `F:/gus-w8-session/notebook` as its data folder (test build, `io.github.stockol.notebook.test` identifier, test hooks), with the synthetic library fixture restored and Example Kitchen chosen; no Gus process was left running.

**Temporary settings**, added at the start and removed at the end:
- One keyboard: *Japanese → Microsoft IME* (Settings → Time and language → Language and region → Add a language; untick the optional extras: only the keyboard is needed). UK Extended is already there. Switch with **Windows + Space**.
- Narrator, for part B only: **Windows + Ctrl + Enter** on and off. No Narrator setting is changed.

**Running order**: settings recorded (done) → open `open-gus.cmd` → part A (about 20 min) → part B with Narrator (about 15 min) → Narrator off, Gus closed → `F:\gus-w8-session\restore-settings.ps1` puts the keyboard list back exactly as recorded (checked by a dry run against the recording) → the notebook copied as evidence → comparison and report. Stop at any point if asked; no live debugging during the session: anything unexpected is noted and the session moves on.

**Evidence kept**: the session notebook (`F:\gus-w8-session\notebook`, outside Git), copied as it was at the end before anything else opens it, and Louis's result for each step. Afterwards I read the saved notebook and compare it with what is reported (the exact characters typed, pasted and corrected). No screen recording. **If the window flickers or stops responding**: §14's instructions apply (note the time and what the title bar says, wait a minute, don't reopen until the folder has been copied).

**Restoring**: close Gus; Narrator off; run `restore-settings.ps1` (or remove Japanese in Settings → Time and language → Language and region), leaving the list as recorded; the session folder stays as evidence until the review, then is removed with your OK. Nothing is installed or uninstalled.

### A. Typing, pasting and windows (no Narrator), about 20 minutes

Library → *Romesco sauce* → **Edit**. In "Add ingredient":

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| A1 | Switch to **United Kingdom Extended**. Type `200ml cr`, then the **`** key (left of 1, a dead key on this layout), then `e`, then `me fra`, then **AltGr + 6** (the circumflex dead key), then `i`, then `che`. Press **Enter** | The row reads `200ml crème fraîche`, nothing doubled; Enter moves to a new row | A1 |
| A4 | Switch to **Japanese** (if A shows by the clock, **Alt + `**). Type `1l dashi`, *wait five seconds*, press **Space**, then **Enter** | The underlined word survives the wait and becomes Japanese once (for example 出汁). The first Enter only ends the composition; the row doesn't move on until you press **Enter again**. Switch back to your own keyboard | A4 |
| A4b | In "Add a step" (Method), type `Warm the `, switch to Japanese, `dashi`, **Space**, **Enter**, switch back, type ` gently`, then **Enter** | The first Enter only ends the composition; the second adds the step, reading `Warm the 出汁 gently` | A4 |
| A7 | In a web page or a document, select two or three words that are bold or coloured; **Ctrl + C**. Click "Add ingredient" and **Ctrl + V** | The words, plain, with no formatting | A7 |
| A6 | Copy these three lines (from this page or Notepad) and paste them into "Add ingredient": `2 shallots, finely chopped` / `1 lemon, juiced` / `50g butter, cold` | Three rows, your exact words, in order; "Saved" appears; no flicker | Paste |
| A8 | Press **Ctrl + N** for a second window; in it, open *Hollandaise*. Back in the first window, click in the middle of `2 shallots, finely chopped` (just after the `2`). **Alt + Tab** to the second window, then back | The caret is where it was. Type `large ` : it goes there, giving `2 large shallots, finely chopped` | A8, G-2 |
| A9 | In the second window: Hollandaise → **Edit**, add `1 tsp Dijon mustard`. Meanwhile, in the first, keep typing a new row: `salt, to taste` | Each window's typing goes only to it; nothing typed is lost or moved, and the first window never jumps or loses its caret while the second saves | Multiwindow |
| A10 | Keyboard only, in the first window: **Tab** to "Add a step", type `Season`, **Tab** to "Add step", **Enter** | The step is added, and the focus stays in the step box (you can type the next one), never jumping to the top of the page | 06B.3 §4 |
| A11 | Open a row's Details (•••) with the keyboard; **Tab** to *Move up*, **Enter** until the row is first | The focus moves to *Move down* once *Move up* can't be used; it never disappears | 06B.3 §4 |
| A12 | Drag the window narrower until the list folds away while the caret is in a row, then wider | Still typing in the same row, caret in place, nothing lost | Composition |
| A13 | Close the second window. Wait for "Saved" | | |

### B. Narrator, about 15 minutes

Narrator on (**Windows + Ctrl + Enter**). Keyboard only; try not to look at the screen. *Caps Lock* is Narrator's key.

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| B5 | **Ctrl + N** for a second window; open *Hollandaise* in it. **Alt + Tab** between the two | It says which window you're in: the record's name (*Editing Romesco sauce*, *Hollandaise*) | B5 |
| B6 | In the editor, Tab to the empty row. Type `3 eggs`. **Shift + Tab** to the rows before | Each row says what it is *and its words* | B6 |
| B7 | In `2 large shallots…`, use the arrows to move and change `2` to `4` | Letters are spoken as you move | B7 |
| B8 | Open that row's Details; find *Remove ingredient* | It says *which* ingredient it removes. (Don't press it) | B8 |
| B9 | Put the caret mid-row. **Alt + Tab** away and back | You're in the same row, and it says so | B9 |
| B10 | Scan mode on (**Caps Lock + Space**). Press **H** several times, then scan mode off | It moves by heading, the screen's main heading first, then *Ingredients*, *Method* and the rest | B10, one main heading |
| B11 | On a row, **Caps Lock + Ctrl + K** (the word), then **Caps Lock + J** (the line) | It reads the word and the line | B11 |
| B12 | Go to the Library (from the sidebar). Tab to *Search the Library*, type `butter` | You can tell that results came (*N results*) | B12 |
| B13 | Read through the results | Each says what it is (ingredient, product, preparation…) and why it was found (*Also called*, *Method*, *Tag*); you can tell them apart | B13 |
| B14 | Narrator off. Close both windows | | |

Tell me each step's result (pass, fail, or what happened instead) and anything else you noticed.

## 16. F10 stage B: the release candidate on Windows (D180; sitting 1 approved by D181; sitting 2 waits for its own approval)

**Two sittings of about 45 minutes**, at the desk, in front of the screen, each only once Louis has agreed to it. Everything that could be checked hidden was checked first (stage A, `reports/F10-STAGE-A.md`). These are what can't be: the real installer and SmartScreen, the real microphone and its permission, the camera and dictation, real input methods and Narrator, sleep and restart, and the transfer wording read as a chef would. Synthetic data only.

**Builds** (recorded, release candidate `23f1df2`, version 0.2.0):

| Installer | sha256 | Installed program sha256 (as packaged) |
| --- | --- | --- |
| `Gus-Test_0.2.0_x64-setup-23f1df2.exe` (Gus Test) | `08e39bfe5e4019e46d758797fe0afd6e82357eed2faf328cb86fc8c6279f9687` | `7729694185e6fe43b14f1eb22c44432c1784b6729c4a58a8fed50c9e0110e7f4` |
| `Gus-Development_0.2.0_x64-setup-23f1df2.exe` (Gus Development, for G-6 only) | `f2ea5a0168ecb981863e790881be7beab6c408b87c30d0a847e0f30934d228f1` | `5607fb104bfaddf20c2be0f58ad59df6d407a23857312f01f9972742b3599b09` |

Each record (`.json`) is beside its installer in `.builds\`. The production installer of the same revision is **not** used in stage B (stage C, separately approved).

**Installation changes**:
- Sitting 1 installs Gus Test, and sitting 2 installs Gus Development (G6), for you only, into `%LOCALAPPDATA%`.
- Both are uninstalled at the end of sitting 2, unless you'd rather keep Gus Test for the trial's restore drill (M-6).
- `%LOCALAPPDATA%\io.github.stockol.notebook.test` is empty now (checked 15 Dec). The production folder doesn't exist and isn't created.

**Settings recorded before and restored after**:
- Microphone privacy ("Let desktop apps access your microphone"), read before sitting 1 and put back after it.
- The keyboard list, as in §15 (Japanese added for A4 only, then removed by `restore-settings.ps1`).
- Nothing else is changed.

**The second "device"** for the transfer steps is the same release candidate program run from its build folder with its own data folder, `F:\gus-f10-session\other\` (`open-other.cmd`), as §15 did. It isn't installed.

**Prepared (15 Dec, nothing changed)**:
- `F:\gus-f10-session\original-settings`: the keyboard list (`language-list.xml`: *English (United Kingdom)* with United Kingdom and United Kingdom Extended) and the microphone and camera privacy values (`privacy-values.txt`: all **Allow**), read only.
- `F:\gus-f10-session\w8\notebook`: prepared hidden by `prepare-f10-session.mjs`; the candidate's test program reported that folder as its data folder (test build, `io.github.stockol.notebook.test`, test hooks), with the synthetic library fixture restored and Example Kitchen chosen. No Gus process was left running.
- **Corrected the same day**: a notebook restored on a new installation is read-only until editing is taken there (F9), which would have stopped W1 at its first step. Editing authority was taken in it through Settings → Transfer (`w8-authority.mjs`), and *Romesco sauce* offers **Edit**.
- `restore-settings.ps1` compared against the recording without applying it: they match. `F:\gus-w8-session` is untouched.

**Evidence kept**: both notebooks are copied as they are at the end of each sitting, before anything else opens them. Afterwards I compare them with what you report (the exact characters typed, the recordings and photos kept, the restored records). No screen recording. **If a window flickers or stops responding**, §14's instructions apply.

### Sitting 1 (about 45 minutes)

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| I1 | Run the Gus Test installer. SmartScreen: **More info → Run anyway** | It installs for you only, and opens on Today, on an empty notebook | M-3, install |
| I2 | Settings → About this build | Gus Test, 0.2.0, built from `23f1df2`, test build | Right build |
| C1 | Capture → **Record a voice note**. When Windows or Gus asks for the microphone, **Allow**. Say "pickled shallots, twenty-four hours" and stop | The recording is kept; play it back from the Inbox and hear it | Microphone, real |
| C2 | Settings (Windows) → Privacy → Microphone: turn **desktop apps** off. Capture → **Record a voice note** | Gus says the microphone isn't available and why, and keeps nothing broken. Turn it back on (as recorded before) | Permission denied |
| C3 | Capture → **Take a photo** → take or choose a photo (the Windows dialog) | The photo is kept as the original; open it from the Inbox | Camera or file |
| C4 | Capture → in the words box, **Windows + H**, say "herb oil, strain through muslin" | Windows' dictation types it; Keep. The words are kept exactly as typed | Dictation |
| W1 | Close Gus Test. Open `F:\gus-f10-session\w8\open-gus.cmd` (the same program with a notebook prepared beforehand from the synthetic library fixture, as in §15). Do §15 part A (A1 to A13) | As in §15 | W8 A items (D173) |
| W2 | In the same window, §15 part B (B5 to B14), with Narrator. Close it afterwards | As in §15 | W8 B items (D173) |

Afterwards: Japanese removed (`F:\gus-f10-session\restore-settings.ps1`, made from §15's), the microphone setting confirmed as recorded, and both notebooks copied (Gus Test's and `w8\notebook`).

**Sitting 1 results (16 Dec 2026)**: I1–I2, C1–C4, A1, A4, A4b, A6–A13 and B5–B14 all **reported passed**; W1 and W2 were confirmed collectively. How far the notebooks support each:
- **Corroborated**: I1, I2, C1, C3 (file, not camera), A1, A6 (done in Gus Test's notebook).
- **Reported only** (the step leaves nothing to check): C2, C4, A11–A13, B5, B6, B8–B14.
- **Not corroborated** (the step normally leaves something, and it isn't there): A4, A4b, A7–A10, B7. Not a failure; to be explained or repeated.
- **Settings**: keyboard list, microphone and camera exactly as recorded. Both notebooks preserved.
- **Correction to C3**: on a desktop computer the button is **Add photo or file…**; **Take a photo** appears only on a touch device.

Observations, causes and proposed corrections: `reports/F10-STAGE-B.md`.

### Sitting 2 (about 45 minutes)

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| S1 | With Gus Test open on a recipe, put the computer to **sleep** for 5 minutes; wake it | Gus is as it was. Nothing was saved twice, and nothing says time passed working | G-3 |
| S2 | Close Gus Test. **Restart Windows**. Open Gus Test | The notebook is as before | G-4 |
| R1 | Settings → **Back up now** to a USB stick (or another folder) | It says where it was saved, and when | Backup |
| R2 | Settings → **Check a saved backup**, choosing that file | It says the backup is complete and readable | Verify |
| R3 | Add a capture "after the backup". Settings → **Restore from a backup** → that backup; read the warning; agree | The notebook is the backup's (the capture is gone), and a recovery copy is listed | Restore drill |
| R4 | Settings → Recovery copies → **Put back…** the copy made by R3 | The capture "after the backup" is back | Put back |
| T1 | Settings → Transfer → read the statement, confirm, **Hand over editing** to a file | It says this device is read-only now, and shows recipes still | Handover wording |
| T2 | Open `open-other.cmd`; in that window, Settings → Transfer → **Receive** the file | It receives it, restarts and shows a code | Receipt |
| T3 | Back in Gus Test: type the code | It confirms, and stays read-only | Confirmation |
| T4 | In the other window: change a capture's words, **Hand over** back. In Gus Test: **Receive** it | The change is there; Gus Test edits again; the other is read-only | Hand-back |
| T5 | Read each message of T1 to T4 again, as a chef would on a busy evening | Note anything unclear. This is a usefulness check, not a pass or fail | Wording |
| G6 | Install Gus Development; open it beside Gus Test | Each shows its own name and folder in Settings → About; a capture in one isn't in the other | G-6 |
| U1 | Uninstall Gus Development (and Gus Test, unless kept for M-6) | Each is removed from the Start menu. Its notebook folder stays (Windows leaves it) | Uninstall |

Tell me each step's result (pass, fail, not done, or what happened instead) and anything else you noticed. A step nobody reports on is recorded as incomplete, never as passed (D182).
