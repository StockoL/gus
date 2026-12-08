# 06B follow-up, second part

8 Dec 2026. **For independent review. No technology is selected or rejected.** Nothing was pushed, deployed, bought or installed on the tablet.

## 1. Outcome

**Nothing found in this round rules out either candidate.** Two of Tauri's and Flutter's open weaknesses were reduced, and one new dependency was found.

| Question | Answer |
| --- | --- |
| Can Tauri handle large files? | **Yes, if Rust handles them.** Passing them through the page fails at 100 MB (§2) |
| Does Flutter have a usable PDF viewer? | **Yes, with faults** (`06B_PDF.md`) |
| Do both survive long sleep? | **Yes, on the emulator**: 30 and 120 minutes, same process, right time, nothing lost |
| Does Tauri depend on the tablet's web view? | **Yes, demonstrated** (§3) |
| Is the backup defect fixed? | Yes, with the checks asked for (§4) |

**What still decides it:**

| Uncertainty | Resolved by |
| --- | --- |
| How often Tauri's page dies in long use on a real tablet | The Pixel Tablet, *though not for a 4 GB one* |
| Whether Flutter's headings, text and editing are acceptable | Louis's desktop session |
| Apple | After provisional selection (D145) |

## 2. Tauri: files handled by Rust

Rust reads, hashes, stores and writes files a piece at a time. The page receives only the records, and **the existing TypeScript still makes every decision**.

**Windows** (one run at 500 MB; otherwise the middle of three)

| | Tauri, page | Tauri, Rust | Flutter, as built |
| --- | --- | --- | --- |
| Restore 6.4 MB | 0.58 s | 0.18 s | 0.15 s |
| Restore 100 MB | 8.4 s | **1.2 s** | 1.4 s |
| Restore 500 MB | **Page crashed** | **5.4 s** | 7.2 s |
| Back up 100 MB | **Page crashed** | **0.4 s** | 0.4 s |
| Back up 500 MB | *Not tried* | **1.8 s** | 2.0 s, *screen held up 1.1 s* |
| Import one 6 MB file | 0.46 s | 0.09 s | 0.10 s |
| Import one 100 MB file | **Page crashed** | **1.1 s** | 1.4 s |
| Most memory: restore 100 MB | 2,600 MB | **230 MB** | 290 MB |
| Most memory: back up 500 MB | – | **240 MB** | 2,500 MB |
| Longest pause of the screen, restore 100 MB | 0.8 s | 0.06 s | 0.05 s |

**Android emulator**, both optimised

| | Tauri, page | Tauri, Rust | Flutter, as built |
| --- | --- | --- | --- |
| Restore 6.4 MB | 2.3 s | **0.23 s** | 0.21 s |
| Restore 100 MB | 38 s | **0.87 s** | 1.4 s |
| Back up 100 MB | Not done in 150 s | **0.33 s** | 0.54 s |
| Most memory, restore 100 MB | *Not measured* | 500 MB | **350 MB** |

On Android, Tauri's memory includes the web view (470 MB before starting). Its restore added about 30 MB; Flutter's added 140.

**This isn't a finding against Flutter.** Its prototype reads whole files into memory because that was simplest; reading them in pieces wasn't tried.

| Also checked, Tauri with Rust | Result |
| --- | --- |
| Byte integrity | Every file identical after restore, backup and import |
| W5: round trips, 15 damaged backups, interruption, full storage | All passed, Windows and Android |
| Cancelling | Windows: stopped within 0.6 s. Android: 0.04 s. Nothing left behind; old notebook untouched |
| Killed halfway through an import | Nothing half-stored; worked the second time |
| Killed halfway through a backup | The previous backup intact |

**Complexity**: 82 lines of Rust, about 50 changed elsewhere, and two ordinary libraries (`zip`, `sha2`). No storage redesign. About 50 minutes of the 90 allowed.

**Not shown: Android's file picker.** Android hands apps an address rather than a path. Rust can ask for a document that way (about 20 lines, Android only), and Android refused it without permission, as it should. The test couldn't grant that permission, so *opening a chosen file is unproven*. Neither prototype has a picker.

## 3. The web view

On the emulator's older web view (133), **Tauri's book screen didn't open at all**: pdf.js's standard edition uses a feature that version lacks. pdf.js's own compatibility edition fixed it, and the Windows checks still pass.

Flutter carries its own engine and wasn't affected. So with Tauri:
- a library update can break an older tablet, silently, *while working on every newer device*;
- Gus would need to state a lowest web view version and test against it.

A tablet kept updated by Google Play shouldn't meet this. One that has stopped being updated might.

## 4. Backup correction (§1 of the authorisation)

| Asked for | Confirmed by |
| --- | --- |
| Regression test for the precise defect | `nestedZip.test.ts`: files containing ZIPs and each marker |
| Earlier valid backups restore | 23 of 23 |
| Byte-preserving media and documents | 15 kinds of file, compared byte for byte |
| Damaged backups still refused | 15 kinds, truncation, single-byte damage, hidden files |
| Integrity requirements kept | That code is unchanged |
| Its own local commit | `9dd3c3a` |
| Demonstrated and estimated kept apart | `BACKUP_CORRECTION.md` §2. The photo failure rates are *arithmetic, not tests* |

## 5. Sleep and reminders

The long-sleep experiment finished; it wasn't retried. **Tauri's one missed reminder after a restart stays unexplained and unresolved.** The earlier report's suggested cause had no evidence and is withdrawn.

## 6. Ready for Louis

| | State |
| --- | --- |
| Desktop session | `../c2.1/06B_DESKTOP.md`: one sequence, about 1½ hours. *The launchers first supplied didn't work; corrected and checked off-screen* |
| Pixel Tablet | `../c2.1/06B5_PROPOSAL.md`. Scripts rehearsed on the emulator without root. **Not installed: waiting for permission, the model and dates** |
| Developer Mode | **No longer needed** |

## 7. Comparison after this round

| | Tauri | Flutter |
| --- | --- | --- |
| Large files | Solved by Rust, demonstrated | Works; reads whole files as built |
| PDF reading | Better selection, search and accessibility | Quicker, lighter |
| Accessibility information on Windows | Fuller | **No headings or text reading offered**; Narrator by ear is outstanding |
| Page death | **Recovers; frequency unknown** | Doesn't arise |
| Web view version | **A dependency** | None |
| Culinary rules | Kept in TypeScript | Rewritten in Dart |
| Platform amendments (D144–D147) | Transferable skills help | Deferring macOS helps |
| Buildable by someone else (D146) | *Not shown* | *Not shown* |

## 8. Corrections made during this round

- The first Android file run compared an *unoptimised* Flutter; discarded, and kept only as `b7-files-android-times-FLUTTER-UNOPTIMISED.*`. The 38 s and 150 s page figures come from that run, whose Tauri build was optimised.
- Flutter's optimised Android build couldn't be tested at first (a missing test permission), and its test connection broke on changing screens. Both were test faults.

## 9. Effort and evidence

Logged as it happened (`effort.csv`), agent minutes since 10:35: Tauri 57, Flutter 25, shared tests and tools 28, waiting 40; reports are in the log.

| Test | Command, from `F:\gus-06b` | Results |
| --- | --- | --- |
| Files, Windows | `node harness2/files.mjs` | `results/b7-files*.log`, `b7-files-tauri-Rust-flutter.json` |
| Files, Android | `node harness2/filesa.mjs` | `results/b7-files-android*` |
| W5 | `node harness2/w5.mjs tauri`, `w5a.mjs tauri` | `results/b7-w5-*` |
| PDF | `node harness2/pdf.mjs` | `results/b6-pdf-*` |
| Sleep | `node harness2/w7s.mjs 30`, `120` | `results/b5-sleep-*` |
| Tablet rehearsal | `node harness2/tablet.mjs` | `results/b8-emulator-*` |
