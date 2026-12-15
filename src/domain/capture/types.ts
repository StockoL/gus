/**
 * Captures, media provenance and associations (F3; GUS_ARCHITECTURE §7.1–§7.3,
 * D111, D114). Pure types: the data layer (src/data/captures.ts) adds the
 * change metadata every record carries.
 *
 * - A **capture** is whatever the chef kept quickly: typed or dictated words,
 *   photos, recordings, files. Nothing has to be classified, titled or
 *   attributed first (GUS §10). It starts `unknown` for disclosure (§7.4).
 * - An **association** is a supplementary link between two records, with a
 *   role. Evidence always points at an exact revision and element
 *   (`EvidentialRef`); other links follow the record as it is now
 *   (`NavigationalRef`).
 */

import type { LooseningAssertion, Restriction } from '../restriction/restriction';

/** The records an association can point at. */
export type RecordKind = 'capture' | 'preparation' | 'formulation' | 'dish' | 'ingredient' | 'menu' | 'product' | 'supplier';

/** Follows the current state: opens the record as it is now. */
export interface NavigationalRef {
  kind: RecordKind;
  id: string;
}

/** Fixed: always the exact revision (and, where given, line or step) it was attached to. */
export interface EvidentialRef {
  kind: 'formulation';
  id: string;
  revisionId: string;
  elementId: string | null;
}

export type RecordRef = NavigationalRef | EvidentialRef;

export const isEvidential = (ref: RecordRef): ref is EvidentialRef => 'revisionId' in ref;

/** The key an association is indexed by at each end: `kind:id`, whatever the revision. */
export const refKey = (ref: { kind: RecordKind; id: string }) => `${ref.kind}:${ref.id}`;

export type AssociationRole = 'about' | 'evidence' | 'related' | 'mentions';

/** Who made the link. `suggested` links are never knowledge (GUS §34). */
export type AssociationOrigin = 'chef' | 'capture-context' | 'import' | 'reader' | 'search';

/**
 * What became of a piece of pending evidence (§7.3). Only evidence has one:
 * `pending` until the chef works it into a draft, keeps it as something
 * separate, or sets it aside. It never changes an adopted revision by itself.
 */
export type EvidenceOutcome = 'pending' | 'worked-in' | 'kept-separate' | 'set-aside';

export interface Association {
  from: RecordRef;
  to: RecordRef;
  /** `refKey(from)` and `refKey(to)`: indexed, so links are found from either end (D111). */
  fromKey: string;
  toKey: string;
  role: AssociationRole;
  status: 'direct' | 'suggested';
  createdBy: AssociationOrigin;
  /**
   * Which part of the original this is about, in the chef's words ("the left
   * page", "second recipe"), when one source holds several things (A-11).
   */
  part: string | null;
  /** Evidence only; null for every other role. */
  outcome: EvidenceOutcome | null;
}

/** Whether a capture still asks anything of the chef. Never a deadline (GUS §38). */
export type CaptureStatus = 'open' | 'organised' | 'set-aside';

export interface Capture {
  /** Optional; '' when the chef gave none. */
  title: string;
  /** Typed or dictated words, exactly as kept. */
  body: string;
  /** What the chef says about the attached photos, recordings or files (searchable, D154). */
  description: string;
  /** In the order they were added. */
  mediaRecordIds: string[];
  /** When it was captured; null when that isn't known (an imported file with no date: A-11). */
  capturedAt: string | null;
  /** Where it was taken, if known. Not a disclosure status (§7.4). */
  kitchenId: string | null;
  restriction: Restriction;
  /** The chef's recorded choice when it was made less restricted (§7.4 rule 5); null otherwise. */
  restrictionAssertion: LooseningAssertion | null;
  status: CaptureStatus;
  /** Made with Capture, or imported from a folder of files (A-11). */
  origin: 'capture' | 'import';
  /** Imported: the import run and the file's path within the folder it came from. */
  importRunId: string | null;
  sourcePath: string | null;
  /** Imported: the file's own modification time, as the file system gave it. Not a capture date. */
  fileModifiedAt: string | null;
}

/** How a media record came to be (D114). `unknown` for media kept before F3. */
export type MediaOrigin = 'camera' | 'file' | 'recording' | 'import' | 'unknown';

/** A display copy or thumbnail. Never stands in for the original (D114). */
export interface MediaDerivative {
  purpose: 'display' | 'thumbnail';
  blobHash: string;
}

/**
 * Evidence against the recipe as it is now (F3.4). Evidence always points at
 * the exact version it was kept against; this says whether that's still the
 * current one, and if not, what became of the line or step.
 */
export type EvidenceNow =
  | { state: 'current' }
  | { state: 'earlier'; currentNumber: number }
  | { state: 'element-same'; currentNumber: number }
  | { state: 'element-changed'; currentNumber: number; now: string }
  | { state: 'element-removed'; currentNumber: number }
  | { state: 'gone' };

/**
 * F3-C (GUS §43–44, D176): what the chef isn't sure of, recorded by hand.
 * Optional and never a task: nothing asks for one, nothing counts them, and
 * nothing here works out a conflict or a correction by itself.
 *
 * `conflicting-evidence` holds two or more pieces of evidence (associations)
 * for one recipe that the chef says disagree. Neither the newer nor the first
 * of them is taken as right: they're shown together until the chef records
 * what was decided, or that both hold in different contexts.
 */
export type UncertaintyKind =
  | 'missing-quantity'
  | 'ambiguous-unit'
  | 'unclear-handwriting'
  | 'inferred-ingredient'
  | 'unconfirmed-instruction'
  | 'unknown-yield'
  | 'unknown-storage'
  | 'conflicting-evidence'
  | 'other';

/** How an uncertainty was settled, by the chef. The evidence itself is never changed by it. */
export type ResolutionKind = 'corrected' | 'separate' | 'context' | 'confirmed' | 'other';

export interface UncertaintyResolution {
  kind: ResolutionKind;
  /** The chef's words: what was decided, or the contexts in which each holds. Required for `context`. */
  note: string;
  at: string;
}

export interface Uncertainty {
  kind: UncertaintyKind;
  /**
   * What it's about: a capture (as it is now), or a recipe. A recipe is named
   * by its exact version, and line or step where given (`EvidentialRef`), so
   * the doubt stays with the words it was about; a disagreement names the
   * recipe only (`NavigationalRef`), its evidence carrying the versions.
   */
  about: RecordRef;
  /** `refKey(about)`: indexed, so a record's uncertainties are found from it. */
  aboutKey: string;
  /** Conflicting evidence only: the evidence associations that disagree (two or more, one recipe). */
  evidenceIds: string[];
  note: string;
  status: 'open' | 'resolved';
  /** Set when resolved; null while open. */
  resolution: UncertaintyResolution | null;
  /** Resolutions made before it was reopened, oldest first: a deliberate decision is never lost. */
  earlierResolutions: UncertaintyResolution[];
  /** At least as restricted as what it was about when recorded (§7.4); only ever tightened. */
  restriction: Restriction;
}

/** One piece of evidence in a disagreement, shown with the others (src/data/captureViews.ts). */
export interface DisagreeingPiece {
  associationId: string;
  /** Null when the capture or the link has since been deleted: the disagreement still says it was there. */
  captureId: string | null;
  label: string;
  capturedAt: string | null;
  part: string | null;
  outcome: EvidenceOutcome | null;
  revisionNumber: number | null;
  element: string | null;
  now: EvidenceNow | null;
}

export interface UncertaintyView {
  id: string;
  /** The change it was shown at: passed back so a stale action is refused. */
  dot: { deviceId: string; counter: number };
  kind: UncertaintyKind;
  note: string;
  status: 'open' | 'resolved';
  resolution: UncertaintyResolution | null;
  earlierResolutions: UncertaintyResolution[];
  /** As it stands: never lower than recorded, stricter if what it's about was tightened. */
  restriction: Restriction;
  /** What it's about, as it is now. */
  about: { kind: RecordKind; id: string; name: string; href: string | null; deleted: boolean };
  /** About a recipe's line or step: that version, its words then, and how it compares now. */
  revisionNumber: number | null;
  element: string | null;
  now: EvidenceNow | null;
  /** Disagreements: every piece, in the order they were captured. Empty otherwise. */
  pieces: DisagreeingPiece[];
  createdAt: string;
}

