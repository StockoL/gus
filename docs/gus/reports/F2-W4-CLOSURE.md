# F2 W4 closure: final integrity confirmation

*13 December 2026; branch `gus`, not pushed.* The W4 checkpoint disposition accepted F2-6 as passed (structured import without instrumentation 425, 420 and 420 MB against 426; limited headroom; the environmental-variation qualification stands, `F2-CHECKPOINT-W4-SUPPLEMENT-3.md` §4) and asked for four confirmations against the final implementation before W4 is recorded as closed. They follow, each with the implementation and the evidence. One gap was found and closed (§1); no material integrity defect remains unresolved. **W4 is closed.**

## 1. Every native write path respects the import gate

While the gate stands (`verifying.json`, read whenever the core starts, so across restarts), the core (`src-tauri/store/src/seal.rs → check_gate`) refuses:

| Path | How |
| --- | --- |
| Every commit to the notebook that writes any table but `runs` | `lib.rs → commit` |
| A commit that changes the storage version, even with no rows (an upgrade step) | `lib.rs → commit` (**added in this confirmation**) |
| Rows written one at a time (kept-whole pieces) | `lib.rs → begin_streamed`; only ever aimed at staging, gated if aimed at the notebook |
| Import-map records | through `commit` |
| Switching a restore in | `switch.rs → adopt_for` (**added**) |
| Removing a recovery copy, which recovery may need to put the notebook back | `recovery.rs → remove_recovery_copy` (**added**) |

Allowed while gated, by design: the import's own run records; switching in only through `adopt_sealed` (which sets the gate); `put_back` (the recovery itself; it renews the copy's identity before its recorded switch); `seal`, counts, reads and media checks; writing blobs (content-addressed, new files change no notebook); background jobs' `_jobs` progress table (bookkeeping outside every record table and the seal; jobs are resumed only after recovery, `app/notebook.ts → startNotebook`); `open` (creates missing empty tables only; the seal covers rows, not empty tables). The scratch reader (`mep.rs`) writes only into a database holding `mepRows`, which the notebook never has. Media cleanup (`sweep`) keeps every blob that any database file refers to, recovery copies included, so a put-back's media are never removed.

**The gap found**: before this confirmation, a storage-version-only commit, a restore switch and removing a recovery copy weren't gated. The first would have failed safe (the seal includes the storage version, so recovery would put the notebook back); the other two could, in the moment between the switch and the importing window's reload, have replaced the unchecked notebook or removed the copy recovery needs. Fixed in `f39b345`; tested in `store/tests/kill.rs → after_a_sealed_switch_only_run_records_are_written_until_the_import_is_settled_even_across_a_restart` (each refused with `verifying`, the copy still there, the notebook still the sealed candidate; then settled, writes work, and the gate stays lifted after another restart).

Ordinary writes from the app: at start-up nothing writes before recovery (`startNotebook`: open, recover imports, then the identity check and jobs; the interface isn't rendered until `start` returns, `main.tsx`); other windows can't be open during a switch (the app's `adopt`/`putBack` refuse with `other-windows`), and each window that opens later recovers first under the notebook lock. Tests: `importMepBackup.test.ts → "until the run has ended the core refuses every ordinary write…"`; `kill.rs → a_sealed_switch_killed_at_any_point…` (killed at five points: from the gate on, ordinary writes are refused at the next start).

## 2. The run records left out of the seal can't loosen the binding

`runs` is excluded because the import writes it after verification and after the switch. What binds the installed notebook to the verified candidate doesn't depend on `runs` being unaltered:

- **The candidate**: the seal is taken by the core around verification and again by the core at the switch, inside one exclusive call (`adopt_sealed`), and the same seal is written into the gate record. A run record can't make a different candidate switch in: the core compares the candidate itself.
- **The installed notebook after the switch**: compared with the run's seal by the core; it differs unless the notebook is exactly the candidate. Altering a run can only make the comparison fail (and the notebook be put back); it can't make a different notebook pass, short of writing that notebook's own seal into the run, which no code path does. Writes to runs after `verified` are only `state` and `updatedAt`, `expected` (the candidate's counts, taken after sealing), `recoveryDb` (the copy the switch returned) and `error` (`importMepBackup.ts → setState` calls).
- **Expected media**: the media records and `blobs` rows are inside the seal; the files are re-hashed by the core after the switch (`sealedProblem`).
- **Recovery information**: `recoveryDb` comes from the switch's own answer; if it is missing, recovery finds the import copy made since the run started (`recoveryFor`); the copy can't be removed while gated (§1).

Tests: the changed, substituted (identity), damaged-media and changed-during-verification cases in `importMepBackup.test.ts` ("…is the candidate that was verified (B1)"), each passing counts and metadata checks; `kill.rs → an_import_candidate_is_switched_in_only_if_it_is_still_exactly_the_state_that_was_sealed` (changed, file substituted, bytes damaged, no seal).

## 3. The gate is resolved safely in every outcome

| Outcome | Gate |
| --- | --- |
| Completed | Lifted after the run is `complete` (`settleIfEnded`, under the notebook lock) |
| Declined or cancelled (already imported, replacing declined) | Never set: those questions come before the run starts |
| Refused before the switch (blocking problems, `changed`, `other-windows`, any failure up to `committing`) | Never set: `set_gate` comes after the core's seal check, and `other-windows` is refused before the core is called |
| Interrupted before the gate | None; the run is recovered as failed |
| Interrupted after the gate (before or after the switch) | Stands across the restart; recovery finishes the run (verified and complete, or put back, or failed) and then lifts it; if recovery itself fails, the app shows its start error and the gate stays until a later start succeeds |
| Put back | Lifted once the run is recorded `failed` |
| Post-switch check failed and no recovery copy found | Run `failed`, gate lifted, the notebook in place kept (unchanged from W4; the alternative is an app that can never start; qualification) |

Tests: `importMepBackup.test.ts → "interrupted at each state…"` (staged, verified, committing, committed; the gate lifted every time; repeating recovery changes nothing) and the put-back cases; `kill.rs` kill-point cases above.

## 4. Row-by-row keeping preserves atomicity, content, identities, accounting and the device precondition

`mep_legacy.rs → mep_keep_whole` with `lib.rs → begin_streamed`:

- **Atomicity**: one IMMEDIATE transaction per piece, one synced commit; ended mid-row or just before the commit, nothing of the piece is there and the device counter is unchanged (`kill.rs → kept_whole_rows_written_one_at_a_time…`).
- **Content**: the row is moved, not re-serialised from anything else, into `data`; the test checks nested values, non-ASCII text, quotes, newlines, numbers, nulls and an 18 KB field exactly.
- **Identities and accounting**: the 16-fixture native-against-reference comparison (records, legacy `data`, ids, import map, summary and accounting, restrictions) and a repeat of the same piece giving the same ids.
- **Device precondition**: the device row's revision is read and checked in the same exclusive core call, at the start of the transaction (`begin_streamed` answers `None`, and nothing is written, if it moved); the counter moves on in the same transaction.

## 5. Regression for the fix

Vitest 1,086 passed, 2 skipped; Rust 40 passed, 2 ignored (the gate test extended). The fix touches only refusals while the gate stands, which no other path reaches; the last full end-to-end run (`81478eb`) stands.
