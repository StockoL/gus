# PDF viewers compared

8 Dec 2026, Windows. Each app now uses an ordinary ready-made viewer, *as it comes*: pdf.js's own viewer (6.5.438) in Tauri, pdfrx (3.5.0) in Flutter. Same 800-page invented book. **Nothing is selected or rejected.**

**Outcome**: Flutter's viewer is no longer missing. *It is quicker and lighter; Tauri's is better at selecting, searching and describing itself.* Neither passes everything: **both mix up two-column pages**.

| | Tauri | Flutter |
| --- | --- | --- |
| Select a line, a paragraph, or backwards | Exact | Exact |
| Select a word by double-clicking | Works | **Nothing selected** in the automatic test |
| Select across two pages | Works | **Joins the last and first words**, with no space |
| Extend a selection with Shift and the arrows | Works | **Doesn't** |
| Scroll with arrows and Page Down | Works | Works |
| Two-column recipe | **Mixes the columns** | **Mixes the columns** |
| Find a word: all matches right? | Yes, 0.3–1.2 s | Yes, 2.7–3.5 s |
| Place kept, on changing screen and after restarting | Yes | Yes |
| Program start to first page, five tries | 1.4–1.8 s, *and once 7.0 s in an earlier run*; includes a fixed 0.8 s wait in the test | 0.6–0.7 s |
| Jump to a page | 24–43 ms | 29–62 ms |
| Memory open, then after long scrolling | 145, 274 MB | 84, 100 MB |
| Beside the recipe editor | Works | Works |

**What Windows' accessibility service is offered:**

| | Tauri | Flutter |
| --- | --- | --- |
| Lines of page 20 | 39 of 39 | 39 of 39, grouped under "Page 20" |
| Headings | "Book" | **None** |
| Reading by word or character | Yes | **No** |

So Flutter's page words *can* be reached, which the earlier prototype couldn't show. Whether Narrator reads them well is for Louis's session (`../c2.1/06B_DESKTOP.md`, B14).

## Limits

- **The double-click result may be the test's fault.** pdfrx's code selects a word on a *long press*. Asking it to do so on a double-click made no difference, and was removed. C2 in Louis's session settles it.
- Copying was checked inside each app, not through the real clipboard (C1, C3).
- One slow start isn't explained.
- pdfrx brought in other packages, so Flutter's dependencies grew more than Tauri's did.
- **On an older Android web view, pdf.js's standard edition didn't open**, and its compatibility edition is now used (`06B-FOLLOWUP-2.md` §3). Tauri's figures above are for that edition.
- Not tried: scanned books, forms, notes, or these checks on Android.

**Developer Mode is no longer needed.** It was used only to build the Flutter app.

**Evidence**: `node harness2/pdf.mjs tauri`, then `flutter`; `results/b6-pdf-*.json`, `.log`.
