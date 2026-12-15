/**
 * Reconciling two branches of one notebook (F9 checkpoint 3; F9_PLAN §3
 * "Divergence"; D178 U-1). Pure: what differs, and what a choice writes.
 *
 * When two devices have both edited, the notebook keeps its own records as
 * they are and keeps the other branch's differing versions beside them
 * (`branchRecords`), until the chef chooses. Nothing here decides for the chef:
 * no version wins by its time, its device, its handover turn or the order
 * packages arrived in. The only things settled without asking are those
 * where nothing differs (the same content, or deleted on both) or where one
 * version has already seen the other (vectors only).
 *
 * A choice is written as a new change whose vector covers every version it
 * settles, so the choice travels to the other device like any change and is
 * never undone by an older package. The versions not chosen stay as they were,
 * as history. Restriction is never loosened by a choice: the result is at
 * least as restricted as every version it settles. An uncertainty resolved
 * differently on the two branches keeps both resolutions: the chosen one
 * current, the other among its earlier resolutions (F9_PLAN §3, item 6).
 */

import { isAtLeastAsStrict, strictest, type Restriction } from '../restriction/restriction';
import type { UncertaintyResolution } from '../capture/types';
import { compareVersions, joinVersions } from '../versions/versionVector';

/** The change metadata every record carries (data/schema.ts → RecordBase). */
export interface Versioned {
  id: string;
  aggregateId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: { deviceId: string; counter: number } | null;
  epoch: string;
  vv: Record<string, number>;
  dot: { deviceId: string; counter: number };
  [field: string]: unknown;
}

/** Fields that say how a record changed, not what it says. */
export const CHANGE_FIELDS = ['id', 'aggregateId', 'createdAt', 'updatedAt', 'deletedAt', 'deletedBy', 'epoch', 'vv', 'dot'] as const;
const CHANGE = new Set<string>(CHANGE_FIELDS);

/** A stable text of a value: object keys sorted, so equal content is equal text. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The fields whose content differs between two versions of one record (change metadata aside). */
export function differingFields(a: Versioned, b: Versioned): string[] {
  const fields = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => !CHANGE.has(k)));
  return [...fields].filter((k) => stable(a[k]) !== stable(b[k])).sort();
}

/**
 * Whether two versions say the same thing: both deleted, or both present
 * with the same content. Such versions need no choice.
 */
export function sameContent(a: Versioned, b: Versioned): boolean {
  if (a.deletedAt && b.deletedAt) return true;
  if (Boolean(a.deletedAt) !== Boolean(b.deletedAt)) return false;
  return differingFields(a, b).length === 0;
}

/** How another branch's version stands against the notebook's record (absent: the notebook has none). */
export type Difference =
  /** Only on the other branch: the notebook never had it. */
  | 'new'
  /** Changed (or deleted) only on the other branch since the two last agreed. */
  | 'changed-there'
  /** Changed on both branches since the two last agreed. */
  | 'changed-both'
  /** The notebook's record already includes it (or says the same): nothing to choose. */
  | 'included';

export function difference(current: Versioned | undefined, version: Versioned): Difference {
  if (!current) return 'new';
  if (sameContent(current, version)) return 'included';
  switch (compareVersions(version.vv, current.vv)) {
    case 'after':
      return 'changed-there';
    case 'concurrent':
      return 'changed-both';
    default:
      return 'included';
  }
}

/** Two resolutions are the same decision when they say the same thing at the same moment. */
const resolutionKey = (r: UncertaintyResolution) => stable(r);

/**
 * The resolutions an uncertainty keeps when one version is chosen: the chosen
 * one's current resolution stays current; every other resolution any version
 * made (current or earlier) is kept among the earlier ones, oldest first. A
 * deliberate decision is never lost by reconciling.
 */
export function keptResolutions(chosen: { resolution: UncertaintyResolution | null; earlierResolutions: UncertaintyResolution[] }, others: { resolution: UncertaintyResolution | null; earlierResolutions: UncertaintyResolution[] }[]): UncertaintyResolution[] {
  const current = chosen.resolution ? resolutionKey(chosen.resolution) : null;
  const seen = new Set<string>();
  const out: UncertaintyResolution[] = [];
  for (const r of [...chosen.earlierResolutions, ...others.flatMap((o) => [...o.earlierResolutions, ...(o.resolution ? [o.resolution] : [])])]) {
    const key = resolutionKey(r);
    if (key === current || seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

const restrictionOf = (v: Versioned): Restriction | undefined => (typeof v.restriction === 'string' ? (v.restriction as Restriction) : undefined);

/**
 * The record a choice writes: the chosen version's content, as a new change
 * (this device's `dot`) whose vector covers every version settled, at least as
 * restricted as every one of them. For an uncertainty, the other versions'
 * resolutions are kept as earlier ones. `deleted` writes it as deleted (a
 * record kept out of the notebook: the chosen content stays in its tombstone).
 */
export function settledRecord(
  table: string,
  chosen: Versioned,
  settled: readonly Versioned[],
  change: { dot: { deviceId: string; counter: number }; epoch: string; at: string; deleted?: boolean },
): Versioned {
  const vv = joinVersions([...settled.map((v) => v.vv), chosen.vv, { [change.dot.deviceId]: change.dot.counter }]);
  const out: Versioned = { ...chosen, vv, dot: change.dot, epoch: change.epoch, updatedAt: change.at };
  const restrictions = [chosen, ...settled].map(restrictionOf).filter((r): r is Restriction => r !== undefined);
  if (restrictions.length) out.restriction = strictest(...restrictions);
  if (table === 'uncertainties') {
    const others = settled.filter((v) => v !== chosen) as unknown as { resolution: UncertaintyResolution | null; earlierResolutions: UncertaintyResolution[] }[];
    out.earlierResolutions = keptResolutions(chosen as unknown as { resolution: UncertaintyResolution | null; earlierResolutions: UncertaintyResolution[] }, others);
  }
  if (change.deleted && !out.deletedAt) {
    out.deletedAt = change.at;
    out.deletedBy = change.dot;
  }
  return out;
}

/** Whether `result` loosened any version it settled (never allowed). */
export function loosens(result: Versioned, settled: readonly Versioned[]): boolean {
  const r = restrictionOf(result);
  if (!r) return settled.some((v) => restrictionOf(v) !== undefined);
  return settled.some((v) => {
    const s = restrictionOf(v);
    return s !== undefined && !isAtLeastAsStrict(r, s);
  });
}
