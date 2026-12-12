/**
 * The From Mep area's actions on legacy records (GUS_MIGRATION §7): Keep,
 * Mark resolved, Archive. Each is an ordinary recorded change; nothing is
 * deleted here (permanent deletion is the chef's separate, confirmed choice).
 */

import { updateRecord } from './records';
import type { GusDatabase, LegacyRecord } from './schema';

export async function setLegacyState(db: GusDatabase, id: string, state: Exclude<LegacyRecord['state'], 'unreviewed'>, resolution = ''): Promise<void> {
  await updateRecord<LegacyRecord>(db, 'legacyRecords', id, { state, resolution });
}

/** A legacy record in plain words, for "Copy as text". */
export function legacyAsText(record: LegacyRecord): string {
  const lines = [`From Mep: ${record.sourceTable}${record.sourceId ? ` ${record.sourceId}` : ''}`, `Why kept: ${REASON_TEXT[record.reason]}`, `Kept ${keptFor(record)}`];
  for (const link of record.links ?? []) lines.push(`Linked (${link.field}): ${link.mepTable} ${link.mepId} → ${link.to ? `${link.to.kind} ${link.to.id}` : LINK_TEXT[link.resolution] ?? link.resolution}`);
  if (record.data && typeof record.data === 'object') {
    for (const [key, value] of Object.entries(record.data as Record<string, unknown>)) {
      if (['id', 'createdAt', 'updatedAt'].includes(key)) continue;
      lines.push(`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
    }
  }
  return lines.join('\n');
}

/**
 * How long a legacy record is kept as it is: until the step planned to use
 * it, until it's reviewed (material Gus didn't expect: nothing is decided
 * about it), as it was (an orphan), or for good (a decision the migration
 * register records). Unexpected material is never described as permanent.
 */
export function keptFor(record: Pick<LegacyRecord, 'temporary' | 'plannedFor'> & Partial<Pick<LegacyRecord, 'reason'>>): string {
  if (record.plannedFor === 'unclassified' || record.reason === 'unexpected-table') return 'until it’s reviewed: Gus didn’t expect it, and nothing has been decided about it yet';
  if (record.plannedFor === 'undecided') return 'until it’s decided where it belongs in Gus';
  if (record.plannedFor) return `until Gus has this feature (planned: ${record.plannedFor})`;
  if (record.temporary) return 'until Gus has this feature';
  if (record.reason === 'orphan') return 'as it was, for review: what it pointed at isn’t there';
  return 'for good: Gus has decided to keep it only as it was';
}

const LINK_TEXT: Record<string, string> = { 'no kitchen': 'no kitchen', 'not in the backup': 'not in the backup' };

export const REASON_TEXT: Record<LegacyRecord['reason'], string> = {
  'no-equivalent': 'Gus has nothing like this yet',
  'unexpected-table': 'Mep had data Gus didn’t expect',
  'unmapped-field': 'A detail Gus doesn’t keep elsewhere',
  orphan: 'It pointed at something no longer there',
  'superseded-setting': 'A Mep setting Gus handles differently',
};
