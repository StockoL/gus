# Review 06B.5: the borrowed Pixel Tablet

**Status (11 Dec 2026)**: **no longer a dependency.** Tauri is selected (D157), and physical Android testing is deferred to the earliest practical opportunity on suitable hardware with authorised access (D158). This proposal, its safeguards (§8) and its thresholds are kept for whichever device is used.

**Earlier status**: approach accepted by independent review, 8 Dec 2026. **Nothing is installed.** Waiting for the owner's permission, the exact model, the dates, *and explicit authorisation to begin*. Android only.

**The question**: do Tauri and Flutter hold up on a real tablet? Above all, *how often does Tauri's page die by itself?*

## 1. What this tablet can and can't show

| Expected (Google's published figures; the first step records the real ones) | |
| --- | --- |
| Memory | 8 GB |
| Processor | Google Tensor G2 |
| Screen | 10.95 inches, 2560 × 1600, 60 Hz |

**It doesn't represent the intended hardware**, a modest tablet with about 4 GB. So:
- **A failure here counts**, and would be serious.
- **A pass counts for this tablet only.** The 4 GB question stays open until Louis buys a kitchen tablet, after Christmas.

## 2. Rules for a borrowed household device

| Rule | How it's kept |
| --- | --- |
| Invented data only | The apps start empty and are filled by the tests |
| No personal files, accounts or other apps | The lists in *What the script can do*, below. The test apps opt out of Android's backup to the owner's Google account. They're installed on the main profile only, not the household's other ones |
| Not rooted, unlocked or reset; parental controls untouched | Nothing needs any of these. If a parental control refuses *USB debugging* or the installation, **we stop** |
| No device-wide changes without approval | Only those in §3 |
| Everything removed afterwards | `tablet.mjs remove`, then §3 in reverse |

### What the script can do

**A correction.** This plan and the script first said that every device command had to be on the list. *That was wrong*: only `shell` commands were checked. Nine other `adb` calls (install, uninstall, push, reading our database, port forwarding) went round it. They were all fixed, and touched only our apps and files. Now **every `adb` call is checked**, and anything else stops the script.

| Reach | Operations |
| --- | --- |
| **Our two apps only** | Install, remove, start, stop, clear, end; read and write their own files; read their own memory and log; send them memory messages; connect to their test ports |
| **Temporary files**, named `gus-…` | Three copied on, and removed at the end |
| **The whole tablet, reading** | Model, Android and web view versions, memory, free space, battery, screen; and *which app is in front*. That last answer names other apps: it's used at once and not kept |
| **The whole tablet, acting** | **Home, screen off and screen on**, in tests 6 and 7. Nothing else |

- Taps are now made *inside* the test apps. They used to be made by Android for Tauri, and could have landed on one of the owner's notifications.
- If someone opens another app during the long session, **the script stops rather than taking the screen back**.
- If the tablet is on another person's profile, or somebody's app is open, it does nothing.
- It installs only packages that match their build record, and refuses any physical device until the agreed model and times are recorded.
- **Uninterrupted times are agreed with the owner beforehand. The owner should stop the experiment before using the tablet**, rather than rely on the script noticing.
- The project's other test scripts change settings and use root. They're now fixed to the emulator, so running one by mistake can't reach the tablet.

`node harness2/tablet.mjs check` tries the lists without a device. The safeguards were **verified on the emulator**, including that every device setting was the same before and after: `../reports/D146_COMPLETION.md`. The lists guard against mistakes; they aren't a security sandbox.

## 3. Changes to the tablet, for approval

| Change | Why | Undone by |
| --- | --- | --- |
| Developer options and **USB debugging** on; this computer trusted | Nothing can be tested without it | *Revoke USB debugging authorisations*, then Developer options off |
| *Stay awake* while charging | The four-hour session | Turned off with Developer options; check it |
| Two test apps installed | | `tablet.mjs remove` |
| **TalkBack** on, for test 8 only | | Louis turns it off |

Two things to know. While debugging is on, this computer *could* read more than the tests do, which is why the script's list exists. And notifications from the owner's other apps may appear on screen during the tests; none is opened or recorded.

## 4. Tests

Optimised builds of both, from the same commit. A coin decides which goes first.

| # | Test | Criterion | Command: `node harness2/tablet.mjs …` |
| --- | --- | --- | --- |
| 0 | **Facts**: model, Android, WebView, memory, storage | R | `facts` |
| 1 | **Install** and open | W8 | `install` |
| 2 | **Tap to the app's confirmation**, 1,000 | W1.7: p95 ≤ 100 ms (T) | `taps <app> 1000` |
| 3 | **Tap to what the eye sees**: 20 each, filmed in slow motion | R. *Kept apart from test 2* | Louis |
| 4 | **Cold start**, 10 | W1.8: ≤ 3 s (T) | `starts <app>` |
| 5 | **Four hours, uninterrupted** | W1.9 (**M**), W1.10 | `endure <app> 4` |
| 6 | **Deliberate interruptions**, *only after test 5* | W7.3 (M) | `interrupt <app>` |
| 7 | **Real sleep**: 1, 30 and 120 minutes, unplugged | W7.1 (M), W7.6 | `sleep <app> <minutes>` |
| 8 | **TalkBack**, tasks A1–A3 | W6.3 (**M**) | Louis |

**The four-hour session**: an operation every 8 seconds, a stock check every ten minutes, the library and book every half hour. The script never ends or hides the app. Memory and times are recorded every five minutes; at the end the database must match exactly.

The scripts were rehearsed on the emulator, without root. Three cautions:
- **Test 2 isn't exactly equal.** Tauri's time starts when the finger lifts; Flutter's starts slightly later, when its button responds. Test 3 is the fair comparison.
- In test 6, crashing Tauri's page hasn't worked in every rehearsal. *A pass there may mean nothing happened*; the log shows which.
- Memory readings for Tauri leave out its page, which runs in a process the script can't see without root.

Android's file picker isn't tested: neither prototype has one. Reminders and background indexing aren't repeated: the emulator showed neither separates the two.

## 5. Memory pressure

*None of this equals a 4 GB tablet.*

| | Affects | Status |
| --- | --- | --- |
| Android's "memory is short" messages, sent to our app | Our app only | In test 6 |
| Our app ended by Android while hidden; its process killed | Our app only | In test 6 |
| Tauri's page crashed | Our app only | In test 6 |
| Tauri's page filled with memory until Android ends it | **Could affect the whole tablet** | **Excluded** (independent review); emulator only |
| A third app of ours taking several GB | **The whole tablet** | **Excluded** (independent review) |

Android can't limit one app to 4 GB without root.

## 6. How failures count

- **Any spontaneous failure counts** in test 5: a crash, a freeze, or Tauri's page dying, *even if it reopens with nothing lost* (Louis, 8 Dec 2026).
- **Three outcomes, recorded separately**: *endurance* (did anything fail by itself?), *recovery* (did it come back, and how fast?) and *data integrity* (was everything stored exactly once?). The script now reports them apart.
- **A spontaneous failure is investigated, and its original evidence kept.** It doesn't by itself authorise rejecting a candidate.
- **A freeze qualifies** if the app confirms nothing for 15 seconds. *Proposed.*
- If the household uses the tablet mid-run, or the cable fails, the run is void: not failed, but *not passed*.
- If another app is in front *and* ours has ended, the run is **ambiguous**: investigated, and never a pass.
- Deliberate failures (test 6) are never mixed in.
- A lost or doubled confirmed operation stops that app's testing at once.
- A fault of the tablet, cable or test is recorded, and that run repeated once.

**Four clean hours show only** that failures probably come less often than about every 80 minutes (95% confidence). *It can reveal a bad problem. It can't prove there's none.*

## 7. Sequence

| When | What | Louis |
| --- | --- | --- |
| Before | Owner agrees to §2, §3 and the uninterrupted times. Tell me the model | 5 min |
| Day 1 | Turn debugging on and plug in. Tests 0 and 1. Film taps. Unattended: 2 and 4. **First four-hour session, evening** | 35 min |
| Day 2 | **Second four-hour session.** Then 6. TalkBack. Sleep | 1 h |
| End | `remove`; §3 in reverse; check together that nothing is left | 10 min |

**If there's only one day**: 0, 1, both sessions of 5, TalkBack, remove.

Agent time ceiling: **7 hours**, as proposed before, including preparation.

## 8. Before the tablet is connected

Required by the independent review (8 Dec 2026). **Not built yet**: part of the preparation, once authorised.

- **The agreement names the device's serial number** as well as its model. Clearing up outside the agreed time works only on that device.
- **Each test must fit in the time left.** One that doesn't isn't started.
- **If the cable comes out**: the run is over. It's kept as *not passed*, never resumed, and repeated from the start if there's time. To clear up, reconnect and run `remove`. If it can't be reconnected, Louis uninstalls both apps by hand, and the temporary files are noted as left until it can.

## 9. Needed from Louis

1. Confirmation that **the owner agrees** to §2 and §3.
2. **The exact model** (Settings, *About tablet*), and the dates.

**Settled**: a page death counts as an endurance failure even if it recovers (§6).
