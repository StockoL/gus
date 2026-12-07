# Candidate: Kotlin and Compose Multiplatform

**Status**: desk evidence, 7 Dec 2026. Nothing was installed, built or measured. Not a selection.

Labels: **D** Documented (official), **R** Reported (issue or third party), **I** Inferred, **U** Unverified. An open issue is a report, not proof of how often it occurs. "CMP-n" is JetBrains' public tracker. Numbers in brackets refer to Sources.

## 1. Status

- **D** Compose Multiplatform (CMP) 1.13.0, stable, 1 Dec 2026, needing Kotlin 2.4.x [1]. (The page omits the year; 2026 follows from its sequence.)
- **D** Android, iOS and desktop (JVM) are "Stable"; web is Beta [2]. iPadOS has no separate rating. iOS became stable in 1.8.0, May 2025 **R**.
- **D** Minimums: Windows 10 (x64, arm64), macOS 13 **arm64 only** [3]. iOS 14 per [3], but Kotlin 2.4's default is 15 [4]; Android API 21 per [3], but 24 per the 1.13 notes [1]. I trust the release notes.
- Governance: JetBrains, building on Google's Jetpack Compose.
- **D** Churn: 1.11 removed Apple x64 targets and raised iOS; 1.12 and 1.13 changed window, shader and Gradle APIs [1][5]. Three minor releases since May 2026. Material 3 was still an alpha dependency in 1.11 [5].
- **D** The current roadmap has no desktop or accessibility item for CMP [6].

## 2. Multiple windows

- **D** Windows/macOS: first-class. One process, one `Window` per item in a state list, so state is shared directly [7]. Newer window API v2 (1.12) and dialog modality are experimental.
- **R** Open: resize artefacts (CMP-7700, 21 votes); a view model cannot easily control a window (CMP-5911).
- iPadOS: no CMP documentation found. **I** One Compose view per native scene should work, with Swift scene code and shared state written by hand. **U**.

## 3. Text editing and input

| Platform | Evidence |
|---|---|
| iOS | **D** Default is Compose's own editor. UIKit-backed input is **opt-in**, behind an experimental API [8]; making it default is a roadmap goal (CMP-10598) [6]. **R** Open: Tab does not move between fields (CMP-10566), Cmd+arrows fail (CMP-10393), IME candidate window misplaced (CMP-8025), crash on tapping in a field (CMP-11157, Nov 2026), Pencil unresponsive after selection (CMP-10462) |
| Desktop | **R** Open: Korean plus hotkeys on macOS (CMP-4621), no Shift+F10/menu key (CMP-6787), no inline content in fields (CMP-2879). No open undo defect found (one keyword search; weak) |
| Android | Jetpack Compose, the native toolkit. **I** Lowest risk |

The iOS keyboard defects bear directly on compact-row editing on an iPad.

## 4. Accessibility

| Platform | Official | Gaps |
|---|---|---|
| Windows | **D** "Supported via Java Access Bridge", **off by default**; add `jdk.accessibility` to the package; tested with JAWS/NVDA [9] | **R** **Narrator does not work** (CMP-7161: open, backlog, unassigned). Packaged apps: a JetBrains developer says the user must still enable the bridge on their machine (CMP-373: open, Major, comments Nov 2024). NVDA crash on focusing a field (CMP-7610) |
| macOS | **D** "Fully supported" [9] (page dated Dec 2024) | **R** Desktop: headings and custom actions have no effect (CMP-2119, CMP-2118; platform not checked); accessibility crash on truncated text (CMP-10687) |
| iOS/iPadOS | **D** VoiceOver, Full Keyboard Access, XCTest audit [10]; **Dynamic Type only since 1.13.0** [1] | **R** Field not read when selected by tap (CMP-10207), Checkbox/Tab roles ignored (CMP-9055), expanded state not read (CMP-7995), focus lost after overlays (CMP-11226), crash under Full Keyboard Access (CMP-8510) |
| Android | **D** Jetpack Compose semantics, TalkBack | None CMP-specific found |

**The Windows Narrator requirement is unmet today**, with no scheduled fix found.

## 5. Persistence

- **D** Room 3.0.3 (Sept 2026; 3.0.0 July 2026): stable, multiplatform-first, `@Fts5`, transactions, flows, exported schemas and migration tests [11]. Young: 3.0.1–3.0.3 fixed a deadlock, a transaction regression and cross-database interference.
- **D** Bundled SQLite driver (androidx.sqlite 2.7.1) covers Android, iOS and JVM desktop [12]. Windows is not named in that table; Windows arm64 **U**.
- **D** SQLDelight 2.4.1 (Oct 2026) is the live alternative; slower cadence, SQL-first [13].
- Newer schema: **D** a missing migration path throws; data is wiped only if destructive fallback is enabled [14]. **I** Never enable it, and check `user_version` first.
- WAL/fsync: **I** set by PRAGMA; verify `synchronous=FULL` per connection.
- Files: ordinary app-private files on all five. **I**
- Encryption: no first-party option found. SQLCipher on every target **U**; otherwise OS disk encryption.

## 6. Background and lifecycle

- **D** Lifecycle events are mapped on iOS and desktop [15]; that page is silent on iOS process-death restore. **I** Persist every tap; do not rely on saved UI state.
- Platform code per OS (**I**): WorkManager and foreground services on Android; BGTaskScheduler on iOS; ordinary threads plus tray on desktop. No common CMP API found for background work, notifications or wake lock.
- **OS limits, not framework**: iOS suspends apps and decides when background tasks run. Timers must be stored timestamps plus scheduled local notifications.
- Desktop notifications: JVM tray only; reliable scheduled toasts when the app is closed need native code. **I**

## 7. PDF and EPUB

- No common viewer. **I** PDFKit (iOS), PdfRenderer (Android, pages only), PDFBox on desktop: three integrations.
- **D** PDFBox 3.0.8, Apache 2.0 [16]: JVM text extraction and rendering. iOS needs PDFKit, so results may differ.
- EPUB: system WebView on mobile; desktop has none built in. Bundling JCEF adds Chromium, and a sandbox crash with it on the Mac App Store is **R** (search snippet). Readium is native per mobile OS, without desktop **U**.

## 8. AI

- External: plain HTTP (Ktor). Local: native libraries through JNI and Kotlin/Native interop, or the platform's own model. Feasible, several bindings. **U**

## 9. Performance

- 8-inch modest Android tablet: **no evidence found**. Google says Compose scrolling matches Views in its internal benchmarks; no figures in the text [17].
- **D** Desktop startup, JetBrains' small demo, launch to window, without → with ahead-of-time cache [18]: Windows (Dell Precision 5690, a workstation) cold 1356 → 650 ms; macOS (M1 Ultra) cold 2017 → 424 ms. That mode needs JDK 25; a real app will differ.
- Installed size: no official figure found; a Java runtime is always bundled [19].
- **R** iOS stutter on recent iPhones (forum, snippet only).

## 10. Workflow on Windows, no Mac

- Install (**I**): JDK, Android Studio or IntelliJ, Android SDK, Gradle. No `java` or Android SDK was found in the usual places on this machine, so everything is new.
- **D** Hot Reload is **desktop only** [20]. Good on Windows; Android uses normal redeploys/previews.
- **D** "Apple targets can only be built on macOS"; Windows can only make library files, without C interop [4]. **D** Desktop packages cannot be cross-built either: a `.dmg` needs macOS [19].
- So: macOS CI. **D** GitHub standard runners are free for public repositories; private ones cost $0.062/min against a $12 monthly allowance on the free plan (about 190 min) [21].
- **Not possible without a Mac**: iOS simulator, on-device iOS debugging, Accessibility Inspector, VoiceOver on macOS, profiling. Each iOS fix becomes push, CI, TestFlight, look. A rented Mac is the realistic remedy; on-device debugging from one is awkward. **I**

## 11. Testing

- **D** Common UI tests run on JVM, Android and iOS simulator (CI only here); the API is **experimental** [22], and v1 was deprecated in 1.11 [5].
- Domain tests run fast on the JVM under Windows. **I** Its best testing feature.
- **D** iOS: `testTag` maps to accessibility identifiers, so XCUITest and `performAccessibilityAudit()` work [10]. Android: normal device automation.
- Windows: **R** UI Automation tools see only window chrome (forum, snippet), so e2e stays in-process.

## 12. Distribution

| Route | Position |
|---|---|
| App Store, Play | Normal; Apple programme fee |
| Windows direct | **D** MSI/EXE; signing is ours [19] |
| Microsoft Store | Plugin has no MSIX [19]. **D** Conveyor makes MSIX and Store releases [23]. **R** A developer shipped one after justifying `runFullTrust` (snippet) |
| macOS direct | **D** Signing and notarisation tasks, on macOS [19]. Conveyor claims to sign/notarise from any OS [23] |
| Mac App Store | **D** Supported: sandbox, two app IDs, two provisioning profiles, two entitlement files; native libraries must be in the bundle, not extracted from JARs [24]. Tutorial is old. **I** The bundled SQLite library must be handled so |
| Auto-update | **D** Not built in. Conveyor: free for OSI-licensed projects, else $45/month [25] |

An "iOS app on Mac" shortcut is risky: **R** CMP-11159, drawing stops after sleep.

## 13. Licensing

Kotlin, Compose, Room, SQLDelight, PDFBox, Zipline: Apache 2.0 (PDFBox and Zipline confirmed; others from memory, **U**). No copyleft found. The bundled JDK is GPLv2 with Classpath Exception **U**: include notices. No paid component is required.

## 14. Dependency risk and exit

- Framework abandonment looks unlikely; **desktop neglect is the real risk**: decades-old Swing/AWT base, backlogged Windows accessibility, absent from the roadmap. **I**
- Bus factor here: one maintainer new to Kotlin, Gradle, coroutines, plus some Swift.
- Data exit: excellent (SQLite plus files). Code exit: domain Kotlin survives on JVM/Android; Compose UI ports only to Android. **I**

## 15. Reuse

| Asset | Fate |
|---|---|
| JSON fixtures, seed, export format | As is |
| ~900 unit tests | Cases port; code rewritten. Strong oracle for the port |
| ~6k lines domain TypeScript | Hand-ported to Kotlin, or run in a JS engine (below) |
| Data layer (Dexie) | Rewritten; importer needed for existing backups |
| Design tokens | Values as Compose constants |
| CSS, Preact UI | Lost |

**Running TypeScript inside**: Zipline 1.28.0 embeds QuickJS on Android, JVM (Windows since 1.24) and Kotlin/Native, but is built for Kotlin/JS [26]; another QuickJS binding would be needed for plain bundled JS **U**. Costs: serialisation at each call, two languages, poor debugging, and a runtime dependency for the core. **I** Useful as a test oracle, doubtful as production.

## 16. Risks, advantages, exclusion, experiment

**Top 5 risks**
1. Windows accessibility: no Narrator; JAWS/NVDA users may need manual setup.
2. No Mac: iOS is the least mature target and the one that cannot be debugged here.
3. iOS/iPad hardware-keyboard editing: open defects; native input still opt-in.
4. Near-total rewrite in an unfamiliar stack by one person.
5. Desktop extras are per-OS work: PDF/EPUB, notifications, updates, two store routes.

**Top 5 advantages**
1. Android is fully native: best fit for the live-service tablet (durable writes, wake lock, foreground service).
2. Straightforward multiple desktop windows with shared state.
3. One typed language across domain, data and UI; fast JVM tests on Windows.
4. Room 3 with FTS5 and tested migrations.
5. Permissive licences, strong backers, clean data exit.

**Exclude if** Narrator support is a hard requirement at launch (it fails today); or no Mac access can be budgeted; or iPad keyboard editing fails the trial; or the rewrite cannot be justified over reusing the TypeScript.

**Experiment must test**
- Packaged app on a *clean* Windows machine with Narrator, then NVDA, without manual setup.
- Forty compact editable rows: Tab, arrows, IME, paste, undo, on Windows and on an iPad with keyboard, native input on and off.
- On the actual 8-inch tablet: rapid taps, four tickets, kill mid-tap, hours-long run, photos.
- Installed size and cold start of a realistic Windows package.
- Elapsed time from a code change to seeing it on an iPhone through CI.
- Sandboxed Mac build with SQLite loading.

## Sources

All accessed 7 Dec 2026, through a summarising fetch tool; quotations are as it returned them.

| # | URL | Supports |
|---|---|---|
| 1 | https://github.com/JetBrains/compose-multiplatform/releases (and /tag/v1.13.0) | Versions, changes |
| 2 | https://kotlinlang.org/docs/multiplatform/supported-platforms.html | Stability (dated Sept 2025) |
| 3 | https://kotlinlang.org/docs/multiplatform/compose-compatibility-and-versioning.html | Minimum OS |
| 4 | https://kotlinlang.org/docs/native-target-support.html | Apple builds need macOS (24 Nov 2026) |
| 5 | https://kotlinlang.org/docs/multiplatform/whats-new-compose-111.html | 1.11 changes |
| 6 | https://kotlinlang.org/docs/roadmap.html | Roadmap (Aug 2026) |
| 7 | https://kotlinlang.org/docs/multiplatform/compose-desktop-top-level-windows-management.html | Windows |
| 8 | https://kotlinlang.org/docs/multiplatform/compose-ios-text-input.html | iOS input (27 Nov 2026) |
| 9 | https://kotlinlang.org/docs/multiplatform/compose-desktop-accessibility.html | Desktop accessibility |
| 10 | https://kotlinlang.org/docs/multiplatform/compose-ios-accessibility.html | iOS accessibility |
| 11 | https://developer.android.com/jetpack/androidx/releases/room3 | Room 3 |
| 12 | https://developer.android.com/kotlin/multiplatform/sqlite | SQLite drivers |
| 13 | https://github.com/sqldelight/sqldelight/releases | SQLDelight |
| 14 | https://developer.android.com/training/data-storage/room/migrating-db-versions | Migrations |
| 15 | https://kotlinlang.org/docs/multiplatform/compose-lifecycle.html | Lifecycle |
| 16 | https://pdfbox.apache.org/download.html | PDFBox |
| 17 | https://android-developers.googleblog.com/2025/12/whats-new-in-jetpack-compose-december.html | Scroll claim |
| 18 | https://kotlinlang.org/docs/multiplatform/whats-new-compose-113.html | Startup figures |
| 19 | https://kotlinlang.org/docs/multiplatform/compose-native-distribution.html | Packaging |
| 20 | https://kotlinlang.org/docs/multiplatform/compose-hot-reload.html | Hot Reload |
| 21 | https://docs.github.com/en/billing/concepts/product-billing/github-actions | CI cost |
| 22 | https://kotlinlang.org/docs/multiplatform/compose-test.html | UI tests |
| 23 | https://conveyor.hydraulic.dev/latest/ (and /configs/windows/) | Conveyor; pages say they are not the latest version |
| 24 | https://github.com/JetBrains/compose-multiplatform/blob/master/tutorials/Signing_and_notarization_on_macOS/README.md | Mac App Store |
| 25 | https://hydraulic.dev/pricing.html | Conveyor price |
| 26 | https://github.com/cashapp/zipline (and /releases) | QuickJS |
| – | https://youtrack.jetbrains.com/issue/CMP-7161 (likewise other CMP-n) | Open issues, via the public API. CMP-7161 and CMP-373 read in full; the rest by title, date and unresolved state only |

Not opened: Kotlin Slack archive (HTTP 429), so forum claims rest on search snippets.
