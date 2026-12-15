# Gus backup format

**Status**: format version 1, written in S0 (1 Dec 2026). Approved by D118 and GUS_ARCHITECTURE §8.5. The code that writes and reads it is `src/data/backup/`; this document is the authority. If the two disagree, the code is wrong.

A Gus backup is a complete, self-checking copy of one notebook. Gus must be able to read it after the app has changed, and a person must be able to read it without Gus.

## 1. Three separate versions

| Version | Where | Changes when |
| --- | --- | --- |
| App version | `manifest.appVersion` | Every release (package.json) |
| Database schema version | `manifest.schemaVersion` | The stored shape of records changes (`src/data/schema.ts → SCHEMA_VERSION`) |
| Backup format version | `manifest.backupFormatVersion` | The layout of this file changes (this document) |

A reader accepts:
- format version 1 only;
- a schema version no newer than its own.

Older schemas are upgraded on restore by the same row fixes as the database upgrade (`src/data/rowFixes.ts → upgradeRows`), so a restored backup and an upgraded database hold identical rows. A newer schema is refused with a request to update Gus.

| Schema | Change | Row fix |
| --- | --- | --- |
| 1 | S0 foundations | — |
| 2 | S1 culinary tables (additive) | — |
| 3 | `personalPractice` on formulations (D123) | Set from preserved Mep provenance: `legacy.sourceCategory === 'mine'` → `true`, else `null`. Never from `restriction`. Change metadata untouched; repeating it changes nothing |
| 4 | S2 `formulationDrafts` (additive). `Formulation.restrictionAssertion` and `MethodStep.cues` are optional fields: absent reads as none. S2.1 adds, still at schema 4, the optional `IngredientLine.written` and `.qualifier` (D131, D132) and `FormulationDraft.contentVersion`, `.contentSession` and `.alternatives` (D133) | — |
| 5 | S2.1 (D136): no change of structure. Marks meanings an earlier build would misread: `IngredientLine.qualifier`, `.written`, `.writtenOriginal` (D134) and draft `alternatives`. A build at schema 4 or earlier refuses a schema 5 backup (`newer-schema`); A build at schema 5 restores schema 1–5 backups | — |
| 6 | F2 W4: `menus`, `menuDishes`, `menuSectionAssignments` (additive). An earlier build would drop menus from its own backups of such a notebook, so it refuses it | — |
| 7 | H (D169): Mep compatibility retired. Removes `formulationChoiceSuggestions`, `legacyRecords`, `importMap` and `Formulation.legacy`; `FormulationChoice.madeBy` (`'chef'` or `'upgrade'`) | A backup from schema 6 or earlier is upgraded on restore exactly as the database is: its retired tables are read, a plan is made from its raw rows (`src/data/upgrades/v7.ts → planV7`), the row fixes run, then what the retired rule kept in force becomes choices with `madeBy: 'upgrade'` and Mep provenance becomes sources. A schema 7 backup holding a retired table is refused. This build restores schema 1–7 backups |
| 8 | W5 (W5.7): archiving for more kinds. `archivedAt` (null, or when archived) on `ingredients`, `products`, `suppliers`, `dishes` and `menus`; optional `restrictionAssertion` on dishes and menus (absent reads as none) | Row fix only (`rowFixes.ts → fixArchivedV8`): rows from schema 7 or earlier get `archivedAt: null`, on upgrade and on restore alike. No table changes. This build restores schema 1–8 backups |
| 9 | W6: `searchEntries`, the derived search index (additive), declared with text fields the storage core indexes. **Never in a backup** (a derived table, like `ingredientUses` and `preparationUses`): rebuilt from the records after every restore, whatever the backup's schema, and by the upgrade. A schema 8 build would write records without keeping the index in step, so later searches would silently miss or misreport them (D136): it refuses a schema 9 notebook or backup | — (no row fix). Schema 10's build restores these too |
| 10 | W6 refinement (D172): search entries also hold types and tags (`tClass`). Still never in a backup; the upgrade derives every entry again. A schema 9 build would write entries without types and tags, so it refuses a schema 10 notebook or backup (D136) | — (no row fix). Schema 10's build restores schema 1–10 backups |
| 11 | F3: `captures` and `associations` (additive); media records gain `origin` (`camera`, `file`, `recording`, `import` or `unknown`), `filename`, `capturedAt` (null: not known) and `derivatives`. An earlier build would drop captures and their links from its own backups of such a notebook, so it refuses it (D136) | Row fix (`rowFixes.ts → fixMediaV11`): media rows from schema 10 or earlier get `origin: 'unknown'`, `filename: null`, `capturedAt: null`, `derivatives: []`, on upgrade and on restore alike. Restored by schema 11 and later builds |
| 12 | F3-C (D176): `uncertainties` (additive): what the chef recorded as uncertain about a capture or a recipe version's line or step, and evidence that disagrees. An earlier build would drop them from its own backups of such a notebook, so it refuses it (D136) | — (additive). Restored by schema 12 and later builds |
| 13 | F9 checkpoint 3 (D178 U-1): `branchRecords` (additive): another branch's versions of records that differ after two devices edited at once, kept beside the notebook until the chef settles each, then kept as history. An earlier build would drop them from its own backups and packages, losing what is still to be reconciled, so it refuses it (D136) | — (additive). This build restores schema 1–13 backups |

## 2. Layout

A zip archive with three kinds of entry, **in this order**, so the manifest is checked first:

```
manifest.json      the claims: versions, kind, counts, hashes, media list
data.json          the canonical records
media/<sha256>     one file per distinct blob, named by its SHA-256 in lowercase hex
```

| Entry | Stored as | Why |
| --- | --- | --- |
| `manifest.json` | Deflated | Small text |
| `data.json` | Deflated | Text; compresses well |
| `media/*` | Stored (no compression) | Photos, recordings and documents are already compressed. Storing keeps the processor cost low |

No other entries are allowed. A reader refuses an archive that has a file its manifest doesn't list.

## 3. `manifest.json`

```json
{
  "format": "gus-backup",
  "backupFormatVersion": 1,
  "appVersion": "0.1.0",
  "schemaVersion": 1,
  "kind": "complete",
  "createdAt": "2026-12-01T10:00:00.000Z",
  "notebookId": "<uuid>",
  "epoch": "<uuid>",
  "counts": { "settings": 3, "mediaRecords": 4 },
  "data": { "file": "data.json", "sha256": "<hex>", "size": 1234 },
  "media": [{ "hash": "<hex>", "size": 4096, "type": "image/jpeg" }],
  "omitted": []
}
```

| Field | Meaning |
| --- | --- |
| `kind` | `complete`: everything. `smaller`: chosen, reacquirable literature files left out (§6). Format 1 writes `complete` only |
| `notebookId` | The notebook's identity. It never changes, even across restores |
| `epoch` | The notebook epoch at backup time. A restore that replaces a working notebook starts a new epoch, so other devices never read the replacement as mass deletion (§8.6) |
| `counts` | Rows per table in `data.json` |
| `data` | The SHA-256 and byte length of `data.json` exactly as stored |
| `media` | Every blob in `media/`, once each, with its size and type |
| `omitted` | Smaller backups only: each left-out document's hash and the reason |

## 4. `data.json`

```json
{
  "notebook": { "notebookId": "<uuid>", "epoch": "<uuid>", "createdAt": "<iso>" },
  "tables": {
    "settings": [ … ],
    "mediaRecords": [ … ]
  }
}
```

**Canonical records only.** These are left out:
- derived indexes (search, "used in", related), which are rebuilt on restore;
- staging and run records;
- the device's own identity (its device id and counter).

A restored installation is a new device: it never reuses another installation's device id (CONTINUITY.md §4).

**Every record keeps its full change metadata**:
- `id`, `aggregateId`;
- `createdAt`, `updatedAt`;
- `deletedAt`, `deletedBy`;
- `epoch`;
- `vv`, the version vector;
- `dot`, the change that produced it.

Tombstoned records are included, along with the blobs they refer to: a deletion travels with its history.

**Format 1 tables**:

| Table | Holds |
| --- | --- |
| `settings` | `key`, `value` |
| `mediaRecords` | `blobHash`, `type`, `size`, `restriction`, `inherentlyWorkplace`, `original`; from schema 11 `origin`, `filename`, `capturedAt`, `derivatives` (`{ purpose, blobHash }`). A derivative (`display`, `thumbnail`) is a reproducible representation of the original, not canonical information: its blob is **not** written into backups or packages, and a derivative whose blob isn't present is treated as absent and may be made again from the original (D179). The original (`blobHash`) always travels. None is made yet. A representation that becomes the only copy by the chef's deliberate choice (GUS_ARCHITECTURE §7.1, "keep only the optimised copy") is no longer a derivative: it becomes the record's `blobHash` and travels as the original does |
| S1 culinary tables | `kitchens`, `listValues`, `preparations`, `formulations`, `formulationRevisions`, `formulationChoices`, `ingredients`, `products`, `suppliers`, `dishes`, `dishLines`, `sources`, and from schema 6 `menus`, `menuDishes`, `menuSectionAssignments` (shapes in `src/domain/culinary/types.ts`; order in `schema.ts → RECORD_TABLES`). Derived tables (`ingredientUses`, `preparationUses`) are never included. Backups from schema 6 or earlier may also hold `formulationChoiceSuggestions`, `legacyRecords` and `importMap`, read only to upgrade them (schema 7 above) |
| `formulationDrafts` (S2) | One per formulation, `id` = the formulation's id: `formulationId`, `baseRevisionId`, `content`, `yield`, `startedAt`. Discarded drafts travel as tombstones (their content kept, for Undo). A backup from schema 3 or earlier restores with no drafts. Round trip: `src/app/formulations/formulations.test.ts` → "drafts in backups" |
| `captures` (F3) | `title`, `body`, `description`, `mediaRecordIds`, `capturedAt` (null: not known), `kitchenId`, `restriction`, `restrictionAssertion`, `status` (`open`, `organised`, `set-aside`), `origin` (`capture` or `import`), `importRunId`, `sourcePath`, `fileModifiedAt` (`src/domain/capture/types.ts`) |
| `associations` (F3) | `from`, `to` (a record, or for evidence an exact `revisionId` and `elementId`), `fromKey`, `toKey`, `role`, `status`, `createdBy`, `part`, `outcome`. Round trip: `src/data/captures.test.ts` → "round-trips captures, links, evidence and media provenance" |
| `uncertainties` (F3-C) | `kind` (`missing-quantity`, `ambiguous-unit`, `unclear-handwriting`, `inferred-ingredient`, `unconfirmed-instruction`, `unknown-yield`, `unknown-storage`, `conflicting-evidence`, `other`), `about` (a capture, a recipe, or a recipe's exact `revisionId` and `elementId`), `aboutKey`, `evidenceIds` (disagreements only: two or more evidence associations for that recipe), `note`, `status` (`open` or `resolved`), `resolution` (`kind`, `note`, `at`; null while open), `earlierResolutions`, `restriction` (`src/domain/capture/types.ts`). Round trip: `src/app/capture/uncertainties.test.ts` → "round-trips through a backup" |

| `branchRecords` (F9) | `table`, `recordId`, `recordKey` (`table:recordId`), `version` (the other branch's whole record exactly as it arrived: id, aggregate, vector, dot, epoch, times, deletion, restriction and content), `arrival` (`packageId`, `senderDeviceId`, `keptBy`, `at`), `state` (`outstanding`, `used`, `not-used`, `equivalent`, `superseded`), `settled` (`at`, `by`; null while outstanding), `restriction` (at least as strict as the version's). The row's own `vv` joins the version's with a change of the device that kept it. A kept media record's blob is in `media/` like any other (the writer reads `version.blobHash`). Round trip: `src/app/transfer/reconcile.test.ts` → "versions still to settle survive restart, backup and restore" |

Every later slice that adds a table adds it here and to the round-trip test, in the same change (GUS_ROADMAP §7, criterion 6).

## 5. Reading and restoring (what Gus checks)

A backup is restored only into an **empty** database: a staging database (`gus-staging-<run>`, §8.6). Entries are found from the zip's index and read one at a time: a media file may itself hold zip markers, so a reader can't find where it ends by looking for them. The entries must fill the archive end to end; one that is cut short, or has anything added, is refused. Each entry is checked before the next, and the whole restore stops at the first problem.

There are two readers with the same rules. The app's is the storage core's (`src-tauri/store/src/backup.rs`). The in-page reader (`src/data/backup/readZip.ts`) is the reference, and is used only for small in-memory backups in tests.

**Large backups (Zip64).** The writer adds Zip64 records when an entry or the archive passes 4 GiB, or when there are more than 65,535 entries; the format is otherwise unchanged, and a backup that needs none has none. The core's reader reads them: the Zip64 end record and its locator, and the Zip64 extended field (sizes and offset) in the index, with 64-bit positions and sizes throughout. It refuses multi-disk archives, Zip64 extensible data, a 32-bit value that disagrees with its Zip64 one, a Zip64 field that doesn't hold exactly the values the entry marks, an index over 512 MB, encryption, and compression other than stored and deflate. Verified with an archive of 5.0 GB holding a 4.6 GB entry, an entry starting past 4 GiB and 66,000 small entries (F1-CORRECTIVE.md §3). The in-page reader refuses any Zip64 archive as `too-large`.

**Written without holding the notebook (H closure, D170).** The core reads every table in one read transaction, so a backup is one coherent snapshot, and streams `data.json` row by row, each record exactly as stored. It streams it twice in that transaction: once to learn the hash, size and counts the manifest needs (the manifest comes first in the zip), and again into the zip, checked to be the same bytes. The read-back below checks `data.json` as it streams too, counting records without keeping them. So the core's memory while backing up doesn't grow with the notebook: about 4 MB at 1,000, 2,000 and 5,000 preparations, where it was 0.45, 0.9 and 2.3 GB. The format is unchanged; key order inside `data.json` carries no meaning, as before.

**Read back before it's kept.** After writing `<out>.partial`, the core reads it back with the same parser a restore uses, before it replaces any earlier backup or reports success. This read-back is *structural*: every record of the zip, the manifest, `data.json` against its hash, size and counts, and each media entry's name and size against the manifest. It doesn't hash the media again. *Deep* verification is "Check a saved backup", below: a full restore into a staging database, every file hashed. A backup that can't be read back is removed (`backup-unreadable`), and the earlier one stays.

1. The first entry is `manifest.json`. Its format, format version and schema version are acceptable, and its required fields are present.
2. `data.json`:
   - its SHA-256 and size match the manifest;
   - it parses (read as it streams, counting records without keeping them; a restore parses it whole);
   - the row count of every table matches `counts`.
3. Each `media/<hash>`:
   - is listed in the manifest;
   - its size matches;
   - its bytes hash to its name.

   Only then is it written to the target.
4. At the end, every listed blob has arrived.
5. Rows from an older schema get the row fixes (§1), then the records and the notebook identity are written in one transaction.
6. The integrity checker runs on the result (`src/data/integrity.ts`).

| Problem code | Meaning |
| --- | --- |
| `not-a-backup` | Not a readable zip, or a damaged entry |
| `too-large` | A Zip64 archive given to the in-page reader (the app restores it through the core) |
| `missing-manifest`, `unknown-format`, `unsupported-format-version`, `newer-schema` | Not a backup this Gus can read |
| `missing-data`, `data-hash-mismatch`, `malformed-data`, `count-mismatch` | The records are damaged or don't match the manifest |
| `media-missing`, `media-hash-mismatch`, `unexpected-file` | Media damaged, missing or unaccounted for |
| `target-not-empty` | A restore never merges into an existing notebook |
| `integrity` | The restored candidate failed the integrity checker |

**Verifying a saved backup** (Settings → Check a saved backup) runs the same restore into a throwaway staging database, then deletes it. A started download isn't proof that a backup exists; a passing check is.

**Replacing the working notebook** from a candidate is outside format 1's code. That covers the recovery copy, the space check, the Web Lock, the durable run record and the new epoch. It's built with import and restore (§8.6).

## 6. Smaller backups (planned, not in format 1's writer)

These leave out only chosen, **reacquirable** literature files. They keep:
- source records, locators, annotations and knowledge;
- each omitted document's hash and size in `omitted`;

so a re-chosen file is reconnected by hash (LITERATURE.md §2.5). Irreplaceable files are never omitted.

## 7. Memory and streaming

- **Writing** holds one file's bytes at a time. On the desk, where File System Access exists, the chunks stream straight to a file. Elsewhere (iOS) they're collected into one Blob for a download.
- **Reading** holds the zip's index and one entry at a time.
- **In the app** (the storage core), memory doesn't grow with file sizes: a 5.0 GB backup with a 4.6 GB entry peaked at 6 MB to write and read back, and 4 MB to restore. It grows with the number of entries and records (rows, manifest, index): 66,000 entries took 441 MB to write and 221 MB to restore (F1-CORRECTIVE.md §5).
- Desk measurements are in `feasibility/BACKUP_STREAMING.md`. Device measurements (V-9) are on the device checklist (`DEVICE_CHECKS.md`).

## 8. Reading a backup without Gus

1. Unzip it with any zip tool.

Gus's own reader takes each entry's method, sizes and CRC-32 from the central directory (the index). From each local header it checks only the signature, the name and where the entry's bytes start, and it requires the entries to follow each other exactly. Every entry is then checked against the index's CRC-32, `data.json` against the manifest's SHA-256, and each media file against the hash that names it. So whatever Gus restores or receives is exactly what was written. A local header damaged in a field Gus doesn't read leaves Gus's result correct. A tool that reads local headers instead may then fail on that entry, or read it differently (D179: no correction, because refusing such a file would make content that verifies unrecoverable).
2. `manifest.json` and `data.json` are plain JSON.
3. `media/<hash>` files are the original bytes. The type is in the manifest; add the matching extension (`.jpg`, `.m4a`) to open them.
4. Readable exports (Markdown and CSV per record kind, D118) are a separate export, built as content arrives (S1 onwards).

## 9. Transfer packages (F9)

A transfer package (`F9_PLAN.md` §3) has a backup's layout (§2) and is written, read back and read by the same code in the storage core. It is a different format, so it is never restored as a backup, and a backup is never received as a package. The reader refuses each in place of the other.

**Manifest differences**:
- `format` is `gus-transfer`, and `packageFormatVersion` (1) replaces `backupFormatVersion`.
- `kind` is `complete` (every record) or `changes` (only the records the base doesn't cover).
- `transfer` holds:
  - `packageId`;
  - `senderDeviceId`;
  - `head`: the join of every record's version vector, taken in the same snapshot as the records;
  - `base`: the vector the receiver was known to have, or null for a complete package;
  - `turn` (from checkpoint 2): the handover turn the package moves editing authority at. A receiver accepts it only if it is later than its own turn, so a package already received, or one it wrote itself, is never received again, even when it changes nothing;
  - `captureOnly` (from checkpoint 2): true for a package of captures made without authority (captures, their media records and associations only). It moves no authority, and is added to the notebook where authority is held.

**What it carries**:
- **Records**: in a complete package, every row of every record table. In a changes-only package, every row whose `vv` the base doesn't cover, tombstones included.
- **Media**: the blobs of the media records it carries.
- **Never**: `meta` (this device and its counter), derived tables or device storage.

**Receiving** stages the package with every check of §5, then decides from vectors alone (`domain/transfer/receipt.ts`):
- An empty notebook takes a complete package whole, keeping its epoch.
- A notebook the package is ahead of receives its records in one commit, provided it holds the base. Each record is added, or replaced when the package's version has seen everything the local one has. Derived tables are then rebuilt.
- These are refused, with nothing changed:
  - duplicates, and packages at a turn not later than the receiver's;
  - older packages;
  - other notebooks or epochs;
  - a base this notebook lacks;
  - two writers.
- A complete package from the same notebook after a restore on one side (another epoch) replaces the receiver only with the chef's explicit agreement; the refusal counts the records the receiver has that the package doesn't, and the receiver's notebook is kept as a recovery copy (D178 U-2).
- From checkpoint 2, changes are applied to a copy of the notebook, which is checked by the integrity checker and switched in by the recorded switch only if the notebook hasn't changed since the copy (D178 §5). The notebook as it was is kept as a recovery copy (`gus.before-receive-<ms>.sqlite`).
