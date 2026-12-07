# Narrator assessment (Review 06B.1)

**Status**: **done. Louis reported "all passed"** (after the Android probes of 7 Dec 2026).

**What this is**: the same eleven checks on Tauri, Flutter and the PWA. It shows whether a screen reader is usable in each. It isn't a test of accessibility conformance.

## Before starting

- **Narrator will speak aloud**, and read whatever is in front. Nothing else on the computer changes, and nothing is copied to the clipboard.
- **Windows + Ctrl + Enter** turns Narrator on, and off again.
- Close or minimise anything private.
- The files are in `F:\gus-06b\narrator`. Each one closes the last test before opening its own.

## The order

1. Turn Narrator on.
2. Double-click `1-tauri.cmd`. Do the checks. Write down the answers.
3. The same with `2-flutter.cmd`, then `3-pwa.cmd`.
4. Double-click `4-close-everything.cmd`. Turn Narrator off.

## The checks

Use the keyboard only. Answer **Y** (yes), **P** (partly) or **N** (no), and say what was odd.

| # | Do this | Is this what happens? |
| --- | --- | --- |
| 1 | Press **Tab** until you reach *Add serving*, then through the other buttons | Each button's name is spoken, and that it's a button |
| 2 | Go back to *Add serving* with **Shift+Tab**. Press **Space** | It says the count is confirmed, *without* your moving |
| 3 | **Tab** on to *Ingredient 1* | The name is spoken, and that it's somewhere to type |
| 4 | Type `250g cold butter` | The letters or words are spoken as you type |
| 5 | Press **Left arrow** five times | Each letter is spoken |
| 6 | Press **Ctrl+Left arrow** twice | Each word is spoken |
| 7 | Press **End**, then **Ctrl+Shift+Left arrow** | It says the word is selected |
| 8 | Type `lard`. Press **Tab**, then **Shift+Tab** | Returning speaks the name *and* "250g cold lard" |
| 9 | **Shift+Tab** to *Open second window*. Press **Enter** | The new window is announced, and Tab works in it |
| 10 | In the new window, press *Add serving*. Press **Alt+Tab** back to the first window | You're still on *Open second window*, and the count has gone up |
| 11 | **Alt+Tab** to the second window. Press **Alt+F4** | It closes, the first stays, and it's clear where you are |

**Check 12, for all three together**: which would you least like to use this way, and why?

## Answers

Louis's report, in full: **"all passed"**. Recorded below as Y for checks 1–11 in each app. No separate answers, oddities or version were given, and none is inferred.

| # | Tauri | Flutter | PWA |
| --- | --- | --- | --- |
| 1 | Y | Y | Y |
| 2 | Y | Y | Y |
| 3 | Y | Y | Y |
| 4 | Y | Y | Y |
| 5 | Y | Y | Y |
| 6 | Y | Y | Y |
| 7 | Y | Y | Y |
| 8 | Y | Y | Y |
| 9 | Y | Y | Y |
| 10 | Y | Y | Y |
| 11 | Y | Y | Y |

**12**: not answered.

Windows and Narrator version, date: not given. The machine is the one in `../reports/06B.1.md` §10.
