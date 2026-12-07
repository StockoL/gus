# Candidate: Flutter and Dart

**Status**: desk evidence, 7 Dec 2026. Nothing was installed, built or measured. Not a selection.

Labels: **Documented** (official source), **Reported** (issue or third party), **Inferred**, **Unverified**. Bracketed numbers refer to Sources.

## 1. Status

- **Documented:** latest stable is Flutter 3.50.2 (4 Dec 2026) with Dart 3.14.2; 3.50.0 shipped 11 Nov 2026 [1]. At least four stable releases a year are planned [2].
- **Documented:** supported versions [3]. There is no stable/beta label per platform on that page; all five are "supported".

| Platform | Supported | CI-tested |
|---|---|---|
| Windows (x64, Arm64) | 10, 11 | 10 |
| macOS | 12 to 27 | 15, 26 |
| iOS | 15 to 27 | 18, 26 |
| Android | API 24 to 37 | API 24 to 37 |

  iPadOS is not listed separately.
- **Governance. Reported:** at Google I/O in May 2026, Canonical became lead maintainer and "strategic steward" of Flutter desktop on Windows, macOS and Linux [4]. **Documented:** Google's roadmap still covers the core, with Material and Cupertino being split into separate packages [2]. **Inferred:** this could mean more focus, or Google stepping back from desktop.
- **Breaking changes. Documented:** 31 migration guides across 3.38, 3.41, 3.44, 3.47 and 3.50 (6, 5, 9, 3, 8) [5]. 3.50's move to `material_ui`/`cupertino_ui` touches ordinary apps.

## 2. Multiple windows

**Not available on stable: the largest gap against the requirements. No stable date was found.**

- **Documented:** in the 3.50.2 source, `enable-windowing` is available on the master channel only [6]. The API file says not to use it in production or published packages, and that it will break "even in patch" releases [7]. The 3.50 announcement still says "experimental" [8].
- **Documented:** on `main`, regular, dialog, tooltip, popup and satellite windows share one widget tree, so shared state is direct [9].
- **Reported:** 39 open multi-window issues, including a parent window left permanently disabled (#195949), `integration_test` unable to test secondary windows (#195919), and every widget test failing on Windows with the flag on (#192612). Maintainers don't plan global window positions; they intend automatic restoration [10].
- **Stable workaround. Documented:** `desktop_multi_window` 0.3.1 gives each window its own engine, with messages between them and plugins registered by hand in native code [11]. **Inferred:** no shared memory, so windows must synchronise through SQLite and messages.
- **iPadOS. Documented:** "Flutter doesn't fully support multiple scenes yet" [12].

## 3. Text editing, IME and input

- **Documented:** Flutter draws its own text fields. IME fixes are still landing: 3.50 preserved the Windows composing range and fixed a macOS text-input crash [13].
- **Reported:** 65 open Windows and 55 open macOS text-input issues (label counts, some are web or feature requests) [14]. Relevant to this app:
  - Windows: no IME reconversion (#74547), on-screen keyboard misbehaving on touch tablets (#99050), dictation tools not detecting fields (#182876).
  - macOS: no text replacements (#145122) or Writing Tools (#150453).
- Undo, paste and compact-row editing quality: no evidence found either way.

## 4. Accessibility

- **Documented:** official guidance names TalkBack, VoiceOver (iOS and macOS), and Narrator/NVDA on Windows [15]. No per-platform conformance claim was found.
- **Reported:** open gaps, some old and none re-tested [14]:

| Platform | Open issues |
|---|---|
| Windows (39 labelled) | UI Automation support still open since 2021 (#94782); arrow-key movement in text fields not read (#95556); inconsistent reading while editing (#103464); accessibility-tree errors and crash (#182444, #175041) |
| macOS (29 labelled) | VoiceOver doesn't follow Tab or announce field labels (#191001, P2); cursor jumps after a dialog closes (#191013); disabled buttons invisible (#197487) |
| iOS | VoiceOver focus defects fixed in 3.47.7 [16] |

- **Inferred:** desktop screen-reader text editing is a credible WCAG 2.2 AA failure for an editing-heavy app.

## 5. Persistence


- **Documented:** `drift` 2.35.4 (8 Nov 2026, MIT) and `sqlite3` 3.9.3 (6 Dec 2026), both current [18][19]. The older `sqlite3_flutter_libs` and `sqlcipher_flutter_libs` are end-of-life: use build hooks.
- **Documented:** SQLite is bundled with FTS5. WAL, background isolates and read pools are supported; WAL is set by the app [20]. `synchronous` is an ordinary pragma (**Inferred**).
- **Documented:** encryption at rest through SQLite3MultipleCiphers or SQLCipher builds [21].
- **Documented:** generated step migrations with migration tests [22].
- **Refusing a newer schema: not automatic.** **Inferred** from drift's source [23]: after opening, it stamps the app's own version on any database whose version differs. The app must check `from > to` and throw.

## 6. Background work and lifecycle

| Need | Finding |
|---|---|
| Work while open | Isolates on all platforms (**Documented** for drift [20]) |
| Work when closed | `workmanager` 0.10.10: Android WorkManager, iOS BGTaskScheduler; macOS only while running; **no Windows** (**Documented** [24]) |
| iOS long jobs | OS decides when and how long: an OS limit, the same for every candidate (**Inferred**) |
| Timers with notification | `flutter_local_notifications` 23.0.4 on all five. iOS keeps 64 pending; Android needs exact-alarm permission; Windows has no repeats and needs MSIX for cancelling (**Documented** [25]) |
| Screen awake | `wakelock_plus` 1.8.2 |
| Process death | Built-in restoration is opt-in and capped at about 1 MB on Android (**Documented** [26]). Service mode should rely on SQLite |

## 7. PDF and EPUB

- **PDF, good. Documented:** `pdfrx` 3.4.2 (7 Dec 2026, MIT, PDFium) covers all five platforms; its engine package extracts page text [27].
- **EPUB, weak. Documented:** `flutter_epub_viewer` 2.2.1 wraps epub.js in a web view and lists no Windows support [28]. `epub_view` 3.3.0 is native-drawn (not examined). `epubx`, a parser, dates from June 2023. **Inferred:** a self-written EPUB reader may be needed.

## 8. AI

- Local: `flutter_gemma` is discontinued, replaced by `flutter_edge_ai` 2.8.0, covering all platforms under its old name [29]. `llama_cpp_dart` 0.2.2 also exists. **Inferred:** immature and fast-changing.
- External: plain HTTPS; no framework obstacle (**Inferred**).

## 9. Touch, startup and rendering on modest Android

- **Documented:** Impeller is the default on API 29+, using OpenGL where Vulkan is missing; an Android opt-out is still documented [30], while the roadmap removes Skia on Android 10+ [2]. **Reported:** the engine already logs the opt-out as deprecated (#195767).
- **Reported:** others' measurements, not reproduced:

| Issue | Device | Claim |
|---|---|---|
| #195767 (P1, Nov 2026) | Android 11 **tablet**, Mali-G31, no Vulkan | About 2x Skia's raster time, unchanged on master |
| #197281 (P2, Nov 2026) | OEM **tablet**, PowerVR BXM-4-64, Flutter 3.47.9 | 1.3 to 1.9x slower than Skia; a real app at about 30 FPS against 60 |
| #195424 (Oct 2026) | Mali-G57, OpenGL | No frames after returning to the foreground |
| #197700 (Dec 2026) | PowerVR GM9446 | Decoded images drawn empty |
| #175577 | Android | Slow cold and warm start |

- **Inferred:** these threaten live service but are device-specific, so **the tablet model matters**.
- Windows: Impeller became the default in 3.47 [30]; slow start (#191860) and slow running (#191353) are open. Skia can still be chosen, but not permanently.
- Lost taps, hours-long sessions: no evidence found.

## 10. Workflow on Windows without a Mac

- **Documented:** Windows builds need Visual Studio with the C++ desktop workload [31]; Android needs its SDK. Total disk size: not established.
- Hot reload on Windows and Android: yes. The official iOS setup is Xcode on a Mac [32].
- **Documented:** Codemagic gives individuals 500 free macOS M2 minutes a month, then $0.095 a minute [33]. **Reported:** signing can be automated there, with a $99 Apple membership [34].
- **Not possible without a Mac** (**Inferred**): hot reload or debugging on the iPhone/iPad, Simulator, Instruments, Accessibility Inspector, local macOS runs. A cloud Mac covers some, but not a locally attached device.

## 11. Testing

- **Documented:** unit, widget and `integration_test` on all five, plus Firebase Test Lab [35]. Widget tests run on Windows without a device.
- **Documented:** Patrol 4.12.0 drives native UI on Android, iOS and macOS; **not Windows** [36].
- **Documented:** accessibility guideline checks cover tap size, labels and contrast only [37]. **Inferred:** screen readers need manual testing.

## 12. Distribution

- **Documented:** Microsoft Store by MSIX, or ordinary installers, with GitHub Actions and Codemagic routes [38].
- Stores for iOS, Android and macOS: standard. Direct macOS needs Developer ID signing and notarisation on a macOS runner (**Inferred**).
- Auto-update outside stores: `auto_updater` 1.0.0 (Sparkle/WinSparkle, MIT) was last published in Oct 2024 [39]: a maintenance concern.

## 13. Licensing

- Flutter, Dart: BSD-3-Clause (**Unverified** today, long-standing). Drift, pdfrx: MIT. No paid component or copyleft was found to be necessary. SQLCipher has its own licence terms [21].

## 14. Dependency risk and exit

- **Reported:** drift and sqlite3 are largely one person's work (3,799 drift commits, next 292); pdfrx likewise (1,493, next 127) [40]. Both active.
- **Exit for data:** excellent: SQLite, files and the JSON export. **Exit for code:** poor: Dart has little use outside Flutter (**Inferred**).

## 15. Reuse

| Asset | Outcome (**Inferred** unless labelled) |
|---|---|
| Domain layer (~6k lines TS) | Ported to Dart by hand; logic maps well, types and regexes need care |
| ~900 unit tests | Rewritten; cases and expectations carry over |
| JSON fixtures, seeds, export format | As is: the best check on a port |
| Design tokens | Values ported into a theme |
| CSS, LooseLeaf-UI, Preact UI, Dexie layer | Lost |

- **Running the TypeScript instead. Documented:** `flutter_js` 0.8.7 (Jan 2026, MIT, unverified uploader) runs QuickJS on Windows/Android and JavaScriptCore on Apple [41]. Cost (**Inferred**): two engines, JSON across the boundary, harder debugging, a lightly maintained dependency. Useful as a test oracle; poor as a permanent core.

## 16. Risks, advantages, exclusion and experiments

**Top 5 risks**
1. No stable multi-window, and no date.
2. Impeller defects on modest Android tablets, with the Skia escape closing.
3. Desktop screen-reader and text-editing gaps.
4. Complete rewrite in a new language, by one person.
5. Desktop stewardship moved to Canonical; key plugins have one maintainer.

**Top 5 advantages**
1. One UI and language on all five platforms.
2. Excellent SQLite: FTS5, isolates, encryption, tested migrations.
3. Good, permissively licensed PDF support.
4. Fast tests and hot reload on Windows and Android.
5. Free, permissive, frequently released.

**Would exclude it:** multiple windows required at launch on a stable channel, with separate engines unacceptable; the chosen tablet showing Impeller failures; or Narrator/VoiceOver editing failing the accessibility bar.

**An experiment must test:**
- The actual 8-inch tablet: hours of rapid taps with a durable write each, background/foreground cycles, photos, process kill.
- Two windows editing the same record on stable via separate engines, against one database.
- Method editing with Narrator and NVDA: arrow keys, undo, paste, IME, large text.
- One domain module (the step parser) ported to Dart against its fixtures, to cost the rewrite.

## Sources

All accessed 7 Dec 2026. Opened pages were read through a summarising fetch tool unless marked (raw), read directly. Issue numbers are at `https://github.com/flutter/flutter/issues/<number>`; most were read as titles only. Those opened: 30701, 191001, 191353, 191860, 195767, 197281, 99050 (some in part).

| # | URL | Supports |
|---|---|---|
| 1 | https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json (raw) | Versions, dates |
| 2 | https://raw.githubusercontent.com/flutter/flutter/main/docs/roadmap/Roadmap.md (raw) | 2026 roadmap |
| 3 | https://docs.flutter.dev/reference/supported-platforms | Platforms |
| 4 | https://www.omgubuntu.co.uk/2026/05/flutter-desktop-canonical-maintained | Canonical's role |
| 5 | https://docs.flutter.dev/release/breaking-changes | Breaking changes |
| 6 | https://raw.githubusercontent.com/flutter/flutter/3.50.2/packages/flutter_tools/lib/src/features.dart (raw) | Flag on master only |
| 7 | https://raw.githubusercontent.com/flutter/flutter/3.50.2/packages/flutter/lib/src/widgets/_window.dart (raw) | Production warning |
| 8 | https://flutter.dev/blog/whats-new-in-flutter-3-50 | "Experimental" in 3.50 |
| 9 | https://flutter.dev/blog/desktop-windowing-apis (24 Aug 2026) | Windowing design |
| 10 | https://github.com/flutter/flutter/issues/30701 and label search "a: multi window" | Multi-window issues |
| 11 | https://pub.dev/packages/desktop_multi_window | One engine per window |
| 12 | https://docs.flutter.dev/release/breaking-changes/uiscenedelegate | iPad scenes |
| 13 | https://docs.flutter.dev/release/release-notes/release-notes-3.50.0 (first half read) | Text-input fixes |
| 14 | GitHub issue search API, open issues by label (raw) | Issue counts, titles |
| 15 | https://docs.flutter.dev/ui/accessibility/assistive-technologies | Screen readers |
| 16 | https://raw.githubusercontent.com/flutter/flutter/stable/CHANGELOG.md | Hotfixes |
| 17 | https://docs.flutter.dev/ui/accessibility | Screen-reader and large-text checklist (not cited above) |
| 18 | https://pub.dev/packages/drift | Drift |
| 19 | https://pub.dev/packages/sqlite3 | sqlite3 |
| 20 | https://drift.simonbinder.eu/platforms/vm/ | FTS5, WAL, isolates |
| 21 | https://raw.githubusercontent.com/simolus3/sqlite3.dart/main/sqlite3/doc/hook.md (raw, part) | Encryption builds |
| 22 | https://drift.simonbinder.eu/migrations/ | Migrations |
| 23 | https://raw.githubusercontent.com/simolus3/drift/develop/drift/lib/src/runtime/executor/helpers/engines.dart (raw, part) | Version stamping |
| 24 | https://pub.dev/packages/workmanager | Background work |
| 25 | https://pub.dev/packages/flutter_local_notifications | Notifications |
| 26 | https://docs.flutter.dev/platform-integration/android/restore-state-android | Restoration |
| 27 | https://pub.dev/packages/pdfrx, https://pub.dev/packages/pdfrx_engine | PDF |
| 28 | https://pub.dev/packages/flutter_epub_viewer | EPUB |
| 29 | https://pub.dev/packages/flutter_gemma | Local AI |
| 30 | https://docs.flutter.dev/perf/impeller | Impeller |
| 31 | https://docs.flutter.dev/platform-integration/windows/setup | Windows tools |
| 32 | https://docs.flutter.dev/platform-integration/ios/setup | iOS tools |
| 33 | https://codemagic.io/pricing/ | macOS CI cost |
| 34 | Web search summary, pages not opened | Signing without a Mac |
| 35 | https://docs.flutter.dev/testing/integration-tests | Integration tests |
| 36 | https://pub.dev/packages/patrol | Native automation |
| 37 | https://docs.flutter.dev/ui/accessibility/accessibility-testing | Accessibility tests |
| 38 | https://docs.flutter.dev/deployment/windows | Windows packaging |
| 39 | https://pub.dev/packages/auto_updater | Auto-update |
| 40 | https://api.github.com/repos/simolus3/drift/contributors, https://api.github.com/repos/espresso3389/pdfrx/contributors (raw) | Bus factor |
| 41 | https://pub.dev/packages/flutter_js | JS engine |

Other package versions and dates came from `https://pub.dev/api/packages/<name>` (raw).
