# F10 stage B, sitting 1: results and proposed corrections

*16 Dec 2026. Release candidate `23f1df2`, version 0.2.0, test build. Authorised by D181; readiness accepted by D182. Nothing has been corrected: §5 and §6 are proposals for review. Sitting 2 and stage C haven't started.*

## 1. Summary

- **Reported**: I1–I2, C1–C4, W1 (A1, A4, A4b, A6–A13) and W2 (B5–B14) all passed. W1 and W2 were confirmed collectively, not step by step.
- **Retained evidence agrees** with I1, I2, C1, C3, A1 and A6. It can't speak to C2, C4 or most of part B.
- **Retained evidence doesn't show** what six steps normally leave behind (A4, A4b, A8, A9, A10, B7), nor a pasted row for A7. Those are recorded as *reported passed, not corroborated*. §3 says why, and what would settle it.
- **Five observations**, each with a cause and a proposed disposition (§5). One is a defect with a one-rule fix (the heading's focus border).
- **One further defect found while investigating**: keeping a capture while it is still recording puts the recording in the *next* capture (§5.6).
- **Recommended**: one small batch of corrections, a new release candidate, then sitting 2 on that (§6).

## 2. After the session

| Step | Result |
| --- | --- |
| No Gus or Narrator running | Confirmed |
| Both notebooks preserved before anything opened them | `F:\gus-06b\evidence\f10\stage-b\sitting1\preserved\` (`gus-test`, `w8`). Every file's SHA-256 matches the original. Only further copies were read. |
| Notebooks sound | Both: schema 13, SQLite integrity check clean; every stored media file matches its recorded hash |
| Keyboard list | Already exactly as recorded (en-GB: United Kingdom, United Kingdom Extended). Nothing needed applying. |
| Microphone and camera privacy | **Allow**, as recorded, at every level checked |
| Narrator's own settings | Unchanged from the 14 Dec recording |
| Installed program | Gus Test 0.2.0; its `gus.exe` matches the build record (`77296941…0e7f4`). It stays installed for sitting 2. |
| Gus Development; production | Not installed; no production folder |

## 3. Results and what supports them

**Corroborated**: the notebook shows it. **Reported only**: the step leaves nothing to check. **Not corroborated**: the step normally leaves something, and it isn't there.

| Step | Reported | Evidence |
| --- | --- | --- |
| I1, I2 | Pass | **Corroborated**: installed program and version; a new notebook created at 00:31 |
| C1 voice note | Pass | **Corroborated**: a 6.8 s recording with sound, kept in a capture. Its level was measured; it wasn't listened to, so its words aren't confirmed. Four other recordings were made and removed. |
| C2 microphone refused | Pass | **Reported only**: a refusal leaves no record by design. The setting is back to Allow. |
| C3 photo or file | Pass | **Corroborated**: a PNG chosen as a file, kept as the original. The camera part couldn't be done (§5.2). |
| C4 dictation | Pass | **Reported only**: a capture with a clean sentence is there, but not the checklist's sentence, and Gus can't tell dictated words from typed ones |
| A1 accents | Pass | **Corroborated**: `200ml crème fraîche`, composed correctly, nothing doubled |
| A6 paste of three lines | Pass | **Corroborated, in the other notebook**: the three rows, exact and in order, are in a new *Romesco* in Gus Test's notebook, not in the prepared one |
| A4, A4b Japanese | Pass | **Not corroborated**: no Japanese text and no `Warm the … gently` step in either notebook |
| A7 formatted paste | Pass | **Not corroborated**: no such row |
| A8 caret kept | Pass | **Not corroborated**: the row reads `2 shallots`, never `2 large shallots`, in either notebook |
| A9 second window | Pass | **Not corroborated**: *Hollandaise* has no draft, so `1 tsp Dijon mustard` was never saved there |
| A10 step by keyboard | Pass | **Not corroborated**: the method has only its three original steps |
| A11 reordering | Pass | **Reported only**: the rows are in their original order, which is also how moving one and moving it back would end |
| A12, A13 | Pass | **Reported only** |
| B5, B6, B8–B14 Narrator | Pass | **Reported only**: listening leaves no record |
| B7 arrows, `2` to `4` | Pass | **Not corroborated**: no such row in the prepared notebook; it still says `2` in the other |

**What the files say about W1 and W2**
- In the prepared notebook, one record changed: the *Romesco sauce* draft, saved 23 times between 00:51:21 and 00:52:25. The only difference left is the crème fraîche row.
- The last capture in Gus Test was kept at 00:48:36, the prepared notebook was last written at 00:53:27, and the pasted rows went into Gus Test at 00:53:48–00:54:00. Parts A and B were planned at about 35 minutes.

**What that doesn't prove.** Rows can be typed, checked and then removed, and 23 saves leaves room for that. The database's free space was searched for the missing words too and held nothing beyond the fixture's own, but SQLite reuses that space. So this is a gap in the evidence, **not evidence that a step failed**.

**Proposed standing**: keep the reported passes, marked as above. Don't close the matching W8 items (D173) on the uncorroborated steps until Louis says how they were done, or they are repeated in sitting 2 (A4, A4b, A7–A10, B7: about 10 minutes, leaving the rows in place).

## 4. Checklist errors (mine)

- **C3** said to choose **Take a photo**. That button never appears on a desktop computer (§5.2); it should have said **Add photo or file…**.
- The checklist didn't say to **leave the edits in place** for comparison. Sitting 2's version should.

## 5. Observations

Each was investigated hidden, with the same recorded program and a throwaway notebook. Screenshots are in `…\sitting1\observations\`.

### 5.1 Audio capture feedback: usability gap, confirmed
While recording, a small red dot, a running time and **Stop** appear in the middle of the dialog. Afterwards the only sign is a row reading "Recording", with no length and no way to hear it until the capture is kept and opened from the Inbox. Nothing shows whether the microphone is picking anything up.
**Proposed**: correct the second part. Show the recording in the dialog with its length and a player, using the piece the Inbox already uses (`MediaItem`). A live level meter would be new functionality: leave it for the trial to ask for.

### 5.2 Camera: intentional, and the wording is accurate
**Take a photo** is offered only where the main pointer is a finger (a tablet or phone); on the desk, photos are added as files. This is stated in the code (`CaptureDialog.tsx`). The plan said "camera where the platform offers one" (F3.3), but the desktop consequence was never put to Louis plainly. The button relies on a web feature that asks a phone for its camera; desktop browsers open a file chooser instead, so showing it here would mislead. The button shown, **Add photo or file…**, says what it does.
**Proposed**: no code change; correct the checklist. Direct camera capture on Windows would be a new feature, outside F10. Meanwhile, take the picture with Windows' Camera app and add the file. *Not checked*: a Windows computer whose main pointer is touch would show **Take a photo** and probably open a file chooser.

### 5.3 Image preview: usability gap, confirmed
After choosing a picture, the dialog shows its file name only. The picture is first seen in the Inbox, so a wrong choice is easily kept.
**Proposed**: correct with 5.1: the same `MediaItem` shows a small preview in the list.

### 5.4 "Adopt": the idea is sound, the button is bare
- **What it means**: the draft becomes the recipe, as a numbered revision that never changes; earlier ones stay in the history. It is separate from *saving* (automatic, and never adopts) and from *which version a kitchen uses* ("in force", chosen separately).
- **Where it's unclear**: the button says only **Adopt…**, beside "Draft saved · not adopted yet". Neither says what is adopted or what for. The explanation ("Adopting makes the draft the recipe") appears only after pressing it.
- **Wordings to avoid**: *Save* (already automatic), *Use* (means the kitchen's choice), *Publish* (nothing is shared).

**Proposed**: keep "adopt" as Gus's word, and name the object where it's first met. Button: **Adopt as the recipe…**. Status: "Draft saved · not the recipe yet". The dialog, history and model don't change. This is a choice of words for Louis.

### 5.5 Focus border at opening: defect, cause found
- **Reproduced**: opening Gus on the screen last used (other than Today), or a second window there, draws the 3 px border on the heading. Opening on Today doesn't, and nor does clicking to a screen.
- **Cause**: going back to the last screen counts as a move between screens, so the heading takes focus, which is right, as screen readers then announce it. With no click or key yet, WebView2 treats that focus as a keyboard one. Gus has a rule hiding the border for pointer users, but the heading's own style sits in a later style layer (`page.css`, `blocks`) and wins over it (`foundation.css`, `global`).

**Proposed**: correct. One CSS rule beside the heading's own, hiding the border only until a key is pressed. Focus still moves, Narrator still announces, and the first key brings keyboard borders back. Nothing in `navigationFocus.ts` changes, so the earlier focus corrections stand. A window opened with Ctrl + N would also start without the border.

### 5.6 Found while investigating: Keep while recording (defect)
- **Reproduced**: type some words, start recording, press **Keep** without pressing Stop. The capture is kept **without** its recording, and the recording is waiting in the **next** capture, where it would be kept with the wrong words.
- **Cause**: closing the dialog is what ends the recording, after the capture has been made and the draft cleared. No recording is lost, but it is attached to the wrong note.
- Neither session notebook shows this having happened.

**Proposed**: correct before sitting 2. **Keep** first ends the recording and waits until it is stored, then keeps everything together. If storing fails, nothing is kept and the dialog says so.

## 6. Proposed corrective work, before sitting 2

| # | Correction | Why now | Targeted checks |
| --- | --- | --- | --- |
| 1 | Keep while recording (5.6) | Attaches evidence to the wrong note | New journey: words, record, Keep: one capture with both, and the next starts empty. Closing mid-recording still keeps it for next time. A failed store keeps nothing. |
| 2 | Heading border (5.5) | Seen at almost every start | New journey: reopen and second window on Library: heading focused, no border; after a key, borders show. The focus unit tests and `w8-input.spec.ts` unchanged and passing. |
| 3 | Recording and picture shown in the dialog (5.1, 5.3) | Confirms what is being kept, in the app's commonest action | Capture journeys; 320, 390 and 1400 px and 200 % text; axe; a large photo; Remove still works; bytes read only when shown |
| 4 | "Adopt" wording (5.4), if agreed | Small, and best judged during the trial | Adoption journeys; no "Adopt…" left alone |

- **1 and 2** are demonstrated defects. **3 and 4** are usability changes that need Louis's agreement as exceptions to "no general refinement".
- **Then**: a new recorded candidate (0.2.1), full unit, storage and end-to-end runs, the update from 0.2.0 in place, and search latency by the same method.
- **Why before sitting 2**: otherwise sitting 2 would verify a build about to be replaced. Sitting 2 would begin by updating Gus Test in place, which also checks the update on a real installation.
- **Not proposed**: direct camera on Windows, a level meter, any change to the adoption model.

## 7. Still open

- Louis's answer on the uncorroborated steps (§3), or repeating them.
- Sitting 2; stages C and D; Android (M-2).
- The unexplained termination of the automated launch process (D182), carried into the trial. No Gus failure was reported in this sitting, and none is visible in what it left.
