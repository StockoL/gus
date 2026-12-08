# D146 corrective work: completion

8 Dec 2026. **Accepted by independent review.** Follows `../c2.1/D146_REPOSITORY.md`. No physical device was connected. No technology is selected or rejected.

## 1. Outcome

| Evidence required | State |
| --- | --- |
| 1. Complete version-controlled source and configuration | **Done** for both candidates' applications |
| 2. Test packages traceable to a complete revision | **Done**: four Android packages, from revision `8e161a3` |
| 3. Clean local reconstruction | **Done**: both Android and both Windows apps |
| 4. Independent reconstruction, another machine | Deferred (D146) |

Part A took about 40 minutes and Part B about 35, against 1½ hours and 1–2 hours. **Nothing proposed was left out.**

## 2. Part A: what changed

All in `F:\gus-06b`.

| Change | Where |
| --- | --- |
| Tauri's three customised Android files | `apps/tauri/android` |
| Flutter's profile manifest, no longer ignored | `.gitignore` |
| One build script | `build.mjs` |
| Generated web pages no longer tracked; old patching script removed; consistent line endings | `.gitignore`, `.gitattributes` |

**The build script** exports the committed revision to a new folder and builds there, so nothing uncommitted or ignored can get into an app. It stops if anything is uncommitted or a tool version differs. The effort log and test results are exempt, as nothing is built from them.

**It inspects the finished package**, not the configuration. For Tauri it finds the compiled recovery method in the web view's own class, and checks that it logs, limits itself to three, reopens the app and ends the old copy. For both, it checks the backup setting, permissions and reminder receiver. It stops if any is missing.

Each record holds the revision, cleanliness, tool versions, commands, configuration, lock file fingerprints and the package's SHA-256: `results/builds`.

**A hazard found.** Reusing Rust's build files between revisions left out a class that Tauri generates only when compiled. That build failed visibly. Rust is now compiled afresh for every package.

## 3. The reviewer's five points

| Point | Correction |
| --- | --- |
| 1. Suppressed errors | Any failed command now stops with an error. The one exception is `pidof`, whose silent failure means "not running". Commands that can fail while reporting success are checked by what they say. Installing and removing are confirmed afterwards |
| 2. Hard-coded success | Replaced. A second profile is made, the apps are installed, and that profile must have neither. The check was also shown to *fail* when an app is put there |
| 3. Filling the page's memory | Emulator only |
| 4. Allowlist | Described in the script as a guard against mistakes, *not a sandbox*. Process numbers must come from a test app; temporary files are named exactly; both debugging connections must prove they belong to a test app |
| 5. Kinds of interruption | *Person, spontaneous, ambiguous* and *connection*. Only a whole, undisturbed run can pass. A failure just before the end is no longer missed |

Three further guards:
- A device whose serial number and nature disagree about being an emulator is refused.
- **Every physical device is refused** until a file records the agreed model and times. There's none.
- A test won't start while somebody's app is open.

**The owner should stop the experiment before using the tablet.** The plan (`../c2.1/06B5_PROPOSAL.md`) now says so. The script's own detection is a second line of defence.

## 4. Safeguards, on the emulator

About 13 minutes. **All passed.**

| Check | Result |
| --- | --- |
| Permitted and prohibited commands | 11 accepted, 36 refused |
| Packages: altered, unrecorded, unclean, older source, wrong record | All refused, as were the earlier untraceable ones |
| Installing affects the main profile only | Yes |
| Somebody opens another app | Stopped within 2 seconds; screen left alone; not a pass |
| Somebody opens another app *and* ours ends | Ambiguous; screen left alone; log kept; not a pass |
| Our app ends, nobody using the tablet | Counted as a failure, though it recovered with nothing lost |
| Undisturbed short run | Passed, both apps |
| **Device settings before and after** | **All 363 identical. None excluded** |
| Other apps and versions, profiles, temporary files | Unchanged |

The settings comparison covered installing, taps, interruptions, short endurance runs and removal. It reads Android's three settings tables; a setting kept elsewhere wouldn't show.

**Not tested**: losing the cable part-way through a run; the refusal of a real physical device; a real tablet's parental controls.

**A failed run is kept.** In the first, the emulator hadn't started. The corrected scripts reported failure throughout; some of the old checks would have passed.

## 5. Part B: clean reconstruction

A new clone in `F:\gus-06b-clean`, with new library and build caches. Installed tools were reused. The existing environment wasn't altered.

**Nothing came from the original folder except tools**: 4,690 files in which the build tools list their inputs were searched.

| App | Compared with the original | Smoke test |
| --- | --- | --- |
| Tauri, Android (2) | 926 of 927 files identical; same manifest. The compiled Rust library differs | Passed |
| Flutter, Android (2) | 119 of 123 identical; same manifest. Compiled Dart and three copies of a small library differ | Passed |
| Tauri, Windows | Differs; see below | Passed |
| Flutter, Windows | 13 of 18 files identical | Passed |

Only the two emulator packages could be run. The two tablet ones were compared, not run.

**The smoke tests**: on Android, taps, a short endurance run and every interruption, including the recovery from a crashed page. On Windows, the scripted service and stock checks, with the windows kept out of the way.

**Why they differ**
- **Folder names.** Compiled Rust and Dart contain the paths of their sources. In Tauri's library the source paths match once the folder name is allowed for. Built twice in the *original* location, Tauri's packages were identical to the byte.
- **Build identifiers**, in the small libraries: 6 to 66 bytes each.
- **Signatures.** The clean copy made its own debug key.
- **Obsolete files.** The existing Windows Tauri app holds five page files from earlier builds, so it's 0.7 MB larger. They're never opened. *It's the copy for Louis's desktop session, and that remains valid*: the page files in use are identical.

For the compiled Rust and Dart, this is a strong explanation rather than proof: they weren't compared instruction by instruction. Function was confirmed by the smoke tests.

## 6. A finding about Flutter

Building Flutter for **Windows** in a fresh folder needs Windows' *Developer Mode*, because it links plugins with symbolic links. The setting wasn't changed. The script uses *junctions* instead, which any user may make, and Flutter accepts them. Android builds leave the Windows folder out. Another developer would meet the same thing.

## 7. Still outstanding

Louis's desktop session; the tablet owner's permission, exact model and agreed times; explicit authorisation to begin on the tablet; independent reconstruction (deferred).

## 8. Reproduction

```
git clone --no-local F:\gus-06b <new folder>
set GUS_TOOLS=F:\gus-06b\tools
set GUS_CACHE=<another new folder>
node build.mjs
```

Comparison: `harness2/compare.py`. Safeguards: `harness2/safety.mjs`, with the emulator running.
