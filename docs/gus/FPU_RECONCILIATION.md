# First Professional Use: reconciliation and proposed roadmap

**Status**: for review, 10 Dec 2026. A specification and planning exercise only. **No decision is applied**: the amendments in §5 are drafts. No technology is selected; nothing is authorised to build.

**Sources reconciled**: the FPU brief (Louis, 10 Dec 2026); `docs/GUS.md`; `GUS_DECISIONS.md` (to D147); `PROFESSIONAL_REQUIREMENTS.md`; `GUS_ARCHITECTURE.md`; `GUS_ROADMAP.md`; accepted work S0 to S2.1 (`e84e318`) and the C2.1 evidence.

**Privacy**: every example is invented. No workplace recipe, note, photograph or operational detail is reproduced.

## Contents

1. Summary
2. How to read this
3. Reconciliation, area by area
4. Conflicts with existing decisions
5. Draft amendments (not applied)
6. Proposed FPU scope
7. Dependency-ordered roadmap
8. Cost, critical path, risks, ways to shorten the route
9. Integrated acceptance scenarios
10. Decisions needed from Louis

---

## 1. Summary

**Most of the brief is already required.** Of 75 requirements, 29 are already decided or required, often in more detail, and 22 extend existing requirements. 21 are genuinely new. The new ones are almost all about **how the work joins up across a shift**: preparation interrupted by service, production spanning days, assembly guidance that diminishes, handover to people who don't use Gus.

**There is one structural conflict.** The approved roadmap makes the first release the *complete* agreed scope, including literature documents, encrypted continuity and full kitchen administration (D108, GUS_ROADMAP §1–2). The brief asks for a First Professional Use that is permanent but **earlier**. D143 already anticipated revisiting this after selection. §5 drafts the amendment; it needs Louis's approval.

**The critical path** runs through technology selection, then the native foundation, then the operational core: today's work, timers, service and stock. Two choices decide most of the length:
- whether **FPU needs continuity** between the tablet and Windows;
- **which candidate is chosen**, because Tauri could keep the accepted TypeScript domain code and Flutter couldn't.

The first is Louis's decision (§10). The second stays with the separate selection process.

**Seven decisions** are needed from Louis (§10). Everything else can proceed from existing decisions or be settled in slice preparation.

## 2. How to read this

**Status of each brief requirement**

| Mark | Meaning |
| --- | --- |
| **Met** | Decided or required already, and the brief adds nothing material |
| **Met, built** | As above, and implemented and accepted in S1 to S2.1 |
| **Extends** | An existing requirement covers it in part; the brief adds detail |
| **New** | Not covered by any canonical document |
| **Conflict** | Inconsistent with a decision; see §4 |
| **Clarify** | Ambiguous; see §10 or slice preparation |

**Origin of each statement**

| Mark | Meaning |
| --- | --- |
| **R** | Louis's explicit requirement, in the brief or earlier |
| **P** | Proposed design in the brief, marked there as not final |
| **I** | Implementation assumption, made in this document |

The brief marks some of its own statements as proposals: the three assembly guidance modes, for instance. Those stay **P**. Requirement ids from `PROFESSIONAL_REQUIREMENTS.md` (such as SV-R11) and decisions (such as D105) are cited where they already apply.

## 3. Reconciliation, area by area

### 3.1 Product direction

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Perform, Understand, Develop | R | **Conflict** (wording) | B-2: *Work, Understand, Reflect*. The substance agrees; "Develop" adds experimentation and changing practice, which GUS §14 and §48 already cover. Amendment A-1 |
| FPU is permanent, not an MVP or transitional | R | **Met** | D143 (no transitional version); D108 (not an MVP) |
| FPU suitable as the primary professional notebook | R | **Conflict** (timing) | D108 and GUS_ROADMAP §2: the first release is the complete scope. Amendment A-2 |
| The more Gus is used, the less it should need consulting | R | **New** (principle) | No existing principle. It shapes assembly guidance (§3.7) and working recipes. Amendment A-10 |

### 3.2 Culinary library

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Rapid retrieval of the applicable house formulation | R | **Extends** | D100, D122 resolve the formulation in force (built, S1). *Rapid* needs search (S4, planned) and the menu route below |
| Non-destructive scaling using supported relationships | R | **Met, built** | D102, D113; working quantities with per-line exceptions (S1) |
| Preserve qualitative quantities, original wording, unresolved relationships | R | **Met, built** | D102 (qualitative, unknown never zero); D131, D134 (original wording); D113 (unresolved stays visible) |
| Current menu access without restricting the wider library | R | **Met** | B-12 (scope separate from context); GUS §30; menu views derive records (GUS §60). Menus are planned in S7; FPU needs them earlier (§7) |
| Operational formulations distinct from personal development and experiments | R | **Met, built** | D99 (independent dimensions), D122 (experimental never in force automatically), D123 (personal practice) |

### 3.3 Capture and assimilation

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Rapid capture: photographs, text, dictation, audio | R | **Met** | GUS §36–37; D114 (originals kept); D144 (on the Android tablet at FPU, iPhone photos imported by hand). Planned S3 |
| Import existing mixed collections of text and photographs | R | **New** | Only Mep backups are importable (D117). A collection exported from another notes app needs a general importer: files and folders of text and images, with provenance. Amendment A-11 |
| One source may hold several recipes, assembly specifications, practices, observations | R | **New** | Captures are one record each (D111). Nothing lets one source yield several interpreted items that each point back to the same original. Amendment A-11 |
| Preserve originals and provenance | R | **Met** | D114, D111 (evidential anchoring), GUS §35 |
| Unprocessed captures stay searchable and usable | R | **Extends** | GUS §38 (they may stay unorganised indefinitely). *Searchable* is met for typed text and dictation. For **photographs** it needs on-device text recognition: **Clarify** (decision 5) |
| Suggested extraction, classification and association need review | R | **Met** | GUS §41 (original, interpretation, review, adoption); D107 |
| Never silently merge repeated descriptions | R | **Extends** | GUS §43 (no silent reconciliation). New: detecting *probable repeats* must only suggest; both are kept |
| Document order doesn't establish authority | R | **Extends** | GUS §43 ("newer isn't necessarily more authoritative"). New: the same applies to position within one source |
| Quick capture at work, considered organisation on the desktop | R | **Extends** | B-6; D116 (continuity) makes this seamless. Without continuity at FPU it needs another route: decision 2 |
| AI reduces clerical work without replacing intellectual engagement | R | **Met** (as a principle) | D107; GUS §67–69. **Providers remain deferred** (GUS_ROADMAP §2). Deterministic readers already do clerical work (D132) |

### 3.4 Professional enquiry

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Professional enquiry is a core capability | R | **Met** | B-16, D106; S5 planned |
| Distinguish **clarifying an instruction** from **investigating alternatives** | R | **New** | D106 has observation, hypothesis, finding, lesson and investigations. A clarification is a smaller thing: a question to ask somebody, with an answer and its source. Amendment A-6 |
| Link questions, observations, hypotheses, sources, experiments, conclusions | R | **Extends** | D106, D111. "Experiments" aren't records yet: Mep's *attempts* are their nearest relative (O-10, S5). Amendment A-6 |
| Keep using the house formulation while investigating | R | **Met, built** | D100, D122: an experimental formulation is never in force unless deliberately chosen |
| Preserve formulation history and the reasons for changes | R | **Met, built** | D101, D128 (correction or revision). *Reasons*: an optional note on adoption is **New** (small). Amendment A-6 |
| Connect literature to practical knowledge | R | **Extends** | D115. At FPU this can be source references and locators (S4) without imported documents: decision 4 |
| No compulsory research workflows or automatic proficiency claims | R | **Met** | GUS §11, §47–48 |

### 3.5 Section readiness

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Reusable section requirements derived from the menu and other responsibilities | R | **Extends** | ST-R1, SC-P1; D140. Derivation from menu dish lines exists in Mep (`menuComponentsForSection`) |
| Dish-based and location-based views of the same records | R | **New** | ST-R6 separates location from readiness; nothing requires two views of one record set |
| Exact, estimated and qualitative stock observations | R | **Met** | ST-R2, ST-R3 |
| Section, chilled backup, frozen backup, defrosting, production potential | R | **Extends** | ST-P1 *proposed* these states; the brief makes them **required**. Amendment A-4 |
| Check ingredients conditionally, when more production may be needed | R | **New** | Not covered. A check list that grows only when a preparation is short |
| Quantity, date and condition combined, without inferring safety | R | **Extends** | PR-R4, CL-R2, ST-R4. New: condition (for example "needs using today") as its own observation |
| User-confirmed replenishment rules, no mandatory targets | R | **Extends** | D140 (pars optional). New: *rules* ("keep about two tubs back"), confirmed by the chef, rather than only numbers |
| Consolidated location-based check and collection lists | R | **New** | ST-R1 has templates by location; a **collection list** (what to fetch from where, in walking order) is new |
| No authoritative continuous inventory | R | **Met** | ST-R5; §13 boundaries |

### 3.6 Production and planning

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Recurring, stock-driven, event-specific and ad hoc preparation | R | **Extends** | GUS §53 (linked and standalone tasks); Mep's par top-up. *Event-specific* (a function on Thursday) is **New** |
| Intentional production spanning several days | R | **New** | GUS §59 (carry-forward) treats leftovers, not planned multi-day work such as a three-day cure. Amendment A-5 |
| Milestones, deadlines and dependencies, not rigid schedules | R | **Extends** | D105 (advisory); GUS §56. Mep's scheduler works from service times. New: explicit milestones and dependencies, set by the chef |
| Active work, passive processes, interruptions, elapsed time | R | **Extends** | Mep's step reader separates active steps from holds; Mep's prep mode records part runs. *Interruptions* are **New** |
| Concurrent stopwatches, countdowns, process reminders | R | **Met** | D105; GUS §57. Background alerts on native platforms: to verify (V-3's native equivalent) |
| Actual timings kept, whatever the timer display | R | **New** (small) | Mep learns times from part runs; the separation from display preference isn't stated |
| Interruptible at task and stage level where useful | R | **New** | Amendment A-5 |
| Advisory sequencing; professional judgement prevails | R | **Met** | D105; PR-R3 |
| Non-recipe tasks without administration systems | R | **Met** | GUS §53 |

### 3.7 Preparation and service together

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Lunch orders arrive over hours while preparation continues | R | **Met** (as evidence) | EV-E1, EV-E4 |
| Starter orders take precedence over preparation | R | **New** (as a rule for Gus) | CP-R2 covers tickets against efficiency, not tickets against preparation |
| One tap into service, rapid entry, then physical work | R | **Extends** | SV-R1, SV-R9. *One tap from preparation* is **New**. GUS §52 says "no separate **mandatory** modes": service is optional, so there's no conflict |
| Entering service pauses active preparation timing, not physical countdowns | R | **New** | D105 treats timers alike. Two kinds are needed: *the chef's time on a task* (pauses) and *a process's time* (doesn't). Amendment A-5 |
| Preparation context kept: recipe position, scaled quantities, progress | R | **Extends** | GUS §54, §76; S6 acceptance ("reliable restoration of the working recipe") |
| Rapid successive orders, then back to preparation | R | **Extends** | SV-R3, SV-R11 |
| Keep the existing service requirements | R | **Met** | SV-R1 to R13; AL-R1 to R6; CP-R1 to R4; TI-1 |
| Section-specific contributions as well as complete dishes | R | **New** | Service so far assumes whole dishes. A larder chef may make only the cold element of a dish another section finishes |
| No compulsory table numbers or analytics interaction | R | **Met** | SV-R2, PR-R5 |

D139 makes the service workspace a *permission only*. The brief makes it part of FPU: Amendment A-3.

### 3.8 Assembly assistance

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Sequential assembly instructions, optional pictures | R | **Met** | SB-R1 |
| Stage photographs as well as finished photographs | R | **Extends** | SB-R1 (plating photographs); stages are **New** |
| Guidance diminishes with proficiency | R | **New** | Amendment A-10 |
| Guided, concise-reminder and independent modes | **P** | **New** | Marked by the brief as not final |
| Checklist optional; never needed to record a plate done | R | **New** | Consistent with PR-R5 |
| Guidance reachable when needed | R | **Extends** | SB-R3 |
| Reduced guidance never hides safety-critical instructions | R | **New** | Must include allergen boundaries (AL-R1) |
| A changed specification isn't hidden by earlier familiarity | R | **New** | Related to SB-Q1 (which specification an active ticket shows) |

### 3.9 Closing and handover

| Brief | Origin | Status | Against |
| --- | --- | --- | --- |
| Continuity, not cleaning or wrapping procedures | R | **Extends** | CL-P1; GUS §59 |
| Advance processes first: defrosting, next shift's needs | R | **Extends** | EV-E11, CL-R1 |
| Reassess material changes after service, not a full recount | R | **New** | ST-R4 keeps history; a *delta* check (only what service changed) is new |
| Editable handover drafts from existing records | R | **New** | Mep had share text for sheets; Gus has no handover |
| Recipients needn't use Gus | R | **Conflict** (to clarify) | A handover leaves the device. D112 treats any exit as a disclosure checked per purpose, and "sharing with a person" is its own permission (D97). Decision 6 |
| Completed, outstanding and deliberately deferred kept distinct | R | **Extends** | GUS §59 (deliberate carry-forward). *Deferred* as a state is **New** |

### 3.10 Scope discipline

| Brief | Status | Note |
| --- | --- | --- |
| Defer sophisticated AI | **Met** | Already after the initial release (GUS_ROADMAP §2; D107) |
| Defer direct Apple Notes integration | **New** (as a deferral) | Not previously planned. Importing exported notes (A-11) covers the need without integration |
| Defer automatic demand forecasting | **Met** | DM-R4 already forbids unvalidated forecasting |
| Defer advanced scheduling | **Met** | D105, CP-R4 |
| Defer complex stock allocation | **Met** | ST-R5 |
| Defer detailed analytics | **Met** | SH-R5, SH-R6, PR-R5 |
| Defer automated research | **Met** | D107 |
| Keep durability, recovery, privacy, provenance, disclosure, accessibility, culinary integrity | **Met** | All existing decisions stand. A deferral never supersedes a decision without an amendment |

### 3.11 Count

| Status | About |
| --- | --- |
| Met, or met and built (including six of the seven deferrals) | 29 |
| Extends | 22 |
| New | 21 |
| Conflict | 3 in these tables; six in all (§4) |

## 4. Conflicts with existing decisions

| # | Conflict | Decisions | Resolution proposed |
| --- | --- | --- | --- |
| K-1 | **FPU is earlier than "the complete agreed scope"** | D108; GUS_ROADMAP §1, §2, §5 ordering "not for early professional adoption"; D115, D116 (literature and continuity "in the initial release") | A-2: define FPU as the first *permanent* release, its scope in §6; the complete scope becomes the target of later releases. **No requirement is dropped**: each is given a release |
| K-2 | **Continuity at FPU** | D116 requires seamless continuity in the initial release; the brief wants capture at work and organisation at the desk | Decision 2. A-8 drafts both answers |
| K-3 | **The service workspace becomes required** | D139 ("permission only, scope not settled") | A-3 |
| K-4 | **The trial notebook is described in web terms** | D120 (production origin, `gus` database), D109 | A-9: restate for an installed application, without weakening any safeguard. D137 already says the web terms govern only until selection |
| K-5 | **Handover leaves the device** | D112, D97; Mep DECISION 63 | Decision 6 |
| K-6 | **Product purposes** | B-2 | A-1 (wording) |

**Not conflicts**, though they may look like them:
- *SV-R1 "no voice recognition"* is about entering orders during service. Dictation in the brief is for capture.
- *GUS §52 "no separate mandatory modes"*: service is optional, entered by one tap, never required.
- *SH-Q1 (elapsed times as performance data)* and *keeping actual timings*: they are the chef's own records and never about others (SH-R6). Whether to keep service elapsed times stays SH-Q1.

## 5. Draft amendments (not applied)

Each needs Louis's approval. Wording is a draft.

**A-1. Purposes (amends B-2, GUS §2).** Gus serves three connected purposes: *Perform* (effective professional work through reliable knowledge, preparation, stock awareness and service), *Understand* (developing culinary knowledge through literature, observation, enquiry and reflection) and *Develop* (applying understanding through experiment, recipe development and better working practice). *Reflect* continues within Understand. The more Gus is used, the less the chef should need to consult it.

**A-2. First Professional Use (amends D108, GUS_ROADMAP §1–2; follows D143).** FPU is the first *permanent* release, suitable to become the chef's primary professional notebook. It is built on the permanent foundation, with every durability, recovery, privacy, provenance, disclosure, accessibility and culinary-integrity requirement in force. Its scope is §6 of this document. **The complete agreed scope remains required**, delivered in later releases; a capability outside FPU is *scheduled*, never dropped, and D115 and D116 keep their content. The professional trial (D120) and its approvals apply to FPU.

**A-3. Service in FPU (amends D139).** The personal service workspace is part of FPU. It is entered from preparation by one action, never compulsory, and holds called orders and section contributions with every SV, AL and CP requirement. Entering it suspends the chef's active-task timing without stopping process timers, and returning restores the preparation's context. Still excluded: EPOS, kitchen displays, surveillance and business intelligence.

**A-4. Readiness and replenishment (amends D140; promotes ST-P1).** Stock observations record location and readiness separately: in the section, chilled backup, frozen backup, defrosting, could be produced, unknown. Replenishment may follow rules the chef confirms; no target is required. Checks and collection lists can be organised by location or by dish over the same records. Ingredient checks may be conditional on a preparation being short. Nothing infers safety, thawing or availability from time.

**A-5. Production over time (amends D105).** Preparation may be recurring, stock-driven, event-specific or ad hoc, and may deliberately span several working days in stages. Planning uses milestones, deadlines and dependencies the chef sets, and stays advisory. Two kinds of time are kept apart: *the chef's time on a task* (which pauses for interruptions and service) and *a process's time* (curing, chilling, proving, which doesn't). Actual timings are recorded whatever the display shows. Tasks and stages may be marked interruptible.

**A-6. Clarifications, experiments and reasons (amends D106; settles part of O-10).** The Journal gains two record kinds: a **clarification** (a question about an existing instruction, with who answered, when, and the answer) and an **experiment** (an attempt with its formulation, what was varied and the outcome, linked to an investigation if there is one). Adopting a revision may carry an optional *reason*. None of these changes a workplace formulation, and none is compulsory.

**A-7. Literature at FPU (amends D115's timing only; decision 4).** At FPU: bibliographic sources, references with locators, and their links to knowledge. Imported documents, extraction and passages follow in a later release, with every D115 capability kept.

**A-8. Continuity at FPU (amends D116's timing only; decision 2).** Either (a) continuity is in FPU, as D116 specifies; or (b) FPU has one authoritative notebook on the tablet, and the Windows application opens the *same* notebook only by a deliberate, checked transfer until continuity follows. (b) keeps D116's content and never offers routine manual transfer as the permanent design.

**A-9. The authoritative notebook on installed applications (amends D120, D109 after selection).** The trial notebook is created from the verified final Mep backup in the installed application that will be promoted, so promotion keeps the same installation and notebook. Experimental builds and destructive tests use separately identified installations and storage that can never open the authoritative notebook. Application rollback, data recovery and product rollback to Mep stay distinct.

**A-10. Assembly guidance (new).** Assembly specifications are ordered stages with optional stage and finished photographs. Guidance can be reduced as the chef becomes proficient, by the chef's choice, per dish. Reduced guidance never hides safety-critical content: allergy boundaries on the serving, and anything the specification marks as critical. **A specification that changes since the chef reduced its guidance is shown in full, with the change marked**, until the chef reduces it again. Ticking stages is optional and never needed to record a plate done.

**A-11. Sources holding many things, and imported collections (new; extends D111, D114, D117).** One original (a photograph of a notebook page, an imported note, a document) may give rise to several interpreted items: formulations, assembly specifications, practices, observations. Each points back to the same original and to the part it came from. Probable repeats are suggested, never merged. Neither later date nor position in a source establishes authority. Collections exported from other applications as text and images can be imported, keeping originals, dates and provenance, and the imported material stays usable before it is interpreted. No direct integration with another application is built.

**A-12. Handover (new; decision 6).** A handover is an editable draft built from completed, outstanding and deliberately deferred work. Sending or printing it is a disclosure: it passes the actual-payload check (D112) for its purpose, and its workplace material is shown before it leaves.

**Consequent edits**, once approved: `PROFESSIONAL_REQUIREMENTS.md` (promote ST-P1; add the new rows from §3 as R); `GUS_ROADMAP.md` §1, §2, §5, §8, §11; `GUS.md` §2 note; the register's §5 (new open questions from §10).

## 6. Proposed FPU scope

FPU is the smallest *permanent* release that lets Gus become Louis's primary professional notebook. It runs on **Windows and the Android tablet** (D144).

| Area | In FPU | After FPU |
| --- | --- | --- |
| Foundation | Native foundation for both platforms; storage, integrity, backup format v1, recovery, restriction, change metadata (D121) | iOS and iPadOS (D144, D145) |
| Library | Everything accepted in S1 to S2.1; search; menus with dish lines; ingredients and products; techniques and reference notes as *records* | Concepts, subjects and collections beyond what search needs |
| Capture | Text, photo, dictation, audio on the tablet; original evidence; Inbox; association; interpretation into drafts; sources holding many items; collection import (A-11) | iPhone capture (D144); handwriting recognition; AI interpretation |
| Enquiry | Journal kinds, clarifications, experiments, investigations, reasons for revisions (A-6); source references | Imported literature documents (decision 4) |
| Readiness | Locations, readiness states, observations, checks and collection lists, conditional checks, confirmed rules (A-4) | Orders to suppliers |
| Production | Sheet, quick add, working recipe, advisory Plan, two kinds of timer, multi-day and staged production, interruptions (A-5) | Advanced scheduling |
| Service | Service workspace with prep integration (A-3); section contributions; allergy boundaries | Weekly summaries (SH-R1, optional) |
| Assembly | Stages, photographs, diminishing guidance (A-10) | |
| Closing | Delta reassessment, advance processes, handover (A-12), carry-forward with deferred work | |
| Food safety | Allergens, batches, labels against recorded rules only | |
| Migration | Mep import of everything FPU uses; legacy area for the rest | Remaining Mep tables before the complete release |
| Continuity | Decision 2 | Complete continuity (D116) |

**Deliberately after FPU** (no decision superseded):
- costing and GP, orders, suppliers' prices, waste;
- literature documents and extraction;
- AI providers;
- Apple Notes integration;
- forecasting;
- detailed analytics.

**A judgement for Louis inside decision 3**: whether costing, orders and waste can wait. Mep has them, so their absence is a regression for anyone using them. The brief doesn't mention them.

## 7. Dependency-ordered roadmap

This replaces the order of S3 to S9 for the route to FPU. **S0 to S2.1 stay accepted**: their semantics (quantities, formulations, revisions, adoption, restriction, backup, import) are kept in every case. How much of their *code* is kept depends on the candidate: see §8.

| Step | Content | Depends on | Ends with |
| --- | --- | --- | --- |
| F0 | **Selection and authorisation** (separate process): desktop session, physical tablet, provisional choice | | Explicit authorisation |
| F1 | **Native foundation**: application shell on both platforms; storage and lifecycle; backup and recovery; restriction; device identity; build provenance (D146) | F0 | Accepted S0–S2 tests pass on the new foundation |
| F2 | **Library on the foundation**: S1 and S2.1 behaviour; Mep import; menus and dish lines; search (from S4) | F1 | Library journeys on both platforms; real-backup rehearsal |
| F3 | **Capture and evidence** (S3 with A-11): media, dictation and audio, Inbox, association, interpretation, sources holding many things, collection import | F2 | Capture to draft to adoption |
| F4 | **Today and production** (S6 with A-5): sheet, working recipe, timers, Plan, multi-day and staged production, interruptions, labels and batches | F2; minimal kitchen and food-safety pieces | Preparation journeys on the tablet |
| F5 | **Section readiness** (part of S7 with A-4): locations, states, observations, checks, collection lists, rules | F4 | Readiness journeys |
| F6 | **Service and assembly** (A-3, A-10): orders, servings, allergy boundaries, contributions, prep integration, assembly guidance | F4 (timers, prep context); F2 (menus) | Service journeys, including interruption and restart |
| F7 | **Closing and handover** (A-12) | F5, F6 | Closing journeys |
| F8 | **Enquiry** (S5 with A-6): journal kinds, clarifications, experiments, investigations, source references | F3 | Enquiry journeys |
| F9 | **Continuity or transfer** (decision 2) | F2 onwards | Tablet and desk journeys |
| F10 | **FPU verification and trial** (S10 for FPU): integrated scenarios (§9), devices, recovery drills, controlled trial | All | Explicit approval to adopt |

F3 and F4 can run in parallel after F2. F8 can move earlier or later without blocking the operational path.

**Checkpoints**: after F2 (foundation and Library), after F6 (operational core) and at F10. The existing rules apply: mandatory stop after each step, the standard report, and escalation for material changes (D119).

## 8. Cost, critical path, risks, ways to shorten the route

### Cost

GUS_ROADMAP §10 forbade total estimates until S0 had established the main constraints. S0 and C2.1 have, so a **range** is given here. It is in *slice units*: one unit is about the work of S2 and S2.1 together, which took about four days of elapsed time including Louis's reviews. **These are planning ranges, not commitments.**

| Step | Units if the accepted code is largely kept | Units if the domain is re-implemented |
| --- | --- | --- |
| F1 Foundation | 1–2 | 2–3 |
| F2 Library | 0.5–1 | 2–3 |
| F3 Capture | 1.5–2.5 | 1.5–2.5 |
| F4 Today and production | 2–3 | 2–3 |
| F5 Readiness | 1–1.5 | 1–1.5 |
| F6 Service and assembly | 2–3 | 2–3 |
| F7 Closing | 0.5–1 | 0.5–1 |
| F8 Enquiry | 1–1.5 | 1–1.5 |
| F9 Continuity | 3–5, or 0.5 for the transfer of A-8 (b) | same |
| F10 Verification and trial | 1.5–2, plus the trial itself | same |
| **Total** | **about 11–17 units** with transfer; 14–22 with continuity | **about 14–21** with transfer; 17–26 with continuity |

The left column fits a candidate that keeps TypeScript. That isn't a recommendation: selection stays separate.

**Louis's time** is spent mostly at checkpoints and on devices: about an hour or two per step, more for F6 and F10, which need real kitchen use.

### Critical path

F0 → F1 → F2 → F4 → F6 → F7 → F10. F9 joins it if continuity is in FPU, and is then the longest single item.

### Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Selection takes longer than expected | Everything waits | The desktop session and tablet permission are the only open inputs |
| Continuity in FPU | Longest and least certain item; needs an external service approved | Decision 2 |
| Service and preparation integration is new design | Interaction errors at the worst moment | Design and test F6 with synthetic service journeys before kitchen use (§9, S-4 and S-5) |
| Background timers and alerts on Android | A process reminder missed while in service | Keep the app in front during service; verify on the physical tablet; never promise alerts not shown |
| Collection import meets odd formats | Stalls F3 | Plain text and common images first; the rest kept as unread originals |
| Scope grows during the design of new areas | Delay | Each new area starts from its amendment only; D119 escalation |
| The tablet in the kitchen (EV-Q1) | FPU's operational half unusable | Ask permission early; phone fallback isn't in FPU (iOS follows) |

### Ways to shorten the route

1. **Keep the accepted domain code**, if the chosen candidate allows it. This is the biggest single saving (about 3 units).
2. **Transfer instead of continuity at FPU** (decision 2, option b): saves about 3–4 units, at a cost in convenience.
3. **Defer costing, orders and waste** (decision 3): saves about 1–2 units.
4. **Port Mep's working logic** rather than redesign it: the scheduler, prep progress, learned timings, par top-up, checklists and labels already have tests.
5. **Text-only search of captures at FPU** (decision 5): saves on-device recognition work.
6. **Extend the Mep importer** accepted in S1 (culinary records) to the other tables FPU uses, rather than writing a new one.

## 9. Integrated acceptance scenarios

Synthetic: an invented brasserie, *The Lantern*, with a larder section. Each scenario runs automated **and** on the devices, and is repeated after a forced restart at the marked point (†).

**S-1. Capture at work, organised at the desk.** At 10:05 Louis photographs a notebook page holding two recipes and a plating note, and dictates "pickled shallots: chef says 24 h minimum". On Windows that evening, the page yields three items: a formulation draft for *pickled shallots*, one for *herb oil*, and an assembly note for *smoked mackerel starter*. Each points to its part of the photograph. A second photograph of the same recipe is suggested as a probable repeat; both are kept. Nothing is adopted until Louis adopts it. (†) after the photograph, and mid-interpretation.

**S-2. A morning check.** Opening the readiness check, walking order is: section fridge, walk-in, freezer. *Herb oil*: about a third of a tub (estimated), "use today". *Pickled shallots*: none in the section, two tubs chilled. *Mackerel pâté*: one portion short of the confirmed rule, so the check asks about its ingredients. The collection list says "walk-in: two tubs of shallots". Nothing is shown as safe, available or a balance. (†) mid-check.

**S-3. A three-day cure.** On Monday, Louis starts a cure due for Thursday's function. Stage 1 is done on Monday, a process timer runs for 48 h, and Wednesday's sheet shows stage 2 with its deadline. On Wednesday the timer has expired and draws attention, but nothing says it's ready. (†) across days, and after the tablet restarts.

**S-4. Service interrupts preparation.** At 12:10 Louis is at step 4 of *herb oil*, scaled ×2, with a 6-minute infusion running. Three starters are called. One tap enters service. His task time pauses; the infusion keeps counting. He enters the order: one serving "no dairy". The serving carries its allergy boundary through preparation. Two more orders arrive while he plates. He returns: step 4, ×2, the infusion showing 1 minute left. (†) between orders, and with a part-entered order.

**S-5. Assembly guidance.** Louis has reduced guidance for *smoked mackerel starter* to reminders. The house changes the garnish. The next time he opens it, the full specification shows with the change marked. A "no dairy" serving shows its boundary even in reminder mode. Recording the plate as done needs no ticks.

**S-6. A clarification and an experiment.** Louis records a clarification: "Shallots: 24 h minimum? Asked sous chef, Tues: 'at least 24 h, 48 is better'." Separately, he starts an experiment with a lower-sugar pickle as a personal formulation, linked to an investigation. Service still uses the house formulation throughout. When he later adopts a revision of his own formulation, he writes a reason.

**S-7. Closing and handover.** After service, Louis reassesses only what changed: herb oil used, shallots moved to the section. He marks one item deliberately deferred and moves two packs to defrost, with no time set as "ready". Gus drafts a handover: done, outstanding, deferred, defrosting. He edits it and shares it as text, seeing what workplace material it contains before it leaves.

**S-8. Recovery.** The tablet loses power mid-service. On restart: tickets, servings, allergy boundaries, part-entered order, prep context and timers are exactly as they were, with elapsed times correct. A backup restored on Windows gives the same notebook. (Plus the existing journey 9 of GUS_ROADMAP §8.)

**S-9. Importing a collection.** A folder of 300 notes and 120 photographs exported from another notes app is imported. Each keeps its original and its date. All typed text is searchable at once; nothing is interpreted automatically; workplace restriction is *unknown* until Louis says otherwise.

**Existing journeys stand**: GUS_ROADMAP §8, 1 to 6 and 9, at FPU; 7 and 8 when literature and continuity arrive.

## 10. Decisions needed from Louis

Seven, in order of their effect on the roadmap. Each has a recommendation.

| # | Decision | Options | Recommendation |
| --- | --- | --- | --- |
| 1 | **Adopt FPU as the first permanent release, with the scope in §6** (A-2) | Yes; or keep the complete scope as the first release | **Yes**. It's what D143 anticipated, and no requirement is dropped |
| 2 | **Continuity at FPU** (A-8) | (a) Continuity in FPU; (b) one authoritative notebook on the tablet, with deliberate checked transfer to Windows until continuity follows | **(b)**, if desk organisation can wait for a transfer. It saves the longest item and needs no external service at FPU. *Choose (a) if working at the desk and on the tablet on the same day matters from the start* |
| 3 | **Costing, orders and waste after FPU** | After; or in FPU | **After**, unless you use them weekly now |
| 4 | **Literature at FPU**: references and locators only (A-7) | References only; or imported documents too | **References only** |
| 5 | **Searching photographed text at FPU** | Typed text and dictation only; or on-device text recognition of photographs too | **Typed and dictated only**, with recognition later. *Choose recognition if most of what you capture is photographs of writing* |
| 6 | **Handover to people outside Gus** (A-12) | Share or print after a disclosure check; or keep handover inside Gus | **Share or print after the check**. A handover to the next shift is the workplace's own material going to its own staff, but the check still shows what leaves |
| 7 | **The purposes Perform, Understand, Develop** (A-1) | Adopt; or keep Work, Understand, Reflect | **Adopt** |

**Left for slice preparation**, not for Louis now: the three assembly modes; service layout (SV-P2); readiness states' exact names; collection-list ordering; what counts as safety-critical beyond allergy boundaries (proposed in F6 preparation).

**Already open, unchanged**: SV-Q1 to Q3, SB-Q1 to Q2, AL-Q1, SH-Q1, CL-Q1, EV-Q1 (tablet permission at work).
