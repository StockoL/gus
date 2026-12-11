# C2.1 closed: Tauri selected

**Status**: decided by Louis with the independent reviewer, 11 Dec 2026. Recorded as **D157–D159** in `../GUS_DECISIONS.md`. **C2.1 is closed.** The next step is F1 (`../F1_PLAN.md`), which waits for its own review and authorisation.

## 1. The decision

**Tauri is the permanent technology foundation for Gus.** It keeps:
- the TypeScript culinary rules (one implementation, D146);
- a web-based interface (Preact, LooseLeaf, the approved design, D125);
- native capabilities in Rust;
- SQLite for persistence;
- the filesystem for assets: media, documents and backups.

It's a definitive development decision. There's no further prototype and no transitional application (D143).

**Flutter remains a credible alternative.** Not selecting it isn't a finding that it can't support Gus.

## 2. The evidence it rests on

| Ground | Evidence | Kind |
| --- | --- | --- |
| The tested culinary rules are kept | W9: the step reader matched the reference in every case, by running the same code (`../reports/06B.2-4.md`); S0–S2.1's domain code needs no port | Automated, desktop |
| Text editing and accessibility on Windows | Louis's session: A1–A6, C1–C4, B10, B11 and B14 passed (`../reports/06B_DESKTOP_RESULTS.md`). The automated tree offers headings and text reading | Manual by report, with the qualifications there; automated |
| Independent desktop windows | One process, several web views, one database. W3.4 (the same draft in two windows) and W4.5–W4.6 passed (`../reports/06B.3.md`) | Automated, desktop |
| PDF reading | pdf.js's own viewer; C1–C4 passed by hand | Manual by report; automated (`../reports/06B_PDF.md`) |
| Large files | Through the page, 100 MB crashed it. Through Rust: restore 500 MB in 5.4 s, back up 500 MB in 1.8 s, about 240 MB of memory (`../reports/06B-FOLLOWUP-2.md` §2) | Automated, desktop and emulator |
| Renderer death | Windows: the page reopened by itself, 10 of 10. Emulator: it reopened three times in a minute, then stopped, with the right screen and part-written words back (`../reports/06B.2.md`). The built package was checked to contain the recovery (`../reports/D146_COMPLETION.md`). In 06B.1, Android didn't let it reopen from behind another app | Automated; **Android on the emulator only** |
| Less to re-implement and verify | Keep against redo: about 2.5–3 units less to FPU (`../FPU_RECONCILIATION.md` §8.5) | Estimate |

## 3. What is not shown

None of these is inferred. Each is carried into F1's plan or a later acceptance.

- **No physical Android evidence of any kind.** D158 defers it (§4). Emulator results are never presented as device results.
- **How often the renderer dies in long use on a real tablet** is unknown. Recovery is shown; frequency isn't.
- **Tauri depends on the device's Android System WebView**, which the user or the manufacturer updates (`../reports/06B-FOLLOWUP-2.md` §3). Behaviour can change without a Gus release.
- **Apple**: nothing. D145's feasibility check on physical Apple hardware is still required for final confirmation.
- **Desktop checks left out of Louis's session**: Tauri has 15 of 28 untested. These are A7, A8, C5, C6, B1–B9, B12 and B13.
- **W6.1 and W6.2**: keyboard alone on A1–A3 passed in automated tests (`../reports/06B.3.md`). A4 by keyboard, and A1–A4 with Narrator, have no evidence.
- **Two minor Tauri defects, not fixed**: keyboard focus is lost when a pressed button becomes disabled, and the service screen has no main heading (`../reports/06B.3.md` §4).
- **Selecting text across apps by hand (W3.7)**: only C1 and A5 were checked, and only in the book and the editor.
- **A1 and A4 keep their qualifications.** A1 is supported only in part by the saved data. A4 is neither supported nor contradicted.
- **The desktop builds tested had no build record made at the time.** They match `8e161a3` only by reconstruction.
- **Buildable by someone else (D146)**: reconstruction was shown on this machine; an independent reconstruction is deferred.

## 4. Physical Android: deferred, not waived (D158)

D145 asked for physical Android evidence before provisional selection. **Louis accepts the architectural and rework risk of starting permanent Tauri development without it.** D145's rationale stands and is kept in the register; D158 amends only its timing.

- It no longer blocks selection or permanent implementation.
- **It's done at the earliest practical opportunity**, on suitable hardware with authorised access. Development doesn't depend on the borrowed tablet (`06B5_PROPOSAL.md` is kept, but is no longer a dependency).
- No hardware purchase is authorised.
- **It's mandatory before the applicable Android release and professional adoption.** Sustained service reliability (W1.9, a four-hour session on a physical tablet) is shown before professional service use.
- The existing thresholds stand (`06B_SPECIFICATION.md` W1, W6.3, W7, W8.2) unless separately amended.
- **Recorded risk**: physical testing may reveal an unacceptable architectural limitation. Examples are renderer death too frequent to work with, a WebView defect without a workaround, or lifecycle behaviour that loses work. Substantial rework would follow, up to replacing the foundation.

## 5. Closed without resolution

These Flutter questions are closed. Their findings and uncertainties stay in the reports for reference.

| Question | Where it stands | Kept in |
| --- | --- | --- |
| B10: headings for Narrator | Traced to Flutter's Windows accessibility layer (`kHeader`, heading level unused); not checked against 3.50.2 exactly; landmarks untested | `../reports/06B_DESKTOP_RESULTS.md` §4 |
| Double-click in pdfrx | Real input worked; the automated test used synthetic events; the cause isn't shown | Same, §3; `../reports/06B_PDF.md` |
| Selection across pages | Copy left a gap; the selection read directly joined the words; whether both hold isn't shown | Same |
| Extending a selection by keyboard | Failed (automated); not tested by hand | `../reports/06B_PDF.md` |
| Flutter typing by hand (W3.7, W3.8) | Untested | `../reports/06B_DESKTOP_RESULTS.md` |

## 6. What's preserved

**Kept, unchanged**: the experimental implementations, reports, fixtures and reproducibility evidence. They may be needed as regression references, or if a material architectural problem appears later. **They aren't modified to address any finding.**

| What | Where |
| --- | --- |
| Experiments: Tauri, Flutter, web, harnesses, build script, results, build records | `F:\gus-06b` (local Git, `2cd6e79` and later; no remote) |
| The clean reconstruction | `F:\gus-06b-clean` |
| Reports, specification, fixtures | `docs/gus/c2.1/`, `docs/gus/reports/` on `gus` |
| The accepted web application, as the behavioural reference | `e84e318`; tags `gus-s1-accepted`, `gus-s2-accepted` |

`F:\gus-06b` exists only on this disk. A second copy is proposed in `../F1_PLAN.md` (decision L-5).

## 7. Reopening

**Technology selection is reopened only on substantive new evidence.** Examples: physical Android or Apple testing that shows an unacceptable limitation of the kind in §4, or a mandatory requirement Tauri demonstrably can't meet. A preference, a new framework release or an untested possibility isn't enough. **No further comparative experiments, framework investigations or speculative evaluations** are planned.

## 8. Transferred requirements

The checks still outstanding for Tauri, and the service regression found in Louis's session, are now requirements of the permanent implementation. Each has a step and a release (`../F1_PLAN.md` §8; `../GUS_ROADMAP.md` §11).
