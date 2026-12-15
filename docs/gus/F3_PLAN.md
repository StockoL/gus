# F3: Capture and evidence (preparation)

Part of `docs/gus/`. Roadmap step F3 (`GUS_ROADMAP.md` §5a; `FPU_RECONCILIATION.md` §7): *capture and evidence*, S3 with A-11, for the **Notebook release** (D150). Authorised 15 Dec 2026 ("F2-S acceptance and progression to F3", D175). This is the short preparation DEVELOPMENT.md §3 asks for, not a new proposal.

**Status (15 Dec 2026)**: F3.1 to F3.6 done; principal implementation accepted (D176). The import identity correction and F3-C (§7) done. **F3 accepted as complete (D177)**, with search latency recorded as a qualified exception. Reports: `reports/F3.md`, `reports/F3-C.md`.

## 1. Scope

From S3 (`GUS_ROADMAP.md`), FPU §6 (Capture row), A-11 and F2_PLAN §9's reading:

- **Global capture**: one surface from every screen; typing, photos, files and voice together; no classification first; the current record offered as a removable association; back to where the chef was, with its state.
- **Original evidence**: media records keep the original, with provenance (origin, file name, when captured or *unknown*); identity separate from bytes (D114). Dictated text is text; recorded audio is kept as audio; nothing transcribes it (D107, D154).
- **Associations** (D111, GUS_ARCHITECTURE §7.2): navigational and evidential, with roles, direct or suggested, indexed both ways; shown on the records they point to (GUS §38: no searching the Inbox for evidence already linked).
- **Restriction**: captures start `unknown`; media inherit the strictest of what uses them; automatic operations only tighten; loosening is a recorded assertion (§7.4).
- **Quiet Inbox**: open captures, no counts of overdue work, no pressure; captures can stay unsorted indefinitely; set aside and bring back.
- **Pending evidence and interpretation** (§7.3, GUS §39–§43): a capture linked to a formulation as evidence is pending for that revision; it never changes the adopted revision. It can be worked into a draft beside the evidence (desk: parallel workspace; narrow: switchable views), kept separate (a new preparation from it), or set aside. One source may yield several interpreted items, each pointing back to the original and to the part it came from. Probable repeats are suggested, never merged.
- **Collection import (A-11)**: a folder of plain text and common images becomes captures with their originals and provenance; an unknown date stays unknown; resumable; other files kept as unread originals.
- **Search**: captures by title, description and typed or dictated text (D154).

**Not in F3**: automatic photograph recognition or transcription (D154, D107); AI interpretation; iPhone capture (D144); journal entries and investigations (F8); literature (F8); techniques and reference notes as records; F4 and later; F9 transfer (its requirements are kept for every new record: §4).

## 2. Dependencies

- F2 closed (D175). Media store with native file intake (F2 W2.7, D163): bytes never pass through the page except one bounded recording at a time.
- Restriction domain and `canDisclose` (S0). The parallel workspace composition and the draft editor (S2, W7).
- Search derivation (W6, D172).
- **Physical Android remains deferred (D158)**: tablet camera and microphone are built on the shared web capture paths and checked in the emulator where possible; physical verification stays a gate before Android adoption. Emulator evidence is never presented as device evidence.

## 3. Sequence

| Step | Content | Acceptance |
| --- | --- | --- |
| F3.1 Records | Schema 11: `captures`, `associations`; media provenance (origin, file name, captured-at or unknown, derivatives list); restriction propagation; search entries for captures; integrity rules; blob references; tombstones and undo; backup format row | Unit tests: round trip through backup, restriction cases (Mep's, ported in S0, plus capture propagation), integrity, GC keeps everything a capture uses |
| F3.2 Capture and Inbox | Capture dialog (text, files, context association, save and return; Escape keeps what was typed); Inbox; a capture's page (title, description, mark, links, set aside); captures shown on linked records | Journeys at 320, 390, 1400 px, axe, 200 % text, keyboard; tap counts |
| F3.3 Photo and voice | Camera where the platform offers one (Android file chooser with capture), attach files natively, record audio (kept as original; a note about other people's voices, GUS §37); dictation through the system keyboard | Journeys with a synthetic recording; emulator where possible |
| F3.4 Evidence and interpretation | Pending evidence on formulation pages (exact revision and element, "still in the current version" or what changed); "Work from this" into a draft beside the evidence; "New recipe from this"; several items from one source, each with its part; repeats suggested; outcomes recorded (worked in, kept separate, set aside) | Evidence never changes an adopted revision; survives reorder and deletion; journeys for each outcome |
| F3.5 Collection import | Choose a folder; text and images become captures, other files kept unread; resumable run; unknown dates kept unknown | Interrupted import resumes with nothing half-written; provenance kept |
| F3.6 Verification | Full suite on a recorded build, latency at 5,000, screenshots, report | GUS_ROADMAP §7, §8 journeys that apply |

Checkpoint: the end of F3 (the acceptance boundary). Defects found in F2 behaviour are corrected where demonstrated, without reopening F2.

## 4. Carried requirements

- **F9** (FPU §5.1; F9 W0 note): every new record is a `RecordBase` with its own aggregate, version vector, dot, epoch and tombstone; ids are UUIDs; no derived data is stored as a record; restriction travels with the record; nothing assumes one device.
- **Targeted reads** (D170): a record's captures come from the association index, never by reading every capture.
- **Interaction**: reading pages hold no inputs; 48 px targets; tap counts stated; one clear primary action.

## 5. Settled here (ordinary decisions, recorded for review)

- **Where the Inbox lives**: it isn't a sixth destination (GUS §75). It opens from the Capture surface and from the Library's collection ("Inbox"), and Today will show it quietly when Today exists. No badges or counts that read as obligations.
- **Pending evidence outcome** is kept on the evidence association (`pending`, `worked-in`, `kept-separate`, `set-aside`), since one capture can be evidence for more than one formulation; the capture's own status (`open`, `organised`, `set-aside`) says whether it still needs the chef.
- **Evidence is kept against the formulation's current version** (its adopted revision, else its latest); a formulation with no version yet can be linked to, not given evidence. Whether the evidence is still current, or what became of its line or step in a later version (reads the same, changed, removed), is worked out when shown, never stored.
- **Worked in tightens**: recording "worked in" makes the formulation at least as restricted as the capture (§7.4 rule 4, a derivation), and says so; Undo puts back the outcome and the capture's status, but never loosens the recipe. "New recipe from this" offers only classifications at least as strict as the capture.
- **The capture leaves the Inbox** (status `organised`) when it is made into a recipe, or when none of its evidence is pending. Set aside stays set aside.
- **Working from a capture** opens the ordinary draft editor with `?from=<link>`: the capture in the second region in place of "How it reads", one tap to switch. Nothing is copied into the draft.
- **Probable repeats** are recipes search finds by the new recipe's name, listed in the dialog with a pointer to "Use as evidence" instead. Never merged.
- **Folder import**: every file becomes one capture with its original kept as media (origin `import`): `.txt`/`.md` files are also shown as words (UTF-8, first 200,000 characters), images are shown, other files are kept unread. Title from the file name; source path is the folder's name and the path inside it; `capturedAt` is null; the file's last-changed time is kept as `fileModifiedAt`. Hidden and system files and links are left out (and counted); at most 20,000 files, 16 folders deep, per import.
- **Folder access**: a folder chosen to import from may be listed, and files inside it read, until Gus closes; nothing outside it, no links out of it, nothing written there (src-tauri/src/files.rs). After a restart the chef chooses the folder again to carry on.
- **The run** is kept device-locally (`capture.importRuns`, one per unfinished import) until it finishes. It is matched by the folder's canonical full location, which the native side returns when listing; that location is never written to a capture, a media record or a backup. A folder that only shares the name is a new import, and the review says so; the chef may also start a new import of the same folder deliberately. Carrying on skips each file the run already has with the same size and last-changed time (by the `importRunId` index); a file changed since is imported again as a new capture, said so, and the earlier capture is left as it was (D176: no overwriting, no synchronisation). No schema change: each file's bytes are stored first and its media record and capture written in one transaction, so an interruption leaves complete captures and at most unreferenced bytes for garbage collection.
- **The Inbox list** shows 200 captures at first, with "Show more", so a large import stays quick to open.
- **A-11 wording** (O-14), proposed for acceptance with F3: *One original (a photograph of a notebook page, an imported note, a document) may give rise to several interpreted items. Each points back to the same original and, where the chef says, to the part it came from. Probable repeats are suggested, never merged. Neither a later date nor position in a source establishes authority. Text and image files exported from other applications can be imported as captures, keeping originals and provenance; an unknown date is recorded as unknown, never replaced by the import date. An interrupted import leaves what it imported complete and identified, and nothing half-written. Imported material is usable and searchable by its text, title and description before it is interpreted. No direct integration with another application is built.*

## 6. Estimate

F3 stays at **2–2.5 units** (F2-FINAL §10). Risks at its upper end: audio recording in WebView2 and the Android WebView (permissions), and the evidence workspace's narrow-screen views.

## 7. F3-C: evidence and uncertainty (D176)

Authorised with D176, to be completed before F9.

**Scope.** By hand, optional and light:

- **Disagreeing evidence**: from a piece of evidence ("Disagrees with…"), the chef chooses other evidence for the same recipe that disagrees with it. The pieces are shown together on the recipe and on each capture, in the order captured, each with the version, line or step, part and outcome it already had, and how that compares with the recipe now. Neither a later date nor position makes one right. It stays *not settled* until the chef records a resolution: corrected, kept as a separate recipe, both hold in different contexts (the contexts required), confirmed as it is, or something else. Resolving changes nothing else: the captures, media, evidence links and outcomes stay as they were. Reopening keeps the earlier resolution.
- **Specific uncertainty** (GUS §44): on a capture or a recipe ("Not sure about…") for the whole recipe or one line or step of its current version: missing quantity, unclear unit, unclear handwriting, guessed ingredient, instruction not confirmed, yield not known, storage not known, or something else, with an optional note. A recipe already shows a line with no amount and a yield not recorded in its own structure, so those two aren't offered on a recipe (no duplicate annotation). The same open uncertainty recorded twice is the same record.
- **Not built**: automatic conflict detection or comparison, AI, automatic correction, a confidence score, counts, reminders or any task workflow, literature, F8.

**Schema.** The no-schema-change approach was checked against the requirements and not taken. Associations are binary links with a role and an evidence outcome. A disagreement joins two or more pieces of evidence and needs a note, a status and a resolution with its history; an uncertainty needs a kind and a note, and may be about an exact version's line or step. Fitting either into associations would have overloaded `part` and `outcome` with meanings an earlier reader would misinterpret. So schema 12 adds one record table, `uncertainties`, additive, that **reuses** the existing references: `about` is a capture or a recipe (`NavigationalRef`) or a recipe's exact revision and element (`EvidentialRef`, the same shape evidence uses), and a disagreement's members are the ids of existing evidence associations. Earlier builds refuse a schema 12 notebook (D136).

**Canonical integrity (now).** Each uncertainty is a `RecordBase` with its own aggregate, version vector, dot, epoch and tombstone. Restriction is the strictest of what it's about when recorded (the capture, the recipe, every capture whose evidence is in it), tightened on every later write and when a capture is made stricter, never loosened; what is shown and what any later transfer uses is the stricter of that and the sources now. Resolve, reopen and note edits carry the dot they were shown at and are refused if it changed (stale-operation precondition). Deleting a capture tombstones what was noted about it in the same change, and Undo brings it back; a disagreement whose piece was deleted stays, showing that piece as deleted. Backup round trip, integrity rules (kinds, statuses, resolutions, references live or deleted, evidence for the same recipe, two or more pieces) and the deep check cover it.

**F9 transfer obligations** (recorded, not built):

1. Referential closure: a transferred disagreement needs its evidence associations, their captures and the revisions they point at, or it is transferred as a disagreement whose pieces are absent (never silently dropped pieces).
2. Restriction gating uses the effective restriction (stored, tightened by the sources now) and the transfer's own disclosure decision (`canDisclose`); a disagreement involving a workplace capture is workplace.
3. Concurrent resolution on two devices is a conflict on one record: both resolutions are kept (one current, the other among `earlierResolutions`) rather than one silently winning.
4. Device-local import run state (`capture.importRuns`, with folder locations) is never transferred; capture provenance stays the folder name and relative path.
5. Tombstones of uncertainties travel like any other record's.

**Platform** (D176): the Android manifest declares neither `RECORD_AUDIO` nor `CAMERA`, so recording (and possibly the camera) will fail on Android: a known implementation gap, kept with the Android device gate (D158), not changed now. Real Windows microphone permission and physical dictation, microphone, camera and file choice remain to be verified on hardware.
