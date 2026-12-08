# 06B.2–06B.4 follow-up

> **Continued in `06B-FOLLOWUP-2.md`**, which answers §3 and §4 below.

8 Dec 2026, after the independent review. **No technology is selected or rejected.** Nothing was pushed, deployed or bought.

## 1. Outcome

| Asked for | State |
| --- | --- |
| Backup defect | **Fixed**, in its own commit (`BACKUP_CORRECTION.md`) |
| Notifications, indexing behind another app | Done on the emulator. *Neither separates Tauri from Flutter* |
| Tauri's slow backups on Android | **Cause found**; contained experiment proposed (§3) |
| Long sleep | **Passed on the emulator**, both, 30 and 120 minutes |
| Desktop checks | Instructions and launchers ready: `../c2.1/06B_DESKTOP.md`. **Waiting for Louis** |
| Flutter's PDF viewer | **Waiting for Developer Mode**: same document, part C |
| Physical tablet | Proposed: `../c2.1/06B5_PROPOSAL.md`. Not begun |
| PWA | Concluded. Its page-recovery result is qualified in `06B.2.md` |

## 2. Emulator results (E2, for the record)

**Reminders (W7.5).** Both apps used the *same Android code*, not their frameworks' add-ons, so this is mostly about Android.

| When the reminder was due | Tauri | Flutter |
| --- | --- | --- |
| In front, behind, or device asleep | Shown, within 0.03 s | Shown, within 0.02 s |
| App killed, or ended by Android | Shown, within 0.3 s | Shown, within 0.2 s |
| App force-stopped by the user | **Not shown** | **Not shown** |
| After the device restarted | 1 of 2 tries | 1 of 1 |

Android cancels a force-stopped app's reminders, whichever framework it uses. Tauri's missed one is **unexplained and unresolved**: no cause was established. Windows wasn't tested: its notifications would appear on Louis's screen.

**Indexing behind another app (W11.4).** A job of about 12 seconds finished normally. With ten times the text:

| | Tauri | Flutter |
| --- | --- | --- |
| Behind another app, or screen off | **Paused after about 70 s** | **Paused after about 70 s** |
| On return | Carried on from there, and finished | Carried on from there, and finished |

Android freezes any app left behind, and nothing was lost. A long import would need to be shown as Android "foreground work" in either framework. *That affects Gus's design, not the choice.*

## 3. Tauri's backup speed on Android

**It is the web view's file transfer, and it's a limit of Tauri itself.** Android doesn't let Tauri read raw bytes sent by a page. Tauri's own code says so, and sends them as text instead: 1 MB becomes 3.7 MB.

| | Unoptimised, as first reported | Optimised |
| --- | --- | --- |
| Page to Rust, each MB | 0.57 s | **0.31 s** |
| Rust to page, each MB | 0.01 s | 0.01 s |
| Restoring the 6.4 MB backup | 3.5 s | **2.1 s** |
| Backing it up | 3.7 s | **2.2 s** |

So the 3.6 s reported before was **partly my unoptimised build**. Flutter's 0.4 s was unoptimised too. Nearly all the rest is the transfer.

**It matters beyond backups**: any photo or book handed from a page to Rust pays it. At this rate 1 GB would take over five minutes, and a large book might not fit in memory. *Estimates, from an emulator.*

**Proposed experiment, 1½ hours at most:**
- Rust opens the backup, checks each file's hash and stores it. The page gets only the records, and *its existing TypeScript rules still judge them*. Backing up works the same way in reverse.
- About 100 lines of Rust and two ordinary libraries (ZIP, SHA-256). The storage design doesn't change.
- **Passes if** every W5 test still passes, 6.4 MB restores in under 1 s, and a 100 MB file works.
- **Stop** if it needs the rules rewritten in Rust.

*Worth doing*: it's cheap, and shows whether Tauri's one clear storage disadvantage is real.

## 4. Blocked on Louis

1. **An hour at the desktop**: `06B_DESKTOP.md`.
2. **Developer Mode**, yes or no.
3. **A tablet**, and approval of `06B5_PROPOSAL.md`.
4. **The Rust file experiment** (§3), yes or no.

## 5. Effort and evidence

Agent minutes, logged as the work was done: backup fix 4; Android tests 60, *mostly waiting*; building the reminder code and launchers 5. Reports are in the log.

| Test | Command, from `F:\gus-06b` | Results |
| --- | --- | --- |
| Transfer | `node harness2/ipc.mjs` | `results/b5-tauri-ipc-unoptimised.json`, `-optimised.json` |
| Reminders | `node harness2/w75.mjs`, then `w75.mjs boot` | `results/b5-w75.json`, `b5-w75-boot.json` (the Tauri retry only; the first pair are in §2) |
| Indexing | `node harness2/w114.mjs tauri,flutter front,behind,asleep`, with `10` added for the long job | `results/b5-w114-short.jsonl`, `b5-w114-long-*.json` |
| Sleep | `node harness2/w7s.mjs 30`, then `120` | `results/b5-sleep-*` |
| Earlier backups | – | `results/gus-backup-fix.json` |

The long Tauri indexing run used a longer file; Flutter's copied rows within its database, because its prototype couldn't load a file that size. Both then indexed the same amount.
