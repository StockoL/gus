# Backup correction

**Status**: fixed in commit `9dd3c3a`, 8 Dec 2026, on the local `gus` branch. Not deployed. Took minutes of the one-hour ceiling.

## 1. Cause

Gus writes each media file into the backup uncompressed, with its size recorded only *after* it. The old reader went from front to back, so it found where each file ended by looking for one of three ZIP markers. **A media file holding one of those markers was cut short**, and its hash then failed.

So the backups themselves were always sound. Only reading them went wrong, and the hash check rightly refused. *Check a saved backup* would have caught it.

## 2. What was affected

Each file below was backed up and restored by the old code:

| File | Old reader |
| --- | --- |
| Ordinary file; "PK" alone; an **empty** ZIP | Restored |
| ZIP, compressed or not; ZIP within a ZIP; EPUB; DOCX | **Refused** |
| Binary data holding the *start of file*, *after file* or *index* marker | **Refused** |
| Binary data holding the *end of archive* marker | Restored |

**It's the markers, not the document type.** Every ZIP with anything in it begins with one, which is why EPUB and DOCX failed.

**Photos could fail too, by chance.** The markers are four bytes long, so in random data about **half of backups with 1 GB of photos** would hold one, and about one in fifteen with 100 MB. *That's arithmetic, not a test.*

**Demonstrated and estimated, kept apart:**

| | |
| --- | --- |
| **Demonstrated** | The refusals in the table above, each reproduced with the old code. They're now regression tests |
| **Estimated** | How often photo backups would fail. No real or large photo backup was tried, and real photos aren't quite random data |

## 3. Correction

`src/data/backup/readZip.ts` reads the ZIP's own index, which records every size. No new dependency, no change of backup format, and no check removed.

- **Existing backups need nothing done**, including ones the old reader refused.
- **Stricter**: the files must fill the archive exactly. A backup cut short, with anything added, or holding a file its index leaves out is refused.
- **One message changed**: something that isn't a ZIP is now `not-a-backup`, as the format document says, rather than `missing-manifest`.

## 4. Verification

| Required | Evidence |
| --- | --- |
| Byte-preserving round trips | 15 kinds of file, alone and together |
| Existing valid backups | 23 earlier ones, including those made by the accepted build, all restored; the reference one matched record for record |
| Corrupt or unsupported refused | 15 damaged backups: the same reasons as before, but for the message above. Cutting a small backup short at every seventh byte: always refused. Damaging each byte in turn: refused, or restored identically |
| Integrity and restrictions | Unchanged code; workplace marks compared in every round trip |
| No regression | 909 unit tests pass, with the type checks, the build, and the backup journeys in Chrome |

**Not tested**: a backup over 4 GB (the reader allows for it); a physical device.
