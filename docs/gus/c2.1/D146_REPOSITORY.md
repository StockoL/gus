# Repository completeness (D146) and tablet safeguards

8 Dec 2026. Findings, and a proposed correction, **since approved and completed**: `../reports/D146_COMPLETION.md`. What follows is as proposed. No technology is selected or rejected.

## 1. Outcome

- **A correction to what was reported.** The renderer recovery source *is* in version control, and was in both review archives. It's in `apps/tauri/src-tauri/.cargo/config.toml` (commit `71b2476`). The statement that it existed only in an ignored folder was wrong.
- **There is still a defect, in both candidates.** Some of the tested Android configuration isn't in version control, and no test build can be traced to a revision.
- **The tablet safeguards work on the emulator**, with one check left unfinished (§7).
- **Proposed**: about 1½ hours before the physical tablet, and 1–2 hours more before provisional selection (§6).

## 2. The renderer recovery source

| File (in `F:\gus-06b`) | What it is |
| --- | --- |
| `apps/tauri/src-tauri/.cargo/config.toml` | **The source.** When Android reports that the page's process has gone: reopen the app and end this copy, at most three times a minute |
| `apps/tauri/src-tauri/gen/android/…/generated/RustWebViewClient.kt` | Generated from it by wry, the web view library Tauri uses, at every build |

wry provides this hook itself: `WRY_RUSTWEBVIEWCLIENT_CLASS_EXTENSION`, read by `build.rs` in wry 0.58.2. Both current Tauri test builds were checked and contain the code.

**Weakness**: the setting is read only when the build runs from that folder. Run elsewhere, the app builds *without* recovery and without a warning. §6 adds a check.

## 3. What's missing from version control

A new Tauri Android project was generated in a scratch folder, with the same tool version, and compared with the one used for testing.

**Tauri.** The root `.gitignore` excludes all of `gen/`. Apart from generated files, the project differs from a new one in only four files:

| File | Deliberate change | Recoverable today? |
| --- | --- | --- |
| `MainActivity.kt` | Connects the page to reminders | Yes, by `apps/shared-android/install.py` |
| `Remind.kt` | Reminders | Yes, by the same script |
| `AndroidManifest.xml` | Three permissions and the reminder receiver | Yes, by the same script |
| `AndroidManifest.xml` | `allowBackup="false"` | **No** |
| `BuildTask.kt` | None: a generated path to the Tauri tool | Regenerated |

So what exists *only* locally is the backup setting. The rest depends on an undocumented script with fixed paths.

**Flutter.** Its Android project is in version control, except `android/app/src/profile/AndroidManifest.xml`. This grants the network permission that the optimised test build needs for the test connection. The rule `profile*/`, meant for browser profiles, excludes it by accident. It's unchanged from Flutter's template, but an ordinary build doesn't recreate it.

**Both**
- The build commands and optimisation settings are in no script.
- Rust, Flutter, Java and Android tool versions aren't pinned. Library versions are, by lock files.
- The current test builds were made just before their sources were committed, with no record. **They shouldn't go on the tablet**; they need rebuilding.
- Some fixtures for the *completed* file tests came from a script that wasn't saved. The tablet doesn't use them: its fixtures come from `fx/library.mjs`, which is in version control.
- The test scripts expect `F:\gus-06b`. The apps themselves don't, apart from `env.sh`, `apps/web/build.sh` and `install.py`.

The Windows builds have no equivalent gap beyond the commands and tool versions.

## 4. Does Tauri support keeping customisations?

Yes, in three ways:

| Way | Suits |
| --- | --- |
| **Commit the Android project.** Tauri generates `.gitignore` files inside it which exclude the truly generated parts, so it's meant to be committed. About 40 files, 15 of them icons | The permanent app, if Tauri is selected |
| **Hooks**, such as wry's | Small changes to generated classes; already used for recovery |
| **A Tauri plugin**, holding Android code and manifest entries | Reminders in the permanent app |

**For the experiment, none of these is smallest.** Only three customised files are needed, kept in a normal folder and copied over a newly generated project. The comparison in §3 shows this is enough. The Tauri tool is already fixed at 2.13.0, so the generated part won't vary.

## 5. What stays excluded

| Kind | Examples |
| --- | --- |
| Generated | `gen/` (both `android` and `schemas`), `target`, `build`, `.dart_tool`, `.gradle`, plugin registrant, Gradle wrapper, libraries, APKs |
| Local configuration | `local.properties`, `tauri.properties` |
| Credentials | Keystores, `key.properties`, `keystore.properties`. The test apps use Android's debug key, which differs on each machine |
| Caches and tools | `tools/`, `cache/`, `dl/`, `node_modules` |
| Private or test data | `ref/`, databases |

## 6. Proposed correction

| Evidence required | Today | Needed before |
| --- | --- | --- |
| 1. Complete version-controlled source and configuration | **No** | Physical Android testing |
| 2. Test builds traceable to a complete revision | **No** | Physical Android testing |
| 3. Clean local reconstruction | Not tried | Provisional selection |
| 4. Independent reconstruction, another machine | Not tried | Deferred (D146) |

**Part A: evidence 1 and 2. About 1½ hours**, some of it waiting for builds.

1. Add `apps/tauri/android/`, with the three customised files. Remove the Tauri and Flutter patching in `install.py`, which it replaces.
2. Narrow `profile*/` to the top folder, and add Flutter's profile manifest.
3. Add one build script with both candidates' commands, settings and expected tool versions. For Tauri it generates the Android project *if absent*, then copies the three files. It **stops** if:
   - anything is uncommitted;
   - a tool version differs;
   - the Tauri app lacks the recovery code, or either app allows Android backup.
4. The script writes a record for each build: revision, tool versions, commands, APK fingerprint (SHA-256). The tablet script refuses an APK without a matching record.
5. Rebuild the four Android test apps. Spend 10 minutes on the emulator confirming that they start, and finishing the check in §7.

**Part B: evidence 3. 1–2 hours**, mostly unattended. *Allow 2; stop there and report.*

1. Clone into a new folder, with new library and build caches. The existing environment isn't touched. Installed tools (Rust, Flutter, Java, Android) are reused: this tests the source, not installing the tools.
2. Build both Android apps and both Windows apps with the script.
3. Compare each Android app's contents with Part A's. Exact equality isn't expected, as builds contain paths; *every difference must be explained*. Start each on the emulator.

Libraries are downloaded again, including ready-made PDF and SQLite libraries that Flutter's packages fetch. If one is no longer published, that's a finding.

**Not included**: portable test scripts, rebuilding old fixtures, continuous integration, release signing, any change to app behaviour.

**Recommendation**: approve both, Part A first. Part A alone is enough for the tablet.

## 7. Tablet safeguards, verified on the emulator

About 19 of the 20 minutes were used. No physical device was connected. Results: `results/b9-*` in `F:\gus-06b`.

| Safeguard | Result |
| --- | --- |
| Permitted operations run | **Passed**: 8 of 8 in the list check; installing, reading facts, taps, the endurance test and removal ran on an unrooted emulator |
| Prohibited operations are refused | **Passed**: 23 of 23, refused before reaching any device |
| Emulator-only scripts can't reach another device | **Passed, after a fix.** Every call in the project's scripts names the emulator; with it stopped, all four commands tried failed. One leftover debugging script outside version control wasn't fixed to the emulator; now it is |
| Endurance stops when somebody opens another app | **Passed**, both apps, two runs each. Stops within 2 seconds and leaves the other app in front; not counted as a failure; data exact |
| The app ends while somebody uses another | **Passed** for the screen: never taken back, in three runs. See below |
| The app ends when nobody is using the tablet | **Passed after fixes**, both apps. Endurance, recovery and integrity recorded separately; nothing lost |
| Another person's profile is in use | **Passed**: refused, nothing installed |
| The device is missing | **Passed**: nothing done. The message wrongly blames another profile |
| Test apps removed afterwards | **Passed** |
| Settings and other apps unchanged by the tests | **Not finished**: time ran out. The refusal list prevents such changes, but there's no before-and-after comparison. Part A includes it |

**Two faults were found and fixed in the endurance test.** A crash that revealed another app was dismissed as somebody using the tablet; it's now counted as a failure, and the screen is still left alone. Our own second test app was also mistaken for somebody's.

**A remaining limit.** If somebody opens another app and ours ends within the same second or two, the script may see only the person. It then voids the run without counting a failure, as the last run did. A voided run is repeated, so it can't become a pass.

The emulator can't show how a real tablet's parental controls behave.
