# Notebook release reconciliation (F2 W0.5)

*12 December 2026, at `7a7debe`.* Lightweight and implementation-based (F2_PLAN §9, which gave the first reading at `2c2dc28`). Each item of the Notebook release (`FPU_RECONCILIATION.md` §11: the Foundation, Migration, Library, Capture and Cross-device rows of §6) is placed in one of four states, from the code:

- **Implemented and verified**: built, with tests or journeys as evidence.
- **Implemented but incomplete**: built in part; what is missing is named.
- **Specified but absent**: specified in a canonical document; nothing built.
- **Not yet designed**: the specification stops short of a design.

## Foundation

| Item | State | Where |
| --- | --- | --- |
| Native storage core, single write path, preconditions | Implemented and verified (F1; F2 W1 for the data layer) | `src-tauri/store/`; `src/data/store/`; W1 commit `614cd0b` |
| Integrity checks, deep on candidates | Implemented and verified; F2 adds menus and photo links | `src/data/integrity.ts` |
| Backup format v1, streamed, Zip64, deep check, recorded restore | Implemented and verified (F1); restore's reader still returns `data` whole to the page (qualification, not in W2's scope) | `src/data/backup/`, `src-tauri/store/src/backup.rs` |
| Recovery copies: kept, listed, removed only when confirmed | Implemented and verified (F2 W3) | `src/app/recovery/recoveryCopies.ts`, `RecoveryCopiesSection.tsx`, `store/tests/recovery.rs` |
| Restriction rules, never loosened | Implemented and verified as domain logic and on import | `src/domain/restriction/restriction.ts`; `mepImport/restrictions.ts` |
| Change metadata (dots, vectors, epochs, tombstones; D121) | Implemented and verified; put-back now starts a new epoch and device (`3c68687`) | `src/data/records.ts` |
| Non-destructive updates, schema versions | Implemented and verified; schema 6 added in F2 W4 | `src/data/schema.ts`; `finalAmendments.test.ts` |
| Build records: built and packaged hashes, installed check | Implemented and verified (F2 W0) | commit `8aceb88`; evidence `w0/` |
| Android foundation | Implemented but incomplete: builds; physical device verification deferred (D158) | `scripts/build.mjs android` |

## Migration

| Item | State | Where |
| --- | --- | --- |
| Every Mep table, field and settings key accounted for | Implemented and verified (F2 W4): register, test, report | `src/data/mepImport/register.ts`, `register.test.ts`, `GUS_MIGRATION.md` §7.1 |
| Native, bounded reading; recorded switch; recovery | Implemented and verified (F2 W2); whole-app memory journeys reported at the checkpoint | `importMepBackup.ts`, `src-tauri/store/src/mep.rs` |
| Menus, menu dishes, section assignments | Implemented and verified (F2 W4); editing them is W5 | `map.ts`, `menus.test.ts` |
| Legacy area: readable, kept in backups, planned step and links | Implemented but incomplete: the quiet note on the *related record* (§7) waits for the library pages of W5 | `FromMepScreen.tsx`, `legacy.ts` |
| Mapping legacy into features later without re-import (S-15) | Specified; the records keep what it needs (structured row, ids, resolved links); the representative S-15 run belongs to F2's verification | `GUS_MIGRATION.md` §7 |
| Real-backup rehearsal | Not authorised (F2-Q7) | |

## Library

| Item | State | Where |
| --- | --- | --- |
| Preparations, formulations, revisions, drafts, in-force choice | Implemented and verified (S1–S2.1, F1) | `src/features/library/`, `src/app/formulations/` |
| Ingredients, products, suppliers, dishes, dish lines | Implemented but incomplete: create and edit exist for some kinds; archive, restore and deletion by relationship are W5 | `src/features/library/` |
| Menus in the Library | Specified but absent (W5; F2-Q1) | |
| Search | Specified but absent (W6; F2-Q4) | |
| Fluid layout foundations | Specified (W7a; session finding) | |
| Techniques and reference notes as records | Specified but absent; legacy until FPU steps (F2-Q3) | register: `techniques`, `methodTemplates` |

## Capture (F3)

| Item | State | Where |
| --- | --- | --- |
| Media store: content-addressed, originals kept, safe cleanup, bounded | Implemented and verified (S0, F1, D163) | `src/data/mediaStore.ts`, `src-tauri/store/` |
| Native file intake (choose, the core reads) | **Implemented and verified (brought into F2 W2)**: Mep export and adding files; page pieces of 4 MiB when bytes must come from the page | `mediaStore.ts → addChosenFile, putBlob`; `mediaPieces.test.ts` |
| Capture action | Implemented but incomplete: a placeholder dialog | `src/features/capture/CaptureDialog.tsx` |
| Captures, Inbox, associations, titles, dictated notes | Specified but absent | GUS_ARCHITECTURE, S3 |
| Tablet photo, dictation and audio | Specified but absent; native plugins unproven; device checks deferred (D158) | |
| One source, several items; repeats; resumable collection import (A-11) | Not yet designed (O-14) | |
| Desk interpretation workspace | Not yet designed | |
| Mep `inbox` and `kitchen` notes into captures | Specified; kept as temporary legacy, planned F3, with links resolved | register: `notes` |

## Cross-device (F9)

| Item | State | Where |
| --- | --- | --- |
| Installation identity, never copied | Implemented and verified (F1-8) | `records.ts → ensureNotebook` |
| Change metadata | Implemented and verified; vectors are per record (F9 note C1) | `records.ts` |
| Recorded, recoverable switch | Implemented and verified | `switch.rs` |
| Full-state package | Implemented in substance (backup format v1), not as a package | `writeBackup.ts`, `backup.rs` |
| Authority state, read-only mode, changes-only packages, confirmation, exceptional recovery, capture store, divergence detection, branches, review | Specified but absent; detailed protocol not yet designed | `FPU_RECONCILIATION.md` §5.1 |
| Deletion and causal history across transfer | Addressed by the F9 note; constraints C1–C7 | `docs/gus/feasibility/F9_AUTHORITY_TRANSFER.md` |

## Estimate implications

- **F3**: unchanged (1.5–2 + 0.5). Native intake, now built in F2, takes a little from it; A-11's undesigned parts and unproven tablet capture weigh on its upper end, as before.
- **F9**: revised to **about 1.75–2.5 + 0.5** (was 1.5–2 + 0.5), from the feasibility note §6.
- **F2**: within its amended range so far; no change proposed at the checkpoint.
- **Notebook release**: about **12.25–15.5 units** in all (was 12–15).
