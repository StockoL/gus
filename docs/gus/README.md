# Gus: architecture documents

> **For the current documentation, start at [`docs/README.md`](../README.md)**, which separates current guidance from historical material. This page is the hierarchy set up at the architectural approval, kept as written apart from the Mep fixtures row below (D168).

**Status**: approved architectural direction, 1 Dec 2026, as amended by the architectural approval directive (`docs/gus/GUS_ARCHITECTURAL_APPROVAL.md`).
**Authorised now**: documentation reconciliation only. C0, S0 and any implementation, branch, commit, tag, dependency, external service or deployment each need their own explicit authorisation (directive §78).

These documents turn the product brief (`docs/GUS.md`) into an approved architecture for building Gus as a reconstruction of Mep. They were proposed on 1 Dec 2026 and then reviewed in four architectural reviews:
1. domain and knowledge;
2. technology, persistence and platform;
3. migration, integrity and compatibility;
4. roadmap and release readiness.

The directive records the outcome of those reviews. These documents have been reconciled with it.

## Documentation hierarchy (directive §75)

| Document | Responsibility | Authority |
| --- | --- | --- |
| `docs/gus/DEVELOPMENT.md` | Development instructions, authority boundaries, working practices, privacy rules | **Tracked record of how Gus is built** (C0 §3) |
| `CLAUDE.md` (per worktree, local) | Points to `DEVELOPMENT.md`; machine-local notes only | Git-ignored by convention; never the only record. `DEVELOPMENT.md` wins if they differ |
| `docs/GUS.md` | Approved product requirements and design intent | Product requirements |
| `docs/gus/GUS_ARCHITECTURAL_APPROVAL.md` | The approval directive: amendments and dispositions | Overrides the proposal wherever it amends it |
| `docs/gus/GUS_DECISIONS.md` | Architectural decisions, their status and supersession | The decision register for Gus |
| `docs/gus/GUS_ARCHITECTURE.md` | Approved technical architecture | Technical contract |
| `docs/gus/GUS_MIGRATION.md` | Migration, integrity and recovery contract | Data contract |
| `docs/gus/GUS_ROADMAP.md` | Implementation sequence, acceptance, checkpoints, governance, traceability | Delivery contract |
| `docs/gus/ARCHITECTURE_BASELINE.md` | Historical assessment of Mep at `03ff6a5` | Historical record; not changed to match the target |
| `docs/gus/RECONCILIATION_MAP.md` | Amendments needed in `GUS.md`, `CLAUDE.md` and Mep's canonical docs | Applied at C0 (main and `gus`); kept as the record |
| `docs/gus/HOSTING_OPTIONS.md` | Hosting comparison and recommendation (C0 step 8) | Cloudflare Pages approved for testing (O-13); production open (O-1) |
| `docs/gus/GUS_BACKUP_FORMAT.md` | The backup format, version 1 (D118) | Format contract; the code follows it |
| `docs/gus/PROFESSIONAL_REQUIREMENTS.md` | Professional section and service requirements (C2.1) | Canonical requirements; accepted as a basis for design (D139, D140), not approved to build |
| `docs/gus/FPU_RECONCILIATION.md` | First Professional Use: reconciliation, draft amendments, scope and route, revision 3, final (10 Dec 2026) | **Closed.** Decisions approved (D148–D156); amendments accepted in principle (O-14) |
| `docs/gus/c2.1/` | Technology reassessment: plan, progress, evidence | **Closed, 11 Dec 2026: Tauri selected** (D157–D159; `c2.1/SELECTION.md`) |
| `docs/gus/F1_PLAN.md` | F1, permanent native foundations: code kept and replaced, structure, persistence and lifecycle, acceptance, estimate, decisions | **Proposed, for review**; nothing started |
| `docs/gus/DEVICE_CHECKS.md` | Device checklist and results (GUS_ROADMAP §6) | Run at each checkpoint |
| `docs/gus/feasibility/` | S0 investigations: continuity, literature, backup streaming; desk measurements | Evidence, not decisions |
| `docs/gus/reports/` | Slice completion reports (C1 onwards) | Record of each stop |
| `docs/gus/CHANGELOG.md` | One entry per slice | History |
| ~~`src/data/mepImport/fixtures/README.md`~~ | Historical Mep backup fixtures, v1–v14. **Removed with the Mep import (D168)**; kept at the tag `gus-mep-migration-final`. The native fixtures are in `tests/fixtures/notebooks/` | Test material (synthetic) |
| `docs/gus/README.md` | Navigation, status and authority (this file) | |
| Existing Mep documentation (`docs/*.md`) | Historical reference and the behaviour Gus keeps | Mep's working rules on `main` |

**When documents conflict**: the directive amends the proposal; GUS.md states the product intent; the register records the decision. A contradiction between active Gus documents is reported and reconciled, never resolved by choosing the easier reading (directive §75).

## Reading order

1. `GUS_ARCHITECTURAL_APPROVAL.md`: what was approved and amended.
2. `GUS_DECISIONS.md`: what's settled, what's open and when.
3. `GUS_ARCHITECTURE.md`: the target.
4. `GUS_MIGRATION.md`: preserving the chef's data.
5. `GUS_ROADMAP.md`: how it's built, verified and released.
6. `ARCHITECTURE_BASELINE.md`: where Mep is today.
7. `RECONCILIATION_MAP.md`: what other documents had to change, and when.
8. `HOSTING_OPTIONS.md`: where Gus will run (for approval).

## Status labels

| Label | Meaning |
| --- | --- |
| **Approved** | Settled by the directive or an earlier approval. Change only with implementation evidence and a decision (directive §1) |
| **Approved requirement; mechanism open** | The product requirement is settled; the implementation choice is decided later, at the point named |
| **Open** | Not decided. The decision point is named in `GUS_DECISIONS.md` §5 |
| **To verify** | An assumption about browsers, devices, fonts, hosts or providers that isn't yet established fact |
| **Verified** | Checked in Mep's code or by running it (baseline only) |
| **Superseded** | Replaced by a later decision, kept for history |

## Conventions

- UK English, dated status lines, real file paths and symbols.
- Mep's words (component, variation, version) describe Mep; Gus's words (preparation, formulation, revision) describe Gus.
- Decision references: **B-n** (brief), **A-n** (approved before the directive), **P-n** (proposal, now with a disposition), **D97–D120** (decisions), **O-n** (open questions), **V-n** (to verify).

