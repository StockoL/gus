# Review 06B: bounded execution plan

**Status**: accepted as the working basis, 7 Dec 2026. 06B.1 is complete except for Narrator (`../reports/06B.1.md`). Each later stage needs its own authorisation.

## 1. Stages

| Stage | Answers | Ends with |
| --- | --- | --- |
| **06B.0** | What is tested, and what counts | This plan |
| **06B.1** | Does anything cheap and decisive rule a candidate out? | §4 |
| **06B.2** | Are operational taps safe? W1, W2, W7 (desktop and emulator) | Reject, or continue provisionally |
| **06B.3** | Can a chef write and research in it? W3, W4, W6, W11 | Reject, or continue |
| **06B.4** | Does knowledge survive moving and breaking? W5, W9, W10 | Reject, or continue |
| **06B.5** | Does it hold on real devices? W1, W6, W7, W8 | Pass or fail by platform |
| **06B.6** | Comparison and recommendation | Louis chooses |

**06B.5 can't be completed with the present equipment.** It needs a physical Android tablet, and a means of building and signing for Apple devices. 06B.6 may report without them, but can't support a final selection.

## 2. Effort

**What counts against a ceiling**: active work on that candidate.

| Category | Counts? |
| --- | --- |
| Setup: toolchain, project, first build | Yes |
| Implementation | Yes |
| Debugging | Yes |
| Verification: running and reading tests | Yes |
| Unattended: downloads, long builds, kill runs, four-hour sessions | No; elapsed time recorded |
| Shared fixtures and harness | No; its own ceiling |
| Louis's own time | No; recorded apart |

A log in the workspace records start, stop, candidate and category.

**Proposed ceilings, in hours**

| Stage | Tauri | Flutter | PWA control | Shared | Most |
| --- | --- | --- | --- | --- | --- |
| 06B.1 | 2 | 2 | 1 | 2 (set-up shared by both, and the Apple desk check) | 7 |
| 06B.2 | 4 | 4 | 3 | 3 | 14 |
| 06B.3 | 4 | 4 | 3 | 3 | 14 |
| 06B.4 | 3 | 3 | 2 | 2 | 10 |
| W9, with 06B.4 | 0.5 | 2 | 0.5 | – | 3 |
| 06B.5 | 3 | 3 | 1 | 1 | 8 |
| 06B.6 | – | – | – | 3 | 3 |

Louis's guide figures are used where given. The rest are proposals.

**Cautions**
- 06B.3's four hours must cover four workloads. They'd be done in this order: W3, W4, W11, W6. Whatever isn't reached is *not tested*.
- The control and Tauri can share a web interface. The time for that is logged once, and shown both ways: as Tauri's true cost, and as what Tauri would cost alone.
- The order alternates by stage, Tauri first and then Flutter first, because the second attempt benefits from the first.
- **These hours measure an AI agent's work.** They say little about how long Louis would take to learn or maintain a candidate. That's assessed separately in 06B.6.

## 3. Checkpoints and stopping

- **At half the ceiling**: a note in the log of what's done, what's left, and whether it fits.
- **At the ceiling**: stop, report, and ask. An exhausted allowance isn't a failed candidate.
- **At a mandatory failure**: stop that candidate's work. Make a minimal reproduction, attribute the cause, and try a contained fix within what remains. Then report.
- **At once, for everything**, if the work would need a purchase, an account, a push, real data, an experimental dependency, weakened system security, or a change to `gus` beyond documents.
- **Evidence first.** A test is dropped and reported as not tested, rather than shortened quietly.

## 4. Precise scope of 06B.1

**Purpose**: find cheap, decisive problems before any real prototype is built. Probes only: no ticket screens, menu, stock or library.

### What Louis would be authorising

| # | Permission | Note |
| --- | --- | --- |
| 1 | Install on Windows: Rust (stable); Visual Studio C++ Build Tools; Flutter 3.50.x stable; a JDK; the Android SDK, NDK and emulator | All free, but their licence terms must be accepted. Perhaps 30 GB in all (an estimate). Removed at the end if wished |
| 2 | Create `F:\gus-06b\`, outside both repositories, with local git and no remote | No space in the path, because Android and Flutter tools often mishandle spaces |
| 3 | Turn on virtualisation: a BIOS setting (SVM) that **only Louis can change**, the Windows Hypervisor Platform feature, and a restart | Windows reports it off. Without it, T3 and F3 are *blocked*, and the rest goes ahead |
| 4 | Optionally, install NVDA | Free. Narrator alone is enough to begin |

### Probes

Windows first, so that the emulator delays nothing.

| Probe | What's done | Passes if | If it doesn't |
| --- | --- | --- | --- |
| **T1 Tauri: windows and commits** | Two windows. Rust holds SQLite. One button runs a repeat-safe operation of several writes; the other window shows it. Kill at K1–K4, five times each | No confirmed operation lost or doubled; the other window hears within 1 s | Mandatory failure |
| **T2 Tauri: editing and access** | Ten text rows in each window. Keyboard, Narrator, composition; kill the web view's renderer | All rows readable and editable; focus never moves by itself; the renderer's death loses no confirmed operation | Mandatory failure |
| **T3 Tauri: Android renderer** (wry #1901) | T1's page on the emulator. Force the web view's renderer to die, ten times | Nothing confirmed is lost, **and** the app recovers or restarts cleanly, as it is or by a contained fix | Nothing lost but the app closes: an open risk for Louis. Confirmed operation lost: mandatory failure |
| **T4 Tauri: background job** | A 60-second job with a checkpoint. Type during it, cancel it, kill it, resume it. It calls one TypeScript rule | Resumes; typing isn't held up; the rule isn't written again in Rust | Open risk, with the cause |
| **F1 Flutter: two windows, stable** | No experimental flags. Two windows by the separate-engine method. Shared SQLite, the same operation and kills as T1. Memory with one window and two | As T1 | **Louis decides.** *Failed; a process per window was then tested and passed on Windows (`../reports/06B.1.md` §4)* |
| **F2 Flutter: editing and access** | As T2, without the renderer test | As T2 | Mandatory failure |
| **F3 Flutter: Android** | F1's operation on the emulator; killed at K1–K4, and by the system in the background | Nothing confirmed lost or doubled | Mandatory failure. *Speed and graphics faults on tablets can't be judged here* |
| **F4 Flutter: background job** | As T4, in a background isolate | As T4 | Open risk |
| **P1 Control: durability** | Strict IndexedDB, confirming on completion. Two tabs. The operation and kills as T1, in Chrome or Edge | As T1 | Reported. The control can't be rejected; it's the comparison |
| **P2 Control: editing and access** | As T2, in Chrome or Edge | As T2 | Reported |
| **A1 Apple: desk check** | How each candidate is built, signed, installed and debugged on Louis's iPad and iPhone without a Mac; what each route costs; what free routes allow. No account, build or sign-in | A credible route exists at modest cost | Open risk for Louis before 06B.5 |

Five kills at each point are a probe. The full count belongs to 06B.2.

### If time runs short

Order of priority: F1, T1, F2, T2, P1, T3, F3, A1, T4, F4, P2. F1 and T1 come first because they're the cheapest decisive answers.

### Not in 06B.1

Any prototype beyond the probes; the fixtures, except the smallest needed; CI or Apple builds; the iPad or iPhone; real data; choosing anything; changing `gus` except for documents; pushing.

### 06B.1 returns

A report of at most three pages, `docs/gus/reports/06B.1.md`: each probe's result, evidence level and cause; versions; effort by category; a recommendation for each candidate to **continue provisionally**, **reject** or **hold as blocked**; and a precise scope for 06B.2. Then stop.

## 5. Equipment

| Device | Use | Can't show |
| --- | --- | --- |
| Windows desktop (Ryzen 5 5600X, 32 GB) | All desktop work; final evidence for Windows | Performance on a modest PC |
| iPad Pro 12.9-inch, 3rd generation, iPadOS 26.7.2 | The control now; native candidates once they can be signed | Anything about Android; a small or cheap tablet |
| iPhone (model not recorded) | As above; the slow-motion timing check | As above |
| Android emulator | Preliminary only | Speed, touch, graphics, heat, real suspension |
| *Not available*: Android tablet, Mac | – | Final selection waits for Android |

## 6. Outstanding questions

**Needed before 06B.1**

| # | Question | Recommendation |
| --- | --- | --- |
| Q1 | Approve the criteria, targets and ceilings | Approve. Targets stay provisional until physical tests |
| Q2 | Give permissions 1 and 2 above | Yes |
| Q3 | Turn on virtualisation in the BIOS | Yes, if you're comfortable doing it. Otherwise 06B.1 runs without Android |

**Not needed yet**

| # | Question | By |
| --- | --- | --- |
| Q4 | If Flutter can't do two windows on its stable release, would split panes in one window do? | **Answered: no.** They may supplement windows, not replace them (7 Dec 2026) |
| Q5 | May a public CI service build for Apple simulators? It would mean a separate repository, so that nothing deploys | 06B.5 |
| Q6 | How will an Android tablet be had: borrowed or bought? | 06B.5 |
| Q7 | Apple membership ($99 a year when checked). D127's safeguard says no essential function may depend on a paid membership, yet installing on an iPhone may in practice need one. D138 protects the *knowledge*; does the safeguard also cover the *app*? | **Answered by D141** |
| Q8 | Is encrypted continuity still in the initial release (D116)? One application or two? Does Service Mode join it? | After 06B.6 |

## 7. Investigations carried from 06B.1

Recorded at Louis's direction, 7 Dec 2026. They belong to later workloads, not to 06B.1.

| Investigation | Why | Workload |
| --- | --- | --- |
| One owner for a background job, when each window is a process | Two windows mustn't run the same job | W11, 06B.3 |
| Changing the database's version while several windows are open | An old window mustn't write to newer data (D136) | W5, 06B.4 |
| Updating the app while several windows are open | Every copy must close safely, and data survive | W8, 06B.5 |
| Bringing an open window to the front | Written for Flutter, untested: it takes over the screen | W7, 06B.2, with Louis's permission |
| Windows on macOS | Separate copies may not suit a Mac; one process may work there | W8, 06B.5 |
| Screen readers in real screens: headings, long pages, other assistive software | Narrator passed on a tiny screen; Flutter offers less to Windows | With the editing workload |
| How often Android kills a web page in long use | Tauri's fix is a restart, so frequency matters | W1.9, 06B.5, physical tablet |
