# First Professional Use: reconciliation and proposed roadmap

**Status**: revision 3, final, 10 Dec 2026. **The reconciliation is closed.** The nine product decisions in §10 are approved by Louis and recorded as D148–D156. The thirteen amendments in §5 are **accepted in principle**; revisions 2 and 3 make the reviews' corrections. Their canonical wording is settled when the step that needs each is prepared (O-14). No technology is selected; nothing is authorised to build.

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
8. Cost, critical path, risks
9. Integrated acceptance scenarios
10. Decisions
11. A staged permanent release
12. Answers to the reviews

---

## 1. Summary

**Most of the brief is already required.** Of 75 requirements, 29 are already decided or required, often in more detail, and 22 extend existing requirements. 21 are genuinely new. The new ones are almost all about **how the work joins up across a shift**: preparation interrupted by service, production spanning days, assembly guidance that diminishes, handover to people who don't use Gus.

**There was one structural conflict.** The roadmap made the first release the *complete* agreed scope, including literature documents, encrypted continuity and full kitchen administration (D108). The brief asked for permanent professional use **earlier**, as D143 had anticipated. It is resolved by three terms (D149, D150): the **Notebook release** (first permanent adoption), **FPU** (first complete professional working environment) and the **complete agreed scope** (the rest, later).

**The route** (§7–8): after selection, about 17–26 units of agent work and 3 to 5 months elapsed to FPU, depending mostly on the candidate and on whether continuity is in FPU. A **checked transfer of editing authority** (§5.1) can give dependable working between the tablet and Windows without continuity at FPU.

**Approved** (§10): F8 as the first permanent update (D156); FPU as the first complete professional working environment; a **Notebook release** first, as permanent adoption (§11); a checked transfer of editing authority instead of continuity at FPU, *provided it proves dependable* (§5.1); and five scope decisions. Recorded as D148–D156. **The reconciliation is closed.**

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
| Non-destructive scaling using supported relationships | R | **Corrected (15 Dec 2026): recorded as met while only a fixed multiplier was reachable.** Ordinary scaling built in F2-S; prep-sheet and production scaling F4 | D102, D113, D174; the calculation since S1; the user workflow (multiplier, yield, from what I have, portions) in F2-S |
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
| Connect literature to practical knowledge | R | **Extends** | D115. At FPU, a limited local capability (A-7): decision 4 |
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
| K-1 | **FPU is earlier than "the complete agreed scope"** | D108; GUS_ROADMAP §1, §2, §5 ordering "not for early professional adoption"; D115, D116 (literature and continuity "in the initial release") | A-2, D149, D150: the Notebook release is the first permanent adoption; FPU the first complete professional working environment (§6); the complete agreed scope follows. **No requirement is dropped**: each is given a release |
| K-2 | **Continuity at FPU** | D116 requires seamless continuity in the initial release; the brief wants capture at work and organisation at the desk | Decision 2; A-8 and §5.1 |
| K-3 | **The service workspace becomes required** | D139 ("permission only, scope not settled") | A-3 |
| K-4 | **The trial notebook is described in web terms** | D120 (production origin, `gus` database), D109 | A-9: restate for an installed application, without weakening any safeguard. D137 already says the web terms govern only until selection |
| K-5 | **Handover leaves the device** | D112, D97; Mep DECISION 63 | Decision 6 |
| K-6 | **Product purposes** | B-2 | A-1 (wording) |

**Not conflicts**, though they may look like them:
- *SV-R1 "no voice recognition"* is about entering orders during service. Dictation in the brief is for capture.
- *GUS §52 "no separate mandatory modes"*: service is optional, entered by one tap, never required.
- *SH-Q1 (elapsed times as performance data)* and *keeping actual timings*: they are the chef's own records and never about others (SH-R6). Whether to keep service elapsed times stays SH-Q1.

## 5. Draft amendments (not applied)

**All thirteen are accepted in principle** (10 Dec 2026). Those recorded as decisions are A-1 (D148), A-2 (D149, D150), A-7 (D153), A-8 (D151), A-12 (D155) and A-13 (D152). The canonical wording of the rest is settled when the step that needs each is prepared (O-14). Revision 1 refined A-3, A-4, A-5, A-7, A-8, A-9 and A-10 and added A-13; revisions 2 and 3 corrected A-2, A-5, A-8 and A-10.

**A-1. Purposes (amends B-2, GUS §2).** Gus serves three connected purposes: *Perform* (effective professional work through reliable knowledge, preparation, stock awareness and service), *Understand* (developing culinary knowledge through literature, observation, enquiry and reflection) and *Develop* (applying understanding through experiment, recipe development and better working practice). Reflection is kept, within Understand and Develop. The more Gus is used, the less the chef should need to consult it.

**A-2. Releases (amends D108, GUS_ROADMAP §1–2; follows D143). Recorded as D149, D150.** Three terms. The **Notebook release** is the first permanent professional adoption (§11). **FPU** is the first *complete* professional working environment, suitable to be the chef's primary professional notebook; its scope is §6. The **complete agreed scope** is the remaining previously agreed capabilities, in later releases: a capability outside FPU is *scheduled*, never dropped, and D115 and D116 keep their content. Every release is built on the permanent foundation, with every durability, recovery, privacy, provenance, disclosure, accessibility and culinary-integrity requirement in force. Deferring a capability never defers preserving data (A-13).

**A-3. Service in FPU (amends D139).** The personal service workspace is part of FPU. It is entered from preparation by one action, never compulsory, and holds called orders and section contributions with every SV, AL and CP requirement. **Entering service ends the current interval of active preparation time and records an interruption. Process timers continue.** Returning to the preparation *screen* restores its context (position, scaled quantities, progress) but **doesn't by itself resume active time**, because looking isn't working (A-5). No extra interaction is required during service. Still excluded: EPOS, kitchen displays, surveillance and business intelligence.

**A-4. Readiness and replenishment (amends D140; promotes and replaces ST-P1).** What Gus records about an item is kept in separate dimensions, which may coexist and are never collapsed into one state:

| Dimension | Example | Kind |
| --- | --- | --- |
| Location | Section fridge; walk-in; freezer | Observed |
| Physical condition | Frozen; defrosting; chilled | Observed |
| Quantity | Two tubs; about a third; unknown | Observed: exact, estimated or qualitative |
| Dates | Made Monday; use by Thursday (from a label) | Observed or recorded |
| Quality | "Thickening, needs using today" | Observed |
| Allocation | Kept for Thursday's function | Chef's decision |
| Readiness | Ready for service; needs finishing; not yet usable | **The chef's assessment** |
| Required action | Defrost two packs; make more; ask for an order | **The chef's decision**, or a suggestion awaiting it |

**Production potential is not a stock state.** It is an *inference* from ingredient observations and a formulation's yield, shown as an inference with its basis, and never as stock. Observations and inferences stay distinguishable everywhere. Replenishment may follow rules the chef confirms; no target is required. Checks and collection lists can be organised by location or by dish over the same records. Ingredient checks may be conditional on a preparation being short. Nothing infers safety, thawing, quality or availability from elapsed time.

**A-5. Production over time (amends D105).** Preparation may be recurring, stock-driven, event-specific or ad hoc, and may deliberately span several working days in stages. Planning uses milestones, deadlines and dependencies the chef sets, and stays advisory; when a requirement changes (a function moves, the covers change), the affected stages are shown for the chef to revise, never rescheduled silently. **Three things are kept apart:**
- **Navigation**: which screen is open. It never counts as work.
- **The chef's active time on a task**: intervals, each **begun and ended by something the chef explicitly does**. Entering service or another task ends an interval. An interval begins when the chef starts or says "carrying on". **Completing a step establishes only that the work was done by then**, not when it resumed; completing the final step ends the task and begins nothing. Each timing is labelled **measured** (both ends recorded), **inferred** (one end bounded by an event such as a step completion) or **unknown**, and is never guessed.
- **A process's time** (curing, chilling, infusing), from durable timestamps, which never pauses for the chef.

Interruptions are kept as history. Actual timings are recorded whatever the display shows. Where elapsed time can't be established, after a reboot or a clock change, it is shown as **uncertain**, never silently wrong (W7.2). Tasks and stages may be marked interruptible.

**A-6. Clarifications, experiments and reasons (amends D106; settles part of O-10).** The Journal gains two record kinds: a **clarification** (a question about an existing instruction, with who answered, when, and the answer) and an **experiment** (an attempt with its formulation, what was varied and the outcome, linked to an investigation if there is one). Adopting a revision may carry an optional *reason*. None of these changes a workplace formulation, and none is compulsory.

**A-7. Literature at FPU (amends D115's timing only).** At FPU, a **limited local capability**:
- bibliographic sources and locators;
- importing a reference document (PDF or EPUB, DRM-free, permitted) into local storage, keeping the original and its provenance;
- opening it, at a locator where there is one, from an enquiry or knowledge record it is associated with;
- documents in backups (complete kind) and restriction like any other record.

Extraction, full-text indexing, passages, advanced annotation and assisted research follow in later releases, with every D115 capability kept. The limited capability is designed so that the later system **adds to it** rather than replacing it: the same source, document and locator records.

**A-8. Cross-device working at FPU (amends D116's timing only).** Seamless continuity (D116) may follow FPU **only if** FPU has dependable, bidirectional working between the tablet and Windows: a **checked transfer of editing authority** over the one notebook (§5.1). Otherwise continuity is in FPU. Either way, D116's content and the continuity architecture (D121's change metadata) are unchanged, and nothing built for transfer is thrown away when continuity arrives.

**A-9. The authoritative notebook on installed applications (amends D120, D109 after selection).** The trial notebook is created from the verified final Mep backup, in the installed application that will be promoted, so later releases keep the same installation and notebook. **Updates never replace the notebook**: each new version upgrades it in place, after a rehearsal on a copy, with an automatic pre-upgrade backup and the refusal of newer notebooks by older builds (D136). Experimental builds and destructive tests use separately identified installations and storage that can never open the authoritative notebook. Application rollback, data recovery and product rollback to Mep stay distinct.

**A-10. Assembly guidance (new).** Assembly specifications are ordered stages with optional stage and finished photographs. Guidance can be reduced as the chef becomes proficient, by the chef's choice, **for one assembly specification in its professional context** (this dish as served here), never across different interpretations of a dish: an allergy adaptation, a function version or another kitchen's specification starts with full guidance. Reduced guidance never hides safety-critical content: allergy boundaries on the serving, and anything the specification marks as critical, shown **independently of any preference**. Whether a change cancels a reduced-guidance preference follows D128's existing choice at adoption:
- a **revision** (the specification changed) shows it in full, with the change marked, until the chef reduces it again;
- a **correction** (it was recorded wrongly, such as a spelling) doesn't, **unless** it touches safety-critical content, which is always shown.

Ticking stages is optional and never needed to record a plate done.

**A-11. Sources holding many things, and imported collections (new; extends D111, D114, D117).** One original (a photograph of a notebook page, an imported note, a document) may give rise to several interpreted items: formulations, assembly specifications, practices, observations. Each points back to the same original and to the part it came from. Probable repeats are suggested, never merged. Neither later date nor position in a source establishes authority. Collections exported from other applications as text and images can be imported, keeping originals and provenance. **An unknown date is recorded as unknown**, never replaced by the import date. The import is resumable: an interruption leaves what was imported complete and identified, and nothing half-written. Imported material stays usable before it is interpreted, and is searchable by its text, title and description. No direct integration with another application is built.

**A-12. Handover (new).** A handover is an editable draft built from completed, outstanding and deliberately deferred work, including **ingredient requests**. Sending or printing it is an external disclosure under the existing purpose-specific safeguards (D97, D112): the actual payload is checked for that purpose, workplace material is shown before it leaves, and what may not leave isn't sent.

**A-13. Preserving data whose features are deferred (new; extends D117).** Every Mep record is accounted for at import, whether or not Gus has its feature at FPU: *mapped*, *mapped with uncertainty*, *legacy*, *intentionally omitted* (with the reason), or *blocking*. **Legacy** records (for example costing, supplier prices, waste, order history, checklist runs) keep their content, provenance, original ids and relationships, are readable in a *From Mep* area, travel in every complete backup, and are mapped into their Gus feature later **from the preserved legacy record**, never by re-importing Mep. The import report lists everything unsupported or uncertain. Nothing is omitted silently, and no history is invented.

### 5.1 Cross-device working without continuity (A-8)

*Revision 2.* Revision 1 claimed that taking authority back made a delayed package harmless. **That was wrong**: a device that is offline can't know that the other has taken authority back, so it may accept the earlier package and edit. A transfer number advanced on one device invalidates nothing on another. The design below therefore **aims** at one writer, **detects** when there have been two, and **preserves both branches** with a route to recover each one's legitimate changes. The detailed protocol is settled and tested in F9's preparation. Its feasibility is investigated early (§7), which **reduces the risk** of it delaying the Notebook release but doesn't rule it out.

**Terms**
- **Editing authority**: the right to change the notebook. Normally exactly one device holds it.
- **Branch**: a line of changes made under one holding of authority. Normally there is one.
- **Read-only copy**: the notebook on a device without authority, marked with the state it reflects. Useful for reading, searching and consultation.
- **Capture store**: new captures made on a device without authority, kept separately from its read-only copy (below).

#### a. Ordinary checked transfer

| Step | What happens |
| --- | --- |
| **Hand over** | On the device with authority, Louis chooses *Hand over to the desk* (or *to the tablet*). Gus writes a package: the changes since the last transfer, the notebook's identity, the branch, the version vector (D121) and a manifest with hashes (D118). The device becomes **read-only, awaiting confirmation**. Nothing is deleted |
| **Carry** | By a local route that needs no external service, such as a USB cable or a folder both devices reach. A cloud folder would be an external service needing its own approval (D97) |
| **Receive** | The other device checks the identity, the hashes, schema compatibility, and that its own state is an ancestor of the package. Only then does it apply the changes, in one transaction, and take authority. Restriction is carried, never loosened (D112) |
| **Confirm** | The receiving device confirms, by a short code entered on the sender or by the next package the sender receives. Only then does the sender regard the transfer as complete |

#### b. Interrupted or unconfirmed transfer

| Case | Behaviour |
| --- | --- |
| The package is incomplete or damaged | Refused on receipt; nothing applied. The sender stays read-only: **once it has handed over, it holds no authority**, even if the package never arrives. Authority is *in transit* until a receiver applies the package. The sender can resend the same package, which is safe to receive twice, or use exceptional recovery (§c) |
| Receipt is interrupted part-way | Nothing applies until every hash checks; the receiver applies in one transaction or not at all. The receiver has no authority until it has applied |
| Applied, but the confirmation hasn't come back | The receiver holds authority. The sender stays read-only and says it awaits confirmation. It never resumes editing by itself |
| A package based on an older state arrives | Refused, with an explanation; nothing overwritten |
| The same package arrives twice | The second is recognised and ignored |

#### c. Exceptional authority recovery

Used when the other device is lost or broken, or out of reach when authority is genuinely needed. Louis chooses *Take editing authority here*, and Gus says plainly:

> The desk may still have, or receive, the authority you handed over. If it does and is edited, there will be two versions of your notebook. Neither will be lost, and you'll be able to bring the changes together.

The device then **starts a new branch** and edits. **It can't stop the other device from editing**: that is what §d is for. A device that is lost and never returns leaves only the work since its last confirmed transfer at risk; Gus shows when that was, and the backups are the recovery path.

#### d. Divergent branches and reconciliation

When packages from two branches meet (at the next transfer, or when a lost device returns), the version vectors show the divergence. Then:
1. **Nothing is overwritten and nothing is combined automatically.** Both branches are kept in full, durably, and in backups.
2. Gus lists, record by record, what changed on each branch since they parted.
3. A record changed on **only one** branch can be brought across **individually** and deliberately.
4. A record changed on **both** is kept in both versions. Louis chooses one, or keeps both where the domain allows (two formulations; draft alternatives as in D133).
5. Captures, journal entries and other purely additive records are new records on either branch; they can be brought across together.
6. Until every difference is settled, the notebook says that a reconciliation is outstanding.

No branch has to be discarded to keep the other's work. This is a **review of differences, not synchronisation**: nothing happens without Louis.

#### e. Arriving at work without authority

The case Louis named: authority was handed to the desk in the evening, and not handed back.

- The tablet's **read-only copy** is fully usable for reading, search, scaling and consultation, as of the last transfer.
- **Capture still works.** New captures go to the tablet's **capture store**: complete, durable records with their own identities, originals and change metadata, independent of the read-only copy and its authority. They can be associated with records in the copy. **A capture is preserved even if a record it's associated with has since been changed, archived or deleted on the device with authority**: on incorporation, navigational associations follow the current record, evidential ones keep the revision they named (D111), and an association whose record no longer exists or is archived is kept and listed for review, never dropped.
- When authority returns, the capture store's records are **incorporated** into the notebook as new captures. Being purely additive, they need no reconciliation. A *capture-only package* can also take them to the desk at any time, without any transfer of authority.
- If Louis needs more than capture that day, he can use exceptional recovery (§c), knowingly creating a branch that he reconciles later (§d).

Whether a device without editing authority may record more than captures, so that a forgotten transfer disturbs work as little as reasonably possible, is **O-15**. Three kinds of change are distinguished: **editing established knowledge and configuration** (formulations, menus, rules), which needs authority; **recording new observations and historical events** (stock observations, preparation timings), which may suit independent recording; and **operational sessions with their own lifecycle** (service tickets), which need more care because of their amendments, lifecycle and safety-critical relationships. **No operational record is assumed to be purely additive.** O-15 is investigated in F9's preparation and revisited in F4 to F6. The Notebook release isn't expanded to include deferred operational features or full synchronisation.

**Daily practicality.** About two transfers a day. **"Under a minute" is an unverified usability target**, to be measured with a realistically sized library (the 06B fixtures' large synthetic library at least) in F9.

**Why not backup and restore**: restore replaces a notebook and could overwrite work. Transfer applies changes only onto a known ancestor and refuses anything stale.

**Continuity later** replaces the carry step and the single-writer aim with D116's mechanism. The packages, version vectors and the reconciliation review are reused.

## 6. FPU scope

FPU is the first *complete* professional working environment (D149). It runs on **Windows and the Android tablet** (D144). **The Notebook release** (§11) contains the Foundation, Migration, Library, Capture and Cross-device rows below; the other rows arrive as updates.

| Area | In FPU | After FPU |
| --- | --- | --- |
| Foundation | Native foundation for both platforms; storage, integrity, backup format v1, recovery, restriction, change metadata (D121); non-destructive updates (A-9) | iOS and iPadOS (D144, D145) |
| Migration | All Mep data accounted for; legacy area (A-13) | Mapping legacy records into their features as they arrive |
| Library | Everything accepted in S1 to S2.1; search; menus with dish lines; ingredients and products; techniques and reference notes as records | Concepts, subjects and collections beyond what search needs |
| Capture | Text, photo, dictation, audio on the tablet; quick title, description and association; original evidence; Inbox; interpretation into drafts; sources holding many items; collection import (A-11) | Automatic photograph recognition; iPhone capture (D144); AI interpretation |
| Enquiry | Journal kinds, clarifications, experiments, investigations, reasons (A-6) | |
| Literature | Limited local capability (A-7) | Extraction, indexing, passages, assisted research |
| Readiness | Separate dimensions, observations, checks and collection lists, conditional checks, confirmed rules (A-4); ingredient requests | Supplier administration and orders |
| Production | Sheet, quick add, working recipe, advisory Plan, active and process time, multi-day and staged production, interruptions (A-5) | Advanced scheduling |
| Service | Service workspace with preparation integration (A-3); section contributions; allergy boundaries | Weekly summaries (SH-R1, optional) |
| Assembly | Stages, photographs, diminishing guidance (A-10) | |
| Closing | Change-only reassessment, advance processes, handover with ingredient requests (A-12), carry-forward with deferred work | |
| Food safety | Allergens, batches, labels against recorded rules only | |
| Cross-device | Checked transfer of editing authority (§5.1), unless continuity is chosen for FPU | Seamless continuity (D116) |

**Deliberately after FPU** (no decision superseded): costing and GP; supplier administration; waste analytics; literature extraction and research; AI providers; automatic photograph recognition; Apple Notes integration; forecasting; detailed analytics.

## 7. Dependency-ordered roadmap

This replaces the order of S3 to S9 for the route to FPU. **S0 to S2.1 stay accepted**: their semantics (quantities, formulations, revisions, adoption, restriction, backup, import) are kept whatever the candidate. How much of their *code* is kept depends on the candidate (§8).

| Step | Content | Depends on |
| --- | --- | --- |
| F0 | **Selection and authorisation** (separate): desktop session, physical tablet, provisional choice | |
| F1 | **Native foundation**: shell on both platforms; storage and lifecycle; backup and recovery; restriction; device identity; non-destructive update path; build provenance (D146) | F0 |
| F2 | **Library and migration**: S1 and S2.1 behaviour; Mep import with the legacy area (A-13); menus and dish lines; search | F1 |
| F3 | **Capture and evidence** (S3 with A-11) | F2 |
| F4 | **Today and production** (S6 with A-5) | F2; minimal kitchen and food-safety pieces |
| F5 | **Section readiness** (A-4) | F4 |
| F6 | **Service and assembly** (A-3, A-10) | F4; F2 (menus) |
| F7 | **Closing and handover** (A-12) | F5, F6 |
| F8 | **Enquiry and limited literature** (S5 with A-6, A-7) | F3 |
| F9 | **Checked transfer** (§5.1), or continuity | F2 onwards |
| F10 | **FPU verification and trial**: scenarios (§9), devices, recovery drills, controlled trial | All |

F3 and F4 can run in parallel after F2. **F7 needs both F5 and F6**: F5 is its prerequisite as well as F6, so with one agent working in sequence the operational path is F4 → F5 → F6 → F7. F9's feasibility (§5.1) is investigated early, during F1 and F2, to **reduce the risk** that it delays the Notebook release.

**Release order** (D150, D156): the Notebook release after F1, F2, F3 and F9; then **F8 as the first permanent update**; then F4 to F7; FPU when all are accepted. F8 never delays the Notebook release.

Checkpoints at each release and after F6, with the existing stop, report and escalation rules (D119).

## 8. Cost, critical path, risks

### 8.1 The unit, and its uncertainty

One **unit** is the implementation work of S2 and S2.1 together. Its elapsed time was about four days, *including* Louis's reviews and physical checks, so it isn't pure implementation.

**Why it's uncertain**: S2 was domain logic and editing on a familiar web stack, built on S1. Later steps differ in kind:
- native platform work (F1, F9) has more unknowns than S2;
- service, readiness and assembly (F5, F6) are new design, whose interaction will need iteration after real use;
- F2 and part of F4 port existing, tested logic, and are more predictable.

**Treat every figure as ±50 %.** They are for comparing options, not for promising dates.

### 8.2 Estimates by step

Implementation in units; *verification* is automated and device testing by the agent; *Louis* is his review and device time. Two columns for implementation: candidate keeps TypeScript (**keep**), or domain re-implemented (**redo**).

| Step | Implementation, keep | Implementation, redo | Verification | Louis | External dependency |
| --- | --- | --- | --- | --- | --- |
| F1 Foundation | 1–2 | 2–3 | 0.5 | 2–3 h | Selection (F0) |
| F2 Library and migration | 1–1.5 | 2.5–3.5 | 0.5 | 2 h | A verified final Mep backup for the rehearsal |
| F3 Capture | 1.5–2 | 1.5–2 | 0.5 | 2 h | The tablet (camera, microphone) |
| F4 Today and production | 2–2.5 | 2–2.5 | 0.5 | 3 h | The tablet |
| F5 Readiness | 1–1.5 | 1–1.5 | 0.25 | 2 h | |
| F6 Service and assembly | 2–2.5 | 2–2.5 | 0.5 | 4–6 h, some in the kitchen | Permission to use the tablet at work (EV-Q1) |
| F7 Closing and handover | 0.5–1 | 0.5–1 | 0.25 | 1 h | |
| F8 Enquiry and limited literature | 1.5–2 | 1.5–2 | 0.25 | 2 h | |
| F9 Checked transfer | 1.5–2 | 1.5–2 | 0.5 | 2 h | |
| F9 *instead*: continuity | *3–5* | *3–5* | *1* | *3 h* | *An external service, approved (D97)* |
| F10 Verification and trial | — | — | 1.5–2 | 6–10 h, then the trial | Explicit approval |

**Totals** (steps added; ranges added end to end):

| | Keep | Redo |
| --- | --- | --- |
| Implementation, with checked transfer | 12–17 | 14.5–20 |
| Verification | 5.25–5.75 | same |
| **Agent work, with transfer** | **about 17–23** | **about 20–26** |
| With continuity instead of transfer | add about 2–3.5 | same |
| Louis | about 26–33 hours, plus the trial | same |

### 8.3 Elapsed time

Elapsed time is longer than work, for three reasons. Every step stops for Louis's review (D119). Some steps wait for something outside the work. And two steps can overlap only after F2. With one agent working in sessions, and reviews taking a few days each:

| Stage | Elapsed, roughly |
| --- | --- |
| Selection (F0) | Waits for the desktop session and the tablet owner |
| F1 to F2 | 3–5 weeks |
| F3 to F7 | 6–10 weeks, with F3 alongside F4 |
| F8, F9 | 2–4 weeks, partly alongside |
| F10 before the trial | 1–2 weeks |
| **Total, after selection** | **about 3 to 5 months**, then the trial |

**Critical path to FPU**, one agent in sequence: F0 → F1 → F2 → F4 → F5 → F6 → F7 → F10. With work in parallel, F5 and F6 overlap after F4 and both must finish before F7. **To the Notebook release**: F0 → F1 → F2 → F3 and F9 → release verification.

### 8.4 Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Selection takes longer | Everything waits | The desktop session and tablet permission are the only open inputs |
| Checked transfer proves awkward daily | Desk organisation unused | Verify the daily cycle early in F9; continuity stays required and next |
| Service and preparation integration is new design | Errors at the worst moment | Synthetic service journeys before any kitchen use (S-4, S-5) |
| Background alerts on Android | A process reminder missed | The app stays in front in service; verified on the tablet; limits stated honestly |
| Collection import meets odd formats | Stalls F3 | Plain text and common images first; the rest kept as unread originals |
| Scope grows in new areas | Delay | Each area starts from its amendment; D119 escalation |
| Tablet not permitted at work (EV-Q1) | FPU's operational half unusable | Ask early |
| Updates on a live notebook (A-9) | Data at risk on every release | Rehearsal on a copy, pre-upgrade backup, refusal of newer notebooks (D136) |

### 8.5 Ways to shorten the route

1. **Keep the accepted domain code**, if the chosen candidate allows it: about 2.5–3 units.
2. **Checked transfer instead of continuity at FPU**: about 2–3.5 units, and no external service at FPU.
3. **Defer costing, GP, supplier administration and waste**: about 1–2 units.
4. **Port Mep's working logic**: scheduler, prep progress, learned timings, par top-up, checklists and labels already have tests.
5. **Extend the accepted Mep importer** rather than write a new one.
6. **A staged permanent release** (§11).

## 9. Integrated acceptance scenarios

Synthetic: an invented brasserie, *The Lantern*, with a larder section. Each runs automated **and** on the devices. Revision 2 adds S-12 to S-15. (†) marks a forced restart at that point, repeated as a separate run. **These supplement GUS_ROADMAP §8 and every existing acceptance requirement; none is replaced.**

**S-1. Capture at work, organised at the desk.** At 10:05 Louis photographs a notebook page holding two recipes and a plating note, titles it "page 12" and dictates "pickled shallots: chef says 24 h minimum". In the evening, after a hand-over to the desk (S-10), the page yields three items: drafts for *pickled shallots* and *herb oil*, and an assembly note for *smoked mackerel starter*, each pointing to its part of the photograph. A second photograph of the same recipe is suggested as a probable repeat; both are kept. Nothing is adopted until Louis adopts it. (†) after the photograph, and mid-interpretation.

**S-2. Observations kept apart from assessments.** In walking order (section fridge, walk-in, freezer), Louis records *herb oil*: about a third of a tub, estimated, quality "use today". *Pickled shallots*: none in the section; two tubs chilled in the walk-in, made Monday. Two packs of *mackerel* frozen, one allocated to Thursday. He assesses the herb oil as *ready for service*; Gus shows that as his assessment, separately from the observations. *Mackerel pâté* is below his confirmed rule, so Gus asks about its ingredients, and shows "could make about 12 portions" **as an inference** from them, never as stock. The collection list says "walk-in: two tubs of shallots". Nothing is shown as safe or as a balance. (†) mid-check.

**S-3. A three-day cure, and a change.** On Monday, Louis starts a cure for Thursday's function. Stage 1 is done; a 48-hour process timer runs. On Tuesday the function moves to Friday and its covers rise. Gus shows the affected stages and the larger quantity **for Louis to revise**, and changes nothing by itself. Wednesday's sheet shows stage 2 with its revised deadline. When the timer expires it draws attention, but says nothing about readiness. (†) across days, and after the tablet restarts.

**S-4. Service interrupts preparation.** At 12:08 Louis starts a 20-minute infusion for *herb oil*, scaled ×2, at step 4. At 12:10 three starters are called. One tap enters service. His active interval on the herb oil ends (measured) and an interruption is recorded; the infusion keeps counting. He enters the order, one serving "no dairy", whose boundary stays with that serving throughout. Two more orders arrive while he plates; the last plate goes at 12:20.
- **Returning before the process ends**: at 12:22 he opens the herb oil screen: step 4, ×2, infusion with 6 minutes left. **Opening it doesn't resume his active time.** He ticks step 5 at 12:31: Gus records that step 5 was done *by* 12:31, and his time on it between 12:20 and 12:31 as **inferred**, not measured. Ticking the last step at 12:40 ends the task and starts nothing.
- **Returning after it ends** (a separate run): he opens the screen at 12:35. The infusion shows *finished at 12:28, 7 minutes ago*, and draws attention; it says nothing about readiness. If he taps *carrying on* at 12:36, his next interval is measured from then.
(†) between orders, with a part-entered order, and while the infusion is running.

**S-5. Assembly: correction versus revision.** Louis has reduced guidance for *smoked mackerel starter* to reminders. Someone corrects a misspelt garnish and adopts it as a *correction*: his reminders stay. Then the house changes the garnish, adopted as a *revision*: the next time he opens it, the full specification shows with the change marked. A "no dairy" serving shows its boundary in every mode. He then serves the *function version* of the same dish: it shows full guidance, because his reduced guidance belongs to the everyday specification only. Recording the plate done needs no ticks.

**S-6. Enquiry with literature.** Louis records a clarification: "Shallots: 24 h minimum? Asked sous chef, Tues: 'at least 24 h, 48 is better'." He starts an investigation into pickling time, links a reference book he has imported as a PDF, and opens it at page 112 from the investigation. Separately, an experiment with a lower-sugar pickle runs as a personal formulation. Service uses the house formulation throughout. When he adopts a revision of his own formulation, he writes a reason. The PDF is in the next complete backup.

**S-7. Handover: permitted and restricted.** After service, Louis reassesses only what changed, marks one item deliberately deferred, adds two ingredient requests, and moves two packs to defrost with no time set as "ready". Gus drafts a handover. He adds a line copied from a *personal* formulation note. On *Share*, Gus shows the workplace material the handover contains, and identifies the personal note as personal material in an external disclosure; Louis removes it, and the handover leaves as text. A second handover containing only operational records leaves after the ordinary check.

**S-8. Recovery, with honest uncertainty.** The tablet loses power mid-service. On restart: tickets, servings, allergy boundaries, part-entered order, preparation context and process timers are exactly as they were. Elapsed times are right within the accepted tolerance (W7.1). Then the clock is changed while the tablet is off: on restart, the affected timers say **uncertain**, never a wrong or negative time (W7.2). A backup restored on Windows gives the same notebook, on a separate test installation.

**S-9. An interrupted collection import.** A folder of 300 notes and 120 photographs exported from another app is imported. Half-way, the app is closed. On reopening, the 150 already imported are complete and identified; the import resumes without duplicates. Notes with no date say **date unknown**. All typed text is searchable; nothing is interpreted automatically; restriction is *unknown* until Louis says otherwise.

**S-10. A complete day of transfer.** The tablet holds authority. At 22:00 Louis hands over to the desk by USB; the tablet becomes read-only and still shows recipes. On the desk he interprets S-1's page and adopts two drafts. At 08:00 he hands back; the tablet shows the adopted formulations, and the desk becomes read-only. Then, separately: a package interrupted half-way is refused, the sender stays read-only with authority in transit, and resending the same package completes the transfer; a package applied twice is recognised and ignored; a stale package arriving at a device **that already holds later changes** is refused with an explanation. *A late package after exceptional recovery is S-13*: the device receiving it may be unable to tell, so it may accept it, and the divergence is detected and both branches kept at the next contact. Restriction on every record is unchanged.

**S-11. An update that keeps the notebook.** With the trial notebook in use, a new version is installed. Gus rehearses the upgrade on a copy, makes a backup, upgrades in place, and opens the same notebook with every record, draft, timer and legacy record intact. An older build then refuses the upgraded notebook with an understandable message (D136).

**S-12. A forgotten morning transfer.** Louis handed authority to the desk at 22:00 and forgot to hand it back. At work the tablet says it's read-only as of 22:00 and still opens, scales and searches every recipe. He photographs a new plating and dictates a note: both are kept in the capture store, durably, and survive a restart (†). That evening he takes authority back on the desk's next package; the two captures join the notebook as new captures, with their original times, and nothing else changes. Separately: he sends them to the desk by a capture-only package, without moving authority.

**S-13. A delayed package after exceptional recovery.** Louis hands authority to the desk, but the package is left on a memory stick. Next morning on the tablet he takes authority here (§5.1 c), reads the warning, and adopts a revision of *herb oil*. Days later the old package is applied on the desk, which accepts it (it can't know) and edits *pickled shallots* and the same *herb oil*. At the next transfer Gus detects two branches. Both are kept in full. The shallots change, made on one branch only, is brought across on its own. The two herb oil revisions are both shown; Louis chooses one, and the other stays in history. No branch is discarded; restriction is unchanged; a backup taken before reconciling restores both branches.

**S-14. An interrupted or failed migration.** (a) The first import from the verified final Mep backup is interrupted half-way (†): nothing becomes the authoritative notebook; staging is discarded or resumed; the import report accounts for every record. (b) An upgrade between permanent releases fails on a deliberately damaged record in rehearsal, on a copy: the authoritative notebook is untouched and the new version isn't adopted. (c) An upgrade is interrupted in place (†): on restart the notebook is either wholly as before or wholly upgraded, never between, and the pre-upgrade backup restores it.

**S-15. Legacy records reaching their feature.** At the Notebook release, Mep's *waste* records are legacy: readable in From Mep, with ids, provenance and relationships, and in backups. Later a release adds a feature for them. Its upgrade maps the preserved legacy records into the feature **without re-importing Mep**, keeps their provenance and links, and accounts for any it can't map. *Until a real deferred feature is built, this runs with a representative test feature and synthetic legacy records.*

## 10. Decisions

**Approved by Louis, 10 Dec 2026**, after the independent review of revision 1, and recorded in `GUS_DECISIONS.md`:

| # | Decision | Recorded as |
| --- | --- | --- |
| 1 | Adopt the FPU scope (§6) | D149 |
| 2 | Defer seamless continuity **only if** dependable bidirectional cross-device working is established (§5.1) | D151 |
| 3 | Defer costing, GP, supplier administration and waste; keep ingredient requests; preserve all existing data | D152 |
| 4 | The limited local PDF and EPUB capability at FPU | D153 |
| 5 | Defer automatic photograph recognition; keep searchable titles, descriptions, dictated notes, associations and manual interpretation | D154 |
| 6 | External handovers under the existing disclosure safeguards | D155 |
| 7 | Perform, Understand and Develop, with reflection within them | D148 |
| 8 | Staged permanent release, under the foundational and verification conditions | D150 |

**Approved afterwards**

| # | Decision | Recommendation |
| --- | --- | --- |
| 9 | Enquiry and limited literature (F8) as the first permanent update after the Notebook release (§11.1) | **Approved**, 10 Dec 2026: D156 |

**Accepted in principle, wording settled at step preparation**: A-3 to A-6 and A-9 to A-11 (O-14). **Open**: what a device without authority may record besides captures (O-15, §5.1 e).

**Left for step preparation**: the assembly modes; service layout (SV-P2); the names of readiness assessments; collection-list ordering; what counts as safety-critical beyond allergy boundaries.

**Already open, unchanged**: SV-Q1 to Q3, SB-Q1 to Q2, AL-Q1, SH-Q1, CL-Q1, EV-Q1.

## 11. A staged permanent release

*Approved by Louis (decision 8; D150), 10 Dec 2026.*

**Three terms** (D149, D150):

| Term | Means |
| --- | --- |
| **Notebook release** | The first permanent professional adoption: foundations, migration, Library, scaling, search, capture and cross-device transfer (F1, F2, F3, F9) |
| **FPU** | The first **complete** professional working environment: the Notebook release plus F4 to F8, as non-destructive updates |
| **Complete agreed scope** | Everything else already agreed (GUS_ROADMAP §2), in later releases |

One architecture and one authoritative notebook throughout. Not a transitional application, and not a Mep release.

**Estimates.** Columns as in §8.2: *keep* assumes the existing TypeScript domain code is retained; *redo* assumes it's re-implemented. **They are provisional planning ranges.** No saving here may be used to waive any technology-selection requirement.

| | Single FPU, keep | Single FPU, redo | Staged, keep | Staged, redo |
| --- | --- | --- | --- | --- |
| Agent work before first professional value | 17–23 | 20–26 | **8.5–11** | **11–14** |
| Elapsed before first value, after selection | 3–5 months | 3½–6 months | **about 6–10 weeks** | **about 9–13 weeks** |
| Total agent work to FPU | 17–23 | 20–26 | 19–25 | 22–28 |
| Louis's extra time | | | about 6–8 hours | same |

The staged figures before first value are F1, F2, F3 and F9 with their verification, plus 1.5 units of release verification. The extra 2 units to FPU are a second release verification and upgrade rehearsals.

**Migration happens once.** The authoritative notebook is created from the verified final Mep backup at the Notebook release. FPU and every later release upgrade it in place (A-9). Mep's operational records wait in the legacy area until their features arrive (A-13), and are never re-imported.

**What value comes sooner**: rapid retrieval of house formulations with correct scaling; capture at work; organisation at the desk; search across the whole library.

**What doesn't**: preparation sheets, timers, service, readiness and handover stay on paper until their updates. Mep isn't resumed (D143).

**Permanent adoption** (D150):
- From the Notebook release, **the authoritative notebook is production data**.
- Development, experimental migrations, migration rehearsals and destructive tests stay isolated from it: separate installations and storage that can never open it.
- Every later release keeps the same notebook through **verified, non-destructive upgrades** (S-11, S-14).
- **Each permanent release needs explicit acceptance before adoption.**
- No repeated Mep import, transitional application, or reduction of FPU's scope.

**Risks it adds**

| Risk | Assessment |
| --- | --- |
| Every later step updates production data | **The largest.** The same discipline FPU needs after its own release, met earlier: A-9's rehearsal, backup and refusal, with S-11 and S-14 at every release |
| Operational design must fit a notebook already in use | Small: operational records are new tables over an accepted culinary core |
| Two acceptances | Adds Louis's time, not risk |
| Pressure to stay on the Notebook release | Managed by keeping FPU's scope unchanged and scheduled |

### 11.1 Enquiry as an early update

The review asked whether F8 (enquiry and limited literature) could come as the **first update after the Notebook release**.

| | Effect |
| --- | --- |
| On the Notebook release | **None**: F8 starts after it |
| On FPU | **Revision 3 correction**: revision 2 said 2–3 weeks later. That was wrong: F8 is part of FPU anyway, so under sequential work reordering it **adds no implementation**. The genuine additions, given separately: one more release verification and acceptance (about 0.5 units of agent work and 1–2 hours of Louis's time, about a week elapsed with review); and, *only if work would otherwise run in parallel*, the lost chance to run F8 alongside F4 to F7. Under one agent in sequence, FPU is later by **about a week** |
| Gain | Professional enquiry, clarifications and reference documents arrive with the library Louis is already using, weeks or months earlier |
| Dependency | F8 needs only F3, which the Notebook release includes |

**Approved by Louis (decision 9; D156)**: F8 is the first permanent update after the Notebook release, which isn't delayed to include it. The staged total to FPU becomes **about 19.5–25.5 units (keep) or 22.5–28.5 (redo)**: the second update's verification adds about 0.5.

## 12. Answers to the reviews

| Review point | Where |
| --- | --- |
| Timing: navigation versus physical activity | A-3, A-5; S-4 |
| Readiness dimensions; production potential as inference | A-4; S-2 |
| Limited literature, estimated separately | A-7; F8 in §8.2; S-6 |
| Complete tablet-to-Windows-to-tablet workflow | §5.1; S-10 |
| Migration of data whose features are deferred | A-13; S-11 |
| Assembly corrections versus revisions | A-10 (through D128); S-5 |
| Estimates reconciled; effort types separated; the unit's uncertainty | §8.1–8.3 |
| Incremental adoption | §11 |
| Scenarios: the ten listed | S-2 to S-11 |
| **Revision 2**: single-writer claim withdrawn; four cases distinguished; branches preserved and reconciled record by record; forgotten transfer | §5.1; S-12, S-13 |
| **Revision 2**: terminology (Notebook release, FPU, complete agreed scope) | A-2, §6, §10, §11 |
| **Revision 2**: measured, inferred and unknown time; S-4 corrected; assembly context | A-5, A-10; S-4, S-5 |
| **Revision 2**: migration failure; legacy incorporation | S-14, S-15 |
| **Revision 2**: §11 labelled and compared; F5 before F7; F8 early | §11, §11.1, §7, §8.3 |
| **Revision 3**: decision 9 and its true effect; O-15's three kinds; authority in transit; S-10 reconciled with S-13; captures' associations; terminology; early F9 investigation reduces risk only | §11.1, §5.1 b and e, S-10, A-2, K-1, §5, §7 |
| Correction to revision 0 | Its first total (11–17 units) didn't match its own rows (11.5–18). §8.2 replaces all of revision 0's figures |
