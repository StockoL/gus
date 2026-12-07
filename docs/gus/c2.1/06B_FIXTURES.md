# Review 06B: canonical fixtures

**Status**: 06B.0, 7 Dec 2026. Specified only. Generators are written in the stage that first needs them.

## 1. Common rules

- **Synthetic.** No real kitchen, dish, person or recipe. The repository is public.
- **Deterministic.** Seed `gus-06b-1`. The generator fixes its own random algorithm (xoshiro128**, seeded by SHA-256 of `seed + fixture name`), so no language's built-in one is used. Ids are UUIDv5. Dates start from 2026-01-01T00:00:00Z.
- **Generated once**, by one Node program. Candidates read the same files; they never regenerate them.
- **Canonical JSON**: UTF-8, LF, keys sorted, no insignificant space, lists in their meaningful order or by id. A manifest records each file's SHA-256, and a run starts by checking it.
- **No large binaries in git.** Generated files stay in the disposable workspace.
- **A fixture error is corrected for all candidates**, and affected results are rerun.

## 2. FX-SVC: service

**Menu**: Dish A to Dish F. The names displayed run from 6 to 40 characters, to test the layout.

**States.** Ticket: *entering, active, advance, sent*. Serving: *called, ready, cancelled*.

| Operation | Does |
| --- | --- |
| o01 | Opens T1 |
| o02, o03 | Add S1 and S2, both Dish A: two deliberate taps |
| **o03 again** | A retry. **Nothing changes** |
| o04, o05 | Adds S3, Dish B. T1 becomes active |
| o06, o07 | Opens T2. Adds S4, Dish A |
| **o08** | S4: reported allergy, wording "no nuts, check sauce", kind *unresolved instruction* |
| o09, o10 | Adds S5, Dish A, ordinary. T2 active |
| o11 | S1 ready |
| o12, o13 | Opens T3. Adds S6, Dish C. *T3 is part-entered* |
| o14 | S2 ready, while T3 is part-entered |
| o15, o16 | Adds S7, Dish C. T3 active |
| o17, o18 | T1 amended: S3 cancelled; S8, Dish D, added |
| o19–o21 | Opens T4. Adds S9, Dish B. T4 becomes advance |
| o22–o24 | Opens T5. Adds S10, Dish A. T5 active |
| **o25** | "All ordinary Dish A ready": one operation. **S5 and S10 only. Never S4** |
| o26, o27 | S8 ready. T1 sent |
| o28, o29 | Opens T6. Adds S11, Dish C. *Left part-entered* |
| o30, o31 | S6 ready; then undone |

**Expected end**

| Ticket | State | Servings |
| --- | --- | --- |
| T1 | Sent | S1 A ready; S2 A ready; S3 B cancelled; S8 D ready |
| T2 | Active | **S4 A called, with its allergy instruction**; S5 A ready |
| T3 | Active | S6 C called; S7 C called |
| T4 | Advance | S9 B called |
| T5 | Active | S10 A ready |
| T6 | Entering | S11 C called |

- **Outstanding on active tickets**: Dish A, 1 with an allergy and 0 ordinary; Dish C, 2.
- **Shown apart**: advance, Dish B 1; part-entered, Dish C 1.
- **Events**: 31. The undo and the cancellation are events; the retry isn't.

The expected state after *each* operation is produced from this table by the generator, and is what a killed run is compared with. After a kill, the state must equal that of some unbroken run of operations from o01, including every confirmed one.

**Attempt to merge (must be refused)**: name S4 and S10 in one group-ready operation. Nothing changes.

**Timing run**: 250 taps cycling add serving, ready, undo, over four active tickets.

**Long session**: the script repeated with new ids, at one operation every 20 seconds, for four hours; a tick every minute; a kill at 1 h and 3 h.

## 3. FX-STK: section stock

One item, *Component X*, in three places.

| Step | Action | Expected |
| --- | --- | --- |
| 1 | Section fridge: 6 portions, exact | Recorded |
| 2 | Chilled reserve: about 2 containers | Recorded as an estimate |
| 3 | **Killed, then restarted** | Returns to the freezer, steps 1 and 2 kept |
| 4 | Freezer: left not checked | Not zero |
| 5 | Summary | "6 portions; about 2 containers; freezer not checked". **No total** |
| 6 | One operation: replenish the section, move 1 container from freezer to defrost, make a note to prepare more | Three actions, or none (K1–K5) |
| 7 | Look again at the freezer | Still not checked: moving one container says nothing of how many remain |
| 8 | Correct step 1 to 5 portions | Summary says 5; both observations kept |
| 9 | Delete the summary and rebuild it | Identical |

A second item, *Component Y*, has the observation *unknown*. It's distinct from not checked, and from zero.

## 4. FX-EDT: editing

**Text**: `BEURRE_BLANC` (7 lines) and `LONG_RECIPE` (24 lines) from `e2e/recipes.ts`, and the 42 quantity cases in `src/domain/quantity/fixtures.json`, for original wording.

**Behaviour**: the accepted tests at `e84e318` are the specification.

| Covers | Where |
| --- | --- |
| Rapid typing; Enter, Backspace, paste; correction; two windows; interrupted removal; phone rows | `e2e/writing.spec.ts` |
| Development and adoption | `e2e/development.spec.ts` |
| Who owns focus | `e2e/navigation-focus.spec.ts` |
| Two windows, one draft (D133) | `src/app/formulations/windows.test.ts` |
| Removal and alternatives (D134–D136) | `src/app/formulations/finalAmendments.test.ts` |

**Added**

| Input | Expected |
| --- | --- |
| Typing at 12 characters a second, then 30, one row to the next without pausing | Text identical to the script |
| Paste of 24 lines with CRLF, tabs, a blank line, a bullet and a trailing space | One row per non-blank line; wording as the present app keeps it (the golden result is taken from it) |
| `crème fraîche ½ tbsp`, precomposed and decomposed accents | Kept exactly as entered |
| Type three rows, paste five, delete one; undo to the start; redo to the end | Both ends identical |
| Composition left open while autosave fires and another window saves | Composition continues; the text is whole |

Where the accepted app doesn't provide a behaviour, such as undo across rows, the requirement is the line above and the control must build it too.

## 5. FX-LIB: library

| Records | Number |
| --- | --- |
| Preparations, with their formulations | 5,000 |
| Revisions | 20,000: most have 1–4, a few have 60 |
| Knowledge and experience records | 15,000 |
| Media metadata records | 10,000, over 20 small images reused |
| Literature passages | 100,000, averaging 80 words |
| PDF | One of 800 pages: selectable text, a contents list, 40 small images |

- **Words** come from a fixed invented vocabulary of 8,000, weighted as natural language is, plus 200 real culinary terms and 50 accented ones.
- **Planted queries**: 200, in five groups of 40: exact name; start of a name; two words; accented word typed plainly; no result. Unique invented tokens are planted so that the right answer is known. The generator writes the expected ids.
- **Common words** are timed, with the result limited to the first 50.
- **Two sizes**: full, and one-tenth for development. Only the full size counts.

## 6. FX-BAK: backups

**The good backup**: format 1, schema 5, written by the present code from synthetic records. It holds at least one of every record table; every kind of quantity; a formulation with 60 revisions; one with a retained alternative draft, and one with a removed alternative; each restriction; tombstones; 5 media files; accents and emoji.

**Permitted differences after the round trip**: backup date, app name and version, archive order and compression.

| Damaged backup | Expected refusal (the present code's) |
| --- | --- |
| A text file renamed | `not-a-backup` |
| No manifest | `missing-manifest` |
| Another app's manifest | `unknown-format` |
| Format 2 | `unsupported-format-version` |
| **Schema 6** | `newer-schema`, before any write |
| No data file | `missing-data` |
| One byte changed in the data | `data-hash-mismatch` |
| Broken JSON, with a matching hash | `malformed-data` |
| A record removed, with a matching hash | `count-mismatch` |
| A media file absent | `media-missing` |
| A media file altered | `media-hash-mismatch` |
| An extra file | `unexpected-file` |
| A link to a record that isn't there | `integrity` |
| Archive cut off half way | A refusal; whichever code the reference gives |
| A path such as `../x` in the archive | A refusal; nothing written outside |

**Situations**: restoring over existing data (`target-not-empty`); killed at 10%, 50% and 95%; storage limited to half what's needed, by a small virtual disk or an injected failure. The method used is reported.

## 7. FX-CON: continuity

A and B begin from the same 50 records.

| # | On A | On B | Expected on both, after exchange |
| --- | --- | --- | --- |
| C1 | Edit draft 1 | Nothing | A's edit |
| C2 | Edit draft 2 | Edit draft 2 differently | Both kept as alternatives; neither discarded |
| C3 | Adopt a revision of formulation 3 | Adopt another | Both revisions exist; the one in force is an open question for the chef |
| C4 | Delete record 4 | Edit record 4 | The edit isn't lost; the chef decides |
| C5 | Tighten the restriction on 5 | Nothing | Tightened |
| C6 | Tighten 6 | Loosen 6, deliberately | Strictest stands; the loosening is kept as unresolved |
| C7 | Remove the download of asset 7 | Has it | A: not downloaded, details still visible. B: unaffected |
| C8 | Delete asset 8 | Has it downloaded | Deleted on both |
| C9 | Remove the download of asset 9 | Delete asset 9 | Deleted on both; A shows no "download again" |
| C10 | Edit draft 10 twice | Nothing | One result: the later edit, with no alternative |

Then: the same file imported twice; files imported in reverse order; a third round after resolving C2 on A, where B must receive the resolution and not reopen it.

Comparison is by version vector, as in `src/domain/versions/versionVector.ts`. C3, C4 and C6 follow the approved rules: adoptions are never combined, a deletion is never a silent win over an edit, and tightening always wins (GUS_ARCHITECTURE §8, D112, D121).

## 8. FX-PRS: step reader

The 58 cases in `tests/fixtures/step-parser-test-set.json`, and the golden results: the complete output of the reference at `e84e318`, as canonical JSON. A port must match the reference even where the reference misreads. Only the cases travel to the workspace, not the fixture's notes.

## 9. FX-CLK: clock

A ticket opened at 12:00:00, checked when 20 minutes have truly passed.

| During the 20 minutes | Expected |
| --- | --- |
| Nothing; suspension; app killed; device rebooted | 20:00, within 1 s |
| Clock moved forward an hour; back an hour; time zone changed; an hour change | 20:00, within 1 s |
| Rebooted **and** clock changed | "Time uncertain" or equivalent. Never negative, and never a plain wrong figure |

A clock changed *while* the app is killed, without a reboot, must still give 20:00 if the platform exposes an uptime clock that survives. Where it doesn't, as in a browser, "time uncertain" is acceptable and is recorded as a platform limit.
