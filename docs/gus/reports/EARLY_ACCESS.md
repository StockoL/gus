# Early Professional Use: feasibility assessment

**Closed, 7 Dec 2026 (D143)**: accepted. Neither a transitional Gus nor Mep will be used; effort goes into permanent Gus. The assessment below is kept as written.

**Status**: 7 Dec 2026. Read-only assessment, returned for independent review and Louis's decision. **Nothing is implemented, deployed, pushed or decided.** Separate from Review 06B.1.

**How it was done**: by reading the source at `9613d2c` (application code unchanged since `3fdd847`, the build last checked on the iPhone) and Mep's source. Nothing was run. No real notebook was opened. Effort figures are estimates.

## 1. Outcome

**An early Gus is feasible, but not as it stands: a backup can't be restored from inside the app.** Mep, the existing working app, already does most of what Levels 2 and 3 ask for.

| Level | Recommendation |
| --- | --- |
| **1. Existing Gus** | **Defer as a release of its own.** Its safety work is the prerequisite for Level 2 |
| **2. Working kitchen notebook** | **Reduce scope, then proceed if Mep won't do.** Dated notes and photographs, attached to a dish or preparation |
| **3. Section companion** | **Defer in Gus.** Use Mep or paper. Gus can't give dependable reminders on an iPhone |

**Recommended order**
1. **Start on Mep now**, after a fresh, checked Mep backup. No development is needed.
2. **Build the reduced Gus only if Mep is unsuitable**: about 4 to 7 working days for Levels 1 and 2 together, plus checks on the iPhone.
3. **Then use one notebook, not both.** Importing from Mep *replaces* the Gus notebook, and nothing goes from Gus back to Mep.

**The question that decides it: what stops Louis using Mep at work today?** If it's the recipe editor, Gus has a case. If it's capture, photographs, checklists or stock, Mep already has them.

## 2. Mep as the alternative

| | Mep now | Early Gus |
| --- | --- | --- |
| Capture, photographs, notes, plating | Built | To build |
| Checklists, stock counts, sheets | Built | To build |
| Backup **and restore** in the app | Built, with reminders | Backup only |
| Recipe editing, drafts and history | Simpler | **Better** |
| New data format to support for good | None | One, or more |
| Route to permanent Gus | Already required: the trial notebook starts from Mep's final backup (D120) | A second route |
| Fits the approved roadmap | Yes (D108) | No: needs a decision (§8) |

**Mep's limits**
- It shrinks photographs, so they aren't full-size originals.
- Gus's importer brings across recipes, dishes, ingredients and media records today. Notes, journal, sheets, checklists and counts are *kept whole*, but as temporary records waiting for their features. No meaning is lost; it isn't yet usable in Gus.
- The last known backup is from 30 Nov 2026. C0 waived a fresh one.

## 3. Level 1: existing Gus

**Blockers to real professional data**

| # | Blocker | Why it matters |
| --- | --- | --- |
| B1 | **No way to restore a Gus backup in the app.** It can save one and check one | After losing the phone, the records would exist but couldn't be put back without development work |
| B2 | **"Import from Mep" replaces the whole notebook after one confirmation.** Its recovery copy is deleted on success | One mistaken choice could lose everything since the last backup |
| B3 | **The only deployed site is for testing.** It says its data is disposable, and every push to `gus` updates it | Must never hold the real notebook |
| B4 | **Nothing prompts for a backup**, and storage protection is asked for only by hand | Recovery depends on remembering |
| B5 | **A kitchen can only come from a Mep import.** Ingredient allergens can't be entered. Preparations and ingredients can't be deleted | A notebook started empty is awkward, and allergen answers stay incomplete |

| # | Item | Assessment |
| --- | --- | --- |
| 1 | **Already available** | Library and search; reading and scaling recipes; creating, editing and adopting recipes; drafts, revisions, comparison; workplace marking of recipes; offline use; complete backups with a full check. **Dishes are read-only. Imported photographs aren't shown. Capture is a placeholder** |
| 2 | **Smallest addition** | Restore with a recovery copy kept; protect or remove the Mep import after first use; backup reminder; automatic storage request; create a kitchen; the separate identity in §6. Allergen entry stays out (§7) |
| 3 | **Prerequisites** | Decision D143 (§8); approval of a deployment; Louis's go-ahead |
| 4 | **Effort** | 2 to 3 days, plus about 2 hours on the iPhone. The restore is most of it |
| 5 | **Reusable either way** | Restore rules, damaged-backup fixtures, recovery drill, acceptance criteria |
| 6 | **Reusable only under Tauri** | The small screens. *Not* the restore code: the Tauri probe stores data differently |
| 7 | **Likely discarded** | Browser storage, service worker, web deployment |
| 8 | **Backup format** | No change |
| 9 | **Risks** | Loss or accidental replacement (B1, B2); device loss; unprotected backup files |
| 10 | **Acceptance** | §7 |
| 11 | **Impact** | Small. 06B pauses while it's built, if one person does both |
| 12 | **Recommendation** | **Defer alone.** A recipe book without dishes, photographs or capture doesn't add enough over Mep |

## 4. Level 2: working kitchen notebook

**The smallest useful form is one new kind of record**: a dated capture, with text or photographs, optionally *about* a dish or preparation.

| Asked for | How a capture meets it |
| --- | --- |
| Plating photographs | A photograph about the dish |
| Dish assembly instructions | A note about the dish, pinned first |
| Personal quality reminders | A pinned note |
| Rapid capture | The capture button, with nothing else to fill in |
| Simple working notes | The same |

Correcting a pinned note adds a new one and keeps the old. Dishes have no revision history in Gus, so editing Gus's existing plating text would overwrite what was there. This avoids that.

| # | Item | Assessment |
| --- | --- | --- |
| 1 | **Already available** | Storing media by content, with workplace marks and safe clean-up; reading dishes; the capture button |
| 2 | **Smallest addition** | Captures (text, photographs); a list of them; showing them on dish and preparation pages; creating a dish by name; showing imported plating photographs. **Left out**: dish lines, voice, sorting workflow, interpretation, photo editing |
| 3 | **Prerequisites** | All of Level 1's safety work. Agreement on the capture record, following the approved S3 design |
| 4 | **Effort** | 2 to 4 days more, plus an hour on the iPhone. Camera use on the iPhone has never been tested |
| 5 | **Reusable either way** | Record definition, synthetic examples, tests of meaning, lessons from real shifts |
| 6 | **Reusable only under Tauri** | Capture and photograph screens, in part. A native app would probably use the native camera |
| 7 | **Likely discarded** | Browser storage and photo-picking code |
| 8 | **Backup format** | One new table: schema 6. Format 1 itself is unchanged. The accepted build will correctly refuse these backups, so **schema 6 must be reserved** and never reused for something else |
| 9 | **Risks** | Workplace photographs are the most sensitive material here. New captures start as *not known*, which counts as restricted. Storage grows faster. The iPhone may convert a photograph before Gus receives it, so "original" means *as received* |
| 10 | **Acceptance** | §7 |
| 11 | **Impact** | Moderate: perhaps two weeks of calendar time with checks. It previews S3 but doesn't replace it |
| 12 | **Recommendation** | **Reduce to this, then proceed if Mep is unsuitable** |

## 5. Level 3: section companion

| # | Item | Assessment |
| --- | --- | --- |
| 1 | **Already available** | Nothing on screen. Some of Mep's calculations are in Gus's source, not connected |
| 2 | **Smallest addition** | One reusable checklist: plain lines, ticks, and an optional observed amount where blank means *not checked* (ST-R3). It covers preparation, replenishment and defrosting as *lines to look at*, not alerts |
| 3 | **Prerequisites** | Level 2 in use for some weeks |
| 4 | **Effort** | 2 to 3 days for that. Pars, stock history or combined preparation would be far more |
| 5 | **Reusable either way** | What real use teaches about checks; little else |
| 6 | **Reusable only under Tauri** | The checklist screen |
| 7 | **Likely discarded** | Most of it: the section and service model is being designed as part of the permanent app |
| 8 | **Backup format** | Two or more new tables, before their permanent meaning is settled |
| 9 | **Risks** | **An installed web app on the iPhone can't raise a timed alert by itself while closed.** A defrosting reminder that fails silently is a food-safety risk. A count might be read as current stock (ST-R5) |
| 10 | **Acceptance** | §7, plus: nothing presented as an alert, a stock balance or a safe time |
| 11 | **Impact** | The highest: it could settle section decisions by accident, before 06B tests them |
| 12 | **Recommendation** | **Defer.** Use Mep or paper. A pinned note can hold a plain list |

## 6. Deployment and migration

### Three environments, kept apart

| | Disposable experiments | Gus engineering | Early Access notebook |
| --- | --- | --- | --- |
| Where | `F:\gus-06b` | `gus-test.pages.dev`, previews, local | **A new, separate web address** |
| Database | Each probe's own | `gus-test`, `gus-preview` | Its own, for example `gus-early` |
| Data | Synthetic | Synthetic, plus authorised rehearsals | Real |
| Updates | Any time | Every push | **Only by hand**, after a checked backup |

**The existing deployment isn't suitable** (B3). The `gus` database and the production address should stay reserved for the professional trial (D120).

- **Branch name**: an Early Access branch must not start with `gus/`, because pushing those deploys a preview.
- **Hosting**: a second project with the present free host looks enough. Not set up; needs approval.
- **Public address**: the app holds no notebook data, so a public address exposes the program, not the records.
- **Updates can't be undone** once the stored shape changes. Going back means restoring the earlier backup.
- **Offline**: already passed on the iPhone for the present build. Recheck at the new address.
- **One authoritative device, the iPhone.** There is no sync or handover. A second copy on the desk would diverge with no way to merge.
- **Deleting the installed app or its website data may delete the notebook.**
- **Backups aren't encrypted** and will contain workplace material. Louis chooses where they're kept, away from the phone. Putting them in a cloud drive sends that material to its provider.

### Migration into Tauri or Flutter

**The backup file is the route, not the database.** Both can read a zip of JSON and media, so the choice of technology makes little difference.

| Records | Position |
| --- | --- |
| Existing types | Covered by the documented format, schemas 1 to 5 |
| New types | Documented in `GUS_BACKUP_FORMAT.md`, with a synthetic example, *before* real use |
| Original media and provenance | Bytes are named and checked by hash. Records of origin travel with the data |
| Revisions and causal history | Covered. The new app must keep identifiers, dates and version history, not renumber them |
| Workplace restrictions | Covered. Migration may tighten a mark, never loosen one |
| Drafts and incomplete records | Covered, including drafts edited in several windows. Nothing may be adopted or completed by migration |

**Checking completeness without exposing real records**
1. Develop the migration against a synthetic notebook containing every record type.
2. When it passes, Louis runs the finished app and an offline checker on his own device.
3. The checker compares every record and media file, and reports only counts, pass or fail. No names, text or photographs leave the device.
4. The old notebook and its last backup stay untouched until Louis confirms the result.

## 7. Conditions before real professional use

**All must pass, on the actual iPhone, at the actual address:**
1. Back up, remove the app, reinstall, restore. Every record, draft, photograph and workplace mark returns.
2. Damaged, incomplete or newer backups are refused, and the notebook is unchanged.
3. Interrupting a restore or an update leaves the old notebook or the new one, never a mixture.
4. The notebook can't be replaced without naming what will be lost *and* keeping a recovery copy.
5. Works in airplane mode after a full restart. No engineering push changes it.
6. Text typed, or a photograph taken, survives switching away and closing the app. *Known limit: up to the last 0.4 seconds of typing.*
7. Capture takes two taps or fewer before typing. One-handed, on shift, without hiding anything.
8. Two weeks of use on invented material, with a backup after each shift, and nothing lost.
9. Louis has settled what the workplace allows to be recorded or photographed.

**Rules of use**
- Back up after every shift with changes, and check it.
- **Never use it to answer an allergy question.** Use the kitchen's own records.
- **Never rely on it for food-safety times or temperatures, or as the only copy** of something a shift depends on.

**For Mep now**, conditions 1 and 9 and the same rules apply. A restore must be tested on another browser or device, *not* by removing the real notebook.

## 8. Protecting the reassessment, and decisions needed

**To keep the technology choice fair**
- 06B compares candidates against `gus-s2-accepted`, never Early Access.
- Early Access code doesn't count as "already built" when scoring. It's written in the same language as a Tauri app's screens, so it would otherwise favour Tauri.
- No 06B evidence comes from it, except a written list of what real use taught.
- **A fixed limit**: if Levels 1 and 2 pass 7 days of work, stop and review. After that, only data-loss fixes.

**It conflicts with the approved plan.** D108 and D120 say Mep stays the working app until the complete Gus reaches its trial. Using Mep breaks nothing. An early Gus needs an explicit exception, *proposed as D143 and not recorded*.

| Decision for Louis | Recommended |
| --- | --- |
| Use Mep at work now? | **Yes**, after a fresh, checked backup |
| Is there something Mep can't do that justifies early Gus? | Louis's answer decides it |
| If so, authorise Level 1's safety work with reduced Level 2? | Only then; with D143 and a new address |
| Level 3 in Gus? | **No** |
