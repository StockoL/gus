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

You can keep the tools in one folder rather than installing them system-wide. Set `GUS_TOOLS` to that folder, holding `rustup\`, `cargo\` and, for Android, `jdk\` and `android\`. The build script then uses those tools and nothing else.

## 2. From a clean clone

```
git clone <repository> gus
cd gus
git switch gus
npm ci
```

Run the tests from PowerShell or cmd. In Git Bash, a drive letter such as `F:` can make Vitest load its files twice. If `cargo` isn't on PATH, set `RUSTUP_HOME`, `CARGO_HOME` and PATH to your Rust folders first.

| Command | What it checks | Time |
| --- | --- | --- |
| `npm run typecheck` | TypeScript, strict | < 1 min |
| `npm test` | Vitest: the rules, the data layer against the real storage core (it builds `gus-store-cli` first), backups, guards | 1–2 min |
| `npm run test:rust` | The storage core itself, including the kill tests, which end its process at each step of a commit, a file write, a notebook switch, an upgrade and a background job | < 1 min |
| `npm run app:build:test` | Builds the test app (`Gus Test`, `io.github.stockol.notebook.test`) with its test hooks | 2–6 min |
| `npx playwright test` | The journeys, run in the test app over its debugging connection | 10–15 min |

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

The Android project and its recorded build are added in F1 step 8. This section is completed with it. Android packages are signed with Gus's key, which Louis holds outside Git (L-4). Emulator results are always labelled as emulator results, never as device results.

## 6. If something fails

- **Vitest: "Couldn't build the storage core for the tests"**: cargo isn't on PATH, or `RUSTUP_HOME`/`CARGO_HOME` aren't set.
- **Playwright: "The test app didn't open its debugging port"**: build the test app first (`npm run app:build:test`).
- **The recorded build stops with "uncommitted changes"**: commit or stash them. The build is only from committed work.
