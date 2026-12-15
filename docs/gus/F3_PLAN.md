# F3: Capture and evidence (preparation)

Part of `docs/gus/`. Roadmap step F3 (`GUS_ROADMAP.md` §5a; `FPU_RECONCILIATION.md` §7): *capture and evidence*, S3 with A-11, for the **Notebook release** (D150). Authorised 15 Dec 2026 ("F2-S acceptance and progression to F3", D175). This is the short preparation DEVELOPMENT.md §3 asks for, not a new proposal.

**Status (15 Dec 2026)**: F3.1 to F3.6 done; stopped for review at the F3 acceptance boundary. Report: `reports/F3.md`.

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
- **The run** is kept device-locally (`gus.capture.importRun`) until it finishes; carrying on skips the source paths the run already has (by the `importRunId` index). No schema change: each file's bytes are stored first and its media record and capture written in one transaction, so an interruption leaves complete captures and at most unreferenced bytes for garbage collection.
- **The Inbox list** shows 200 captures at first, with "Show more", so a large import stays quick to open.
- **A-11 wording** (O-14), proposed for acceptance with F3: *One original (a photograph of a notebook page, an imported note, a document) may give rise to several interpreted items. Each points back to the same original and, where the chef says, to the part it came from. Probable repeats are suggested, never merged. Neither a later date nor position in a source establishes authority. Text and image files exported from other applications can be imported as captures, keeping originals and provenance; an unknown date is recorded as unknown, never replaced by the import date. An interrupted import leaves what it imported complete and identified, and nothing half-written. Imported material is usable and searchable by its text, title and description before it is interpreted. No direct integration with another application is built.*

## 6. Estimate

F3 stays at **2–2.5 units** (F2-FINAL §10). Risks at its upper end: audio recording in WebView2 and the Android WebView (permissions), and the evidence workspace's narrow-screen views.
