# Building and testing Gus

How someone other than Louis builds Gus from a clean clone, runs every test, and makes a recorded package (F1_PLAN §5.9, D146). Nothing here needs personal data, accounts or credentials. Every notebook the tests use is synthetic and temporary.

## 1. What you need

The versions are pinned in `scripts/toolchain.json`, and the recorded build refuses others.

| Tool | Version | Notes |
| --- | --- | --- |
| Windows | 10 or 11, x64 | The desktop app is Windows only for now (D144) |
| Node.js | v24.15.0 | npm 11.13.0 comes with it |
| Rust | 1.100.1, through rustup | Target `x86_64-pc-windows-msvc` |
| Visual Studio Build Tools | MSVC 14.44.35207 | The "Desktop development with C++" workload (the linker and the Windows SDK) |
| WebView2 runtime | Any current | Already part of Windows 11 |
| Git | Any | |

On its first package, Tauri's bundler downloads NSIS, which makes the installer, into `%LOCALAPPDATA%\tauri`. After that it builds offline.

You can keep the tools in one folder rather than installing them system-wide. Set `GUS_TOOLS` to that folder, holding `rustup\`, `cargo\` and, for Android, `jdk\` and `android\` (it may also hold `BuildTools\`, whose MSVC version the recorded build records). **Only the recorded build (`scripts/build.mjs`, §4) reads `GUS_TOOLS`.** For everything else (the tests and `app:build:test`), put Rust on PATH yourself; in PowerShell:

```
$env:RUSTUP_HOME = "$env:GUS_TOOLS\rustup"
$env:CARGO_HOME = "$env:GUS_TOOLS\cargo"
$env:PATH = "$env:GUS_TOOLS\cargo\bin;$env:PATH"
```

The MSVC linker must still be findable: a system-wide Build Tools install is. A machine with Build Tools only inside `GUS_TOOLS` hasn't been tried.

## 2. From a clean clone

```
git clone https://github.com/StockoL/gus.git
cd gus
npm ci
```

Run the tests from PowerShell or cmd. In Git Bash, a drive letter such as `F:` can make Vitest load its files twice. `cargo` must be on PATH (§1).

| Command | What it checks | Time |
| --- | --- | --- |
| `npm run typecheck` | TypeScript, strict | < 1 min |
| `npm test` | Vitest: the rules, the data layer against the real storage core (it builds `gus-store-cli` first), backups, guards | 1–2 min |
| `npm run test:rust` | The storage core itself, including the kill tests, which end its process at each step of a commit, a file write, a notebook switch, an upgrade and a background job, and backups with Zip64 records and more than 65,535 entries | 1–2 min |
| `npm run app:build:test` | Builds the test app (`Gus Test`, `io.github.stockol.notebook.test`) with its test hooks, and its installer in `src-tauri\target\release\bundle\nsis` (not run by the tests) | 2–6 min |
| `npx playwright test` | The journeys, run in the test app over its debugging connection | 10–15 min |

**Measurements** (not routine; each says how to run it in its header): the core's large backups (`src-tauri/store/tests/measure.rs`: 500 MB, and a real archive over 4 GiB with 66,000 entries, about 14 GB of disk, placed with `GUS_MEASURE_DIR`), and the whole app's memory while backing up, checking and restoring 1 GB of media (`e2e/memory.spec.ts`, with `GUS_MEASURE_MEMORY=1`). The test app allows one running copy at a time, so run a measurement on its own, not beside the journeys.

The journeys run the app off-screen. Its windows never take the focus, never appear in the taskbar, and never show a console. They don't disturb whoever is using the computer. Each test uses a new temporary data folder, except the isolation journey, which uses the test installation's own folder and removes it afterwards if it made it (a folder that was already there is kept).

The install check (`e2e/install.spec.ts`, W8.1) installs software for the current user, so it runs only when given two test installers: `GUS_INSTALL_OLD` and `GUS_INSTALL_NEW`. It needs the test installation's folder to be absent, and it uninstalls and removes everything at the end. WebView2 sometimes keeps its temporary folder for a few seconds after the app exits; the check reports such a folder as left behind rather than failing.

A few checks need real foreground use, or the machine itself (real sleep, reboots, clock changes, the first Tab key after opening). They are listed in `DEVICE_CHECKS.md` and aren't automated.

The 500 MB backup measurement is separate:

```
cargo test --manifest-path src-tauri/Cargo.toml -p gus-store --release --features test-hooks --test measure -- --ignored --nocapture
```

## 3. Installations and their data

Each kind of build has its own identifier, so Windows gives it its own data folder. Builds of different kinds can be installed side by side, and none can open another's notebook (L-1).

| Kind | Name | Identifier | Notebook |
| --- | --- | --- | --- |
| Production | Gus | `io.github.stockol.notebook` | `%LOCALAPPDATA%\io.github.stockol.notebook\notebook` |
| Development | Gus Development | `io.github.stockol.notebook.dev` | `%LOCALAPPDATA%\io.github.stockol.notebook.dev\notebook` |
| Test | Gus Test | `io.github.stockol.notebook.test` | `%LOCALAPPDATA%\io.github.stockol.notebook.test\notebook`, or `GUS_DATA_DIR` |

Only test builds contain the test hooks: the data-folder override (`GUS_DATA_DIR`), the off-screen windows (`GUS_QUIET`), kill points, the answer queue for file dialogs, and holding tables. The recorded build refuses a production package that contains any of them.

**Don't run a production build on a computer whose production notebook isn't yours to test with.** Production data is never used by the tests.

## 4. Recorded packages

```
npm run build:windows          # production installer
npm run build:windows:test     # test installer
```

The script:

1. refuses to build if anything is uncommitted;
2. checks the tools against `scripts/toolchain.json`;
3. exports the committed revision to a new folder with `git archive`, so nothing uncommitted or ignored can get in;
4. installs the exact npm packages (`npm ci`) and builds with Cargo's lock file;
5. inspects the program: test hooks are refused in production and required in a test build;
6. writes the installer and a record (`<installer>.json`) to `.builds/` (or `GUS_BUILDS`).

The record holds the revision, the tools, each command, the lock files' sha256, the installer's and program's sha256, what the package contains and its signing. Any manual or device check names the record of the build it used.

Windows installers aren't signed. Windows SmartScreen warns on first run (L-4: no spending). An installer installs for the current user only, and installing a newer one over an older keeps the data folder. That was checked on 12 Dec 2026 with the recorded test installer `Gus-Test_0.1.0_x64-setup.exe` (revision e9aed55) and a 0.1.1 installer built from the same export with only the version changed (not recorded, kept outside the repo). The notebook, the installation identity and the notebook record were kept, and uninstalling removed the program and its Start menu entry.

## 5. Android

The Android project is `src-tauri/gen/android` (committed, D146). Emulator results are always labelled as emulator results, never as device results (D158).

**What you need in addition**: the JDK, the Android SDK with build tools and NDK at the versions in `scripts/toolchain.json` (`android`), and the Rust targets `aarch64-linux-android` and `x86_64-linux-android`. The recorded build reads them from `GUS_TOOLS` (`jdk\`, `android\`). `GRADLE_USER_HOME` may name where Gradle keeps its downloads; the first build downloads Gradle and its plugins.

**Installations**: Tauri ties the Java package to its identifier, so every package keeps `io.github.stockol.notebook` as Tauri's identifier. Test and development packages get their own Android application id instead (`…notebook.test`, `…notebook.dev`), from the Gradle property `gusInstallation`. Android gives each application id its own private storage. A test build refuses to run under any other application id. Packages allow no Android backup or device transfer.

```
npm run build:android:test     # recorded test package (debug, both architectures)
npm run build:android          # recorded production package (needs the release key)
```

- **Test and development packages** are debug packages, signed with the Android SDK's debug key. The recorded build needs `ANDROID_USER_HOME` to name the folder that holds that key; without it, Gradle would quietly make a new key in your home folder, and packages would stop installing over each other. The record names the signing certificate's SHA-256.
- **Production** is a release package signed with Gus's key, which Louis holds outside Git (L-4). The build needs `GUS_ANDROID_SIGNING`: a properties file outside the repository with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. Without it the build refuses.
- **The record** also names the application id and label, each architecture's storage core and its sha256, the test-hook markers found, and that Android backup is off. A production package with test hooks, or a package with the wrong application id, is refused.

**The emulator check** (`e2e/android.spec.ts`) installs packages on an emulator started without a window (`-no-window`) and drives each page over the WebView's DevTools socket through adb, so nothing appears on screen. It runs only when told where things are:

```
$env:ANDROID_HOME = "<sdk>"; $env:ANDROID_AVD_HOME = "<avd folder>"   # an AVD named gus, or set GUS_AVD
$env:GUS_ANDROID_APK = "<test package>"
$env:GUS_ANDROID_APK_NEWER = "<a newer test package>"     # optional: update in place
$env:GUS_ANDROID_APK_DEV = "<development package>"        # optional: side by side
npx playwright test e2e/android.spec.ts --project=desk-1400
```

It clears the test and development packages' data on the emulator. The renderer check needs `adb root`, so use an emulator image that allows it (Google APIs, not Google Play).

**Not yet on Android**: backups through the system file picker give content URIs, which the storage core can't use yet.

## 6. If something fails

- **Vitest: "Couldn't build the storage core for the tests"**: cargo isn't on PATH, or `RUSTUP_HOME`/`CARGO_HOME` aren't set (§1). Vitest then also says "No test files found"; that's a side effect, not a second problem.
- **Android: "INSTALL_FAILED_UPDATE_INCOMPATIBLE … signatures do not match"**: the package was signed with a different debug key from the one installed. Build with the same `ANDROID_USER_HOME`, or uninstall the package from the emulator first (its data goes with it).
- **The tests leave folders in `%TEMP%`** (`gus-vitest-*`, `gus-kill-*`, `gus-jobs-*`, `gus-store-test-*`). They're synthetic and safe to delete; the tests don't yet remove them.
- **Playwright: "The test app didn't open its debugging port"**: build the test app first (`npm run app:build:test`).
- **The recorded build stops with "uncommitted changes"**: commit or stash them. The build is only from committed work.
