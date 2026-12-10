# Gus: professional section and service requirements

**Status**: requirements consolidated 7 Dec 2026 from Louis's C2.1 supplementary brief. **Canonical** for section management and live service. Nothing here is designed, scheduled or authorised to build.
**Accepted 7 Dec 2026 as the basis for future design** (D139, D140): requirements, evidence, proposals and questions stay distinct.

**First Professional Use (D149, 10 Dec 2026)**: service, readiness, production, assembly and closing are in FPU's scope. The FPU brief's further requirements, and the amendments refining this document (A-3 to A-5, A-10, A-12: for instance ST-P1's states become separate dimensions), are in `FPU_RECONCILIATION.md`: accepted in principle, with their wording settled when each step is prepared (O-14). Detailed Service Mode design isn't settled.

**Privacy**: this repository is public, so the workplace, its dishes, stock and figures are described in general terms (DEVELOPMENT.md §6).

## How to read this

| Label | Meaning |
| --- | --- |
| **E** | Evidence: what Louis directly observes at work, in one section of one kitchen. Not a general rule |
| **R** | Requirement: stated explicitly by Louis. Binding on any later design |
| **P** | Proposed behaviour, to investigate. Not approved |
| **Q** | Unresolved question |
| **A** | Technical assumption needing verification |
| **F** | Future possibility, outside current scope |

References look like SV-R3: group, label, number.

## 1. Evidence

| Id | Observation |
| --- | --- |
| EV-E1 | Orders are called verbally by the chef or the pass. A complete call is almost always a complete ticket, to prepare at once |
| EV-E2 | Table numbers are rarely or never called |
| EV-E3 | A table's starters normally go together, within about five minutes |
| EV-E4 | Usually one to four tickets at once, occasionally more |
| EV-E5 | Orders are occasionally amended. Advance orders occur, mostly for larger booked tables |
| EV-E6 | Identical dishes can be made together if imminent tickets don't suffer. The pass decides priorities and sending |
| EV-E7 | Allergy instructions usually concern one serving. The adaptation may be an established variation, a chef's instruction or culinary judgement |
| EV-E8 | A tablet can physically stand above the workstation |
| EV-E9 | Stock checks are a count plus a written list of shortages. There are no fixed targets |
| EV-E10 | The aim is a sufficiently stocked section fridge, reasonable chilled backup, and reserves or production potential for later days |
| EV-E11 | Several kinds of item are kept frozen. Closing includes choosing what to move for defrosting |
| EV-E12 | Expected covers are on a whiteboard and change through the day. Bookings can greatly understate demand: once, by more than half |
| EV-E13 | Louis works on the larder section and expects to keep it for some time |

**Not known**:
- **EV-Q1**: permission for a tablet; its size, viewing distance and cleaning; whether it's usable during service.
- **EV-Q2**: whether the whiteboard's number in EV-E12 counts bookings or covers. **No forecasting coefficient may be drawn from it.**

## 2. Principles for everything below

| Id | Principle |
| --- | --- |
| PR-R1 | Gus stays useful when the chef's attention is scarce |
| PR-R2 | Gus never takes focus or control unexpectedly once the chef has begun interacting (`reports/06A-evidence.md`). Controls never move under the hand |
| PR-R3 | The pass, the kitchen's food safety and allergen procedures, product instructions and professional judgement have authority over Gus |
| PR-R4 | Absence of information is never evidence of safety, sufficiency or readiness |
| PR-R5 | Reporting is a by-product of useful work, never a reason for extra interaction during service |
| PR-R6 | Personal knowledge stays distinct from workplace context. Changing section or workplace never duplicates the Library |
| PR-R7 | Workplace restrictions, data ownership and disclosure control (D112) apply to all records below |

## 3. Service Mode

A personal, touch-first workspace for verbally called orders.

**Required (R)**

| Id | Requirement |
| --- | --- |
| SV-R1 | Routine entry is rapid and by touch alone, from the current menu. **No voice recognition** |
| SV-R2 | No mandatory table number. Tickets get a personal identifier automatically |
| SV-R3 | Several active tickets at once; a layout suited to one to four, with graceful overflow |
| SV-R4 | Configurable timing targets. Elapsed time comes from durable timestamps |
| SV-R5 | Progress per serving and per ticket. "Plates ready" is distinct from "ticket sent" |
| SV-R6 | Amending a ticket never loses existing progress |
| SV-R7 | Advance orders and preparation instructions are explicit |
| SV-R8 | Modifications and reported allergies belong to individual servings (§5) |
| SV-R9 | Service builds open at once, without losing tickets or a part-entered order (§4) |
| SV-R10 | Outstanding quantities per dish are totalled across tickets (§6) |
| SV-R11 | A new order arriving preserves work in hand, including a part-entered order |
| SV-R12 | Everything recovers after interruption or restart: tickets, progress, modifications, part-entry, elapsed time |
| SV-R13 | Uncertain or incomplete calls can be recorded as such |

**To investigate (P)**
- **SV-P1**: always-visible menu, stable control positions, large targets, quantities and times readable at a glance, screen kept awake.
- **SV-P2**: a two-by-two layout, oldest-ticket-first allocation and modal presentation have been *suggested*. None is decided.

**Questions (Q)**
- **SV-Q1**: what one accidental tap costs, and how it's undone, with wet or gloved hands.
- **SV-Q2**: what "recently sent" keeps visible, and for how long.
- **SV-Q3**: where the five-minute target starts: first tap, or completed call?

## 4. Service builds

Explicit assembly specifications, linked to culinary records.

- **SB-R1**: ordered assembly; plate or vessel; portions; authorised plating photographs; house presentation and quality standards; optional personal reminders.
- **SB-R2**: house specifications stay distinct from personal reminders and observations. Reminders seen in practice concern consistent piece size, consistent portions and neat finishing.
- **SB-R3**: reachable at once from an active ticket (SV-R9).
- **SB-Q1**: which specification an *active* ticket shows when the underlying record changes mid-service, and which one history keeps. *Related*: evidential references and resolution snapshots (D111, D113) already fix history to exact revisions, but dishes have no revisions today.
- **SB-Q2**: what makes a photograph "authorised".

## 5. Allergies and modifications

**These are safety boundaries. Every design must keep them.**

| Id | Requirement |
| --- | --- |
| AL-R1 | Held per serving, and kept through preparation, grouping and completion |
| AL-R2 | Four kinds stay distinct: established house variation; chef-directed adaptation; unresolved instruction; possible alternative needing review |
| AL-R3 | Allergy-modified servings are never automatically combined with ordinary ones |
| AL-R4 | No recorded allergen is never proof of suitability (extends DECISIONS 52, 70) |
| AL-R5 | Neither calculation nor AI may certify a dish for an allergic guest. Alternatives need kitchen review and approval |
| AL-R6 | The kitchen's procedures are authoritative |

- **AL-P1**: investigate nested components, product specifications, formulation changes, incomplete information and cross-contact.
- **AL-P2**: alternatives informed by section stock, ingredients, preparation and knowledge, always as suggestions for review.
- **AL-Q1**: how an unresolved instruction shows on a serving so that it can't be overlooked.

## 6. Combined preparation

- **CP-R1**: every serving keeps its ticket, even when made together.
- **CP-R2**: efficiency never overrides imminent tickets or the pass.
- **CP-R3**: which plates went to which ticket is visible and correctable.
- **CP-R4**: no assumption that automated scheduling is needed at first.

## 7. Service history and reporting

- **SH-R1**: enough history for dish quantities per service and optional weekly summaries.
- **SH-R2**: called, cancelled, prepared and sent are distinct, where recorded.
- **SH-R3**: history keeps the menu and dish as they were.
- **SH-R4**: amended and incomplete records are interpreted as such.
- **SH-R5**: never presented as official sales, EPOS or complete cover data.
- **SH-R6**: no staff performance monitoring.
- **SH-Q1**: how long history is kept, and whether elapsed times are kept at all (they're close to performance data, even about oneself).

## 8. Stock observations and readiness

| Id | Requirement |
| --- | --- |
| ST-R1 | Reusable check templates organised by physical location |
| ST-R2 | Ingredients and prepared components; exact or estimated; portions, weights, volumes or containers |
| ST-R3 | "Unknown" and "not checked" are explicit, and never zero |
| ST-R4 | Timestamped, with optional notes and history |
| ST-R5 | An observation is never shown as an authoritative balance. No continuous inventory; no fixed targets |
| ST-R6 | Location is distinct from readiness. One item may be in several places |
| ST-R7 | Chilled doesn't mean ready. Frozen doesn't mean available now |

**Readiness states to investigate (ST-P1)**: to hand in the section; chilled reserve; frozen reserve; defrosting; needing more preparation; could be produced; unknown or unavailable.

## 9. Closing and operational actions

- **CL-R1**: one check may give several actions for one item: replenish; move frozen stock to defrost; prepare more; report a possible order; investigate.
- **CL-R2**: never infer that thawing is complete or safe from elapsed time. No universal defrosting or storage durations.
- **CL-P1**: an end-of-service closing workspace preparing for the next day, with transfer quantities, locations, times, intended use and house procedures.
- **CL-Q1**: how it relates to tomorrow's sheet, carry-forward (GUS §59) and checklists, which already cover part of closing.

## 10. Demand and resilience

The aim is a resilient section under uncertain demand, with professional judgement intact.

- **DM-R1**: expected covers are provisional, timestamped observations. Revisions keep the earlier ones.
- **DM-R2**: ready now, ready for next service and ready for later days are distinct.
- **DM-R3**: starters recorded are never taken as restaurant covers.
- **DM-R4**: no arbitrary contingency, mandatory targets or unvalidated forecasting.
- **DM-P1**: investigate optional actual covers, advance orders, dish history, advisory scenarios, production capacity from components, limiting and shared components, lead times, usable life and waste.

## 11. Section as a context

- **SC-P1**: should the active section become a first-class context joining menu, builds, preparation, stock, locations, service, closing, experience and house practices? A design investigation only: it approves no navigation or data model.

## 12. Technical implications

Any architecture should be assessed on these. **All are A until tested.**

| Id | Implication |
| --- | --- |
| TI-1 | **Two classes of durability.** An operational tap (call, ready, send, amend, allergy) is durable *before* the interface shows it as done. Draft typing may wait briefly (0.4 s today) |
| TI-2 | Immediate, interruption-safe touch, with no lost or duplicated taps |
| TI-3 | Several live workspaces, with part-entry held as durable state |
| TI-4 | Timers derived from timestamps, correct after suspension, restart and clock change |
| TI-5 | A stable tablet layout for hours, awake, on modest hardware |
| TI-6 | Local photographs and records at once, offline |
| TI-7 | Operational events keep history: amend and cancel add, never overwrite |
| TI-8 | Servings, observations and transfers each need identity |
| TI-9 | Reports, capacity and demand are derived, never the only copy |
| TI-10 | Operational records travel in backups, and count as workplace material unless decided otherwise |

## 13. Boundaries

Gus remains a personal culinary knowledge and workflow environment. **Out of committed scope**: restaurant-wide EPOS or kitchen displays; supplier procurement; authoritative inventory; reservations; staff surveillance; autonomous food safety or allergy decisions.
