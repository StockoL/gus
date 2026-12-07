# Platform, distribution and cost facts

**Status**: desk evidence, 7 Dec 2026. Applies to every candidate.

**D** = Documented (official page opened); **R** = Reported; **U** = Unverified. Nothing was tested on a device. Pages were read through a text extractor. [n] = Sources.

## Cost and distribution

| Fact | Label | Doubt |
|---|---|---|
| **GitHub Actions**: standard runners, including macOS, are free and unlimited on public repos [1] | D | Larger runners are always billed |
| Private, per minute: macOS $0.062, Windows $0.010, Linux $0.006. The Free plan includes $12 a month [2][3] | D | About 193 macOS minutes (our sum) |
| **Apple** Developer Program: $99 a year [4] | D | UK price not shown |
| Free personal team: profiles last 7 days, then rebuild and reinstall; 3 devices, 3 apps per device, 10 App IDs [5] | D | |
| TestFlight: a build lasts 90 days; 100 internal and 10,000 external testers; the first external build is reviewed [6] | D | |
| Uploads need Xcode 26 and an iOS 26 SDK or later, since 28 Apr 2026 [7] | D | No Xcode 27 deadline posted yet |
| Xcode 26–26.3 needs macOS 15.6; 26.4–26.6 needs 26.2; 27 needs 26.6 [8] | D | GitHub offers `macos-26` and `xcode-27` runners [1] |
| An iOS build needs Xcode, so a Mac or macOS CI | U | Inferred: no official page stating it was found |
| *Uploading* a finished .ipa from Windows 11 is supported (Transporter command line, with a plist exported from Xcode) [9] | D | Another Apple page calls Transporter "a macOS app" [10] |
| Direct macOS distribution: Developer ID signing plus notarisation; the certificate needs the paid programme [11][12] | D | |
| iOS distribution outside the App Store: for EU *users*; web distribution has a high financial bar [13] | D | No UK route found (U). Not relevant to a UK personal app |
| **Android** verification: began 30 Sep 2026 in four countries, participating stores only; global "in 2027" [14] | D | **No UK date published** |
| Limited-distribution account: free, no government ID, up to 50 authorised devices [15] | D | Needs a payments profile with legal name and address |
| ADB installs need no verification; unverified apps can use a one-off "advanced flow" with a 24-hour wait [16] | D | |
| Play: $25 once; new personal accounts need 12 testers for 14 consecutive days [17][18] | D | Applies to accounts made after 13 Nov 2023 |
| **Microsoft Store**: free for individuals in nearly 200 markets; ID and selfie [19] | D | UK not named |
| The Store re-signs MSIX free, with no SmartScreen warning; MSI/EXE must be signed by the publisher [20] | D | |
| Azure Artifact Signing: about $9.99 a month. **UK individuals are not eligible** (US and Canada only); UK organisations are [20][21] | D | |
| Outside the Store: unsigned apps get "Windows protected your PC"; newly signed ones also warn at first; EV no longer helps. Smart App Control may block unsigned apps outright [22] | D | |

## Background work, timers and screen

| Fact | Label | Doubt |
|---|---|---|
| **iOS**: 5 seconds in the background callback, then suspended; `beginBackgroundTask` adds unspecified time [23] | D | Often quoted as 30 s (U) |
| `BGProcessingTask` runs only when the device is idle and stops when it is used [24]. `BGContinuedProcessingTask` (iOS 26) starts in the foreground, shows progress, and can be cancelled or killed [25] | D | Neither can be a timer |
| Local notifications are delivered by the system when the app isn't running [26] | D | User force-quit isn't named: device test |
| 64 pending notifications per app [27] | D (Apple engineer, forum) | Which 64 survive is disputed (R) |
| AlarmKit (iOS 26): timers and alarms that break through silent and Focus. Needs permission; a countdown needs a Live Activity [28] | D | |
| `isIdleTimerDisabled` keeps the screen on [29] | D | |
| **Android**: exact alarms need `SCHEDULE_EXACT_ALARM` (user-granted, revocable, off on fresh installs) or `USE_EXACT_ALARM` (automatic; restricted uses) [30] | D | Whether a prep timer qualifies: U |
| Alarms are lost at shutdown; the app must re-set them [30] | D | |
| Doze defers `setExact`; `setExactAndAllowWhileIdle` fires at most once per 9 minutes per app; `setAlarmClock` fires normally [31] | D | The alarms page implies any exact alarm works in Doze |
| WorkManager survives restarts and reboots but doesn't run in Doze [31][32] | D | Not for timers |
| `dataSync` foreground services: 6 hours in 24, reset when the app is opened [33] | D | |
| Makers set their own standby rules; after 8 unused days an app may get one alarm a day [34] | D | Aggressive OEM killing beyond this: R, test the actual device |
| `FLAG_KEEP_SCREEN_ON` works while the app is visible [35] | D | |
| On displays of sw600dp or more, orientation and resize locks are ignored when targeting Android 16; no opt-out from 17 [36][37] | D | Games exempt. **Don't design around a locked tablet orientation** |

## Storage durability

| Fact | Label |
|---|---|
| SQLite, WAL + `NORMAL`: never corrupt, but a committed transaction "might roll back following a power loss or system crash". WAL + `FULL` is fully durable. "Transactions are durable across application crashes regardless" [38] | D |
| `user_version`: an integer free for the app's schema version [38]. FTS5: in the source since 3.9.0, but a build option, so check each binding [39] | D |
| Web comparator: IndexedDB defaults to `relaxed` (Chrome 121+, Safari, Firefox): complete once handed to the OS; `strict` can be requested [40][41] | D |
| Safari deletes script-written storage after 7 days of Safari use without interaction. Home Screen apps keep their own counter and aren't expected to lose data [42]; `persist()` is granted by heuristics [43] | D |

So relaxed IndexedDB and WAL + `NORMAL` carry a similar power-loss risk; choose `FULL` for captures (our inference).

## Food safety

The **business** must tell consumers about the 14 allergens, by any means. Written information backed by conversation is FSA best practice, not law (England, Wales, Northern Ireland) [44]. A personal notebook doesn't discharge that duty and shouldn't look as if it does (our inference). Doubt: the guidance was due for review in September 2026.

## Sources

1. https://docs.github.com/en/actions/reference/runners/github-hosted-runners
2. https://docs.github.com/en/billing/reference/actions-runner-pricing
3. https://docs.github.com/en/billing/concepts/product-billing/github-actions
4. https://developer.apple.com/support/enrollment/
5. https://developer.apple.com/support/compare-memberships/
6. https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/
7. https://developer.apple.com/news/upcoming-requirements/
8. https://developer.apple.com/xcode/system-requirements/
9. https://help.apple.com/itc/transporteruserguide/en.lproj/static.html
10. https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/
11. https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution
12. https://developer.apple.com/developer-id/
13. https://developer.apple.com/support/dma-and-apps-in-the-eu/
14. https://developer.android.com/developer-verification
15. https://developer.android.com/developer-verification/guides/limited-distribution
16. https://developer.android.com/developer-verification/guides/faq
17. https://support.google.com/googleplay/android-developer/answer/6112435
18. https://support.google.com/googleplay/android-developer/answer/14151465
19. https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer
20. https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options
21. https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
22. https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation
23. https://developer.apple.com/documentation/uikit/extending-your-app-s-background-execution-time
24. https://developer.apple.com/documentation/backgroundtasks/bgprocessingtask
25. https://developer.apple.com/documentation/backgroundtasks/bgcontinuedprocessingtask
26. https://developer.apple.com/documentation/usernotifications/scheduling-a-notification-locally-from-your-app
27. https://developer.apple.com/forums/thread/811171
28. https://developer.apple.com/videos/play/wwdc2025/230/
29. https://developer.apple.com/documentation/uikit/uiapplication/isidletimerdisabled
30. https://developer.android.com/develop/background-work/services/alarms
31. https://developer.android.com/training/monitoring-device-state/doze-standby
32. https://developer.android.com/develop/background-work/background-tasks/persistent
33. https://developer.android.com/develop/background-work/services/fgs/timeout
34. https://developer.android.com/topic/performance/appstandby
35. https://developer.android.com/develop/background-work/background-tasks/awake/screen-on
36. https://developer.android.com/about/versions/16/behavior-changes-16
37. https://developer.android.com/about/versions/17/behavior-changes-17
38. https://www.sqlite.org/pragma.html
39. https://www.sqlite.org/fts5.html
40. https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed
41. https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/transaction
42. https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
43. https://webkit.org/blog/14403/updates-to-storage-policy/
44. https://www.gov.uk/government/publications/allergen-information-for-non-prepacked-foods-best-practice/allergen-information-for-non-prepacked-foods-best-practice
