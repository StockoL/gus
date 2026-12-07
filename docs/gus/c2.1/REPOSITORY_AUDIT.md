# C2.1: repository audit

**Status**: 7 Dec 2026, at `3fdd847` (application code as accepted at `e84e318`, plus the focus and test corrections). **Measured** unless marked otherwise. No application code changed.

## 1. Baseline

Type check passes. Vitest: **889 passed, 1 skipped** (the local-only real-backup rehearsal). The Playwright suite wasn't rerun; its last result is in `../reports/S2.1.md`.

Only S0–S2 of the roadmap are built. Capture, search, journal, Today, Kitchen, literature and continuity aren't, so **a change of technology costs less now than after any later slice**.

## 2. Size and coupling

| Layer | Production lines | Unit tests | Coupled to |
| --- | --- | --- | --- |
| `domain` | 4,848 | 479 | Almost nothing (§3) |
| `core` (Mep logic awaiting a slice) | 1,509 | 205 | Nothing |
| `data` | 3,654 | 117 | **Dexie/IndexedDB**, Blob, Web Crypto |
| of which Mep import | 1,387 | | Reading and mapping mostly pure; staging and commit use Dexie |
| `app` | 699 | 57 | **Dexie transactions**, Web Locks |
| `features` | 3,999 | 0 | **Preact, the DOM**; a notebook singleton in 12 files |
| `ui` | 710 | 5 | Preact, the DOM |
| `platform` | 253 | 0 | Browser APIs, by design |
| CSS | 2,584 | | LooseLeaf; modern CSS (`light-dark`, `color-mix`, container queries) |

A further 26 tests guard the architecture. Interface behaviour is covered by Playwright, not unit tests.

Runtime dependencies: Dexie (Apache-2.0); Preact, preact-iso, fflate and LooseLeaf (MIT). None is an obstacle.

## 3. Findings

1. **The culinary engine is genuinely portable.** Compiled with no browser types, `domain` and `core` fail in one file only, on two general-purpose functions (`crypto.randomUUID`, `structuredClone`). Both exist in Node; an embedded engine might need a small substitute. About 40% of production TypeScript would run in any JavaScript engine.
2. **The data layer has no seam.** `data` and `app` take a Dexie database and use its tables and transactions directly. That was deliberate (§15 rejects repository interfaces). So replacing IndexedDB means rewriting about 3,000 lines *even in Tauri*, if SQLite is chosen. The **rules** (adoption checks, D133–D136, staged restore) and their 174 tests are the valuable part.
3. **The data format is portable.** Backups are documented zip, JSON and hashed media, independent of IndexedDB (D118). **This is the migration bridge to any candidate**, and Mep's 14 schema fixtures come with it.
4. **Fixtures vary in portability.** The quantity fixtures (42 cases) and step-parser set are JSON, and the Mep fixtures are zips: usable from any language. The other tests are TypeScript, and would be translated with the code.
5. **Parsing is the riskiest port.** `parsing`, `quantity` and `ingredients` are about 2,200 lines, heavy with regular expressions, and tuned to real wording. Regex dialects differ: Rust's standard engine has no lookbehind; Dart, .NET and Java do.
6. **The editor is the most expensive interface.** `FormulationEditor`, `IngredientEditor` and `useDraft` are about 1,600 lines and hold S2.1's hard-won behaviour. Its acceptance evidence (Playwright) is DOM-bound and **wouldn't transfer** to a non-web interface.
7. **Queries read whole tables** (79 `toArray()` calls across `data` and `app`, some on small indexed sets). Fine today; unsuited to literature or long service history.
8. **Live updates lean on Dexie** (17 live queries). Every other storage engine needs its own change notification, across windows too.

## 4. Readiness for the professional requirements

| Need (PROFESSIONAL_REQUIREMENTS) | Today |
| --- | --- |
| Operational durability (TI-1) | No class of immediate write exists: drafts save after 400 ms. IndexedDB's durability mode isn't set, so browser defaults apply |
| Cost per tap (TI-2) | Each record write also updates one shared device counter (D121). Likely harmless, but serialises writes. Unmeasured |
| Append-only events (TI-7) | Records update in place. Revisions are the only immutable kind |
| Timers (TI-4) | None built in Gus |
| Menus, sections, storage locations | Not in Gus's model. Mep has menus and sections; nobody has locations |
| Service builds | `Dish` has one plating photo and one text spec. No ordered assembly, vessel or revisions (SB-Q1) |
| Serving-level allergy | Dish-level calculation only, with honest incompleteness (DECISIONS 52, 70): a good foundation |
| Stock observations | Mep's par arithmetic only |

**These gaps are the same in every technology.** Service Mode is mostly a *domain and persistence* design problem. It should influence the choice through durability, touch and lifecycle, not through feature count.

## 5. Reuse by approach

| Asset | Web interface kept (Tauri, or the PWA control) | Interface rewritten (Flutter, Avalonia, Compose) |
| --- | --- | --- |
| Requirements, decisions, data semantics | Kept | Kept |
| Backup format, Mep fixtures | Kept | Kept; reader rewritten |
| `domain`, `core` | Kept as is | Ported, about 6,400 lines, or run in an embedded engine |
| Domain tests | Kept | JSON fixtures kept; the rest translated |
| `data`, `app` | Kept on IndexedDB; largely rewritten on SQLite | Rewritten |
| `features`, `ui`, CSS | Mostly kept | Rewritten |
| Playwright journeys | Kept for the web interface; **don't exercise native shells** | Lost as code; kept as specification |
| Design | Kept | Tokens (JSON) translate; LooseLeaf doesn't |

Line counts show scale, not effort. No estimate of time is made.

## 6. Development environment

| | |
| --- | --- |
| Machine | Windows 11, 12 threads, 32 GB, ample disk |
| Present | Node, the .NET runtime (no SDK), Python, WebView2 |
| Absent | Rust, .NET SDK, MSVC build tools, Flutter, Java, Android SDK, GitHub CLI |
| **Mac** | **None.** iOS, iPadOS and macOS need one, locally or in CI, whatever the candidate |
| CI | Linux and Chromium only. Nothing automated touches WebKit, Android or Windows |
| Repository | Public |
