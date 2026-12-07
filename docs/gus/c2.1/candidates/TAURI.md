# Candidate: Tauri 2 (TypeScript interface, Rust foundations)

**Status**: desk evidence, 7 Dec 2026. Nothing was installed, built or measured. Not a selection.

Labels: **D** Documented (official docs, source or changelog), **R** Reported, **I** Inferred, **U** Unverified (memory or unopened source). Numbers in [brackets] refer to Sources.

## 1. Status

- **D** `tauri` 2.13.0, 28 Nov 2026; wry (webview layer) 0.58.2, 26 Nov [1]. 2.11.0 was 30 Apr and 2.12.0 was 26 Sep 2026 [3].
- **D** Run by the Tauri Programme within the Commons Conservancy; donations taken through Open Collective and GitHub Sponsors [4]. CrabNebula is a listed partner [5].

| Platform | Engine | Maturity |
|---|---|---|
| Windows | WebView2, self-updating Chromium **D** [6] | Stable, the strongest case |
| macOS | WKWebView, updated only with the OS **D** [6] | Stable |
| Android | The device's selected WebView provider, usually updatable **D** [6] | Stable since 2.0, weaker than desktop |
| iOS, iPadOS | WKWebView, tied to the OS **I** | As Android |

- **D** No "beta" label on mobile, but the team's 2024 wording was production-ready, not "first class", with features missing. Found in search, page not opened; no newer statement found [7].
- **I** Three engine families. A fixed Android tablet's WebView may stop updating; iOS bugs wait for Apple. The minimum versions must be chosen and tested.
- **D** Breaking changes arrive in minor releases: one moved Android's `video_dir()`, so files in the old place are no longer found [2].

## 2. Multiple windows

- **D** Desktop multi-window is established; several webviews inside *one* window still needs the `unstable` feature [2].
- **D** iPadOS (scenes) and Android 12L+ (activity embedding) were added in spring 2026 [2][8]. Android needs a Kotlin activity per window type, and splits start at 840 dp, so **I** an 8-inch tablet in portrait is unlikely to qualify.
- **D** Apple requires scene adoption for apps built with the iOS 27 SDK [9]. tao has scene support and Tauri has Xcode 27 fixes [2][10]; **U** that a default project launches cleanly.
- **I** Each window is its own JavaScript context. Shared state means Rust (or the database) as the authority plus change events. IndexedDB change observation between windows is not guaranteed.

## 3. Text editing and input

- **I** A strength: mature browser editing, IME, paste and undo, and the existing editors carry over.
- **R** Open Tauri defects: Windows CJK IME freezes on first focus of a field with text (#15436); IME misplaced when switching between windows of one app (#16391); macOS third-party IME loses the first key, Safari unaffected (#15924) [11].
- **R** Open on mobile: Android keyboard sometimes overlays, sometimes resizes (#7868, since 2023); iOS keyboard pushes the webview off screen (#9907, since 2024) [11]. **I** These affect English users too; whether they reproduce on 2.13 is **U**.

## 4. Accessibility

- **I** Semantic HTML reaches Narrator/NVDA, VoiceOver and TalkBack through each webview: a good base, and the existing work carries over.
- **R** Tauri's accessibility tracking issue (#207, 2019) is still open; search found no per-platform conformance statement [12].
- **I** OS text size does not reach web content uniformly; on iOS the app must opt in (`-apple-system` fonts or a native bridge). Must be tested.

## 5. Persistence

| Option | Finding |
|---|---|
| IndexedDB in the webview | **D** WebKit: best-effort by default, evictable under storage pressure; non-browser apps get up to 15% of disk per origin [13]. **I** Not fit to be the only copy. Origin is part of its identity, and 2.13 adds an Android hostname option [2] that would strand data if changed |
| Official SQL plugin 2.7.0 (30 Nov 2026) | **D** All five platforms; sqlx pool; migrations run in a transaction [5][14]. **D** Commands are only load, close, execute, select; transaction support (#886) is still open [15]. **I** JS `BEGIN`…`COMMIT` may hit different connections: unsuitable for multi-table saves |
| rusqlite (0.43.0, 15 Nov 2026) in own Rust commands | **I** The sound route: one Rust command is one transaction |

- **D** In WAL mode, `synchronous=FULL` is durable across power loss; `NORMAL` may roll back [16]. **I** Use FULL, and test `fullfsync` on Apple.
- **U** Bundled SQLite gives FTS5 and one SQLite version everywhere; SQLCipher is a rusqlite build option.
- **I** Refusing a newer schema: check `user_version` before opening for writing. Photos go in the app data folder, served by the asset protocol rather than IPC.

**IPC durability.** **D** `invoke` returns a promise that resolves or rejects with the command; no delivery or durability guarantee is documented, and async event listeners can run out of order [17]. **I** "Saved" may only follow a post-commit reply. If the webview dies in between, the outcome is unknown, so each tap needs a client-generated ID and an idempotent command.

## 6. Background work and lifecycle

| Matter | OS limit | Tauri-specific |
|---|---|---|
| iOS web content process killed | WebKit may kill it while the app lives | **D** 2.x reloads by default (handler merged Apr 2026) [2][18]. **R** In that issue, reload sometimes still left a blank page [18] |
| iPadOS resume | – | **R** Open: webview shrinks to about half width after backgrounding; rotation restores it; same page fine in Safari (#15367) [11] |
| **Android renderer killed** | **D** Unhandled, Android kills the whole app [19] | **R/D** wry does not handle it: open #1901 (Oct 2026), relabelled a feature request, no fix PR; confirmed absent from current source [20] |
| Long background jobs | iOS suspends apps; Android needs a foreground service | **I** No official plugin; Swift/Kotlin needed. On desktop, Rust threads outlive a webview reload |
| Timer notifications | – | **D** Scheduling is mobile-only; desktop shows immediately [5]. **I** A closed desktop app cannot alert. The plugin manifest has no exact-alarm permission [5], so Android punctuality needs testing |
| Keep awake | – | No official plugin **D** [5]; web Wake Lock in WKWebView **U** |

**I** Nothing restores UI state after process death; the app must rebuild from the database. With per-tap commits, #1901 is an interruption (cold restart mid-service), not data loss.

## 7. PDF and EPUB

- **D** PDF.js 6.5.438, Apache 2.0 [21]: display and text extraction on every platform. **U** Its minimum browser versions versus old WebViews.
- **D** epub.js 0.3.93 (BSD-2) was last released Feb 2022 [22]: stale. Alternatives not investigated.
- **I** Large-PDF memory use raises renderer-kill risk on the tablet.

## 8. AI

- **I** External: HTTPS from Rust, keys out of the webview. Local: llama.cpp or ONNX through Rust crates on desktop; mobile linking and Apple/Android system models need native bridges. **U** throughout.

## 9. Tablet performance

- **No evidence found** for touch, startup or long sessions on modest Android hardware. Published claims seen had no method and are disregarded.
- **R** A non-scientific 2024 desktop test found large binary IPC much slower on Windows than macOS [23]; not evidence for small tap commands.
- **I** Android rendering should resemble the present PWA on that tablet: a cheap proxy.

## 10. Windows workflow without a Mac

- **D** Needs MSVC C++ Build Tools and Rust; Android adds Android Studio, SDK and NDK. Sizes unpublished on that page [24]. Official plugins need Rust 1.94+ [5].
- **D** Hot reload extends to mobile devices [7].
- **D** "iOS development requires Xcode and is only available on macOS" [24]; signing needs an Apple device or CI Mac, with App Store Connect key signing supported in CI [25].
- **D** GitHub macOS runners: free for public repositories; otherwise $0.062/minute against a $12 monthly allowance (Free plan) [26].
- **Not possible without a Mac (I):** iOS hot reload, Safari Web Inspector on the device, Xcode debugging, Instruments, VoiceOver on macOS. CI plus TestFlight gives blind builds only; the iOS bugs above need a rented or bought Mac.

## 11. Testing

- **I** The ~900 TypeScript tests run unchanged; new Rust needs `cargo test`.
- **D** WebDriver: Windows, Linux, macOS (macOS through an embedded server or paid CrabNebula key) [27]. No mobile route documented.
- **I** Mobile would be Appium in webview context; iOS needs a Mac. axe runs in the page but does not replace screen-reader testing.

## 12. Distribution

| Channel | Finding |
|---|---|
| App Store | $99/year **D** [25] |
| Google Play | $25 once **R** [28] |
| Microsoft Store | **D** EXE/MSI only, no MSIX from Tauri; signed, offline WebView2 installer, silent install [29]. Free for individuals **R** [28] |
| Direct macOS | Signed and notarised **D** [30] |
| Direct Windows | Installer; certificate cost **U** |
| Auto-update | **D** Desktop only; mandatory signing key, and losing it ends updates to existing installs [5][31] |

## 13. Licensing

**D** Apache-2.0 OR MIT [3]; no paid component required, no copyleft in the core. **U** Full Rust dependency licences (check with `cargo-deny`).

## 14. Dependency risk and exit

- **I** Popular, but wry and tao are a small team's work; 1,486 open issues and PRs **D** [32]. Mobile fixes may fall to the maintainer, in Rust, Kotlin and Swift: three unfamiliar languages.
- **I** Exit is the best feature: data is plain SQLite and files; the UI stays a web app that can move to a PWA, Capacitor or Electron. Only the Rust layer is lost.

**Context only.** *Capacitor* (9.1.0, 4 Dec 2026 [22]) uses the same mobile webviews, with Swift/Kotlin instead of Rust and a longer mobile history, so it shares engine limits but not wry's defects. It has no official Windows or macOS target as far as known (**U**); the community Electron package's latest release dates from Sep 2023 [22]. *Electron* (45.6.1, 3 Dec 2026 [33]) bundles one Chromium on Windows and macOS, removing desktop engine variance at the cost of size and an eight-week major cadence [33], but has no mobile. The pair means two shells and no Rust.

## 15. Reuse

| Part | Reuse |
|---|---|
| Domain layer (~6k lines), tests, fixtures | As is; runs in the webview's own JS engine, no embedding cost |
| Preact UI, CSS tokens | Largely as is; add safe areas, keyboard, windows |
| Data layer (Dexie, `useLiveQuery`) | **Rewritten** for SQLite behind IPC: queries, migrations, change notification. The main cost |
| Service worker, PWA install | Dropped |
| Existing data | Through export/import |

**I** Tension: with the domain in the webview, background work stops when it does. Moving rules into Rust would create a second engine, against the one-engine requirement. Keep Rust thin.

## 16. Risks, advantages, exclusion, experiment

**Top risks**
1. Android renderer kill takes down the app mid-service (#1901), on exactly the target device.
2. iOS/iPadOS resume and keyboard defects, undebuggable without a Mac.
3. Webview variance across three engines, especially an old tablet.
4. Rust, plus Kotlin and Swift for gaps (wake lock, background jobs), for one maintainer.
5. IPC seam: lost replies, the plugin's missing transactions, multi-window consistency.

**Top advantages**
1. Domain, tests and most of the UI reused without a rewrite.
2. Browser-grade editing and accessibility base.
3. One shell for all five platforms with real desktop windows.
4. Durable SQLite and files under the app's control.
5. Cleanest exit; permissive licence; low fees.

**Exclude if:** renderer kills recur in an hours-long tablet session and cannot be handled in a small patch; any acknowledged tap is lost; iPad resume fails on 2.13; or no Mac access is acceptable at all.

**The experiment must test:** (a) rapid taps, 4+ tickets, hours, on the real tablet, with renderer and app killed, every acknowledged tap recovered; (b) tap-to-commit latency with `synchronous=FULL`; (c) iPad background/resume and keyboard on a device, from CI builds; (d) two desktop windows editing one record; (e) scheduled notification punctuality; (f) screen readers and large text; (g) large PDF memory.

## Sources

All accessed 7 Dec 2026. Opened unless marked *search only*.

1. https://v2.tauri.app/release/ : versions
2. https://github.com/tauri-apps/tauri/blob/dev/crates/tauri/CHANGELOG.md (raw): changes
3. https://crates.io/crates/tauri (API; also rusqlite): dates, licences
4. https://v2.tauri.app/about/governance/
5. https://github.com/tauri-apps/plugins-workspace (README, plugin manifests and source): platform support, notification limits
6. https://v2.tauri.app/reference/webview-versions/
7. https://v2.tauri.app/blog/tauri-20/ (opened, part read); https://v2.tauri.app/blog/tauri-2-0-0-release-candidate/ (*search only*)
8. https://v2.tauri.app/learn/mobile-multiwindow/
9. https://developer.apple.com/documentation/technotes/tn3187-migrating-to-the-uikit-scene-based-life-cycle
10. https://github.com/tauri-apps/tao/blob/dev/CHANGELOG.md (raw)
11. https://github.com/tauri-apps/tauri/issues/ 15436, 16391, 15924, 7868, 9907, 15367 (descriptions and state read, not full threads)
12. https://github.com/tauri-apps/tauri/issues/207 (*search only*)
13. https://webkit.org/blog/14403/updates-to-storage-policy/
14. https://v2.tauri.app/plugin/sql/
15. https://github.com/tauri-apps/plugins-workspace/issues/886 (title and state); /1817
16. https://sqlite.org/pragma.html
17. https://v2.tauri.app/develop/calling-rust/
18. https://github.com/tauri-apps/tauri/issues/14371; default reload in `tauri-runtime-wry/src/lib.rs`
19. https://developer.android.com/develop/ui/views/layout/webapps/handle-termination
20. https://github.com/tauri-apps/wry/issues/1901; `RustWebViewClient.kt` on the dev branch
21. https://mozilla.github.io/pdf.js/getting_started/
22. https://registry.npmjs.org (epubjs, @capacitor/core, @capacitor-community/electron)
23. https://github.com/orgs/tauri-apps/discussions/11915 (figures *search only*)
24. https://v2.tauri.app/start/prerequisites/
25. https://v2.tauri.app/distribute/sign/ios/
26. https://docs.github.com/en/billing/concepts/product-billing/github-actions
27. https://v2.tauri.app/develop/tests/webdriver/
28. Store fees, third-party pages (*search only*)
29. https://v2.tauri.app/distribute/microsoft-store/
30. https://v2.tauri.app/distribute/
31. https://v2.tauri.app/plugin/updater/
32. https://api.github.com/repos/tauri-apps/tauri
33. https://releases.electronjs.org/; https://electronjs.org/docs/latest/tutorial/electron-timelines
