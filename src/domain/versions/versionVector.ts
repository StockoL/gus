/**
 * Version vectors (D121; GUS_ARCHITECTURE §8.2; feasibility/CONTINUITY.md §4).
 *
 * A record's `vv` maps each device id to that device's counter at its latest
 * change to the record's aggregate. Counters only ever grow on a device, so:
 *   - a vector that is ≥ another at every device has seen everything the other has;
 *   - two vectors where each has something the other lacks are CONCURRENT:
 *     changes made without knowledge of each other (offline on two devices).
 * Timestamps can't tell these apart; version vectors can, exactly.
 *
 * This is the comparison only. Checked transfer (F9) uses it to choose what a
 * package holds and what a receiver does with it (domain/transfer); nothing
 * here sends or merges records. Pure.
 */

export type VersionVector = Readonly<Record<string, number>>;

/** How version `a` relates to version `b`. */
export type VersionOrder = 'same' | 'before' | 'after' | 'concurrent';

export function compareVersions(a: VersionVector, b: VersionVector): VersionOrder {
  let aAhead = false;
  let bAhead = false;
  for (const device of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[device] ?? 0;
    const y = b[device] ?? 0;
    if (x > y) aAhead = true;
    if (y > x) bAhead = true;
  }
  if (aAhead && bAhead) return 'concurrent';
  if (aAhead) return 'after';
  if (bAhead) return 'before';
  return 'same';
}

/**
 * The vector that has seen both: the larger counter for every device. Used
 * after a conflict has been reconciled (by the chef, or by a rule such as
 * "strictest restriction wins"), so the result supersedes both sides.
 */
export function mergeVersions(a: VersionVector, b: VersionVector): Record<string, number> {
  const merged: Record<string, number> = { ...a };
  for (const [device, counter] of Object.entries(b)) merged[device] = Math.max(merged[device] ?? 0, counter);
  return merged;
}

/** Whether `a` has seen everything `b` has (same or after). */
export function covers(a: VersionVector, b: VersionVector): boolean {
  for (const [device, counter] of Object.entries(b)) if ((a[device] ?? 0) < counter) return false;
  return true;
}

/** Everything any of these vectors has seen: a notebook's vector is the join of its records'. */
export function joinVersions(vectors: Iterable<VersionVector>): Record<string, number> {
  const joined: Record<string, number> = {};
  for (const v of vectors) for (const [device, counter] of Object.entries(v)) joined[device] = Math.max(joined[device] ?? 0, counter);
  return joined;
}
