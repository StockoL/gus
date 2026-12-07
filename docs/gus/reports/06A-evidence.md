# Evidence for Review 06A

Findings from building and maintaining S2, for the technology reassessment. Evidence only: nothing here decides anything. Details are in `S2.1.md`.

## An invariant for any technology

> A delayed application operation must not override a more recent deliberate user interaction unless explicitly required for safety or integrity.

## Findings

| Subject | What happened | What to ask of a candidate |
| --- | --- | --- |
| **Asynchronous interaction** | A focus move that ran after the first paint took focus from a field and lost typing | How are delayed effects cancelled when the user acts? Can late data be produced on demand in tests? |
| **Persistence confirmation** | A removal interrupted before it was written left both versions whole, because the app confirms only after the transaction completes. Up to 0.4 s of typing can still be lost when an update stops a window | When is a write durable, and what may the interface claim before then? |
| **Database versions** | Dexie opens a database newer than the app declares, so a version number alone didn't stop older builds (D136) | Does the engine refuse newer data by itself? |
| **Test parity** | Acceptance ran in installed Chrome; CI's Chromium exposed the race. Nothing automated runs on iOS | Can the same suite run on the engines and devices people use? |
| **Release identity** | A deployment reported success while an older build was served, and the pipeline could have hidden a failed check | How is the running build proved to be the intended one, on each distribution channel? |

## Evidence limitations

- The CI log for `cb2e000` has been recovered: one test failed, the two-window journey (`S2.1.md` → "The original CI log"). The cause is inferred. The Playwright report hasn't been examined.
- Why `cb2e000` was never served isn't known.
- The focus correction is confirmed on a physical iPhone (M-1 and M-2, build `3fdd847`, as reported by Louis). No detail beyond the two passes was supplied.
