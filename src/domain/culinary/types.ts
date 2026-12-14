/**
 * The culinary building blocks (GUS_ARCHITECTURE §3–§6; D98, D99, D101, D113).
 * Pure shapes: the data layer stores them with change metadata (D121).
 *
 *   Preparation        an enduring culinary entity ("Romesco")
 *   Formulation        one specification of how it's made, with six independent dimensions
 *   FormulationRevision an immutable adopted specification; its content is embedded
 *   Dish / DishLine    what's served, and what it's made of
 *   Ingredient, Product, Supplier   knowledge records; products and suppliers are always workplace
 * A recipe is how a revision reads; it's never stored separately.
 */

import type { AllergenCode } from '../allergens/allergens';
import type { Basis, LineScaling, Quantity, UncertaintyKind } from '../quantity/types';
import type { LooseningAssertion, Restriction } from '../restriction/restriction';

export type Id = string;

export interface Kitchen {
  id: Id;
  name: string;
  archived: boolean;
}

/** An editable list value (DECISION 16): preparation types, formulation labels, tags. */
export interface ListValue {
  id: Id;
  list: string;
  kitchenId: Id | null;
  value: string;
  order: number;
  hidden: boolean;
}

export interface Preparation {
  id: Id;
  name: string;
  aliases: string[];
  typeId: Id | null;
  tagIds: Id[];
  archivedAt: string | null;
}

/** Where a formulation came from (§6.3). Empty means "not recorded". */
export interface SourceRef {
  sourceId: Id;
  locator: string | null;
}

export interface Derivation {
  formulationId: Id;
  /** The revision it was derived from; null when that isn't known (Mep forks). */
  revisionId: Id | null;
  relation: 'copy' | 'adaptation';
  note: string;
}

export interface Formulation {
  id: Id;
  preparationId: Id;
  name: string;
  /** Disclosure restriction (§7.4, D112). Never inferred from kitchen, source, labels or personal practice. */
  restriction: Restriction;
  /** Kitchen association and historical context. Not a disclosure rule; independent of personal practice. */
  kitchenId: Id | null;
  /**
   * Part of the chef's personal culinary practice (D123): true = established as theirs,
   * false = deliberately established as not, null = not recorded (never a "no").
   * Used only by D100's personal tier. Not ownership, not a disclosure permission, not
   * a rights statement; never derived from restriction or derivation. Editable metadata:
   * changing it makes no revision.
   */
  personalPractice: boolean | null;
  sourceRefs: SourceRef[];
  derivedFrom: Derivation | null;
  /** Recorded by the chef; null is legitimate (not recorded). */
  development: 'established' | 'experimental' | null;
  labelIds: Id[];
  note: string;
  batchLimit: { amount: number; unit: string } | null;
  adoptedRevisionId: Id | null;
  archivedAt: string | null;
  /**
   * The chef's recorded assertion behind a looser restriction (§7.4 rule 5, D130):
   * "Not workplace material" chosen at creation or later. Absent or null when the
   * restriction was never loosened by the chef (imported marks, tightening).
   * It establishes no ownership, rights or personal practice.
   */
  restrictionAssertion?: LooseningAssertion | null;
}

export type LineTarget =
  | { kind: 'ingredient'; ingredientId: Id; productId: Id | null }
  /** Live (formulationId null: through the formulation in force) or pinned to a formulation. */
  | { kind: 'preparation'; preparationId: Id; formulationId: Id | null }
  /** Text that names nothing known yet; never auto-creates an ingredient. */
  | { kind: 'unresolved'; text: string };

export interface Uncertainty {
  kind: UncertaintyKind;
  note: string;
}

export interface IngredientLine {
  /** Stable across revisions where identity continues (§4.6). */
  id: Id;
  derivedFromLineId: Id | null;
  target: LineTarget;
  quantity: Quantity;
  scaling: LineScaling;
  state: string;
  basis: Basis;
  sourceRefs: SourceRef[];
  uncertainties: Uncertainty[];
  /**
   * Qualifying text kept as written, deliberately not classified (D132): "unsalted",
   * "or vegetable stock", "plus extra to serve". Absent or '' when there's none.
   * Never computationally irrelevant: calculations that depend on the line say
   * they aren't established while it's there.
   */
  qualifier?: string;
  /**
   * The line exactly as the chef wrote it in Gus (D131). Absent or null for imported
   * and earlier lines (never fabricated), and cleared when a structured edit changes
   * what the words say, so stale wording is never shown as current.
   */
  written?: string | null;
  /**
   * The chef's original expression of this line (D134): the wording that was current
   * when a structured edit first replaced it. Kept through later structured edits and
   * retyping, never authoritative (the row shows `written` or Gus's composed text), and
   * shown only in Details, where it can be used again. Absent when the chef's wording
   * was never replaced, and for imported and earlier lines: never fabricated. A line
   * replaced by a different ingredient is a new element and starts without it.
   */
  writtenOriginal?: string | null;
}

export interface IngredientGroup {
  id: Id;
  /** Null: a single unnamed group reads as a plain list. */
  name: string | null;
  lines: IngredientLine[];
}

/** The step reader's readings (src/domain/parsing), with preparation references. */
export interface StepPart {
  text: string;
  [reading: string]: unknown;
}

/**
 * Guidance attached to a step (D129, closes O-4): what to look for while doing it.
 *   working  signs it's working
 *   ready    ready when (sensory or measurable; text until S6 structures timing)
 *   watch    watch out for (common difficulties)
 * Personal observations and hypotheses are not cues: they belong to the Journal (S5).
 */
export type CueKind = 'working' | 'ready' | 'watch';

export interface StepCue {
  id: Id;
  kind: CueKind;
  text: string;
  sourceRefs: SourceRef[];
  uncertainties: Uncertainty[];
}

export interface MethodStep {
  id: Id;
  text: string;
  parts: StepPart[];
  confirmed: boolean;
  sourceRefs: SourceRef[];
  uncertainties: Uncertainty[];
  /** Absent in revisions made before S2 (read as none). */
  cues?: StepCue[];
}

export interface Guidance {
  id: Id;
  text: string;
}

export interface FormulationContent {
  groups: IngredientGroup[];
  steps: MethodStep[];
  doneWhen: Guidance[];
  storageAndUse: Guidance[];
}

/** Where a yield figure came from. */
export interface RevisionYield {
  quantity: Quantity;
  provenance: 'chef' | 'mep-variation-level';
  note: string;
}

export interface FormulationRevision {
  id: Id;
  formulationId: Id;
  number: number;
  parentRevisionId: Id | null;
  changeKind: 'initial' | 'correction' | 'revision' | 'restore' | 'import';
  changeNote: string;
  adoptedAt: string;
  adoptedBy: string | null;
  yield: RevisionYield | null;
  /** Uncertainties about the revision as a whole ("unknown-yield"). */
  uncertainties: Uncertainty[];
  content: FormulationContent;
}

/**
 * Developing work on a formulation (§4.3, D101): at most one per formulation,
 * so its id is the formulation's id. Autosave writes only here; it never adopts.
 * `baseRevisionId` is the revision the draft was started from (the formulation's
 * head then: its adopted revision, or the latest when none is adopted); null for
 * a formulation with no revision yet. Adoption checks it is still the head.
 */
export interface FormulationDraft {
  id: Id;
  formulationId: Id;
  baseRevisionId: Id | null;
  content: FormulationContent;
  yield: RevisionYield | null;
  startedAt: string;
  /**
   * D133 (local conflict preservation): how many times the draft's content has been
   * written, and by which editor window (a random id per window). A save checks it in
   * the same transaction as the write. Absent on drafts from before S2.1 (read as 0).
   */
  contentVersion?: number;
  contentSession?: string | null;
  /**
   * Other windows' versions of this draft, kept when their save found the content
   * replaced by another window (D133). One per window; never overwritten by another
   * window. `removedAt` marks a deliberate removal, undoable. Adoption waits while any
   * remain. A local mechanism, to be reviewed against continuity in S9.
   */
  alternatives?: DraftAlternative[];
}

export interface DraftAlternative {
  sessionId: string;
  content: FormulationContent;
  yield: RevisionYield | null;
  savedAt: string;
  removedAt?: string | null;
}

/** An explicit choice of the formulation in force (D100). */
export interface FormulationChoice {
  id: Id;
  contextKind: 'kitchen';
  contextId: Id;
  preparationId: Id;
  formulationId: Id;
  chosenAt: string;
  /**
   * Who made it (schema v7, D169): the chef, or the v7 upgrade, which recorded
   * a choice only to keep the formulation that was already in force when the
   * rule that resolved it was retired. An upgrade's choice is never presented
   * as the chef's decision.
   */
  madeBy: 'chef' | 'upgrade';
}

export interface Ingredient {
  id: Id;
  name: string;
  aliases: string[];
  kind: 'basic' | 'bought-in';
  /** Null: not recorded (DECISION 70); [] = none of the 14. */
  allergens: AllergenCode[] | null;
  density: number | null;
  unitWeights: Partial<Record<string, number>>;
  yieldLossPercent: number | null;
  /** Archived (W5.7): hidden from lists and pickers for new references, still resolvable where referenced. Null: in use. Schema v8. */
  archivedAt: string | null;
}

export interface Product {
  id: Id;
  ingredientId: Id;
  /** Null for Mep's "No kitchen". */
  kitchenId: Id | null;
  supplierId: Id | null;
  brand: string;
  pack: { amount: number; unit: string } | null;
  contains: AllergenCode[];
  mayContain: AllergenCode[];
  labelPhotoId: Id | null;
  checkedOn: string | null;
  /** Pence, including VAT where Mep recorded it so. */
  price: number | null;
  priceDate: string | null;
  /** Archived (W5.7): hidden from lists and pickers for new references, still resolvable where referenced. Null: in use. Schema v8. */
  archivedAt: string | null;
}

export interface Supplier {
  id: Id;
  kitchenId: Id | null;
  name: string;
  contact: string;
  cutOff: string | null;
  minimumOrder: number | null;
  deliveryDays: number[];
  /** Archived (W5.7): hidden from lists and pickers for new references, still resolvable where referenced. Null: in use. Schema v8. */
  archivedAt: string | null;
}

export interface Dish {
  id: Id;
  name: string;
  description: string;
  kitchenId: Id | null;
  restriction: Restriction;
  platingPhotoId: Id | null;
  platingSpec: string;
  tagIds: Id[];
  /** The chef's recorded assertion when the dish was made less restricted (§7.4); absent or null otherwise. */
  restrictionAssertion?: LooseningAssertion | null;
  /** Archived (W5.7): hidden from lists and pickers for new references, still resolvable where referenced. Null: in use. Schema v8. */
  archivedAt: string | null;
}

/**
 * Exactly one ingredient or preparation (live or pinned); Mep's five rules carry over.
 * Part of its dish's aggregate: written from W5 with `aggregateId` = the dish (F9 C1).
 */
export interface DishLine {
  id: Id;
  dishId: Id;
  target: Exclude<LineTarget, { kind: 'unresolved' }>;
  quantityPerPortion: Quantity | null;
  state: string;
  /** Ingredient lines only: prepped ahead (true) or added to order (false); null for preparations. */
  inPrep: boolean | null;
  order: number;
}

/**
 * A menu (F2-Q1; GUS_MIGRATION §4.3): its dishes in order, when it's served,
 * and whose it is. Prices and GP targets are kept on its dishes, not shown
 * (D152). Services and sections are Mep's until FPU maps them: their ids
 * resolve through the import map.
 */
export interface Menu {
  id: Id;
  name: string;
  kitchenId: Id | null;
  restriction: Restriction;
  /** ListValue in `menu-types`. */
  typeId: Id | null;
  status: 'coming-up' | 'on-now' | 'past';
  starts: string | null;
  ends: string | null;
  copiedFromId: Id | null;
  /** 1–7 from Monday; empty is every day. */
  days: number[];
  /** Empty is every service. */
  serviceIds: Id[];
  /** The chef's recorded assertion when the menu was made less restricted (§7.4); absent or null otherwise. */
  restrictionAssertion?: LooseningAssertion | null;
  /** Archived (W5.7): hidden from lists and pickers for new references, still resolvable where referenced. Null: in use. Schema v8. */
  archivedAt: string | null;
}

/** A dish's place on a menu; its restriction is the menu's. Part of the menu's aggregate (`aggregateId` = the menu; F9 C1). */
export interface MenuDish {
  id: Id;
  menuId: Id;
  dishId: Id;
  /** ListValue in `courses`. */
  courseId: Id | null;
  order: number;
  /** Whole pence; kept, not shown (D152). */
  price: number | null;
  targetGpPercent: number | null;
}

/** Which section looks after which line of a dish on a menu (read-only until F5). */
export interface MenuSectionAssignment {
  id: Id;
  menuDishId: Id;
  dishLineId: Id;
  sectionId: Id;
}

/** An empty revision content: incomplete knowledge is legitimate (D101). */
export function emptyContent(groupId: Id): FormulationContent {
  return { groups: [{ id: groupId, name: null, lines: [] }], steps: [], doneWhen: [], storageAndUse: [] };
}
