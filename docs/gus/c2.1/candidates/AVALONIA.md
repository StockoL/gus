# Candidate: Avalonia and .NET (C#)

**Status**: desk evidence, 7 Dec 2026. Nothing was installed, built or measured. Not a selection.

Labels: **D** Documented, **R** Reported, **I** Inferred, **U** Unverified. [n] refers to Sources.

## 1. Status

- **D** Latest stable: **12.2.1 (1 Dec 2026)**; 12.2.0 on 23 Nov; the 11.3 line still gets patches (11.3.23, 9 Nov) [1]. 12.0 shipped 7 Apr 2026 [2].
- **D** Run by a company: 19 staff, a three-year Devolutions sponsorship and product revenue, by its own account [2]. Its website CMS was breached on 22–23 Oct 2026; it says nothing else was reached [3].

| Platform | Official support [4] | Reading |
|---|---|---|
| Windows | Tier 1 on 11 24H2+; Tier 2 on 11 22H2 and 10 22H2 | Mature |
| macOS | Tier 1 on 26; Tier 2 on 14–15 | Mature; accessibility weaker (4) |
| iOS/iPadOS | Tier 1 on 26; Tier 2 on 18 | Vendor calls mobile "the youngest of Avalonia's targets" [5] |
| Android | Tier 1 on 16 only; **Tier 2 on 12–15; Tier 3 (commercial support only) on 11 and earlier** | A cheap 8-inch tablet is likely Tier 2 or 3 (**I**) |

- **D** "Tier 1" means tested each release, not a maturity grade. Tier 2 is best effort.
- **D** 12.0's breaking-changes page has 33 sections, including new Android activity classes, iOS scenes, bindings, clipboard, and removal of the free `Avalonia.Diagnostics` [6].
- **D** .NET 10 (LTS) and 11 (STS) both end 14 Nov 2028 [7]. Microsoft's MAUI policy is shorter: 10 ends **11 May 2027**, 11 ends 9 May 2028 [8]. **I** Avalonia mobile uses the same iOS/Android workloads, so expect a forced annual upgrade there. **D** .NET 11 also replaced Mono with CoreCLR on mobile [9].
- Production mobile use: **no named, verifiable store app found**. **R** One production iOS screen-reader app is cited in an issue [10].

## 2. Multiple windows

- **D** Desktop: ordinary, stable `Window` API (owned, modal, modeless, saved position) [11]. **I** One process, so windows can share view models and one database connection layer.
- **R** Defect: on Windows, constructing a second, non-activated window breaks IME in the first (Korean; 11.3.22 and 12.1.2; open) [12]. Another IME issue concerns the candidate window after a new window [13].
- **D** iOS is single-view (`ISingleViewApplicationLifetime`); Android makes a view per activity [14]. 12.x uses UIScene internally [6], but **no evidence of multi-window iPadOS support was found**. Treat as unsupported.

## 3. Text editing and IME

- **D** Docs claim full IME on Windows, macOS, iOS and Android [15]. TextBox is drawn by Avalonia, not native (**I**: so spell check, selection and autocorrect depend on its bridge; no spell-check documentation found).
- **R** About 20 open issues have "IME" in the title, incl. macOS Korean deletion (#22811), caret desync (#23021) and repeated characters on Windows (#20036) [13].
- **R** Android, open: Samsung tablet crash with external keyboards (#17166, 2024); keyboard cursor control across paragraphs (#20852); text boxes taking focus during touch scroll (#16991) [16]. Old reports may be stale.
- **R** iPad, open: numeric keypad appears at the top-left (#22847); keyboard occlusion uses different coordinates on iOS and Android (#22268) [17].
- **D** Active fixing: iOS keyboard persisting between boxes (12.1.5); Android caret after autocorrect + Enter (12.1.2) [1].

## 4. Accessibility

| Platform | Official [18] | Evidence against |
|---|---|---|
| Windows | Full support | UIA gaps open, e.g. TabControl (#22826) [19] |
| macOS | Full support | Several open VoiceOver defects: focus moved on child changes (#22787), wrong roles, spurious groups [19] |
| iOS | Supported | VoiceOver **first shipped 12.1.2, 2 Sep 2026** [20] |
| Android | Supported | TalkBack roles and focus reporting only arrived in 12.2.0 [21] |

- **R** iOS tracker #23059 (1 Dec 2026, on 12.2.1), all open: **TextBox not exposed as a text field** (no typing echo or caret), checkbox state missing, **double-tap on a disabled control crashes the app**, escape gesture unhandled, modal background readable [10][17][22].
- **R** Android #21504, open: accessibility services querying CheckBox/ToggleButton crash the app; confirmed on 12.1.2; not confirmed on 12.2.x [23].
- **R** **OS text size**: the platform text-scaling PR #20292 is unmerged, slipped from 12.2 to "12.x", covers iOS and Windows only, and is off by default [24]. **I** The app would need its own text-size setting.
- **I** WCAG 2.2 AA-type use on iOS is **not achievable today without workarounds**.

## 5. Persistence

- **D** `Microsoft.Data.Sqlite`: WAL by pragma; its async methods run synchronously, so run it off the UI thread [25]. **I** Transactions, `synchronous=FULL` and `user_version` (to refuse a newer schema) are plain SQLite; migrations can be hand-written.
- **D** `SQLitePCLRaw.bundle_e_sqlite3` is at 3.0.5 [26]. **U** FTS5 is expected in it; not confirmed for 3.x.
- **D** Encryption: free `bundle_e_sqlcipher` is deprecated as of 3.0; the open alternative is SQLite3 Multiple Ciphers [27]. Microsoft's own page still recommends the deprecated package [28].
- **I** Large files: ordinary app-folder files; no quota or browser eviction.

## 6. Background and lifecycle

All **I** unless marked: Avalonia supplies little here; .NET bindings reach the native APIs, so it is per-platform C#.

| Need | Windows/macOS | Android | iOS |
|---|---|---|---|
| Long extraction | Process thread | WorkManager / foreground service | **OS limit**: short, discretionary background tasks |
| Timer notification | Native API | AlarmManager (exact-alarm permission) | UNUserNotificationCenter |
| Keep awake | Native API | Window flag | `IdleTimerDisabled` |
| Process death | Restore from SQLite | Same | Same |

- No built-in state restoration or cross-platform local-notification API found (**U**). Timers must come from stored timestamps in any candidate.

## 7. PDF and EPUB

- **D** Official PDF Viewer is **Pro only** [29]; its mobile support was not found (**U**).
- **D** Free: PDFtoImage 5.4.0 (MIT, PDFium) lists Android and iOS builds but flags a MAUI-on-iOS problem [30]. PdfPig (Apache-2.0, pre-1.0) extracts text; images need OCR [31].
- **D** NativeWebView is MIT since 12 [2][32]. **I** It could show EPUB HTML; no maintained EPUB reader control found.

## 8. AI

- **I** External: `HttpClient` or vendor .NET SDKs. Local: ONNX Runtime and LLamaSharp have .NET packages; mobile status **U**.

## 9. Performance

- **D, vendor only** Android, 12.0 against 11: startup 1,960 → 460 ms (**with NativeAOT**), scroll 42 → 120 fps [5]. No device or method is given. **D** Microsoft still labels NativeAOT on Android **experimental** [33], so that startup figure is not the standard build.
- **R** Open: iOS scroll jank on an iPhone 17 Pro Max, 12.1.0, no measurements [34]; 12.2.0 since added 120 Hz work [21].
- **R** Open regression: Android controls **stop repainting** under a render-priority timer, or go blank on return from a second activity such as a camera (12.0.5, 12.1.2) [35]. Directly relevant to a live timer screen with photos.
- Modest 8-inch tablet, long sessions, lost taps: **no evidence found**. **D** 12 moved touch selection to release [6].

## 10. Workflow on Windows without a Mac

- **I** Windows and Android: full local build and debugging. Footprint: .NET SDK, Android workload/SDK/JDK, IDE (several GB, **U**).
- **D** iOS "must be built on macOS"; from Windows, a networked Mac is needed [36]. Hot Restart (no Mac) works only in Visual Studio 2022 and debug builds, and is **not supported in VS 2026** [37]. Whether Avalonia works with it: **U**.
- **I** Practical route: CI macOS runner → TestFlight. This gives installs, not interactive debugging; for that, rent a cloud Mac or buy one.
- **D** Official Hot Reload has **no free tier**; on iOS/Android it needs .NET 11 [38]. Community HotAvalonia covers Android; iOS untested [39].
- **D** macOS: the paid Parcel can sign (rcodesign) and notarise from Windows; DMG needs WSL2 [40].
- **Not possible without a Mac**: simulator, Xcode profiling, local VoiceOver debugging on macOS.

## 11. Testing

- **I** Unit: xUnit/NUnit, strong. **D** Headless UI tests, with touch simulation since 12.1.3 [1].
- **D** Appium guide covers **Windows and macOS only** [41]. **I** On mobile, Appium depends on the accessibility tree, so section 4 gaps become test gaps. No official mobile e2e or accessibility automation found.

## 12. Distribution

- **D** Android AAB/APK and iOS IPA by `dotnet publish` [36][42]. MSIX and Mac PKG via Parcel [40].
- **I** Apple Developer Program and a Play account apply to every candidate. Auto-update for direct desktop builds is third-party (e.g. Velopack, **U**).

## 13. Licensing and cost

| Tier [29] | Price (ex VAT) | Adds |
|---|---|---|
| Avalonia | Free, MIT | Framework, 70+ controls, WebView, VS Code Community |
| Plus | €299/seat/year | DevTools, Hot Reload, Parcel, Visual Studio extension |
| Pro | €899/seat/year | **Rich Text Editor**, PDF Viewer, Markdown Viewer, Tree DataGrid, Media Player, charts |

- **D** Community editions exist for DevTools, Parcel and IDE extensions [38]; Community Parcel packages for the host OS only, with no CLI [43].
- **I** The app can ship on MIT alone. Cost pressure is towards Plus. No copyleft found in the core. Pro control source is Enterprise only [29].
- **D** Direction: the free diagnostics package was removed in 12 [6], while WebView went from paid to MIT [2].

## 14. Dependency risk and exit

- **I** Single small company; MIT permits a fork, but one developer could not maintain one. Microsoft backs .NET, not Avalonia.
- **I** Data exit excellent (SQLite + files + JSON). Code exit: the C# domain layer moves to MAUI, Uno or a server; AXAML UI does not.

## 15. Reuse

| Asset | Outcome (**I**) |
|---|---|
| ~6k-line TypeScript domain | Port to C#, by hand |
| ~900 tests | Rewrite; they serve as the specification |
| JSON fixtures, backup format | Reuse as is |
| CSS system, tokens | Values only; CSS itself lost |
| Preact UI | **Lost**, entirely rewritten in AXAML/C# |
| Dexie layer | Lost; schema knowledge kept |

- Running TypeScript inside: **D** Jint (BSD-2) is a pure interpreter with 99.9% of its pinned test262 cases, and has AOT sample projects [44]. **I** Costs: a second language boundary, JSON marshalling, poor debugging, interpreter speed on a cheap tablet. Useful as a *port oracle* (same inputs through both), doubtful as the product.
- Hosting the web UI in NativeWebView would discard Avalonia's reason to be chosen.

## 16. Risks, advantages, exclusion, experiment

**Top risks**
1. Mobile accessibility: VoiceOver three months old, text entry broken, crashes open, no OS text scaling.
2. Whole UI rewrite, in a language and XAML the developer doesn't know.
3. Android tablet: live repaint regression; older OS versions are Tier 2/3; no independent performance evidence.
4. No Mac: iOS defects, the likeliest kind, are the hardest to debug.
5. Text/IME maturity, and no iPadOS multi-window.

**Top advantages**
1. Real, stable desktop multi-window in one process.
2. One C# codebase and renderer for all five platforms.
3. Direct SQLite, files and native APIs; no browser storage limits.
4. MIT core; strong Windows and Android workflow locally.
5. Rapid release cadence (seven 12.x releases since September) and responsive fixing.

**Would exclude it**: VoiceOver/TalkBack and system text size being hard launch requirements; needing multi-window on iPad; any lost tap or blank repaint on the target tablet; unwillingness to rewrite in C#.

**A comparative experiment must test**
- The ticket screen on the actual tablet: rapid taps each committed to SQLite, four timers, hours running, kill and restart, camera and back.
- Standard (non-NativeAOT) release startup and memory.
- VoiceOver/TalkBack through a text form; largest system text.
- Dense row editing with Windows IME across two windows; soft and hardware keyboards on iPad and Android.
- CI-only iOS build to TestFlight, timed end to end.

## Sources

All accessed 7 Dec 2026. † = search result only, page not opened. GitHub pages omit years; taken as 2026.

| # | URL | Supports |
|---|---|---|
| 1 | https://github.com/AvaloniaUI/Avalonia/releases | Versions, fixes (page partly read) |
| 2 | https://avaloniaui.net/blog/avalonia-12 | 12.0, funding, WebView |
| 3 | https://avaloniaui.net/blog | Security incident summary |
| 4 | https://docs.avaloniaui.net/docs/supported-platforms | Tiers |
| 5 | https://avaloniaui.net/platforms/mobile | "Youngest" wording; vendor figures |
| 6 | https://docs.avaloniaui.net/docs/avalonia12-breaking-changes | Breaking changes |
| 7 | https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core | .NET lifecycle |
| 8 | https://dotnet.microsoft.com/en-us/platform/support/policy/maui | MAUI lifecycle |
| 9 | https://learn.microsoft.com/en-us/dotnet/maui/whats-new/dotnet-11 | CoreCLR replaces Mono |
| 10 | https://github.com/AvaloniaUI/Avalonia/issues/23059 | iOS VoiceOver overview |
| 11 | https://docs.avaloniaui.net/docs/app-development/window-management | Windows |
| 12 | https://github.com/AvaloniaUI/Avalonia/issues/22273 | Second-window IME bug |
| 13 | https://api.github.com/search/issues?q=repo:AvaloniaUI/Avalonia+is:issue+is:open+IME+in:title | IME issue list (titles only) |
| 14 | https://docs.avaloniaui.net/docs/fundamentals/application-lifetimes | Lifetimes |
| 15 | https://docs.avaloniaui.net/docs/input-interaction/text-input | IME claims |
| 16 | https://api.github.com/search/issues?q=repo:AvaloniaUI/Avalonia+is:issue+is:open+label:os-android | Android issues: 24 open with label (titles only) |
| 17 | https://api.github.com/search/issues?q=repo:AvaloniaUI/Avalonia+is:issue+is:open+label:os-ios | iOS issues: 23 open with label (titles only) |
| 18 | https://docs.avaloniaui.net/docs/app-development/accessibility | Official accessibility status |
| 19 | https://api.github.com/search/issues?q=repo:AvaloniaUI/Avalonia+is:issue+is:open+label:area-accessibility | 54 open (titles only, partly read) |
| 20 | https://github.com/AvaloniaUI/Avalonia/releases/tag/12.1.2 | VoiceOver added |
| 21 | https://github.com/AvaloniaUI/Avalonia/releases/tag/12.2.0 | TalkBack roles, 120 Hz |
| 22 | https://github.com/AvaloniaUI/Avalonia/issues/22198 | iOS TextBox and VoiceOver |
| 23 | https://github.com/AvaloniaUI/Avalonia/issues/21504 | Android accessibility crash |
| 24 | https://github.com/AvaloniaUI/Avalonia/pull/20292 | Text scaling unmerged |
| 25 | https://learn.microsoft.com/en-us/dotnet/standard/data/sqlite/async | WAL, sync I/O |
| 26 | https://www.nuget.org/packages/SQLitePCLRaw.bundle_e_sqlite3/3.0.5 † | Version |
| 27 | https://github.com/ericsink/SQLitePCL.raw/wiki/SQLite-encryption-options-for-use-with-SQLitePCLRaw † | Encryption deprecation |
| 28 | https://learn.microsoft.com/en-us/dotnet/standard/data/sqlite/encryption | Microsoft's encryption page |
| 29 | https://avaloniaui.net/pricing | Tiers and prices |
| 30 | https://www.nuget.org/packages/PDFtoImage † | PDF rendering |
| 31 | https://github.com/UglyToad/PdfPig | PDF text |
| 32 | https://github.com/AvaloniaUI/Avalonia.Controls.WebView | WebView licence |
| 33 | https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/ | NativeAOT: Android experimental, iOS not so marked (.NET 9+) |
| 34 | https://github.com/AvaloniaUI/Avalonia/issues/22327 | iOS jank |
| 35 | https://github.com/AvaloniaUI/Avalonia/issues/21699 | Android repaint |
| 36 | https://docs.avaloniaui.net/docs/deployment/ios | iOS build |
| 37 | https://learn.microsoft.com/en-us/dotnet/maui/ios/hot-restart | Hot Restart limits |
| 38 | https://avaloniaui.net/hot-reload | Hot Reload tiers |
| 39 | https://nuget.org/packages/HotAvalonia † | Community hot reload |
| 40 | https://docs.avaloniaui.net/tools/parcel/packaging-for-macos (MSIX: .../packaging-for-windows †) | Packaging |
| 41 | https://docs.avaloniaui.net/docs/testing/ui-testing-with-appium | Appium scope |
| 42 | https://docs.avaloniaui.net/docs/deployment/android | Android publishing |
| 43 | https://www.nuget.org/packages/AvaloniaUI.Parcel † | Community Parcel limits |
| 44 | https://github.com/sebastienros/jint | JS engine |

NativeAOT on iOS: .NET 9+ lists it without the experimental label [33] and .NET 11 keeps it opt-in [9]; Avalonia's own AOT page gives no iOS guidance (https://docs.avaloniaui.net/docs/deployment/native-aot), so Avalonia with NativeAOT and full trimming on iOS is **U**.
