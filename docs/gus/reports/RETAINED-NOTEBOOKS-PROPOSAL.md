# Retained notebooks: preservation and relocation proposal

15 Dec 2026. A proposal only: nothing has been moved, copied into place or deleted. Every check below was read-only; the SQLite files were opened with `immutable=1`, which writes nothing, not even the shared-memory file.

## 1. A correction first

The F2 closure report said the four dated folders block the install and isolation journeys. **They don't.** The journeys refuse to run while one folder exists: the test installation's own data folder, `%LOCALAPPDATA%\io.github.stockol.notebook.test` (`e2e/keptData.ts`). That folder holds the notebook of the F1 manual-acceptance installation, which is still installed as Gus Test 0.1.5. The four dated folders are earlier test data that was already moved aside on 12 Dec (F1-COMPLETION §9). They block nothing.

There is a second dependency. The install journey installs two recorded test installers and **uninstalls Gus Test at the end**, then removes its data folder. So running it also removes the installed manual-acceptance program, not just its data.

## 2. What is there

All folders are in `C:\Users\Louis\AppData\Local\`. Every manifest (SHA-256, size and time of every file) is in `F:\gus-06b\evidence\retained-notebooks\`, with `summary.json`.

| Folder | What it is | Files | Size | Newest file | Notebook check | Blocks journeys |
| --- | --- | --- | --- | --- | --- | --- |
| `io.github.stockol.notebook.test` | The F1 manual-acceptance installation's notebook (identity `5bc6410d…`, created 12 Dec 11:17:29) and its WebView2 profile | 280 | 32.3 MB | 14 Dec 23:59:49 (WebView2 profile only) | `ok`; 1 preparation, 1 formulation, 1 draft; same SHA-256 as the F1 copy in `F:\gus-06b\evidence\session-final-20261212\` | **Yes** |
| `…notebook.test.kept-20261212` | Earlier test data, moved aside 12 Dec | 4 | 336 KB | 12 Dec 02:23 | `ok`; empty notebook | No |
| `…notebook.test.paste-incident-20261212` | The paste-incident installation's notebook and profile (F1-PASTE) | 195 | 7.3 MB | 12 Dec 10:30 | `ok`; 2 preparations, 2 drafts; a checksummed copy also in `F:\gus-06b\evidence\session-paste-20261212\` | No |
| `…notebook.test.e2e-20261212` | A folder left by an automated run | 4 | 336 KB | 12 Dec 09:43 | `ok`; empty notebook | No |
| `…notebook.test.e2e-20261212-2` | The same, a second run | 4 | 336 KB | 12 Dec 11:03 | `ok`; empty notebook | No |

**Active dependencies**
- **Installed program:** Gus Test 0.1.5 in `%LOCALAPPDATA%\Gus Test` uses `io.github.stockol.notebook.test`. Its installer is kept: `D:\Users\Louis D\Downloads\Gus-F1-session\Gus-Test_0.1.5_x64-setup-05fb624.exe` (F1 installer B).
- **Running processes:** none. No Gus process is running, and the WebView2 processes running now belong to Windows' own shell, not to any of these folders.
- **The W8 session notebook:** `F:\gus-w8-session\` is separate, blocks nothing, and stays where it is.

## 3. Proposal

**Destination:** `F:\gus-retained-20261215\`, with one subfolder per original under its own name, plus a copy of the manifests. F has 643 GB free; about 41 MB is needed.

**Procedure** (cross-drive, so a move is copy, verify, then remove):
1. Copy each folder with `robocopy /E /COPY:DAT /DCOPY:DAT /R:0`, which keeps file times.
2. Verify every copied file's SHA-256, size and time against the manifests taken today. Run `integrity_check` on each copied notebook and compare its SHA-256. Write the verification to `F:\gus-retained-20261215\VERIFIED.md`. Stop at the first difference.
3. **For the test installation only:** uninstall Gus Test silently (`uninstall.exe /S`, which leaves app data in place). Then re-hash `io.github.stockol.notebook.test` against the manifest, to show the uninstaller removed nothing from it.
4. Only once 2 and 3 have passed, remove the originals from `%LOCALAPPDATA%`.
5. Record the outcome in the F2-S report and `DEVICE_CHECKS.md`. After that, the install and isolation journeys can run as automated journeys, each still under its own permission, because the install journey installs software.

**Choices for you**
- **A (recommended):** all five folders, as above. This leaves no ambiguous test data in `%LOCALAPPDATA%`.
- **B:** only the blocking folder plus the uninstall. The four dated folders stay where they are.
- **Uninstalling Gus Test (step 3) is an installation change** and needs your separate approval. Without it, the program stays installed and its next launch would create a new data folder, which would block the journeys again. Reinstalling from the kept installer brings back the same program; the old notebook would come back only by copying the preserved folder back in place.

Provenance is kept: the folder names, every file's time, the installation identities in each `installation.json`, and the manifests taken before anything moved.
