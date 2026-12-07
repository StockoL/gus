# C2.1: reconciliation with existing decisions

**Status**: findings of 7 Dec 2026, kept as written. **Louis has since decided** (Review 06A assessment, the same day):

| Finding | Outcome |
| --- | --- |
| §1 Reviews 01–05 missing | The decisions are now stated directly and recorded as D137. The reviews themselves are still not in the repository |
| §2 Platform conflicts | D137 supersedes D127 and A-4 where they conflict. D138 replaces the PWA fallback |
| §2 Selective assets, library distribution, background processing | D137: may include media; long-term requirement; foundational |
| §2 Continuity in the initial release (D116) | Not addressed: D116 stands |
| §2 One application or two | Open (D137) |
| C-1, C-2, C-3, C-8 Service Mode | D139: optional and personal. GUS §9 is unchanged |
| C-4 Pars; C-5 section; C-6 reporting | D140 |
| C-11 Initial-release scope | Not settled |

## 1. Technology Architecture Reviews 01–05 aren't in the repository

The C2.1 brief asks for the decisions of Reviews 01–04, and the comparative approach of Review 05, to be kept and checked against the records. **There are no records**: no branch, document or commit in the repository contains them. (The "four architectural reviews" in `README.md` are different ones, from 1 Dec 2026.)

So the brief's own summary is the only source. Review 06A uses it as the **stated evaluation criteria**. It isn't entered in the decision register, and the detail of Review 05's workloads is unknown.

**Needed**: Louis to supply the reviews, or confirm that the brief's summary is the whole record (decision 1 in `../reports/06A.md`).

## 2. The brief's architecture decisions against the register

| Brief | Register today | Finding |
| --- | --- | --- |
| Native-first installed apps | D127: "web-first, not necessarily web-only"; "the PWA stays first-class". Directive: one PWA | **Conflict** |
| Windows, macOS, iOS, iPadOS and Android essential | D127: native iOS only "a future option"; desktop stays a web app | **Conflict** |
| Browser optional | D127; §13: a backup always restores into the PWA, whatever happens to a store | **Conflict**, with a safeguard to replace |
| Modest, justified expenditure | D127: target £0 recurring; essentials never depend on a paid membership | **Conflict**: an installed iOS app practically needs one |
| Complete reconstruction acceptable | A-4: keep Preact, TypeScript, Vite, Dexie and the PWA "where justified"; D119 escalates storage changes | **Tension**: an assessment, not yet a change |
| Local independence | D97 | Agrees |
| Equal, independent devices | D116, D121: seamless encrypted continuity | Agrees if devices also sync. **Unclear** whether D116 stays in the initial release |
| Selective local assets | D115 | Agrees for documents; wider than D115 if it covers photos |
| Independent and published library distribution | D112 has a `publish` purpose, never for workplace or unknown material. No distribution feature exists | **New scope** |
| Complete private backup | D118 | Agrees |
| Shared engine and interface | D124, D127 | Agrees |
| Desktop with multiple windows | D133 handles two windows on one draft. §11.3 rules out docking | Agrees; wider |
| Durable background processing as a foundation | §13: "Not relied on" | **Conflict** |
| Local and external AI in future | D107, DECISION 96: deferred, with no speculative abstractions | Agrees as *future*; nothing may be built for it |
| Stores and direct distribution | D127: never dependent on a store or certificate | **Tension**: Apple offers no equivalent of sideloading |
| Cross-device processing | None | **New**, future |
| One app or two (professional, domestic) | D124: one application. S2.1 excludes domestic functionality | **Open**; no decision |

If Louis confirms these, D127 and A-4 need superseding by a new decision, and GUS_ARCHITECTURE §1 and §13 rewriting.

## 3. Service and section requirements against product decisions

| # | Requirement | Existing text | Finding |
| --- | --- | --- | --- |
| C-1 | Service Mode (§3) | GUS §4: Gus isn't "a restaurant EPOS or **live ticket management system**" | **Direct conflict.** A *personal* ticket board isn't restaurant-wide, but the wording excludes it |
| C-2 | Touch entry throughout service | GUS §4: not "a system requiring constant interaction during service"; DECISION 60: no "live order tracking or required input during service" | **Direct conflict**, unless Service Mode is strictly optional |
| C-3 | A tablet above the workstation | GUS §9: during service the phone "will ordinarily remain in a pocket" | New evidence (EV-E8). §9 may need amending |
| C-4 | No fixed stock targets | Pars: GUS §60, DECISION 53, S7 scope, journey 6 ("pars → count → order"), `src/core/stock` | **Conflict of emphasis.** Pars could stay optional |
| C-5 | Active section as a context | DECISION 48 removed "which section are you on?" after real use; O-7 defers contexts finer than a kitchen | **Conflict.** It was removed for friction, so it shouldn't return as a question |
| C-6 | Dish history, weekly summaries | DECISION 60: no "sales analytics"; GUS §4: not business intelligence | **Tension**, eased by SH-R5 and SH-R6 |
| C-7 | Durable operational taps | D136 accepts up to 0.4 s of lost typing | No conflict: TI-1 makes two classes |
| C-8 | Closing workspace | GUS §52: no "separate mandatory modes" | Compatible if optional |
| C-9 | Timers | D105: alerts while closed not promised | Compatible. Native could allow more |
| C-10 | Allergy suggestions informed by AI | DECISION 96 | Future only |
| C-11 | Where it's built | S6, S7 (initial release is a closed list, D108) | **Scope decision.** Adding it enlarges the initial release |

## 4. What Review 06A does meanwhile

- Assesses every candidate against the brief, because that's what was authorised.
- Keeps the present PWA as a **control**, since it's the approved architecture until superseded.
- Treats Service Mode as a workload to assess, not as a commitment.
