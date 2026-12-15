/**
 * Restrictions and disclosure (GUS_ARCHITECTURE §7.4, D112). Ported from
 * Mep's workplace marks (src/data/workplace.ts at mep-baseline-2026-12,
 * DECISION 76), with Gus's three values:
 *   workplace  the kitchen's material: house recipes, menus, labels, sheets
 *   unknown    not established yet; treated as workplace for anything leaving the device
 *   personal   the chef's own
 *
 * The rules:
 * 1. `strictest`: workplace > unknown > personal.
 * 2. A media record's effective restriction is the strictest of its own and
 *    everything that uses it; label and sheet photos are always workplace.
 * 3. Automatic operations only preserve or tighten (`tighten`, `inherit`).
 * 4. Copies, derivations, restores, imports and merges inherit the strictest
 *    of their sources; every output of a one-to-many transformation is checked.
 * 5. Loosening is a recorded assertion by the chef (`loosen`), not proof of
 *    entitlement. Kitchen ≠ ownership.
 * Pure: no database, no DOM.
 */

export type Restriction = 'workplace' | 'unknown' | 'personal';

const RANK: Record<Restriction, number> = { personal: 0, unknown: 1, workplace: 2 };

/** The strictest of several: workplace, then unknown, then personal. No values = personal. */
export function strictest(...restrictions: Restriction[]): Restriction {
  let result: Restriction = 'personal';
  for (const r of restrictions) if (RANK[r] > RANK[result]) result = r;
  return result;
}

/** Kept back from anything leaving the device. Unknown counts as workplace. */
export function isRestricted(restriction: Restriction): boolean {
  return restriction !== 'personal';
}

/** True when `next` is at least as strict as `current`. */
export function isAtLeastAsStrict(next: Restriction, current: Restriction): boolean {
  return RANK[next] >= RANK[current];
}

/** An automatic change: only ever tightens. Asking for something looser keeps what's there. */
export function tighten(current: Restriction, proposed: Restriction): Restriction {
  return strictest(current, proposed);
}

/** What a copy, derivation, import or merge carries: the strictest of everything it came from. */
export function inherit(...sources: Restriction[]): Restriction {
  return sources.length === 0 ? 'unknown' : strictest(...sources);
}

/** Every output of a transformation is at least as strict as all of its sources (rule 4). */
export function outputsPreserveRestriction(sources: Restriction[], outputs: Restriction[]): boolean {
  const required = inherit(...sources);
  return outputs.every((output) => isAtLeastAsStrict(output, required));
}

/**
 * A media record's restriction now: its own, tightened by every record that
 * uses it. Label and sheet photos are inherently workplace.
 */
export function effectiveMediaRestriction(own: Restriction, usedBy: Restriction[], inherentlyWorkplace: boolean): Restriction {
  return strictest(own, ...usedBy, ...(inherentlyWorkplace ? (['workplace'] as const) : []));
}

/** The chef's recorded assertion that something may be less restricted (rule 5). */
export interface LooseningAssertion {
  /** Who asserted it: the chef's own label on this device, never an account. */
  assertedBy: string;
  /** ISO timestamp. */
  at: string;
  reason?: string;
}

export class RestrictionError extends Error {}

/**
 * The only way a restriction becomes looser: an explicit, recorded choice by
 * the chef. Tightening needs no assertion. Inherently workplace material
 * (label and sheet photos) can't be loosened at all.
 */
export function loosen(
  current: Restriction,
  requested: Restriction,
  assertion: LooseningAssertion | null,
  options: { inherentlyWorkplace?: boolean } = {},
): { restriction: Restriction; assertion: LooseningAssertion | null } {
  if (isAtLeastAsStrict(requested, current)) return { restriction: requested, assertion: null };
  if (options.inherentlyWorkplace) throw new RestrictionError('Label and sheet photos are always workplace material.');
  if (!assertion || !assertion.assertedBy.trim() || !assertion.at) throw new RestrictionError('Making something less restricted needs the chef’s recorded choice.');
  return { restriction: requested, assertion };
}

// ─── Disclosure ───────────────────────────────────────────────────────────

/** Each kind of disclosure is checked on its own; enabling one never enables another. */
export type DisclosurePurpose =
  | 'encrypted-continuity'
  /**
   * A transfer package (F9; D178 U-4): a file the chef carries between their own
   * devices. Not encrypted, and nothing verifies where it ends up. Restricted
   * material may travel only once the chef has confirmed, on this device, that
   * they may carry it this way. Confirming it allows nothing else.
   */
  | 'checked-transfer'
  | 'share'
  | 'publish'
  | 'external-ai'
  | 'external-ocr'
  | 'external-transcription'
  | 'diagnostics';

/** One item of the actual payload: records, attachments, derived content and metadata alike. */
export interface PayloadItem {
  id: string;
  restriction: Restriction;
  /** Synthetic or redacted content (for diagnostics only). */
  synthetic?: boolean;
}

export interface DisclosurePermissions {
  /** The chef has enabled encrypted continuity. */
  continuityEnabled?: boolean;
  /** The chef has confirmed they're authorised to keep and transfer workplace material this way (directive §27). */
  continuityCoversRestricted?: boolean;
  /** The chef has confirmed, on this device, that transfer packages may carry restricted material to their own devices (D178 U-4). */
  checkedTransferConfirmed?: boolean;
  /** Items the chef has explicitly decided to share, one by one. */
  shareDecisions?: ReadonlySet<string>;
}

export type DisclosureRefusal =
  | 'continuity-not-enabled'
  | 'restricted-needs-continuity-confirmation'
  | 'restricted-needs-transfer-confirmation'
  | 'restricted-needs-share-decision'
  | 'restricted-never-published'
  | 'not-in-initial-release'
  | 'diagnostics-must-be-synthetic';

export interface DisclosureDecision {
  allowed: boolean;
  refused: { id: string; reason: DisclosureRefusal }[];
}

/** May this payload leave the device for this purpose? Checks every item; any refusal blocks the whole payload. */
export function canDisclose(payload: readonly PayloadItem[], purpose: DisclosurePurpose, permissions: DisclosurePermissions = {}): DisclosureDecision {
  const refused: DisclosureDecision['refused'] = [];
  for (const item of payload) {
    const reason = refusal(item, purpose, permissions);
    if (reason) refused.push({ id: item.id, reason });
  }
  return { allowed: refused.length === 0, refused };
}

function refusal(item: PayloadItem, purpose: DisclosurePurpose, permissions: DisclosurePermissions): DisclosureRefusal | null {
  const restricted = isRestricted(item.restriction);
  switch (purpose) {
    case 'encrypted-continuity':
      if (!permissions.continuityEnabled) return 'continuity-not-enabled';
      return restricted && !permissions.continuityCoversRestricted ? 'restricted-needs-continuity-confirmation' : null;
    case 'checked-transfer':
      return restricted && !permissions.checkedTransferConfirmed ? 'restricted-needs-transfer-confirmation' : null;
    case 'share':
      return restricted && !permissions.shareDecisions?.has(item.id) ? 'restricted-needs-share-decision' : null;
    case 'publish':
      return restricted ? 'restricted-never-published' : null;
    case 'external-ai':
    case 'external-ocr':
    case 'external-transcription':
      // No external processing in the initial reconstruction (D107).
      return 'not-in-initial-release';
    case 'diagnostics':
      return item.synthetic ? null : 'diagnostics-must-be-synthetic';
  }
}
