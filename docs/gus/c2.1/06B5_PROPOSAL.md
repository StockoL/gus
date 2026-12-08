# Proposed Review 06B.5: a physical Android tablet

**Status**: proposal, 8 Dec 2026. **Nothing has begun.** Android only: Apple devices, accounts and spending stay unauthorised.

**The question**: do Tauri and Flutter hold up on a real tablet? Above all, *how often does Tauri's page die by itself?*

## 1. The tablet

| | At least | Why |
| --- | --- | --- |
| Type | A real Android tablet, 8 to 11 inches, with Google Play | Tauri uses the system's web view, updated through Play |
| Age | Android 10 or later, 64-bit ARM | Builds are made for this; most from 2019 onwards |
| Memory | **3 or 4 GB** | *A fast tablet would prove less*: a modest one is likelier to kill the page |
| Free space | 5 GB | Two apps and a synthetic library |
| Also | A USB cable that carries data; a charger | |

**Not a work device**, and preferably borrowed for two days, because the endurance runs are long. The owner should know that:
- *USB debugging* is turned on, then off again (a tablet setting, not the Windows one);
- two test apps are installed, then removed;
- nothing else is read or changed. A spare user profile or a reset tablet is best.

## 2. What's tested

Both apps are optimised builds for the same processor, from the same commit, with the same synthetic data. A coin decides which goes first. The tablet restarts between them.

| # | Test | Criterion | Who |
| --- | --- | --- | --- |
| 1 | **Install** both; sizes; first opening | W8 | Louis plugs in; 15 min |
| 2 | **Tap to confirmation**, 1,000 real touch events, from the touch to the app's confirmation | W1.7: p95 ≤ 100 ms (T) | Unattended |
| 3 | **Tap to what the eye sees**: 20 taps each, filmed on the iPhone in slow motion | R. *Kept apart from test 2* | Louis; 20 min |
| 4 | **Cold start and recovery**, 10 each | W1.8: ≤ 3 s (T) | Unattended |
| 5 | **Four hours, uninterrupted**, each app | W1.9 (**M**), W1.10 | Unattended; 8 h, hands off |
| 6 | **Deliberate interruptions**, *only after test 5*: page killed, app killed, another app, rotation, memory filled by other apps | W7.3 (M) | Unattended; 1 h |
| 7 | **Real sleep**: 1, 30 and 120 minutes, unplugged | W7.1 (M), W7.6 | Louis unplugs and returns; 10 min in all |
| 8 | **Background**: a long index behind another app and with the screen off; reminders | W11.4, W7.5 (R) | Unattended |
| 9 | **TalkBack**, tasks A1–A3 | W6.3 (**M**) | Louis; 40 min |

**The four-hour session**: an order every few seconds, a stock check every ten minutes, a book opened and searched every half hour; screen on, plugged in, untouched. Memory and tap time are recorded every five minutes. At the end, the database must match the expected state exactly.

## 3. How failures count

- **Any spontaneous failure counts**: an app crash, a freeze, or Tauri's page dying, *even if it reopens by itself with nothing lost*. Proposed, for approval: that's a failure of W1.9, with the recovery recorded beside it.
- Deliberate failures (test 6) are recorded apart, and never mixed in.
- A lost or doubled confirmed order stops that candidate's testing at once.
- A fault of the tablet, cable or test is recorded, and that run is repeated once.

**What four clean hours can show**: with 95% confidence, only that failures come less often than about every 80 minutes. *It can reveal a bad problem. It can't prove there's none.* More nights would tighten that at no cost in Louis's time.

## 4. Time

| | Hours |
| --- | --- |
| Preparing builds and scripts, checked on the emulator *before the tablet comes* | 3 |
| Running, analysis, report | 3 |
| **Active ceiling** (the plan's 8, less 1 for the PWA) | **7** |
| Louis | About 1½ |
| Tablet busy | About 18, over two days |

| | |
| --- | --- |
| **Day 1** | Install, film taps (Louis, 35 min). Tests 2 and 4. First four-hour session overnight |
| **Day 2** | TalkBack (Louis, 40 min). Second four-hour session. Interruptions, background. Sleep, both apps together |

## 5. If time with the tablet is short

In order: 5, 2 and 4, 9, 7, 6, 3, 8. **If it's only one day**: install, both four-hour sessions, TalkBack.

## 6. Approval needed

1. The scope and ceiling above.
2. The rule in §3 that a page death counts as a failure even if it recovers.
3. The tablet itself. **Preparation (3 h) could be authorised first**, so no borrowed time is wasted.
