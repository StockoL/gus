# Gus documentation

This is the landing page for Gus's documentation. **Current** documents describe Gus as it is and as it's being built; **historical** ones are kept as the record of how it got here and aren't updated to match. When two current documents disagree, the decision register wins and the disagreement is reported, not quietly resolved.

The project overview is the [README](../README.md) at the root.

## Current

### Start here

| Document | What it's for |
| --- | --- |
| [GUS.md](GUS.md) | The product brief: what Gus is for and the design intent. Its amended notes take precedence over the text they annotate |
| [gus/GUS_DECISIONS.md](gus/GUS_DECISIONS.md) | Every decision (B, A, P, D97–D168), open questions and assumptions to verify, with what each supersedes |
| [gus/GUS_ROADMAP.md](gus/GUS_ROADMAP.md) | Staged releases, slices, acceptance, device verification and governance |
| [gus/F2_PLAN.md](gus/F2_PLAN.md) | The current phase: what's done, retired and outstanding (§0, read first), criteria and estimate |

### Building Gus

| Document | What it's for |
| --- | --- |
| [gus/DEVELOPMENT.md](gus/DEVELOPMENT.md) | How Gus is built: authority boundaries, working practices, privacy rules |
| [gus/BUILDING.md](gus/BUILDING.md) | Building from a clean clone, every test, recorded packages |
| [gus/GUS_ARCHITECTURE.md](gus/GUS_ARCHITECTURE.md) | The approved technical architecture |
| [gus/GUS_ARCHITECTURAL_APPROVAL.md](gus/GUS_ARCHITECTURAL_APPROVAL.md) | The approval directive, which amends the architecture where it says so |
| [gus/GUS_BACKUP_FORMAT.md](gus/GUS_BACKUP_FORMAT.md) | The backup format, version 1 |
| [gus/GUS_DESIGN.md](gus/GUS_DESIGN.md) | Visual identity, typography, composition |
| [gus/DEVICE_CHECKS.md](gus/DEVICE_CHECKS.md) | Device and foreground checks, and their results |
| [gus/PROFESSIONAL_REQUIREMENTS.md](gus/PROFESSIONAL_REQUIREMENTS.md) | Requirements for section and service work (a basis for design, not approved to build) |
| [gus/feasibility/F9_AUTHORITY_TRANSFER.md](gus/feasibility/F9_AUTHORITY_TRANSFER.md) | Feasibility of checked transfer between devices, and the constraints it puts on current work |
| [gus/CHANGELOG.md](gus/CHANGELOG.md) | One entry per slice |
| [gus/REPOSITORY_TRANSITION.md](gus/REPOSITORY_TRANSITION.md) | The procedure for `main` becoming Gus and the rename, with the pre-publication checks and the disclosure finding that blocks it (agreed in principle; not done) |

### Direction approved, not built

These are Mep-era topic documents whose decisions Gus carries forward (`gus/GUS_DECISIONS.md` §7). Read them for intent; where they describe Mep's screens or data, Gus's own documents take precedence.

| Document | Topic |
| --- | --- |
| [LIBRARY_RETRIEVAL.md](LIBRARY_RETRIEVAL.md) | Library organisation, search, study, investigations, subjects, collections (Mep DECISIONS 86–91) |
| [LITERATURE_IMPORT.md](LITERATURE_IMPORT.md) | Importing culinary literature (92–95, carried by D115) |
| [AI_INTEGRATION.md](AI_INTEGRATION.md) | AI deferred by choice (96, carried by D107) |
| [WORKPLACE_CAPTURES.md](WORKPLACE_CAPTURES.md) | Workplace marking of captures and media (76, carried by D112) |

## Historical

Kept as written. They record what was required, decided or found at the time, including requirements that have since been retired.

### Mep, Gus's predecessor

Mep's last version is tagged `mep-final`. Gus doesn't import Mep (D168).

| Document | What it records |
| --- | --- |
| [SPEC.md](SPEC.md), [USER_STORIES.md](USER_STORIES.md), [BUILD_ORDER.md](BUILD_ORDER.md), [UX.md](UX.md), [DESIGN.md](DESIGN.md) | Mep's specification, stories, phases, interaction rules and design |
| [DECISIONS.md](DECISIONS.md) | Mep's decisions 1–96; Gus's reconciliation is in `gus/GUS_DECISIONS.md` §7 |
| [CHANGELOG.md](CHANGELOG.md) | Mep's history |
| [EXPORT_FORMAT.md](EXPORT_FORMAT.md), [FEEL_PASS.md](FEEL_PASS.md), [PHASE13_DIRECT_INGREDIENTS.md](PHASE13_DIRECT_INGREDIENTS.md), [PRODUCT_DIRECTION.md](PRODUCT_DIRECTION.md) | Mep's export format, feel pass, dish lines, and a product discussion |
| [UI_AUDIT.md](UI_AUDIT.md), [ui-audit/](ui-audit/), [wireframes/](wireframes/) | The audit of Mep's interface that led to Gus, and early wireframes (synthetic data) |
| [gus/ARCHITECTURE_BASELINE.md](gus/ARCHITECTURE_BASELINE.md) | Mep as it stood when the reconstruction was approved |

### The Mep migration (retired by D168)

| Document | What it records |
| --- | --- |
| [gus/GUS_MIGRATION.md](gus/GUS_MIGRATION.md) | The migration, integrity and recovery contract. Its general parts live on in the backup format and architecture |
| [gus/reports/F2-CHECKPOINT-W4.md](gus/reports/F2-CHECKPOINT-W4.md) and its supplements, [gus/reports/F2-W4-CLOSURE.md](gus/reports/F2-W4-CLOSURE.md) | The migration checkpoint, its results and closure. The final implementation is tagged `gus-mep-migration-final` |

### How Gus was decided and built

| Document | What it records |
| --- | --- |
| [gus/README.md](gus/README.md) | The architecture documents' hierarchy, as set up at the approval |
| [gus/RECONCILIATION_MAP.md](gus/RECONCILIATION_MAP.md) | The amendments applied to Mep's documents at C0 |
| [gus/HOSTING_OPTIONS.md](gus/HOSTING_OPTIONS.md) | The web hosting comparison (the web implementation is kept at `gus-web-final`) |
| [gus/FPU_RECONCILIATION.md](gus/FPU_RECONCILIATION.md) | First Professional Use: scope and route (closed; decisions D148–D156) |
| [gus/c2.1/](gus/c2.1/) | The technology reassessment that selected Tauri (D157) |
| [gus/F1_PLAN.md](gus/F1_PLAN.md) | F1, the native foundations (accepted, D165) |
| [gus/feasibility/](gus/feasibility/) | S0 investigations: continuity, literature, backup streaming |
| [gus/reports/](gus/reports/) | Completion reports for each slice and checkpoint. The latest: [H-CONSOLIDATION.md](gus/reports/H-CONSOLIDATION.md) and [H-DISPOSITION.md](gus/reports/H-DISPOSITION.md) (schema v7, unfinished imports, notebook size) and [H-CLOSURE.md](gus/reports/H-CLOSURE.md) (the v7 exceptions, bounded backup, recovery copies, Cloudflare, the transition) |
| [gus/s1-final/](gus/s1-final/), [gus/s1.1-review/](gus/s1.1-review/), [gus/s2.1-review/](gus/s2.1-review/), [gus/w7a-review/](gus/w7a-review/), [gus/w7a-corrections-review/](gus/w7a-corrections-review/) | Review screenshots and evidence (synthetic) |
