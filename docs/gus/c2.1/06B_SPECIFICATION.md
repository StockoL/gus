# Review 06B: experimental specification

**Status**: accepted as the working basis, 7 Dec 2026, with the qualifications below. *Tauri was selected on 11 Dec 2026 (D157). The thresholds here stand for the permanent application unless separately amended (D158).*

> **Qualifications (06B.1 authorisation)**: a mandatory requirement stays unsatisfied until its remedy has been *demonstrated*. Tail latency, the worst delays and significant stalls are recorded beside percentiles. Physical targets stay provisional until measured on suitable hardware. Anything untested is stated as unverified. Keeping the culinary rules in TypeScript isn't assumed to be permanent.

This says *what* is tested and what counts as passing. `06B_FIXTURES.md` holds the data and expected results. `06B_PLAN.md` holds the stages, effort limits and the scope of 06B.1.

The screens and operations below exist to compare technologies. **They aren't a design for Service Mode, stock or sync.**

## 1. Candidates

| Candidate | Role |
| --- | --- |
| **Tauri** | Evolutionary reconstruction |
| **Flutter** | Full reconstruction |
| **PWA** | Experimental control: shows whether going native changes the result |
| **Compose** | Reserve. Started only if Louis says so; no limitation is accepted in advance |

Avalonia is out of this round only.

## 2. Rules of comparison

1. **Equivalent work.** The current app has no operational workflows, so all three build the same small synthetic ones, from the same contract (§3), fixtures and expected results. S2's editor isn't reused as proof that the control passes.
2. **Each at its strongest reasonable configuration**, idiomatic for its technology, on stable releases with exact versions pinned and recorded. No mandatory requirement may rest on an experimental flag, a pre-release dependency or an expected improvement.
3. **No visual polish**, beyond what a test needs.
4. **One set of culinary rules per candidate.** No engine is maintained twice.
5. **Synthetic data only.**
6. **Not tested isn't a pass or a fail.** It's reported as not tested.

### Where a failure belongs

| Code | Meaning | Counts against the candidate? |
| --- | --- | --- |
| **Design** | Our prototype is wrong | No: fix and rerun |
| **Harness** | The test is wrong | No: fix and rerun |
| **Platform** | The operating system imposes it | Equally, on every candidate it affects |
| **Framework** | Needs a minimal reproduction, or documentation plus the observed failure | Yes |
| **Unknown** | Not traced within the allowance | Reported as an open risk |

An open issue report is a reason to test, never a result.

### Strength of evidence

| Level | Source | Can |
| --- | --- | --- |
| **E1** | Desktop or automated harness | Reject, or continue provisionally |
| **E2** | Emulator or simulator | Reject, or continue provisionally. Timings are never compared with targets |
| **E3** | Physical device of the platform in question | Pass |

Windows results on Louis's desktop are E3 for Windows. An iPad result is E3 for iPadOS and says nothing about Android. **Selection needs E3 on Android.** A selection made without Apple evidence is *provisional*; final confirmation needs the chosen foundation working on physical Apple mobile hardware (D145).

### Kinds of criterion

- **Mandatory (M)**: one failure attributed to the framework, with no contained fix, leads to a recommendation to reject. A *contained fix* lives in our own code or a small plugin; a fork of the framework isn't one.
- **Target (T)**: provisional. A miss is reported and weighed.
- **Recorded (R)**: measured, with no threshold.
- **Secondary (S)**: considered only among candidates with no mandatory failure, after recorded differences in reliability, accessibility and editing. Described, never scored (D147).

**Louis decides every rejection.**

### What each candidate must also answer

| Candidate | Questions |
| --- | --- |
| **Tauri** | Where the TypeScript and Rust boundary lies. Proposal under test: **all culinary rules in TypeScript; Rust holds only transactions, files, jobs and notifications**. Can one command make several writes in a single transaction (the stock SQL plugin reportedly can't, #886)? Are commands repeat-safe? Do all windows hear of a change? Can background work use the culinary rules without a Rust copy of them? |
| **Flutter** | On the *stable* channel, can two desktop windows work, including by a separate engine per window? How do they share the database and hear of changes? What does each cost in memory? Is text editing and screen reading acceptable in both? |
| **PWA** | Strict IndexedDB durability (native `durability: 'strict'`; Dexie's `chromeTransactionDurability`), confirming only when the transaction completes. What does each browser actually honour? A SQLite-in-the-browser variant is allowed if IndexedDB fails, and is reported separately |

Native candidates use SQLite in WAL mode with `synchronous=FULL`. Killing the app and losing power are different tests: §5 covers the first. The second is tested only on physical hardware Louis agrees to risk, and otherwise stays unverified.

## 3. The operation contract

Every operational action, in every candidate, follows this.

1. **One gesture, one operation.** The gesture creates a unique operation id (a UUID) before anything else happens.
2. **Repeat-safe.** Applying the same id again changes nothing and returns the first result. Reusing an id with different content is refused.
3. **Deliberate repeats are different ids.** Two taps on a dish are two servings. The app never guesses that a second tap was accidental.
4. **All or nothing.** The event and everything it changes commit in one transaction. Related actions, such as a stock transfer's two ends, are one operation.
5. **Add, never overwrite.** Amending, cancelling and undoing add events (TI-7).
6. **Part-entry is durable.** A half-entered ticket is saved data.
7. **Two visible states**:
   - **Acknowledged**: the touch was seen. Immediate, and visibly pending.
   - **Confirmed**: durably saved. Shown only after the commit returns.
8. **A failed save is shown** and can be retried with the same id. It's never silently dropped.
9. **Order.** Queued operations commit in the order they were made.

### Termination points

| Point | The app dies | After restart |
| --- | --- | --- |
| **K1** | Before commit | Absent, and was never shown as confirmed |
| **K2** | During commit | Wholly present or wholly absent |
| **K3** | After commit, before confirmation | Present once, even if retried |
| **K4** | After confirmation | Present once |
| **K5** | With operations queued | An unbroken run from the start of the queue: no gaps, no duplicates. Every confirmed one is present |

K1–K5 are forced by test hooks that stop the process at the named point. Hooks are absent from builds used for timing.

## 4. How things are measured

### Timing a tap

| Mark | Moment |
| --- | --- |
| t0 | The system's timestamp for the finger or pointer lifting |
| t1 | First frame showing *acknowledged* |
| t2 | The commit returns |
| t3 | First frame showing *confirmed* |

- **Tap to confirmation is t3 − t0.** t1 − t0 and t2 − t0 are recorded too.
- These are software marks. They leave out the touchscreen's and display's own delay. Twenty taps are checked against the iPhone's slow-motion camera on physical devices, and any constant gap is reported.
- **Sample**: five runs of 200 taps, after 50 unmeasured warm-up taps. Report p50, p95 (nearest rank), p99 and the maximum. p95 must meet the target in *every* run.
- **Warm**: app open, screen already drawn. **Cold**: process not running. **First tap after a cold start** is reported separately, not mixed in.
- **Conditions**: release build, on charge, no other app in front, device and system version recorded.

### Recovery

From tapping the icon, after the process has been killed, to the correct tickets being shown and accepting a tap.

### Memory

The sum of every process the app owns, web-view and engine processes included: after start, with the workload loaded, and at the end. Private working set on Windows.

### What fifty trials can show

Fifty clean kills don't prove a rate of zero. They only show, with 95% confidence, that failures are rarer than about 6%. That's why the targeted kills matter more, and why one unexplained failure is enough to stop.

## 5. Workloads

| | Workload | From 06A | Stage |
| --- | --- | --- | --- |
| W1 | Operational reliability | W1 | 06B.2, 06B.5 |
| W2 | Section stock | W2 | 06B.2 |
| W3 | Culinary editing | W3 | 06B.3 |
| W4 | Research | W4 | 06B.3 |
| W5 | Persistence and interoperability | W5 | 06B.4 |
| W6 | Accessibility | W6 | 06B.1, 06B.3, 06B.5 |
| W7 | Lifecycle | W6 | 06B.2, 06B.5 |
| W8 | Distribution | W7 | 06B.1 (desk), 06B.5 |
| W9 | Engine portability | W7 | 06B.4 |
| W10 | Continuity | new | 06B.4 |
| W11 | Background processing | new | 06B.1 (probe), 06B.3 |

### W1. Operational reliability

Run the service script (FX-SVC), then the kills: **50 at random moments** (seeded, so they can be repeated), and **10 at each of K1–K5**.

| # | Criterion | Kind |
| --- | --- | --- |
| W1.1 | No confirmed operation lost, in any trial | M |
| W1.2 | No operation applied twice by a retry; every deliberate repeat counted | M |
| W1.3 | No allergy instruction lost, moved to another serving, or merged | M |
| W1.4 | Nothing shown as confirmed before its commit returned | M |
| W1.5 | The script ends in exactly the expected state, with part-entry intact | M |
| W1.6 | An arriving order moves no control and takes no focus | M |
| W1.7 | Tap to confirmation: p95 ≤ 100 ms, physical device | T |
| W1.8 | Recovery from cold ≤ 3 s, physical device | T |
| W1.9 | A four-hour session on a physical tablet: no crash, freeze or lost state | M (E3) |
| W1.10 | Memory and tap timing at the start and end of those four hours | R |

### W2. Section stock

Uses FX-STK.

| # | Criterion | Kind |
| --- | --- | --- |
| W2.1 | Unknown and not checked never become zero, or enter a total | M |
| W2.2 | One item in several places keeps separate observations, kinds and units | M |
| W2.3 | Related actions commit together or not at all, through K1–K5 | M |
| W2.4 | An interrupted check resumes at the same place with everything entered | M |
| W2.5 | A correction or summary leaves the original observations unchanged; a summary can be rebuilt from them | M |

### W3. Culinary editing

**The common specification is S2 and S2.1 as accepted at `e84e318`**: D128, D133–D136, and the tests listed in FX-EDT. Each candidate builds one recipe editor: ingredient rows and a method.

| # | Criterion | Kind |
| --- | --- | --- |
| W3.1 | Rapid typing of the dense recipe: no character lost, reordered or duplicated | M |
| W3.2 | Multiline paste becomes rows; the chef's original wording is kept exactly | M |
| W3.3 | Undo and redo restore text and rows, across a row boundary and a paste | M |
| W3.4 | The same draft in two windows: neither version is lost, and the alternative is offered (D133) | M |
| W3.5 | Focus is taken only by the chef: no save, reading or other window moves it, the caret or the selection | M |
| W3.6 | Every editing task by keyboard alone | M |
| W3.7 | Selection by mouse, touch and keyboard; clipboard to and from other apps, as plain text | M |
| W3.8 | Input composition: accents by dead key, Windows emoji panel, dictation, and one input-method language. Autosave during composition doesn't break it | M |
| W3.9 | Keystroke to screen, p95 | R; ≤ 100 ms is the W4.3 target |

On a platform with only one window, W3.4 uses two editing sessions.

### W4. Research

FX-LIB: a large synthetic library, a long PDF, and the editor in a second window on Windows. The quantities are test sizes, not forecasts.

| # | Criterion | Kind |
| --- | --- | --- |
| W4.1 | Every planted query returns exactly its expected results | M |
| W4.2 | Find by name p95 ≤ 100 ms; search of literature p95 ≤ 500 ms. 200 queries, warm, last keystroke to results drawn | T |
| W4.3 | Typing in the editor p95 ≤ 100 ms while indexing runs | T |
| W4.4 | PDF: first page ≤ 2 s; jump to a distant page ≤ 1 s | T |
| W4.5 | The place in the document survives switching windows and restarting | M |
| W4.6 | Editing and reading both stay usable, side by side | M |
| W4.7 | Time to load the library; cold start with it loaded; memory | R |

The PDF viewer may differ by candidate, and may be a stable library. Its licence is recorded.

### W5. Persistence and interoperability

**Opening the ZIP isn't enough: the meaning must survive.** The present code is the reference. It writes FX-BAK, the candidate restores it and writes its own backup, and the reference restores that. The two are then compared as canonical JSON.

| # | Criterion | Kind |
| --- | --- | --- |
| W5.1 | After the round trip these are identical: ids, relationships, quantities, original wording, revisions, restrictions, drafts and their alternatives, media hashes | M |
| W5.2 | Every damaged backup is refused with the right reason, and the existing data is unchanged | M |
| W5.3 | A backup from a newer, unsupported schema is refused **before anything is written** | M |
| W5.4 | An interrupted restore leaves the old data or the new, never a mixture | M |
| W5.5 | Insufficient storage: reported, and nothing existing is lost | M |
| W5.6 | Nothing becomes less restricted | M |

Permitted differences, such as the writing app's name and the date, are listed in FX-BAK. Any other difference fails.

### W6. Accessibility

Assessed on its own. **A limited suite can't show WCAG conformance, and none will be claimed.**

| Task | Relevant WCAG 2.2 criteria |
| --- | --- |
| A1. Add a serving, hear that it was confirmed, undo it | 2.1.1, 4.1.2, 4.1.3 |
| A2. Find the one serving with an allergy instruction, and hear the instruction | 1.3.1, 1.4.1, 4.1.2 |
| A3. Add, edit, correct and remove an ingredient row | 1.3.1, 2.1.1, 2.4.3, 3.3.2, 4.1.2 |
| A4. Move between two windows and return to the same place | 2.1.2, 2.4.3, 2.4.7 |
| A5. Use every screen at the largest text size and 200% | 1.4.4, 1.4.10 |
| A6. Focus visible; contrast; targets at least 48 px (Gus's rule) | 1.4.3, 1.4.11, 2.4.7, 2.4.11, 2.5.8 |

**Order**: keyboard and Narrator on Windows first; NVDA if installed; VoiceOver on the physical iPad and iPhone when the app can be installed; TalkBack on an emulator (preliminary), then on a physical device.

| # | Criterion | Kind |
| --- | --- | --- |
| W6.1 | A1–A4 completed by keyboard alone on Windows | M |
| W6.2 | A1–A4 completed with a Windows screen reader, without sighted help | M |
| W6.3 | A1–A3 with VoiceOver and TalkBack on physical devices | M (E3) |
| W6.4 | A5–A6 met, or each miss recorded with its cause | T |

### W7. Lifecycle

| # | Criterion | Kind |
| --- | --- | --- |
| W7.1 | Elapsed time is right within 1 s: running normally, after suspension, after the app is killed, after a reboot | M |
| W7.2 | The clock moved forward or back, the time zone changed, or the hour changed: never a negative or silently wrong time. Where the truth can't be known (a clock change across a reboot), the app says so | M |
| W7.3 | Suspended and resumed, rotated, interrupted by a call or another app: state and part-entry intact | M |
| W7.4 | The screen stays awake only while asked to | M |
| W7.5 | A local notification with the app in front, behind, killed, and after a reboot | R, per platform |
| W7.6 | Suspension for 1, 30 and 120 minutes: what the system killed, and what came back | R |

The clock method: store both universal wall time and the device's uptime clock. Where they disagree within one boot, uptime wins. A clock change isn't a reason to alter a stored event.

### W8. Distribution

| # | Question | Kind |
| --- | --- | --- |
| W8.1 | An installed Windows build updates in place and keeps its data | M |
| W8.2 | The same on a physical Android device; on Apple when that platform is delivered (D144) | M (E3) |
| W8.3 | How each platform is built, signed, installed and debugged from Louis's equipment, at what cost | R |
| W8.4 | Package size, and what a warning or store review would show the user | R |
| W8.5 | D138: what still works if the store, the certificate or the developer disappears | R |
| W8.6 | Can someone else build and test it from the repository alone (D146)? Answered from existing evidence | R |

### W9. Engine portability

The step reader, against the 58-case fixture and its golden results (FX-PRS).

| # | Criterion | Kind |
| --- | --- | --- |
| W9.1 | Results identical to the reference, every case, right or wrong | M for a candidate that ports; others show the same by running it |
| W9.2 | Effort, by category; lines before and after | R |

Tauri and the PWA keep TypeScript, so for them it's a check rather than a port. That saving is a genuine result.

### W10. Continuity

Two independent local databases, A and B, exchanging a file of synthetic records by hand. **No transport, relay, accounts or encryption.** Uses FX-CON.

| # | Criterion | Kind |
| --- | --- | --- |
| W10.1 | Each works fully while the other is absent | M |
| W10.2 | After exchange both ways, A and B hold the same records | M |
| W10.3 | Concurrent changes are kept as unresolved alternatives, never silently picked or blended | M |
| W10.4 | Importing the same file twice, or files out of order, changes nothing further | M |
| W10.5 | Restrictions only tighten automatically | M |
| W10.6 | **Removing a download** frees space on one device and deletes nothing. **Deleting the asset** is a separate act that reaches both. An asset that isn't here shows as not downloaded, never as missing or broken | M |

### W11. Background processing

Index FX-LIB's literature passages as one long job. Not the literature system.

| # | Criterion | Kind |
| --- | --- | --- |
| W11.1 | Killed at five points and restarted: it resumes, and the finished index equals an uninterrupted one | M |
| W11.2 | Cancelled: it stops within 2 s, and leaves nothing half-visible | M |
| W11.3 | The foreground works throughout (W4.3), and operations are still confirmed (W1.4) | M |
| W11.4 | What happens when the app is put behind another, per platform | R |
| W11.5 | Culinary rules aren't written a second time for the job | M |

## 6. What the comparison will report

For every candidate and criterion: passed, failed, not tested or blocked; the level of evidence; the cause code; and where the raw results are. Then effort by category, open risks, and transferable skills (S).

There's **no weighted total**. A mandatory failure isn't offset by speed elsewhere.
