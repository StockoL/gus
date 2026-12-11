# Gus — Product specification and architectural reconstruction brief

> **Status (1 Dec 2026):** approved product requirements, as amended by `docs/gus/GUS_ARCHITECTURAL_APPROVAL.md`. The approved architecture, migration contract, roadmap and decisions (D97–D120) are in `docs/gus/`. Short notes below mark where the approval amended or sharpened a requirement.

## 0. Purpose of this document

This document consolidates the outcome of an extensive collaborative product design, knowledge architecture, workflow design and interface design exercise undertaken by the product owner and ChatGPT.

The exploratory design phase is complete. We are now ready to establish the technical architecture and implementation roadmap.

Claude Code is being asked to use its direct knowledge of the existing Mep application, its source files, documentation, tests and development history to formulate a technically grounded plan for the development of Gus.

This is not a request to implement the redesign immediately.

The product decisions in this document should be treated as agreed requirements. Technical implementation details remain open to investigation and recommendation unless explicitly settled.

Where existing documentation conflicts with this direction, identify the conflict and propose a resolution. Do not silently retain obsolete requirements or discard valuable existing behaviour.

---

# Part I — Product direction

## 1. Product identity

**Product name:** Gus

**Existing technical project:** Mep — Chef Notebook

**Repositories:**

- https://github.com/StockoL/mep-chef-notebook
- https://github.com/StockoL/looseleaf-ui

Gus is named in reference to Auguste Escoffier. Its visual signature is the lowercase wordmark `gus.`

The existing repository name, deployment origin and technical identifiers need not change immediately. Consider their implications separately from the product identity.

## 2. Product definition

> *Amended (D148, 10 Dec 2026): Gus's three connected purposes are **Perform**, **Understand** and **Develop**, with reflection kept within them. The more the chef uses Gus, the more capable they should become of cooking without consulting it. The list below is kept as history.*

Gus is a personal culinary knowledge and workflow system that helps chefs perform their work effectively, understand the craft behind that work, and develop their professional judgement throughout their careers.

It brings together three mutually reinforcing activities:

- **Work:** organising and executing professional kitchen responsibilities.
- **Understand:** acquiring, consulting and developing cumulative culinary knowledge.
- **Reflect:** learning from experience, investigating questions and developing professional judgement.

The original ambition was to replace the chef's physical notebook or kitchen bible and make extensive culinary literature practically accessible.

Gus should develop this ambition into a coherent system rather than become a conventional recipe manager with unrelated productivity features attached.

## 3. Product priorities

The primary objective is to build something that genuinely helps the product owner develop as a chef.

Commercial positioning, marketability, engagement metrics and monetisation are not governing design constraints.

The application should:

- Be useful during ordinary professional kitchen work.
- Support cumulative knowledge across kitchens and throughout a career.
- Make culinary literature practically accessible.
- Encourage understanding rather than merely collecting recipes.
- Support comparison, investigation and reflection.
- Remain simple to consult despite sophisticated underlying capabilities.
- Respect the chef's judgement and autonomy.
- Work effectively on mobile and desktop.
- Preserve personal knowledge reliably over long periods.

Actual professional use should become the principal source of product feedback once implementation begins.

## 4. Product boundaries

Gus is not intended to become:

- A restaurant-wide EPOS, live ticket management or kitchen display system.
- A means of staff surveillance.
- A replacement for kitchen management or head-chef authority.
- A business intelligence platform.
- A social network or recipe marketplace.
- A gamified learning platform.
- A compulsory professional diary.
- An autonomous AI chef.
- A system requiring constant interaction during service.

An optional, personal service workspace is permitted: recording communicated orders, managing personal workload, consulting culinary references and keeping personal operational history. It must suit the chef's available attention. (Amended 7 Dec 2026, D139. The first item originally read "A restaurant EPOS or live ticket management system".)

Existing useful costing, allergen, ordering, stock, labelling and section administration capabilities remain relevant.

The chef should remain responsible for culinary decisions, food safety, professional judgement and the interpretation of workplace instructions.

---

# Part II — Development strategy

## 5. Architectural reconstruction

The product owner has explicitly selected architectural reconstruction on a dedicated development branch.

Mep should be regarded as a valuable working prototype, not an architecture that Gus must inherit unchanged.

The extensive design process has clarified the intended product sufficiently to justify substantial reconstruction.

There is no requirement to preserve:

- The existing database schema.
- Existing entity terminology.
- Existing directory structure.
- Existing component architecture.
- Existing routing.
- Existing state management.
- Existing dependencies.
- Existing deployment arrangements.

These should be retained where appropriate, not merely because they already exist.

Equally, reconstruction must not become an excuse to discard proven functionality unnecessarily.

Evaluate existing code, domain logic, tests and infrastructure on their merits.

## 6. Branching strategy

> *Approved: D108, D109. A separate origin is mandatory; the C0 sequence is in `docs/gus/GUS_ROADMAP.md` §3.*

The intended strategy is:

1. Establish and record the current Mep baseline.
2. Preserve a recoverable reference implementation.
3. Establish a dedicated Gus reconstruction branch.
4. Develop the intended architecture on that branch.
5. Selectively reuse, adapt or reconstruct existing functionality.
6. Implement complete, testable vertical slices.
7. Conduct automated, interaction and professional-use testing.
8. Establish a reliable migration and release strategy before replacing the existing application.

Recommend the precise Git branching, tagging, worktree and preview deployment arrangements.

Do not create branches, commit, push, reset or alter the existing working tree during this planning task.

Take particular care that experimental deployments cannot inadvertently modify the production application's IndexedDB data.

## 7. Architectural priorities

In descending order of importance:

1. Correct culinary domain model.
2. Coherent and maintainable architecture.
3. Data integrity and continuity.
4. Practical usability.
5. Testability.
6. Early professional use.
7. Reuse of existing implementation where beneficial.

The objective is to build Gus properly, not to minimise the number of changed files.

## 8. Architectural restraint

Although the product scope is substantial, do not introduce speculative infrastructure.

A graph database, event sourcing, microservices, agent frameworks, separate native codebases or other complex architectural patterns require a demonstrated justification.

Prefer the simplest architecture capable of satisfying the established requirements whilst providing sensible extension points.

Architectural completeness does not require implementing every future capability before the application becomes useful.

---

# Part III — Professional context and knowledge acquisition

## 9. Real kitchen conditions

The design is informed by actual professional kitchen experience.

The chef may consult a phone briefly throughout preparation, but during busy service it will ordinarily remain in a pocket.

Information is acquired through:

- Written recipes.
- Section notebooks.
- Printed and handwritten preparation sheets.
- Verbal instructions from other chefs.
- Demonstrations.
- Photographs.
- Labels.
- Personal observations.
- Published culinary literature.
- Subsequent corrections and clarifications.

Recipes and instructions are frequently incomplete.

A chef might initially receive ingredients, later receive a method, subsequently discover the correct equipment and only later establish the expected yield, sensory endpoint or storage instructions.

Gus must accommodate this progressive acquisition naturally.

## 10. Capture, organisation and consolidation

Distinguish three activities:

**Capture:** preserve information quickly with minimal interruption.

**Organisation:** associate information with relevant records when convenient.

**Consolidation:** interpret, reconcile and deliberately develop structured knowledge.

These are different activities, not mandatory stages of a workflow.

Captured information may remain unorganised indefinitely.

The chef should not be required to classify, title, attribute or resolve ownership before preserving information.

Contextual association should be offered when capture begins from an existing record, but remain removable.

Association does not establish attribution, ownership or factual authority.

## 11. Selective professional reflection

Gus should support the recording of meaningful experiences rather than attempt to document every activity.

Routine work does not need a journal entry.

Unexpected outcomes, unfamiliar techniques, useful corrections, unresolved questions and significant lessons may warrant recording.

Do not introduce compulsory reflection, end-of-shift questionnaires, streaks, engagement targets or learning-completion indicators.

---

# Part IV — Culinary domain architecture

## 12. Canonical culinary vocabulary

Use meaningful culinary terminology consistently across:

- The user interface.
- Domain types.
- Database tables.
- Application code.
- Documentation.
- Tests.

Avoid maintaining unnecessary distinctions between user-facing and technical terminology.

The intended principal vocabulary includes:

| Domain entity | Candidate table name |
| ------------- | -------------------- |
| Dish          | dishes               |
| Preparation   | preparations         |
| Formulation   | formulations         |
| Ingredient    | ingredients          |
| Technique     | techniques           |
| Concept       | concepts             |
| Source        | sources              |
| Kitchen       | kitchens             |
| Menu          | menus                |
| JournalEntry  | journalEntries       |
| Investigation | investigations       |
| Collection    | collections          |

These are established domain concepts and candidate technical names, not a complete or final database schema.

Inspect the existing implementation and propose the precise model.

## 13. Dish, preparation and formulation

A **dish** represents a culinary dish, potentially associated with menus and kitchens.

A **preparation** represents an enduring culinary entity that may be produced independently, used within dishes or incorporated into other preparations.

A **formulation** represents a particular specification of how a preparation is made.

A **recipe** is the practical presentation of a formulation. It need not become a separate database entity.

A **component** is a role within a dish or preparation rather than necessarily a distinct fundamental entity.

For example, a dish might contain:

- Romesco as a preparation.
- Pickled onions as a preparation.
- Dill as a directly associated ingredient.

The existing Component and Variation concepts should be examined and reconciled with this model.

## 14. Formulations and culinary identity

A preparation may have several formulations:

- A workplace formulation.
- A classical formulation.
- A published formulation.
- A personal formulation.
- An experimental formulation.
- A formulation derived from another formulation.

Do not assume every formulation is a variation derived from an original.

Derivation should be an explicit relationship where applicable.

Distinguish:

- Correcting a transcription.
- Revising an existing formulation.
- Developing a genuinely distinct formulation.
- Creating a related but independent preparation.

For example, béarnaise and mousseline may be related to hollandaise without being represented merely as subordinate hollandaise formulations.

Allow culinary judgement rather than impose rigid universal classification rules.

## 15. Ingredients

Ingredients should remain independent knowledge records.

They may support information concerning:

- Characteristics.
- Selection.
- Seasonality.
- Storage.
- Preparation.
- Culinary applications.
- Substitutions.
- Products and suppliers.
- Relevant allergens.
- Relevant measurements and conversions.
- Associated techniques, concepts and preparations.

Not every ingredient requires every category of information.

Preserve existing useful product, supplier, allergen, density, yield and costing behaviour where applicable.

## 16. Techniques

A technique is a reusable culinary method or practical capability.

It may contain:

- Explanation and purpose.
- Equipment.
- Method.
- Signs that it is working.
- Common difficulties.
- Relevant culinary science.
- Applications.
- Associated preparations.
- Personal experience.
- Workplace-specific practices.
- Sources.

Techniques should be navigable from recipes and other relevant knowledge.

## 17. Concepts

A concept represents explanatory culinary knowledge.

Examples include emulsification, gelatinisation, protein denaturation and the Maillard reaction.

Concepts should be first-class Library records, not merely tags or text embedded within techniques.

They may include definitions, explanations, influencing factors, practical implications, sources, related techniques, ingredients, preparations and relevant experience.

Support aliases and meaningful classification.

## 18. Sources

Sources are first-class records representing the origins of culinary knowledge.

They may include:

- Books.
- Articles.
- Websites.
- Verbal instruction.
- Demonstrations.
- Workplace documentation.
- Other identifiable origins.

Support bibliographic identity, authorship, edition and medium-appropriate locators.

A source remains useful even when the original document is unavailable.

Do not require every source to have an attached digital file.

Source identity, original material, extracted text, reference notes, structured culinary knowledge and personal interpretation are distinct responsibilities.

## 19. Reference notes and workplace practices

Support contextual reference notes associated with appropriate culinary records.

A reference note may address a particular aspect of a subject, such as ingredient selection, storage, flavour, equipment or practical application.

Workplace practices should be explicitly scoped to the relevant kitchen and, where appropriate, associated with particular preparations, techniques or categories.

Do not conflate workplace practices with universal culinary principles or existing administrative house rules.

## 20. Incomplete knowledge

Incomplete records are legitimate.

Do not require arbitrary completeness thresholds before records become useful.

A preparation may initially contain only a photograph, ingredients or partial instructions.

A concept may initially contain a short explanation.

A source may initially contain bibliographic information.

Distinguish structural validity, operational suitability and completeness of knowledge.

Missing information is not automatically an error.

---

# Part V — Quantities, formulations and culinary execution

## 21. Culinary quantity semantics

Culinary quantities must preserve meaning beyond numeric value.

Support:

- Numeric quantities.
- Fractions.
- Ranges.
- Qualitative expressions.
- Approximation.
- Uncertainty.
- Meaningful precision.
- Original written expressions.

Examples include:

- 500 g.
- ½ lemon.
- 2–3 cloves.
- Approximately 100 ml.
- To taste.
- As required.
- Enough to cover.
- Quantity not yet established.

Unknown quantity must not become zero.

Do not silently replace a meaningful culinary expression with an inferred numeric conversion.

Distinguish the original expression from its computational interpretation.

Preserve distinctions such as 500 g of peppers before roasting versus 500 g of roasted and peeled peppers.

Propose the precise quantity representation, conversion rules, rounding policies and uncertainty model.

## 22. Ingredient presentation and grouping

Present ingredients in unboxed, readable tables.

Ingredient names should align to the left, quantities and units consistently aligned, and preparation instructions visually subordinate.

Ingredient names should provide contextual access to their knowledge records.

Support local ingredient groups within formulations, such as pastry, filling and finishing.

Do not require every group to become an independent preparation.

Where an independently reusable preparation is involved, represent it through an appropriate reference.

## 23. Scaling

> *Amended: lines may depart from proportional scaling (fixed, adjust, not scalable); no classification is required (D102).*

Scaling produces temporary working quantities.

It must remain distinct from deliberately changing a formulation's specification.

Working quantities may originate from:

- A desired yield.
- A preparation sheet requirement.
- A chosen ingredient anchor.
- Exploratory comparison.

Proportional scaling is a reasonable default where appropriate.

However:

- Qualitative quantities remain meaningful.
- Equipment-related quantities may not scale proportionally.
- Cooking durations must not automatically multiply with yield.
- Temperatures remain unchanged unless explicitly specified.
- Count rounding may require deliberate judgement.
- Equipment capacity and batch size may impose constraints.
- Sensory endpoints remain relevant.
- Storage guidance must not be extrapolated automatically.

Keep calculation, display rounding and culinary interpretation separate.

## 24. Method presentation

The default recipe experience should present readable, contextually enriched instructions.

Use straightforward numbered steps.

Support relevant contextual links, sensory cues, equipment information and practical guidance.

Do not turn every method step into a card, checklist or timer.

Guided execution is an optional deliberately invoked experience, not a prerequisite for reading a recipe.

## 25. Sensory guidance

Distinguish:

- What to do.
- Signs that the process is working.
- Indicators of readiness.
- Common difficulties.
- Personal observations.
- Possible explanations or hypotheses.

Use restrained typography and meaningful labels rather than excessive colour coding.

Do not silently merge personal experience, established instruction and unconfirmed hypotheses.

## 26. Timing and readiness

Distinguish:

- Estimated duration.
- Measured duration.
- Countdown.
- Elapsed time.
- Relative timing.
- Sensory endpoint.
- Measurable endpoint.

A timer assists execution. Its expiry does not establish culinary readiness.

Support preparations that depend on time, sensory judgement, measurable conditions or combinations of these.

## 27. Formulation comparison

Support comparison of formulations using explicit normalisation.

Possible bases include yield or a selected ingredient.

Present aligned ingredient quantities, calculated differences and procedural comparison.

Distinguish:

- Established quantitative differences.
- Procedural differences.
- Possible culinary implications.
- Personal judgement.

Do not automatically declare one formulation superior.

Account for meaningful differences in ingredient identity, preparation state and measurement basis.

Equal masses of whole butter and clarified butter, for example, do not establish equal fat or water content.

Desktop should support parallel comparison. Narrow screens should preserve useful quantitative adjacency and allow longer procedural content to be switched between.

Keep arithmetic and culinary interpretation independent of presentation components.

---

# Part VI — Knowledge retrieval and relationships

## 28. A single cumulative Library

Gus has one cumulative culinary Library.

Professional context may influence relevance and presentation, but must not fragment knowledge into separate Work and Study systems.

The chef should retain access to knowledge accumulated across previous kitchens, subject to appropriate workplace restrictions.

Support four complementary retrieval activities:

- Direct lookup.
- Systematic browsing.
- Contextual discovery.
- Open exploration.

Contextual discovery is particularly important because current menus and professional responsibilities frequently direct culinary study.

## 29. Library organisation

The Library home should balance:

- Browsing by record type.
- Browsing by culinary subject.
- Personal and smart collections.
- Recently consulted material where useful.

Primary record types include Dishes, Preparations, Ingredients, Techniques, Concepts and Sources.

Avoid making the Library home permanently menu-led.

Menus belong naturally within Kitchen.

A menu can provide a derived view of associated culinary knowledge through meaningful relationships, without duplicating records.

## 30. Scope and kitchen context

Distinguish current professional kitchen context from Library browsing scope.

Entering a record through a menu or preparation sheet must not silently change the user's deliberately selected Library scope.

Remember deliberate scope selections.

Current kitchen relevance may influence ranking, but should not prevent retrieval of a more appropriate exact match.

Context is not equivalent to ownership or permission.

## 31. Classification

Support a modest, editable starter culinary subject framework.

It may be informed by established culinary practice, classical culinary literature, ingredient knowledge, food science and different culinary traditions.

Avoid treating one publication's distinctive organisation as the application's proprietary taxonomy.

Classification is optional during acquisition.

Unclassified knowledge is legitimate.

Do not infer the chef's intended classification from weak associations.

Support overlapping subjects and stable identifiers where appropriate.

Consider future curated knowledge packages without implementing an unnecessary package-management system now.

## 32. Collections

Support:

- Personal collections containing deliberately selected records.
- Smart collections derived from explicit criteria.

These may share a common Library area whilst remaining distinguishable.

A contextual derived view is not automatically a saved collection.

Do not introduce collection completion metrics or learning obligations.

## 33. Search

Provide unified, ranked search across appropriate record types.

Search should account for:

- Names.
- Aliases.
- Relevant text.
- Relationships.
- Provenance.
- Professional context.
- Explicit scope.
- Record type filters.

Communicate result type and match reason where useful.

Exact relevant matches should not be displaced merely because another record belongs to the current kitchen.

Ordinary search should work locally and deterministically.

AI must not become a prerequisite for retrieving existing knowledge.

## 34. Knowledge relationships

Prefer meaningful contextual navigation over a primary graphical knowledge network.

Support:

- Inline references.
- Contextual related-record sections.
- Dedicated relationship collections where useful.
- A reusable contextual record picker.

Use meaningful domain relationships alongside flexible supplementary associations.

Distinguish:

- Direct relationships.
- Derived relationships.
- Suggested relationships.

Limit derivation to meaningful paths. Avoid unrestricted recursive traversal that produces irrelevant associations.

Suggested relationships must not silently become established knowledge.

The precise relationship schema should emerge from domain requirements, not from a desire to represent every entity through a universal generic graph.

## 35. Provenance

Progressively disclose:

- Origin.
- Attribution.
- Development history.
- Supporting evidence.
- Source references.
- Relevant revisions.

Provenance and ownership are separate concepts.

Support source references at appropriate levels, potentially including formulation, ingredient line, method step, reference note and knowledge claim.

Preserve existing manually recorded source details during migration.

Do not fabricate source attribution from contextual association.

---

# Part VII — Capture, editing and evidence

## 36. Global capture

> *Amended (D154): no automatic photograph recognition at First Professional Use; captures can be titled, described, given dictated notes, associated, searched by that text and interpreted by hand. (D151): a device without editing authority still keeps new captures.*

Provide one immediately accessible global multimodal capture surface.

Typing, photography, file attachment and voice are complementary input methods rather than separate compulsory workflows.

Opening capture should not first require choosing a classification.

Capture may be associated with the current record, preparation or activity, with the association visible and removable.

After successful capture, return the chef to the previous activity and preserve its state.

Ordinary capture must remain available offline wherever the underlying platform supports it.

## 37. Voice

> *Amended: original recordings and photographs are kept by default; optimised copies are for display (D114).*

Distinguish dictated text from retained original audio.

Voice may support quick reconnaissance, personal recollection and considered reflection.

Where audio is retained, transcription is a derived interpretation rather than a replacement for the original.

Account for permission, privacy and the recording of other people's voices.

## 38. Quiet Inbox

The Inbox is a holding space for captured information.

Do not introduce overdue indicators, mandatory processing targets or engagement pressure.

Captured material may remain unorganised indefinitely.

Associated captures should be accessible directly from relevant records.

Do not require the chef to search a global Inbox to discover evidence already associated with a formulation.

## 39. Pending evidence

Associated information may represent:

- An addition.
- A correction.
- A clarification.
- A measurement.
- A sensory observation.
- A possible explanation.
- A workplace instruction.
- An unresolved discrepancy.

Pending evidence does not automatically change an adopted formulation.

Preserve the distinction between original information, developing interpretation and adopted knowledge.

Do not duplicate associated captures unnecessarily.

## 40. Structured editing

Reading is the default record experience.

Editing should preserve the reading hierarchy through purpose-built section editors.

Support:

- Small contextual corrections.
- Section-level editing.
- Deliberate full-record editing.
- Ingredient row editing.
- Bulk ingredient interpretation.
- Structured method editing.
- Optional supplementary sections.

Avoid both a universal unstructured document editor and an excessively long generic form.

Do not make every record use an identical field structure.

## 41. Shared interpretation workflow

Manual parsing, bulk paste, OCR, transcription, literature extraction and AI assistance should share a conceptual workflow:

Original input → interpretation → developing structured draft → review → deliberate adoption.

Preserve the original material where permitted.

Interpretation may be corrected, supplemented or left unresolved.

Do not create a separate AI-specific editing system when ordinary structured editing can support the same responsibility.

Manual interpretation must remain available independently of AI.

## 42. Evidence workspace

Desktop should support original evidence alongside developing knowledge.

Examples include:

- Photograph alongside a formulation draft.
- Published passage alongside a reference note.
- Transcription alongside original material.
- Competing instructions alongside a developing correction.
- Investigation alongside related literature.

On narrow screens, provide switchable views whilst preserving both regions' state and developing work.

Reuse the parallel workspace composition rather than construct unrelated bespoke interfaces for each activity.

## 43. Conflicting information

Expose meaningful discrepancies.

Allow the chef to:

- Correct an existing specification.
- Retain a separate formulation.
- Record contextual differences.
- Preserve unresolved information.

Do not silently reconcile competing instructions or assume that newer information is necessarily more authoritative.

## 44. Uncertainty

Identify specific uncertainties:

- Missing quantity.
- Ambiguous unit.
- Unclear handwriting.
- Inferred ingredient.
- Unconfirmed instruction.
- Unknown yield.
- Unknown storage guidance.
- Conflicting evidence.

Avoid relying on a general confidence score as a substitute for explaining uncertainty.

Do not invent food safety guidance, attribution or missing culinary instructions.

## 45. Persistence and adoption

> *Amended: drafts take part in cross-device continuity; synchronisation never adopts (D101).*

Preserving developing work and adopting culinary changes are different operations.

Drafts should survive ordinary interruption, navigation and reopening wherever technically possible.

The chef should understand whether:

- Developing content has been preserved.
- A draft has been saved.
- An adopted formulation has changed.
- A suggestion remains unadopted.
- A persistence operation has failed.

Do not treat successful autosave as permission to change adopted knowledge.

---

# Part VIII — Journal and investigations

## 46. Journal purpose

The Journal supports professional reflection and the development of culinary understanding.

It is not a compulsory activity diary.

Use a balanced presentation:

- Compact investigation summaries.
- Readable chronological journal entries.
- Appropriate filtering.
- Restrained visual grouping.

Investigations may receive subtle contextual surfaces whilst ordinary entries remain largely unboxed.

## 47. Epistemic distinctions

Preserve four principal kinds of personal knowledge development:

**Observation:** what was experienced or noticed.

**Hypothesis:** a possible explanation.

**Finding:** an understanding supported by evidence, within its applicable context.

**Lesson:** an intended change or principle for future practice.

Do not automatically promote an observation or hypothesis to a finding.

Do not present a personal finding as a universal culinary fact.

Existing historical entries that cannot reliably be classified should be preserved without invented interpretation.

## 48. Investigations

An investigation represents an enduring culinary question.

It may include:

- A question or title.
- Optional description.
- Current understanding.
- Associated observations.
- Hypotheses.
- Findings.
- Lessons.
- Sources.
- Preparations and formulations.
- Ingredients, techniques and concepts.
- Questions worth exploring.

An investigation is not a task, formal project or mandatory scientific experiment.

Do not require deadlines, completion percentages, experimental methodology or scheduled review.

## 49. Investigation lifecycle

Support:

- Open.
- Paused.
- Concluded.

These describe the investigation's lifecycle, not the certainty of its conclusions.

An open investigation may already contain useful findings.

A concluded investigation may retain uncertainty.

Reopening must remain possible.

Current understanding is revisable whilst underlying evidence and development history remain available.

## 50. Knowledge integration

The Journal preserves the development of understanding.

The Library presents adopted practical and explanatory knowledge.

Allow deliberate integration of a finding or lesson into an appropriate technique, concept, reference note or personal formulation.

Retain supporting evidence and provenance.

Do not automatically change a workplace formulation or promote a journal entry into established knowledge.

---

# Part IX — Operational experience

## 51. Governing principle

Gus presents the work first, then helps the chef execute it efficiently.

During preparation, immediate usability takes precedence over presenting every possible contextual capability.

The chef remains responsible for choosing the sequence and execution of work.

## 52. Today

Today should primarily present the preparation sheet.

Do not allow administrative reminders, dashboards or scheduling recommendations to displace the immediate work.

Provide:

- Compact outstanding preparation.
- Quick addition.
- Immediate completion.
- Access to linked working recipes.
- Relevant active preparations and timers.
- One-step access to Plan.
- Secondary contextual administrative information.

Support ordinary preparation, active cooking and end-of-shift continuity without creating separate mandatory modes.

## 53. Preparation sheet

The preparation sheet is a compact working document.

Support both:

- Linked preparations with relevant required quantities.
- Standalone instructions such as “Pick dill”.

Do not require every task to have a recipe, estimated duration, classification or dependency.

Keep completion and record navigation as separate interaction targets.

Quick addition should support existing preparation lookup and standalone text through one entry interaction.

## 54. Working recipe

A working recipe reuses the ordinary culinary presentation but prioritises:

- Required yield.
- Working quantities.
- Method.
- Readiness indicators.
- Relevant equipment.
- Storage instructions where established.
- Operational actions.
- Contextually useful practical guidance.

Deeper knowledge remains accessible without overwhelming the immediate task.

The working recipe is not a duplicated formulation.

## 55. Completion and production

Completion should be immediate, with undo where genuinely supported.

Do not require a completion form.

Distinguish:

- Task completion.
- Recording actual yield.
- Creating a production batch.
- Generating a label.
- Recording a duration.
- Recording an observation.

These may be related but are not interchangeable.

Completing a preparation task does not necessarily establish that a batch has been recorded or that a food safety requirement has been satisfied.

## 56. Plan

Plan presents the same work chronologically.

Scheduling is advisory.

Preserve useful existing scheduling logic where appropriate, but do not impose an obligatory execution sequence.

Do not infer deadlines, priorities, dependencies or timings from incomplete instructions.

Support manual decisions and concurrent preparations.

## 57. Timers and concurrent work

Support multiple active preparations.

Support countdowns, elapsed time, duration measurements and standalone timers.

Persist timing state and restore it appropriately after suspension or reopening.

Timer expiry prompts attention rather than establishing readiness.

Verify actual platform capabilities for background alerts, suspension and notification delivery.

Do not promise reliable background alerts merely because a timer is persisted.

Make limitations explicit and provide an appropriate remaining in-app experience.

## 58. Operational activity region

Provide a persistent contextual activity region when relevant operational activity exists.

On mobile this may sit above primary navigation and expand to reveal multiple active timers.

Do not turn it into a permanent general notification centre.

It should not be used for ordinary Inbox reminders, study suggestions or engagement prompts.

## 59. Shift continuity

> *Amended (D155): handovers may be shared with people who don't use Gus, under the disclosure safeguards.*

Support deliberate carry-forward of outstanding work and preparation of subsequent sheets.

Do not automatically roll work into another shift without an established rule or deliberate action.

Do not require reflection before finishing a shift.

## 60. Kitchen

Kitchen is the natural home of professional context and ongoing responsibilities.

Relevant areas include:

- The chef's section.
- Preparations and pars.
- Opening and closing responsibilities.
- Menus.
- Production batches.
- Labelling.
- Orders.
- Suppliers.
- Costing.
- Waste.
- Equipment.
- Workplace practices.

Prefer clear grouping rather than a dense dashboard.

Menu knowledge views should derive associated culinary records through established relationships.

## 61. Interaction budgets

Aim for immediate access to operational work and timers.

Completing a preparation, opening a working recipe, beginning capture, beginning search and adding a task should require minimal interaction.

Treat interaction budgets as practical design targets.

Verify them through real mobile use rather than relying solely on theoretical tap counts.

---

# Part X — Literature and assisted reasoning

## 62. Literature as a first-class capability

> *Amended (D153): at First Professional Use, a limited local capability (sources, locators, imported PDF and EPUB documents opened from associated records); the rest follows, unchanged.*

The chef intends to consult substantial culinary reference works, including:

- Harold McGee's _On Food and Cooking: The Science and Lore of the Kitchen_.
- Paul Bocuse's gastronomic and culinary reference material.
- _Larousse Gastronomique_.
- Classical culinary literature.
- Personal notebooks and other documents.

Different sources serve complementary purposes:

- Explanatory culinary science.
- Practical culinary methods.
- Encyclopaedic reference.
- Historical and classical knowledge.
- Personal professional experience.

Do not design a separate hard-coded importer for each publication.

## 63. Literature responsibilities

Distinguish:

1. Source identity.
2. Original document or accessible material.
3. Retrievable text and document structure.
4. Locators.
5. Extracted or interpreted information.
6. Structured culinary knowledge.
7. Personal understanding.

Support bibliographic records and manual notes even where a source cannot be digitally imported.

## 64. Progressive literature integration

> *Initial-release literature capabilities: D115.*

The intended approach is a progressively integrated reference library.

Where permitted and technically accessible, a substantial document may become searchable without requiring every passage to be converted into structured knowledge.

Support:

- Document import and indexing.
- Passage retrieval.
- Source consultation.
- Selective extraction.
- Reference notes.
- Deliberate integration into culinary records.
- Bulk interpretation and review where useful.

Automatically discovered potentially relevant passages should remain distinguishable from adopted knowledge.

Do not require exhaustive manual cataloguing before a book becomes useful.

## 65. Document acquisition

Investigate suitable support for:

- PDF.
- Accessible text.
- EPUB where supported and permitted.
- Scanned documents.
- Photographs.
- Handwritten notes.
- OCR.
- Document structure and locators.

Preserve uncertainty during extraction.

Particularly protect ingredient quantities, units, temperatures, timings and safety-relevant information from silent interpretation errors.

Manual correction and retyping must remain possible.

## 66. Private libraries and copyright

Gus should provide general-purpose tools for managing material the user is entitled to access and process.

Distinguish:

- The independently developed application and its framework.
- The user's private imported literature, notes and derived knowledge.
- Any curated knowledge distributed with or through Gus.

The application may support copyrighted material where the user's use is permitted. Copyright status alone should not impose arbitrary technical restrictions.

However, private use is not a blanket legal exemption.

Do not implement DRM circumvention.

Do not distribute users' private libraries, source material or workplace knowledge by default.

External processing, synchronisation, sharing and distribution are separate considerations.

Curated Gus knowledge should use original, appropriately licensed or public-domain material and retain appropriate provenance.

The access rights and export capabilities of ebooks bought through stores such as Google Play Books remain unresolved, and are investigated during the literature feasibility work (O-2).

Do not assume that owning access to a book establishes permission or technical ability to extract its contents.

## 67. Assisted reasoning

AI assistance should be optional and hybrid.

Potential responsibilities include:

- Interpreting unstructured notes.
- Assisting OCR correction.
- Structuring recipes.
- Retrieving relevant literature.
- Suggesting relationships.
- Comparing formulations.
- Supporting culinary investigation.
- Suggesting possible explanations.
- Identifying uncertainties and questions worth exploring.

AI must not determine the underlying knowledge architecture.

Manual workflows and ordinary local retrieval should remain useful without it.

## 68. Evidence-aware reasoning

An assisted investigation should be able to consider:

- The chef's observation.
- Relevant preparations and formulations.
- Established culinary knowledge.
- Retrieved literature.
- Personal experience.
- Workplace context where disclosure is permitted.

Reasoning should distinguish source-supported statements, general knowledge, inference, uncertainty and possible explanations.

Where literature is consulted, provide meaningful source references and locators where available.

Do not fabricate passages or citations.

Do not automatically adopt AI-generated conclusions as findings or lessons.

Retained suggestions must remain identifiable as suggestions.

## 69. AI architecture

Retrieval-augmented generation is a promising candidate for working with personal culinary literature and knowledge.

Do not assume that model fine-tuning is necessary for factual knowledge retrieval.

Investigate local and remote processing options, hybrid retrieval, relevant indexing and provider boundaries when formulating the architecture.

No AI provider, model, vector database or agent framework has been selected.

External AI processing must respect workplace restrictions, private library boundaries and explicit disclosure decisions.

---

# Part XI — Ownership, workplace protection and continuity

## 70. Workplace restrictions

Existing workplace protection work represents an important established behavioural contract.

Inspect the latest implementation and canonical decisions, particularly the schema and migration work concerning ownership and restriction handling.

The established distinctions include personal, kitchen-associated and unknown ownership.

Unknown ownership is legitimate.

Do not require ownership classification before capture.

Do not treat provenance, kitchen context or attribution as proof of ownership.

## 71. Restriction propagation

Preserve appropriate restriction propagation across:

- Copies.
- Derived records.
- Notes.
- Media.
- Associated workplace evidence.
- Restored data.

Labels and photographed workplace preparation sheets have established inherent restrictions.

Existing rules concerning workplace dish photographs and persistent media restrictions must be reviewed and preserved or deliberately improved.

A superficial change to presentation or association must not weaken an effective restriction.

Explicit reclassification represents a user assertion, not independent proof of entitlement.

## 72. Professional use versus external disclosure

Distinguish ordinary authorised workplace operations from disclosure beyond that context.

Existing operational sharing, such as preparation sheets, orders, allergen information and reports, should remain practically usable under the established rules.

Private backups, movement between devices, external AI processing, synchronisation and sharing require appropriate consideration of restrictions and disclosure.

Do not silently omit data from a backup that is represented as complete.

Do not introduce routine ownership-review nags into ordinary professional work.

## 73. Data continuity

Gus should preserve the chef's cumulative knowledge throughout a career.

Data continuity is more important than retaining any particular storage implementation.

Support reliable backup and restoration, including appropriate:

- Culinary records.
- Relationships.
- Personal notes.
- Journal entries.
- Investigations.
- Provenance.
- Source locators.
- Media.
- Ownership and restriction information.
- Developing work where applicable.

Consider the distinction between irreplaceable personal material and reacquirable source documents.

A smaller backup may deliberately exclude reacquirable literature where clearly communicated.

Search indexes and other derived structures should be regenerable where practical.

## 74. Local-first architecture

> *Amended (D151): until seamless continuity follows First Professional Use, the tablet and Windows share one notebook by a checked transfer of editing authority.*

> *Amended: seamless, explicitly enabled, end-to-end encrypted continuity is an initial-release requirement (D116); encrypted continuity is a separate permission from any other disclosure (D112).*

Gus should be local-first, not necessarily local-only.

Ordinary professional work, knowledge consultation and capture should not require a permanent server connection.

Desktop and mobile should share the same underlying culinary domain and ultimately support continuity of the same cumulative Library.

Investigate the most appropriate architecture for:

- Local persistence.
- Larger documents and media.
- Storage durability.
- Device synchronisation.
- Conflict handling.
- Backup.
- Optional remote processing.

No final synchronisation or large-file storage technology has been selected.

---

# Part XII — Application navigation and responsive architecture

## 75. Primary navigation

The approved primary destinations are:

- Today.
- Library.
- Capture.
- Journal.
- Kitchen.

Capture is a global action rather than an ordinary destination.

On mobile, use a central capture action within the primary bottom navigation.

Desktop should use a coherent sidebar with the same principal destinations and an identifiable capture action.

Settings should remain accessible without competing with the principal activities.

Global search should be readily accessible.

## 76. Application continuity

Opening Gus should ordinarily resume the last meaningful location.

Preserve relevant record, scope, filter and collection state.

Do not restore transient camera or dialog states indiscriminately.

Developing content should be preserved independently of navigation restoration.

Provide an obvious route to the relevant home destination.

## 77. Persistent shell

Use a compact mobile header containing appropriate identity, kitchen context and search access.

Keep page titles and record-specific actions within the page rather than overload the persistent shell.

Desktop should use the same conceptual navigation without simply stretching the mobile interface.

## 78. Four responsive compositions

Use intrinsic, content-driven responsive compositions.

### A. Focused

One principal content region at an appropriate reading or working width.

Examples: Today, Library home, Settings and standalone records.

### B. Collection/detail

A collection or result list alongside a selected record where space permits.

On narrow screens, use sequential navigation and preserve collection state.

### C. Content/context

Principal content with subordinate supporting context.

Examples: related knowledge, evidence summaries and active preparation context.

Supporting content may move or collapse without preventing use of the principal content.

### D. Parallel workspace

Two substantive regions that are both important to the activity.

Examples: formulation comparison, source consultation, transcription, evidence integration and investigation.

On narrow screens, support switching between regions without losing their state or developing work.

## 79. Contextual navigation

Direct navigation is the default for ordinary related-record links.

Back navigation should restore relevant position and state.

A concise contextual preview may be useful in appropriate circumstances.

Desktop may support deliberately opening a related record alongside the current one.

Do not introduce a universal tabbed document system, docking framework or window manager without demonstrated need.

---

# Part XIII — Visual foundations and LooseLeaf

## 80. Visual direction

The agreed visual identity is that of a contemporary independent restaurant.

Gus should feel:

- Calm.
- Professional.
- Botanical.
- Editorial.
- Distinctive.
- Restrained.
- Purposeful.

Avoid generic SaaS dashboards, excessive cards, decorative food photography and stereotypical chef imagery.

The wordmark is lowercase `gus.` including the full stop.

## 81. Design principles

- Quiet by default.
- Content has primacy.
- Density follows purpose.
- Complexity is revealed deliberately.
- One coherent identity.
- Accessible by design.
- Designed to mature.

## 82. Typography

The approved pairing is:

**Instrument Serif:** regular weight for the wordmark, editorial titles and selected display typography.

**DM Sans:** functional body text, navigation, controls, metadata, section headings, quantities and timers.

Do not synthesise bold weights for Instrument Serif.

Use functional sans-serif headings where appropriate rather than applying editorial typography indiscriminately.

Support tabular numerals for quantities, measurements and timing.

Self-host required fonts for offline availability, subject to licence verification.

Retain functional fallback fonts.

## 83. Colour and shape

Use the agreed restrained botanical direction with a forest-green action colour and warm neutral surfaces.

The approved Gus v0.4 LooseLeaf token configuration is the visual foundation.

The product owner has the configuration developed during the design process. Locate it if available or request the exact file rather than reconstructing it from approximate mock-up colours.

Important established choices include:

- Instrument Serif and DM Sans.
- Control radius of 6px.
- Surface radius of 8px.
- Existing fluid Utopia typography and spacing foundations.
- Minimum 48px interaction targets.
- Approximately 60ch reading measure where appropriate.
- Restrained motion.
- Light and dark appearances.

The reported v0.4 Configurator results were 20/20 measured normal-text colour pairs passing WCAG AA and 17/20 passing AAA.

These are token-pair measurements, not an application accessibility certification.

The light and dark action hover mappings require further examination because they may be identical to resting action colours.

Verify actual generated CSS, font loading, control boundaries, focus indicators and rendered colour combinations.

## 84. LooseLeaf architecture

Use LooseLeaf as the general-purpose CSS foundation.

The intended responsibility layers are:

1. LooseLeaf tokens, compositions, utilities and general-purpose primitives.
2. Gus-specific interface vocabulary.
3. Culinary interaction patterns.
4. Application screens and workflows.

Do not construct a competing general-purpose CSS framework within Gus.

Equally, do not force Gus-specific culinary components into LooseLeaf merely to maximise upstream reuse.

Where genuine reusable framework improvements are identified, consider implementing them upstream.

Inspect both repositories and the actual token-generation and integration mechanisms before making decisions.

## 85. Density and surfaces

Support three broad presentation characteristics:

- Compact operational work.
- Balanced editorial reference.
- More spacious reflective work.

These are not separate application modes.

Use surfaces to communicate meaningful grouping, context or interaction.

Ordinary lists and records should remain largely unboxed.

Avoid decorative cards and unnecessary shadows.

## 86. Semantic visual distinctions

Keep the following meanings distinct:

- Classification.
- Provenance.
- Ownership.
- Epistemic kind.
- Record lifecycle.
- Interaction state.
- Actionable attention.

An incomplete recipe is not necessarily an error.

An open investigation is not a warning.

A workplace record is not a disabled record.

A hypothesis is not an error state.

Reserve strong semantic colour for meaningful attention and feedback.

---

# Part XIV — Shared interface and culinary patterns

## 87. Record anatomy

Records should share a coherent visual vocabulary without being forced into an identical template.

Common responsibilities may include:

- Location and context.
- Record identity.
- Record-specific controls.
- Principal content.
- Supporting relationships.

Different record types should prioritise their own principal content.

Use compact, descriptive or contextual list presentations according to the activity.

Show metadata selectively where it helps the chef understand or distinguish records.

## 88. Preparation record experience

The approved preparation experience is integrated and recipe-first.

Present:

- Preparation identity.
- Selected formulation.
- Formulation selection and comparison.
- Recipe.
- Knowledge.
- Experience.

The practical recipe should be immediately accessible.

Knowledge and Experience should provide contextual depth without displacing the ordinary recipe.

Determine how preparation-wide and formulation-specific information should be represented and presented.

## 89. Supplementary content

Hide empty optional sections in ordinary reading.

Expose appropriate opportunities to add knowledge during editing.

Operationally significant missing information should remain visible when relevant to the operation being attempted.

Do not collapse essential content into unnecessary accordions.

## 90. Shared patterns

The design exercise identified potential reusable responsibilities including:

- Application shell and primary navigation.
- Page and record headers.
- Focused, collection, contextual and parallel layouts.
- Contextual previews.
- Capture surface.
- Operational activity region.
- Record lists and rows.
- Relationship rows and record pickers.
- Contextual tabs.
- Provenance references.
- Ownership indicators.
- Record states.
- Empty states.
- Attention notices.
- Ingredient tables and groups.
- Quantity presentation.
- Yield controls.
- Method sequences and steps.
- Sensory guidance.
- Duration controls.
- Formulation selection and comparison.
- Evidence workspaces.
- Structured section editing.
- Draft and adoption feedback.

These are design responsibilities, not mandated component names or a required component count.

Determine actual component boundaries from implementation needs.

Avoid premature abstraction and universal components with excessive configuration.

---

# Part XV — Interaction quality and accessibility

## 91. Interaction states

Establish shared visual and behavioural states for:

- Resting.
- Hovered.
- Focused.
- Pressed.
- Selected.
- Disabled.
- Loading.
- Saved.
- Attention required.
- Error.
- Unavailable.

Keep interaction states distinct from culinary and epistemic meanings.

## 92. Empty states

Explain absence accurately.

Offer a relevant next action where appropriate.

Do not manufacture engagement pressure.

A completed preparation sheet or empty Journal is an acceptable state.

Hide empty supplementary sections when their absence is unimportant.

## 93. Loading and responsiveness

Prefer immediate local interaction.

Localise processing feedback rather than replace the entire screen unnecessarily.

Report measurable progress truthfully.

Use descriptive processing states when progress cannot meaningfully be quantified.

Keep existing content accessible during independent document processing or indexing where possible.

## 94. Persistence and interruption

Treat interruption as an ordinary condition.

Preserve developing work through navigation, suspension and reopening wherever technically possible.

Navigation warnings should be a fallback when preservation cannot be guaranteed.

Use quiet confirmation for successful ordinary persistence.

Make failed persistence unmistakable and recoverable.

## 95. Errors and validation

Use a consistent error communication pattern:

What happened → what remains safe → what can be done next.

Claims about retained data must reflect verified application state.

Distinguish:

- Structural integrity requirements.
- Calculation limitations.
- Operational requirements.
- Culinary uncertainty.
- Optional incompleteness.

Validation should be appropriate to the attempted operation.

Do not reject legitimate qualitative culinary quantities merely because they cannot be calculated.

Do not generate unsupported safety-critical outputs.

## 96. Reversibility

Prefer undo for ordinary reversible actions.

Use explicit confirmation for consequential or destructive operations.

Only offer undo where the operation can genuinely be reversed.

Use action-specific labels.

Explain affected relationships and consequences where relevant.

Distinguish archive, deletion and restoration appropriately.

## 97. Feedback hierarchy

Use feedback mechanisms proportionately:

- Inline feedback for local validation, processing and persistence.
- Transient notifications for ordinary confirmation and undo.
- Persistent contextual notices for unresolved or unavailable information.
- Operational alerts for time-sensitive attention.
- Dialogs for consequential decisions.
- Dedicated screens for substantial operations such as restoration.

Important information must not depend solely on a transient notification.

## 98. Touch interaction

Retain a minimum 48px interaction target requirement, particularly for operational mobile controls.

Visual controls need not occupy the full target size.

Keep adjacent actions independently accessible.

Provide ordinary accessible alternatives to gestures, dragging, hovering and long-pressing.

Test one-handed use, interruption, variable lighting and accidental taps.

Do not encourage inappropriate phone handling during food preparation.

## 99. Keyboard interaction

Prefer native HTML semantics.

Support predictable keyboard navigation, focus management, modal behaviour and focus restoration.

Escape must not silently discard developing work.

Consider a small number of useful shortcuts, but avoid conflicts with browser, operating system and assistive technology behaviour.

Exact application shortcuts are not yet settled.

## 100. Accessibility

Adopt WCAG 2.2 AA as the implementation target.

Verify through automated and manual testing.

Support:

- Meaningful accessible names, roles and states.
- Keyboard operation.
- Appropriate announcements.
- Visible focus.
- Sufficient text and non-text contrast.
- Semantic document structure.
- Relative typography.
- Text enlargement.
- Responsive reflow.
- Reduced motion.
- Accessible alternatives to gesture-based interaction.

Colour must not be the sole means of communicating important information.

## 101. Responsive accessibility

Support ordinary content reflow at 320 CSS pixels.

Test increased text size and browser zoom.

Intrinsic compositions should adapt to available space rather than rely exclusively on device categories.

Inherently two-dimensional content may require local horizontal scrolling.

Do not allow one wide table to make the entire application horizontally scrollable.

## 102. Appearance and motion

Support light and dark appearances equally.

Follow system appearance by default, with an optional explicit preference.

Preserve hierarchy and semantics across appearances.

Do not alter original evidence merely to match the surrounding theme.

Motion should explain interaction rather than decorate it.

Respect reduced-motion preferences.

Avoid decorative page transitions, animated celebrations and delays that prevent subsequent interaction.

## 103. Offline and unavailable capabilities

Ordinary local work should remain available without connectivity.

Do not display a permanent offline warning when the current activity remains unaffected.

Explain unavailable capabilities contextually.

Provide appropriate alternatives for unavailable camera, microphone, notification, document, AI or connectivity capabilities.

Distinguish intended offline behaviour from guarantees established through platform testing.

## 104. Interface language

Use precise culinary terminology and restrained professional language.

Prefer:

- Add preparation.
- Working quantities.
- Related knowledge.
- Current understanding.
- Record actual yield.
- Review and adopt.
- Preparation sheet complete.

Avoid generic technical terminology, engagement language and celebratory productivity feedback.

Consistency means shared foundations and predictable behaviour, not identical visual composition for every activity.

---

# Part XVI — Technical architecture exercise

## 105. Existing implementation baseline

Before proposing the target architecture, inspect the actual current working tree.

Establish:

- Branch and commit.
- Relevant uncommitted changes.
- Remote relationship.
- Current application and schema versions.
- Installed LooseLeaf version.
- Canonical documentation.
- Actual implemented capabilities.
- Existing deferred work.
- Test and build status.

Distinguish verified implementation, documented intention and previous design proposals.

The published repository documentation may not reflect the latest local implementation.

## 106. Existing assets

> *Gus decision D157 (11 Dec 2026): Tauri is selected. TypeScript, Preact, Vite, LooseLeaf and the culinary logic are kept; Dexie, IndexedDB and the PWA infrastructure are replaced by SQLite, native storage and installed applications (`docs/gus/F1_PLAN.md` §3).*

Previous development discussions identify potentially valuable assets including:

- TypeScript.
- Preact.
- Vite.
- Dexie and IndexedDB.
- PWA and service-worker infrastructure.
- LooseLeaf UI.
- Ingredient and method parsers.
- Quantity conversion and scaling.
- Formulation or variation behaviour.
- Preparation scheduling.
- Timing and duration measurements.
- Costing.
- Allergen calculation.
- Section administration.
- Labelling.
- Workplace protection.
- ZIP-based backup and restoration.
- Automated tests.

Verify their actual implementation and current limitations.

No existing technology is mandatory merely because it appears in this list.

## 107. Responsibility assessment

Classify significant existing responsibilities as:

- Retain.
- Refactor.
- Extend.
- Replace.
- Introduce.
- Defer.
- Uncertain.

Provide evidence and rationale.

Distinguish valuable behavioural contracts from implementation-specific assumptions.

Do not propose retaining obsolete structures solely to minimise migration work.

## 108. Target culinary model

Propose a coherent domain model satisfying the requirements in this document.

Include:

- Entity responsibilities.
- Relationships and cardinalities.
- Ownership and restrictions.
- Quantity representation.
- Formulation identity and revision.
- Evidence and interpretation.
- Source references.
- Knowledge integration.
- Investigations.
- Operational records.
- Collections and classification.
- Deletion and archival.
- Relevant invariants.

Provide diagrams and representative examples where useful.

Identify genuinely unresolved culinary modelling decisions.

Avoid inventing requirements merely to complete a schema.

## 109. Application architecture

Propose appropriate responsibilities and dependency boundaries for:

- Presentation.
- Application behaviour.
- Culinary domain.
- Data access.
- Persistence.
- Search and retrieval.
- Document and media processing.
- Platform capabilities.
- Optional external services.

These are conceptual responsibilities, not mandated packages or layers.

Explain the proposed source-tree organisation, dependency direction, state management, routing and shared interaction architecture.

Keep domain calculations independent of presentation.

Keep interpretation and adoption independent of input medium where appropriate.

## 110. LooseLeaf integration

Inspect the actual LooseLeaf integration and generation tooling.

Recommend:

- Dependency and build arrangements.
- Gus token configuration.
- Font asset handling.
- Cascade organisation.
- Responsive compositions.
- Shared primitives.
- Gus-specific patterns.
- Any necessary upstream improvements.
- Testing and verification.

Distinguish upstream framework limitations from problems in the current application's use of it.

## 111. Persistence and knowledge infrastructure

Evaluate the suitability of existing storage for the intended product.

Consider:

- Structured culinary records.
- Transactions and referential integrity.
- Drafts.
- Revision history.
- Media.
- Large source documents.
- Extracted text.
- Search indexes.
- Regenerable derived data.
- Storage quotas and persistence.
- Backup and restoration.
- Migration.
- Data corruption and recovery.

Recommend technologies based on actual requirements and platform constraints.

Do not assume that all material must reside in one database.

Do not introduce multiple storage technologies without a clear justification.

## 112. Platform strategy

Evaluate the most appropriate mobile and desktop delivery strategy.

The existing PWA is a useful starting point, not an immutable constraint.

Consider:

- Offline use.
- Installation.
- Mobile capture.
- Desktop literature consultation.
- Large local files.
- Background processing.
- Timers and notifications.
- Storage durability.
- Device synchronisation.
- Permissions.
- Deployment.
- Updates.
- Long-term maintenance.

Prefer one coherent domain and application architecture.

Recommend native wrappers or other platform-specific approaches only where their benefits justify the additional complexity.

Distinguish platform capabilities from guarantees verified on actual devices.

## 113. Synchronisation and external processing

Propose an appropriate eventual cross-device continuity strategy.

Consider:

- Local-first operation.
- Optional account or server requirements.
- Conflict resolution.
- Media and document synchronisation.
- Ownership and workplace restrictions.
- Private literature.
- Encryption and disclosure boundaries.
- Recovery.
- Offline changes.

Determine what needs to be established in the initial architecture and what can be deferred.

Similarly, identify suitable extension boundaries for OCR, transcription, AI interpretation and evidence-aware reasoning.

Do not prematurely select or implement providers.

## 114. Migration and preservation

Propose a reliable migration or import strategy from the existing Mep data model.

Account for:

- Existing records.
- Identifiers.
- Relationships.
- Formulations and variations.
- Source details.
- Notes and media.
- Journal entries.
- Operational records.
- Workplace restrictions.
- Unknown ownership.
- Existing backups.

Do not invent missing historical classifications or provenance.

Preserve information that cannot yet be mapped confidently.

Consider an explicit import from the existing backup format rather than assuming a long chain of in-place schema transformations is necessary.

Compare alternatives and recommend the safest practical approach.

Protect the existing production application's data during reconstruction and testing.

## 115. Testing architecture

Preserve and adapt valuable existing tests.

Introduce appropriate verification for:

- Pure domain calculations.
- Quantity interpretation.
- Scaling and comparison.
- Relationship integrity.
- Ownership and restriction propagation.
- Transactions.
- Migration.
- Backup round trips.
- Draft persistence.
- Evidence adoption.
- Search.
- Operational workflows.
- Responsive presentation.
- Accessibility.
- Offline operation.
- Platform behaviour.

Distinguish automated tests, integration tests, interaction tests and actual device verification.

Do not treat a passing unit test as proof of reliable suspended mobile behaviour.

---

# Part XVII — Implementation and testing roadmap

## 116. Vertical-slice development

> *The initial release is the complete agreed scope, not an MVP (D108). The professional trial and production promotion: D120.*

The product owner is keen to begin practical testing.

Recommend complete, independently verifiable vertical slices rather than implementing every database entity, then every service, then every screen.

Each slice should establish a usable workflow across the necessary architectural responsibilities.

A possible early slice might support:

- Creating a preparation.
- Developing a formulation.
- Recording ingredients and method.
- Consulting the formulation on mobile and desktop.
- Adjusting working quantities.
- Preserving the record reliably.
- Backing up and restoring the resulting data.

This is an illustrative candidate, not a mandated first milestone.

Determine the actual order from architectural dependencies and professional value.

## 117. Practical testing

The roadmap should deliver meaningful opportunities for real kitchen testing as early as reasonably possible.

Relevant questions include:

- Is consulting Gus quicker than consulting a physical notebook?
- Can information be captured without excessive interruption?
- Are working quantities clear?
- Can the chef resume an interrupted activity?
- Is the preparation sheet efficient?
- Can information be consolidated comfortably on desktop?
- Does contextual knowledge improve subsequent cooking?
- Does the application remain useful offline?

Do not require all literature and AI capabilities to be complete before professional testing begins.

## 118. Acceptance criteria

Every implementation phase should include appropriate verification of:

- Functional behaviour.
- Domain integrity.
- Accessibility.
- Responsive layout.
- Persistence.
- Recovery.
- Offline behaviour.
- Workplace protection.
- Performance.
- Regression behaviour.
- Complete user journeys.

Include actual mobile and desktop verification where relevant.

Test representative Library sizes and document workloads before making performance claims.

## 119. Release discipline

Recommend how the reconstruction branch can be built, previewed and tested without risking the existing application or its data.

Establish clear checkpoints for:

- Architectural foundations.
- Usable vertical slices.
- Migration rehearsal.
- Professional testing.
- Regression review.
- Release readiness.
- Rollback and recovery.

The exact branching and deployment strategy remains a technical decision to propose.

---

# Part XVIII — Required deliverables

## 120. Planning task

> *Completed 1 Dec 2026; outputs in `docs/gus/`.*

Inspect the repositories and current implementation.

Use this document as the agreed product direction.

Formulate an evidence-based technical architecture and implementation proposal.

Do not begin the reconstruction.

Do not make substantial code, schema, dependency, branch or deployment changes during this task.

Where project documentation needs reconciliation, identify the required changes rather than silently rewriting established decisions.

## 121. Proposed documentation outputs

Recommend an appropriate canonical documentation structure.

The following are suggested deliverables:

### ARCHITECTURE_BASELINE.md

A concise factual assessment of the existing application, repositories, tested behaviour, reusable assets and technical limitations.

### GUS_ARCHITECTURE.md

The proposed target architecture, including:

- Domain model.
- Application responsibilities.
- Technology choices.
- Persistence.
- Knowledge and evidence infrastructure.
- LooseLeaf integration.
- Platform strategy.
- External processing boundaries.
- Architectural decisions and rationale.

### GUS_MIGRATION.md

The proposed strategy for preserving existing data, migrating records, protecting workplace restrictions, rehearsing migration and recovering from failure.

### GUS_ROADMAP.md

A sequenced implementation roadmap including:

- Dependencies.
- Vertical slices.
- Scope boundaries.
- Deliverables.
- Acceptance criteria.
- Automated verification.
- Manual testing.
- Professional-use testing.
- Deferred capabilities.
- Release checkpoints.

### Decision register

Identify:

- Decisions already established by this product brief.
- Technical decisions recommended by Claude.
- Decisions requiring product-owner approval.
- Unresolved questions.
- Assumptions requiring verification.

The precise file names and documentation organisation may be adapted to the existing canonical project conventions.

## 122. Expected quality of recommendations

Recommendations should be specific enough to evaluate.

For each significant architectural decision, explain:

- The problem being solved.
- Relevant existing implementation.
- Viable alternatives.
- Recommended approach.
- Rationale.
- Trade-offs.
- Migration implications.
- Testing implications.
- Future limitations.

Reference actual files and symbols where relevant.

Do not provide a generic architecture proposal disconnected from the current repositories.

Do not overengineer speculative future requirements.

## 123. Final response for review

After completing the planning exercise, provide a concise executive summary covering:

1. Recommended development strategy.
2. Principal architectural decisions.
3. Major differences from the existing Mep architecture.
4. Existing functionality worth carrying forward.
5. Significant risks and unresolved questions.
6. Proposed first usable vertical slice.
7. Proposed route to early professional testing.
8. Decisions requiring approval before implementation.

Stop after delivering the proposal.

Implementation will begin only after the architecture and roadmap have been reviewed.

---

# Closing principle

Gus should be sophisticated in its understanding of culinary knowledge, but simple in the chef's experience of using it.

The objective is not to preserve Mep's architecture, nor to demonstrate architectural sophistication for its own sake.

The objective is to build a dependable personal culinary system that improves professional work, supports deeper understanding and preserves the chef's developing knowledge throughout a career.

Build it properly, make it testable, and get it into practical use.
