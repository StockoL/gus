# F1: permanent native foundations (plan for review)

**Status**: **accepted and authorised, 11 Dec 2026 (D160)**, with L-1 to L-6 approved and five architectural qualifications, which are folded into §7 (F1-17 to F1-21) and §5. Local implementation and commits are authorised; pushes stay under Louis's control. No production deployment, real Mep migration, hardware purchase or professional adoption.

*As proposed:* for independent review; nothing started until reviewed and authorised.

Part of `docs/gus/`. The C2.1 closure is `c2.1/SELECTION.md`; the decisions are D157–D159.

## Contents

1. C2.1 closure, in brief
2. What F1 is
3. Existing code: kept, adapted, replaced
4. Repository and application structure
5. Foundations: persistence, lifecycle, background work, updates
6. Order of work
7. Acceptance criteria
8. Requirements transferred from C2.1
9. Risks and where they're verified
10. Estimate to the Notebook release
11. Decisions for Louis
12. Blockers, and what's settled during the work
13. Dependencies

## 1. C2.1 closure, in brief

- **Tauri is selected (D157)**: TypeScript culinary rules, a web interface, Rust for native work, SQLite, and the filesystem for assets. Flutter remains a credible alternative.
- **Physical Android testing is deferred, not waived (D158).** It doesn't block selection or implementation. It's required before the applicable Android release, before professional adoption and, as sustained reliability, before professional service use. **Louis accepts the risk of substantial rework** if it reveals an unacceptable limitation.
- **The desktop assessment is closed (D159)** with its results and qualifications kept as they are. Outstanding Tauri checks move into acceptance plans (§8). Flutter questions are closed unresolved. A repeated cancellation of a serving becomes a permanent service regression requirement.
- **The experiments are preserved and not modified.** Selection is reopened only on substantive new evidence (`c2.1/SELECTION.md` §7).

## 2. What F1 is

**Goal**: the permanent application on Windows and Android, holding a notebook durably, which later steps fill with features. It covers:
- the shell and windows;
- storage, integrity and change metadata;
- media;
- backup and restore;
- device identity;
- the lifecycle;
- durable background work;
- a non-destructive update path;
- build provenance (`FPU_RECONCILIATION.md` §7).

**F1's notebook is never authoritative.** The authoritative notebook is created only at the Notebook release (D150), from the verified final Mep backup. Until then every installation holds synthetic or test data.

**Not in F1**: the Library and Mep import (F2), capture (F3), transfer (F9: only its feasibility starts here), and every later step. The existing S1–S2.1 screens are brought across where F1 needs them to prove the foundation (Settings, and one formulation round trip); the rest of their port is F2.

## 3. Existing code: kept, adapted, replaced

### The accepted web code (`gus` branch, `e84e318` and after)

| Code | Size | F1 | Why |
| --- | --- | --- | --- |
| `src/domain` | 45 files, 17 test files | **Kept** | Pure culinary rules: quantities, parsing, scaling, formulations, restriction, comparison, allergens. No storage or browser |
| `src/core` (Mep's pure logic: scheduler, prep, stock, sheet, timings) | 36 files, 18 test files | **Kept**, used from F4 | Pure, tested |
| `src/data/records.ts`, `schema.ts` | Dexie database and record operations | **Replaced** by a storage port onto SQLite (§5.1) | The only places that define Dexie tables |
| `src/data/*` that call Dexie directly: `culinary`, `development`, `drafts`, `indexes`, `integrity`, `library`, `mediaStore`, `backup/writeBackup`, `mepImport/commit` | 9 files | **Adapted** to the port: the logic stays, the calls change | F1 adapts `integrity`, `mediaStore`, backup and the record basics. The rest is F2 |
| `src/app/formulations/adopt.ts`, `create.ts`, `migration/importMepBackup.ts` | Transactions with checks inside them (D133, D135) | **Adapted** in F2. F1 proves the pattern on one adoption | Their in-transaction checks become preconditions (§5.1) |
| `src/data/backup/format.ts`, `readZip.ts`, `restoreBackup.ts`, `writeBackup.ts` | Format v1, streaming in the page | **Format kept.** Writing and restoring move to Rust; the TypeScript stays as the **reference in tests** (W5 round trip) | The page crashed at 100 MB; Rust didn't (`reports/06B-FOLLOWUP-2.md` §2) |
| `src/data/mepImport` (map, report, restrictions, stage, uuidv5, fixtures) | Pure mapping and 14 schema fixtures | **Kept**; `commit.ts` adapted in F2 | Tested against Mep's own answers |
| `src/features`, `src/ui` (Preact screens, compositions, shell) | | **Kept**. `useLiveQuery` re-implemented on change events (§5.1). `useStored` moves from localStorage to settings | Same interface for the screens |
| `src/platform` (`serviceWorker`, `storagePersistence`, `locks`, `storage`) | Browser adapters | **Replaced** by native adapters | No service worker, browser persistence or Web Locks in a native app |
| `src/config/deployment.ts`, `vite-plugin-pwa`, `gus-deploy.yml` | Web build kinds and deployment | **Replaced** by application identities (§5.6) | Browser delivery is deferred (D144) |
| Vitest unit tests | | **Kept**. Data tests run against the real storage core (§5.1) | |
| Playwright journeys with axe (`e2e/`) | | **Kept**, run against the Windows app over WebView2's debugging connection, in test builds only | The experiment's harness did this |

### The experiments (`F:\gus-06b`), not promoted wholesale

| Piece | Use in F1 |
| --- | --- |
| The commit carrying the base its writer saw, refused as "stale" if another window wrote since (`lib.rs → commit`) | **The pattern**, rewritten with tests (§5.1) |
| Renderer recovery: wry's web-view client extension and `onRenderProcessGone`, reopening at most three times a minute | **Rewritten cleanly**, with its build-time check |
| Streaming file reading, hashing, ZIP writing in Rust (`files.rs`) | **The approach** for media and backup; the code is rewritten for format v1 |
| `build.mjs`: build from a committed export, pinned tools, a build record, package inspection | **Brought into the repository** as the build script |
| `Remind.kt` (exact alarms) | Not in F1. The pattern is for F4 |
| `harness2/` tablet tooling and its safeguards | Kept in the experiments for the physical tests (D158) |
| Desk launchers, probe screens, service prototype | **Not reused** |

## 4. Repository and application structure

**Proposed (L-2)**: stay in this repository on the `gus` branch, in Tauri's usual layout. The final repository arrangement (O-11) stays open.

```
/                       package.json, vite.config.ts, tsconfig*.json
src/                    the web side, as now
  domain/ core/         culinary rules (unchanged)
  data/                 the storage port and data operations
  app/ features/ ui/    as now
  platform/             native adapters: storage, files, windows, lifecycle, device
src-tauri/
  Cargo.toml, tauri.conf.json, capabilities/
  src/
    main.rs, lib.rs     startup, windows, commands
    store/              SQLite: schema, migrations, the commit, change events
    media.rs            content-addressed files
    backup/             format v1 streaming write and checked restore
    jobs.rs             durable background work
    device.rs           installation identity
    lifecycle.rs        windows, quitting, renderer recovery
  gen/android/          generated project; customised files kept in git (D146)
  tests/                Rust tests
scripts/build.mjs       recorded builds (from the experiments)
docs/gus/BUILDING.md    how someone else builds and tests it (D146)
```

**Boundaries kept**: `domain` and `core` import nothing from `data`, `platform` or the interface. Only `platform/` calls Tauri. Rust holds **no culinary rules**: it keeps data and does mechanical work. The existing architecture guards are extended to check these boundaries.

## 5. Foundations: persistence, lifecycle, background work, updates

### 5.1 Storage

- **One SQLite notebook per installation**, owned by Rust, with WAL and `synchronous=FULL`: a confirmed write survives power loss.
- **Derived indexes go in a separate database** that can be rebuilt (`synchronous=NORMAL`), as in the experiments.
- **Tables mirror schema 5**:
  - one table per record type, with the D121 fields as columns (`aggregateId`, `epoch`, `vv`, `dot`, `deletedBy`);
  - the indexed fields as columns;
  - the record as JSON.
  
  The schema version stays meaningful (D136), and a newer notebook is refused before it's read.

**Read, decide, commit.** TypeScript reads what it needs, makes the decision, then sends a batch of writes with **preconditions**: "this draft is still at content version 7", "this aggregate is unchanged since I read it". Rust applies the batch in one immediate transaction if every precondition holds; otherwise it answers *stale*, and TypeScript reads again and decides again, or tells the chef, as D135 does. This keeps every rule in TypeScript while making the checks atomic. The experiments demonstrated the pattern (`commit` with `base`). **F1's first task is an inventory of every Dexie transaction**, to confirm each check can be written as a precondition (R-2).

**Live updates.** After each commit, Rust tells every window which tables changed. `useLiveQuery` keeps its signature and re-reads. This replaces Dexie's live queries, and works across windows.

**One implementation in tests.** The storage core is a Rust library used by the app, and by a small test runner that Vitest's data tests drive. So the existing data tests run against the real storage, not a second implementation (R-6).

### 5.2 Media and documents

- Content-addressed files in the installation's data folder: write to a temporary file, flush, then rename.
- Media records separate from bytes (D114).
- Garbage collection respects revisions, drafts, captures, legacy records, pending imports and transfer state.

### 5.3 Backup and restore

- **Format v1 unchanged** (`GUS_BACKUP_FORMAT.md`), streamed by Rust.
- **The TypeScript writer and reader stay as the reference.** A backup written by either is restored by the other, and the two are compared as canonical JSON (W5.1).
- The refusal cases stay: damaged, newer schema, interrupted, insufficient space (W5.2–W5.5).
- Files are chosen with the platform's picker (on Android, the system's document picker).

### 5.4 Device identity

- Each installation creates its identity on first start (D121) and **keeps it outside the notebook database**.
- Restoring a backup, or copying a notebook, never copies a device's identity. F9's transfer needs this, and F1 establishes it.

### 5.5 Lifecycle

| | Windows | Android |
| --- | --- | --- |
| Process | One per user, by a single-instance guard. Several windows, one notebook connection | One activity |
| Windows (D142) | Independent windows; each remembers its place | Not applicable; compositions as now |
| Leaving | Typing is saved on pause, blur, hiding and closing (as now). Quitting waits for pending commits | Saved on hiding; the process may then be ended by the system at any time |
| Page dies | Window reopens itself | Activity reopens, at most three times a minute; then it says so |
| Time | Wall clock and uptime stored together (W7.1, W7.2) | Same |
| Screen awake | Only while asked (W7.4); used from F4 | Same |

### 5.6 Separate installations (proposed wording for A-9; L-1)

- **Every build kind has its own application identifier**, so its own data folder. Production holds the authoritative notebook; development and test builds hold synthetic data only. They can be installed side by side, and **no development or test build can open the production folder**.
- **Test hooks** (a data-folder override, kill points, the debugging connection) are compiled only into test builds. The build script's package inspection refuses a production package that contains them.
- The notebook lives in the **local** application-data folder on Windows (not the roaming one), and in the app's private storage on Android.

### 5.7 Durable background work

The open question (D157): how shared TypeScript rules and durable background work go together, **without assuming an active web view**.

**Proposal (L-3)**:
1. **Rules decide when something is written, in TypeScript**, while a window is open: what to index, what a reminder says and when it falls due, what a backup includes.
2. **Rust carries out the mechanical work** from durable job records in the notebook, with or without a web view. Examples: streaming a backup, hashing and storing media, building a search index from text already written, firing a scheduled reminder (F4).
3. **No culinary judgement happens in the background.** Work that needs a rule while no window is open waits, recorded, and resumes when one opens.
4. Every job is resumable after a kill, cancellable within 2 s and idempotent (W11.1–W11.3; W11.5 by construction).
5. **Long work while Gus is behind another app on Android** needs an Android foreground service; F1 measures whether that's needed (W11.4).
6. **Not built**: an embedded JavaScript engine running the TypeScript rules inside Rust (for example QuickJS). It's recorded as the fallback if a later step genuinely needs rules without a window. It would be a significant dependency, so it would need approval (§10 of the roadmap).

### 5.8 Updates

| | Windows | Android |
| --- | --- | --- |
| Install | Per-user installer, made by Tauri's bundler. Unsigned: Windows SmartScreen warns (no expenditure; L-4) | APK installed directly. Signed with Gus's own key, held by Louis (L-4) |
| Update | The new installer over the old; the data folder untouched | Same key, higher version code; data kept |
| Before upgrading the notebook | Automatic backup, then the upgrade; refusal of newer notebooks by older builds (D136) | Same |
| Rehearsal | Every schema change upgrades a copy first, in tests | Same |

There's no automatic updater, because that would need a server and a signing service. Updates are installed deliberately.

### 5.9 Build provenance (D146)

- `scripts/build.mjs` builds production packages only from a clean, committed revision, with pinned tools.
- Each package gets a record: revision, tools, commands, lock files, sha256 and what the package contains.
- **Every manual or device check names the record of the build it used.** This closes the gap found in Louis's desktop session.
- `docs/gus/BUILDING.md` lets someone else build and test without personal data or credentials. A reconstruction from a clean clone is part of acceptance.

## 6. Order of work

Each part ends with its tests passing; the stop and report rules apply at the end of F1 (D119).

| # | Work | Checks |
| --- | --- | --- |
| 1 | Preservation (L-5); repository layout; pinned toolchain; the build script with records | A recorded build of an empty app on both platforms |
| 2 | Transaction inventory; the storage core (schema 5 tables, preconditions, change events, compatibility refusal); the test runner | Existing record, change-metadata and integrity tests pass on it |
| 3 | The storage port in TypeScript; `useLiveQuery` on events; settings; adapters replacing the browser ones | Shell, Settings and one formulation round trip (create, draft, adopt) in two windows |
| 4 | Media store on files; garbage collection | Existing media tests; kills during writes |
| 5 | Backup and restore in Rust | W5.1–W5.6 against the TypeScript reference; 500 MB within the memory seen before |
| 6 | Device identity; lifecycle; renderer recovery; clocks | W7.1–W7.3 on Windows and the emulator; recovery on both |
| 7 | Durable jobs | W11.1–W11.4 |
| 8 | Separate installations; installers; signed APK; update in place with pre-upgrade backup | W8.1 on Windows; W8.2 on the emulator (physical outstanding) |
| 9 | Playwright journeys against the Windows app; architecture guards | The existing journeys that apply to F1's screens |
| 10 | BUILDING.md; reconstruction from a clean clone | Someone-else build, done by the agent in a separate folder |
| 11 | F9 feasibility notes: identity, packages, relinquishing authority | A short note, not a design (F9 settles it) |

## 7. Acceptance criteria

The kind of evidence is named for each criterion. Emulator results are never counted as physical-device results.

| # | Criterion | Evidence |
| --- | --- | --- |
| F1-1 | Recorded production builds for Windows and Android from a clean revision. Package inspection shows no test hooks | Build records |
| F1-2 | The existing domain and core tests pass unchanged | Vitest |
| F1-3 | The existing record, change-metadata, integrity, media and backup tests pass against the storage core. Each test whose assertions had to change is listed with its reason | Vitest through the runner |
| F1-4 | No confirmed write is lost when the process is killed at any of the commit's points (W1.1, W1.4 for the storage core) | Kill tests, Windows and emulator |
| F1-5 | Two windows editing one draft: neither version lost (W3.4, D133); a concurrent change refuses adoption with "changed" (D135) | Windows, automated |
| F1-6 | Backup round trip identical with the TypeScript reference; every refusal case; interrupted restore leaves old or new, never a mixture; low storage reported, nothing lost (W5.1–W5.6) | Automated, both |
| F1-7 | A newer notebook is refused before it's read; an older one is backed up, then upgraded, in a rehearsal on a copy (D136, A-9) | Automated |
| F1-8 | Device identity survives restart and update; isn't copied by restore | Automated |
| F1-9 | Lifecycle: W7.1–W7.3; renderer recovery on Windows and the emulator | Automated; emulator labelled |
| F1-10 | Durable jobs: W11.1–W11.3 pass; W11.4 recorded | Automated; emulator labelled |
| F1-11 | Installed Windows build updates in place, data kept (W8.1). Android update in place on the emulator; **physical W8.2 outstanding** | Windows; emulator |
| F1-12 | Development and production installations side by side; neither opens the other's notebook | Windows; emulator |
| F1-13 | The Playwright journeys for the screens F1 brings across pass, with axe, on the Windows app | Automated |
| F1-14 | Someone-else build from a clean clone following BUILDING.md | Separate folder, agent |
| F1-15 | Architecture guards: no rules in Rust, no Tauri outside `platform/`, no Dexie left | Tests |
| F1-17 | **Preconditions cover every assumption behind a decision** (qualification 1): each record read, each query's membership (a scan or index lookup is invalidated by any change to that table), adoption pointers and related records. On conflict the decision is **made again from fresh reads**, never the buffered writes replayed; a decision the chef must see refuses with "changed" (D135). Tested with interleaved writers on every guarded operation | Vitest, storage core |
| F1-18 | **Rust and SQLite enforce structure** (qualification 2): declared tables only, record identity fields present and consistent, schema version, refusal of a newer notebook, staging databases never confused with the notebook. No culinary rule in Rust | Rust and Vitest |
| F1-19 | **Durable jobs survive suspension and termination** (qualification 3): progress is in the notebook; a job resumes on the next start or the next opportunity; nothing assumes it ran continuously. Scheduled notifications are **not** claimed by this; they keep their own verification (W7.5, from F4) | Kill and restart tests |
| F1-20 | **Files and the database have stated interruption semantics** (qualification 4): content-addressed files are written to a temporary name, flushed, renamed, and only then referred to in a transaction; an orphan file is collected later, never a referenced one; a restore or upgrade switches notebooks by a recorded, recoverable step. Tested by killing at each step | Kill tests |
| F1-21 | **Upgrades are recoverable** (qualification 5): the automatic pre-upgrade backup is verified before the upgrade starts; insufficient storage refuses the upgrade and leaves the notebook as it was; an interrupted upgrade leaves the old notebook or the new, recoverably; an older application refuses a newer notebook before reading it | Automated |
| F1-16 | Louis's check on Windows: install, open two windows, type in a formulation, close, update, reopen, back up and restore. The saved data is read afterwards and compared with what he reports | Manual, recorded build |

**Not part of F1's acceptance**: any physical Android criterion (D158). These stay listed as outstanding, never as passed.

**Amended after review (12 Dec 2026, D161, D162)**: F1 is provisionally accepted, subject to the focused manual Windows session (F1-16, G-1, G-2: `DEVICE_CHECKS.md` §14) and the review findings (`reports/F1-REVIEW.md`). The foreground checks G-3 to G-7, production Android signing, physical Android, sustained service reliability and W11.4 have the verification points in D162. They don’t block F2 and stay outstanding until verified.

## 8. Requirements transferred from C2.1

| From | Requirement | Step | Release |
| --- | --- | --- | --- |
| Desktop A7, A8, and A1, A4 again | Plain-text paste; caret kept across windows; accent by dead key **saved**; Japanese composition **saved** (W3.7, W3.8) | F2 | Notebook |
| Desktop B5–B9, B12–B13; W6.1 A4 | Recipe and Library with keyboard alone and Narrator; window switching; search results heard | F2 | Notebook |
| Desktop B10, B11 | Headings and word or line reading, again on the permanent build | F2 | Notebook |
| Desktop B1–B4; W6.1, W6.2 A1–A2 | Service with keyboard alone and Narrator; the allergy instruction heard with its ticket and dish | F6 | FPU |
| Desktop C1–C6, B14; PDF findings | Selection, copying across pages, keyboard selection, position kept, Find, reading order in two-column pages, Narrator reading | F8 | First update |
| 06B.3 §4 | Focus isn't lost when a pressed button becomes disabled; every screen has a main heading | F2 (screens there), F6 (service) | Notebook, FPU |
| **Louis's session: repeated cancellation** | **A second cancellation of a serving already cancelled is not an effective cancellation.** It doesn't change state, isn't counted twice, and doesn't affect reporting. The attempt may be recorded as such, never as a cancellation. A domain test, part of W1's service script, and a reporting check | F6 | FPU (regression from then on) |
| Desktop session method | Manual checks use recorded builds, and the saved data is compared with what's reported | All | All |
| D158 | Physical Android: W1.7–W1.9, W6.3, W7.3–W7.6, W8.2; how often the renderer dies; the oldest WebView version that works | Earliest practical opportunity | Before Android adoption; W1.9 before professional service use |
| F1 correction (D163) | **Recovery-copy retention policy**: which pre-upgrade and before-restore copies are kept and for how long, shown to the chef, removed only by an explicit, confirmed action or a stated policy; never discarded silently to reclaim space. Until then every copy is kept and keeps its media | F2 | Before permanent adoption |
| F1 correction (D163) | **Mep import without holding the export whole**: the Mep export is read natively and each media file streamed into the content store (today the page reads the whole export; the recovery copy and checks are already bounded) | F2 | Before real Mep migration |
| F1 correction (D163) | **Adding files without passing them through the page**: bytes sent from the page to the core (`store_put_blob`) are held for minutes by WebView2's browser process. Adding 100 × 10 MB in one session reached about 4.3 GB there and lost the page near the end, before and after the correction (every file was stored intact). Capture, import and the Mep import take files natively (a chosen file opened by the core; Android's content resolver), and anything that must come from the page is sent in bounded pieces with its memory measured | F2 (Mep import), F3 (capture) | Before real Mep migration; before capture's acceptance |
| F1 correction (D163) | **Coordination with dependent features**: Web Locks are shared by an installation's windows (verified, `e2e/shell.spec.ts`); background jobs, sync or anything outside one WebView environment that needs exclusion gets a native lease then, not before | With the dependent feature | Before that feature's acceptance |
| F1 correction (D163) | **Memory with many entries**: the core's backup holds per-entry rows and manifest in memory (66,000 entries: 441 MB to write, 221 MB to restore); measure on Android, and stream the manifest and rows if a real library approaches that | F2 (W4.7) | Before Android adoption |
| F1 manual session (design finding, non-blocking) | **Fluid layout foundations**: the layout changes at obvious, unsatisfying breakpoints and isn't responsive in the LooseLeaf sense; the Library at intermediate desktop widths shows it most (constrained controls, space shared unevenly, rigid proportions). Plan with the Library: keep structural transitions only where the composition must change, and adapt continuously within a layout through content-driven sizing, flexible proportions and meaningful minimum and maximum widths. Not by adding breakpoints. Not a redesign authorised in F1 | F2 (planning, with the Library) | Notebook |
| F1 manual session (incident, unreproduced) | **Multiline paste freeze**: flicker and unresponsiveness once, after pasting six lines (0.1.2); not reproduced off-screen, with two windows, or by a genuine paste in an activated window; not recurred in the resumed session (`reports/F1-PASTE.md`). Editor work keeps `e2e/paste-responsiveness.spec.ts`; a recurrence is captured as DEVICE_CHECKS §14 says before the window is closed | F2 (editor), and every manual session | Retained as a qualification until explained or long unrecurred in real use |
| F1 manual session (records) | **Build records name the program as installed**: Tauri writes its bundle-type marker (`UNK` → `NSS`) into the packaged copy of `gus.exe` after the record hashes it, so the installed program's hash differs from the record by those bytes alone. Record both hashes | F2 | Before the next recorded build used for a check |
| D145 | Apple feasibility on physical hardware | After F1, when Mac access exists | Final confirmation of the foundation |

## 9. Risks and where they're verified

| # | Risk | Verified at |
| --- | --- | --- |
| R-1 | **Physical Android shows an unacceptable limitation** (renderer death frequency, a WebView defect, lifecycle loss). Substantial rework, possibly of the foundation. Accepted (D158) | The first physical device session; as early as hardware allows |
| R-2 | A Dexie transaction's check can't be expressed as a precondition | F1 step 2 (inventory, first) |
| R-3 | Background work on Android needs a foreground service | F1 step 7 (W11.4) |
| R-4 | Reading a large library through Tauri's messages is slow | Measured in F2 (W4.7); F1 measures a batch read |
| R-5 | The device's WebView changes behaviour without a Gus release | Minimum version recorded; physical tests (D158) |
| R-6 | The test runner for the storage core is awkward or slow | F1 step 2. Fallback: Node's own SQLite, which would mean writing the commit twice. That needs review |
| R-7 | Losing the Android signing key: updates can't install over the old app | L-4: key held by Louis, with a second copy. Recovery always works through a backup |
| R-8 | Apple: iOS ends the page's process; keyboard and resume defects reported for web views | D145 feasibility, which needs a Mac |
| R-9 | No Windows code signing: SmartScreen warnings; some machines may block unsigned installers | Recorded; revisited only with an expenditure decision |
| R-10 | TalkBack with Tauri: untested | Physical tests (W6.3) |

## 10. Estimate to the Notebook release

**These are provisional planning ranges (±50 %), in the units of `FPU_RECONCILIATION.md` §8.** They're revised for what's now known about Tauri.

| Step | Before | Now | Why |
| --- | --- | --- | --- |
| F1 | 1–2 + 0.5 verification | **1.5–2.5 + 0.5** | Replacing Dexie with the storage core, and backup in Rust, are more than a shell |
| F2 | 1–1.5 + 0.5 | **1.5–2 + 0.5** | The rest of the data layer moves to preconditions |
| F3 | 1.5–2 + 0.5 | 1.5–2 + 0.5 | Unchanged |
| F9 | 1.5–2 + 0.5 | 1.5–2 + 0.5 | Unchanged |
| Release verification | 1.5 | 1.5 | Unchanged |
| **Agent work to the Notebook release** | 8.5–11 | **about 9.5–12** | |
| **Elapsed, from authorisation of F1** | 6–10 weeks | **about 7–11 weeks** | One agent in sessions, with reviews |
| **Louis** | | about 10–12 hours | Reviews, desktop checks, acceptance |

**The development estimate doesn't include physical Android verification.** It depends on getting suitable hardware, which isn't scheduled (D158). Development can finish before it, but **adoption on Android can't**: the Notebook release includes capture on the tablet (D144).

To FPU, the earlier staged figures still apply, plus about 1.5 units: about **21–27 units** if the TypeScript is kept (`FPU_RECONCILIATION.md` §11.1). Apple feasibility is extra, about 0.5–1 unit when a Mac is available.

## 11. Decisions for Louis

Only these need his approval. Everything else is routine engineering within an authorised F1 (D119).

| # | Decision | Recommendation | Why it's his |
| --- | --- | --- | --- |
| L-1 | **The permanent application identifier.** On Android, data belongs to the identifier, so changing it later means moving the notebook | A name-neutral, reverse-domain identifier under a domain he controls, e.g. `io.github.stockol.notebook`. Development builds add `.dev`, tests `.test`. "Gus" is still provisional (DECISION 74), so it isn't put in the identifier | Permanent, and visible in the public repository |
| L-2 | **Repository and deployment.** Keep the native app on `gus` in this repository. **Stop the web deployment** from `gus` (`gus-deploy.yml`), so pushes no longer replace the testing site. The accepted web app stays at its tags | As stated | A change to deployment |
| L-3 | **The execution model** (§5.7): rules in TypeScript at the time of writing; mechanical work in Rust from durable jobs; no judgement in the background; an embedded engine only as a recorded fallback | As stated, confirmed by F1's W11 tests | Architecture (the roadmap's escalation list) |
| L-4 | **Signing.** An Android key created locally and never in the repository, held by Louis with a second copy he keeps elsewhere. Windows unsigned for now | As stated; no expenditure | His custody; losing it has consequences (R-7) |
| L-5 | **A second copy of the experiments.** `F:\gus-06b` exists only on this disk. Make a Git bundle of it (no caches, tools or `ref/`), for Louis to keep elsewhere | As stated. Nothing is pushed | Where his copies live |
| L-6 | **Android hardware for D158.** A device he owns or may use, with authorised access. No purchase is authorised | His call when one is available | Hardware and access |

## 12. Blockers, and what's settled during the work

**Blocks starting F1**: only the review and authorisation of this plan. L-1 to L-5 are needed early in F1 (L-1 and L-4 before the first installable build), and can be answered with the authorisation.

**Release stages (D160)**: implementation completion, **Windows adoption**, **Android adoption** and **professional service adoption** are distinct. Physical Android verification is mandatory before Android adoption, and sustained physical reliability before professional service use. Outstanding Android verification doesn't by itself block a **separately authorised** permanent Windows adoption, if every applicable Windows, migration, recovery and data-continuity requirement is met. This preserves an option; it authorises no early or transitional release. Early physical Apple feasibility, and its rework risk, stand.

**Blocks the Notebook release, not development:**
- physical Android verification (D158, L-6);
- a verified final Mep backup (D120);
- Louis's acceptance (D150).

**Blocks final confirmation of the foundation**: Apple feasibility on physical hardware (D145), which needs access to a Mac.

**Settled during implementation**, without asking:
- table layout and indexes;
- the form of preconditions;
- the change-event format;
- job records;
- the test runner;
- installer options;
- folder names under the data folder;
- the order of work within §6.

These are reported at F1's stop.

## 13. Dependencies

Each is new to the permanent repository. The pinned versions are the ones the experiments used, unless a security fix requires otherwise.

| Dependency | Reason |
| --- | --- |
| `tauri` 2.13 and `tauri-build` (Rust); `@tauri-apps/api`, `@tauri-apps/cli` (npm) | The selected foundation |
| `rusqlite` with bundled SQLite | The notebook database, the same SQLite version on every platform |
| `serde`, `serde_json` | Records cross between TypeScript and Rust as JSON |
| `sha2` | Content addresses for media; backup hashes |
| `zip` (deflate only) | Format v1 is a ZIP |
| `tauri-plugin-single-instance` | One process owns the notebook on Windows |
| `tauri-plugin-dialog` | Choosing where a backup goes and which to restore, including Android's document picker |

**Removed**: `dexie`, `fake-indexeddb`, `vite-plugin-pwa`, `@vite-pwa/assets-generator`. `fflate` stays only for the reference reader and writer in tests, unless Rust covers them.
