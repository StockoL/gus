/**
 * Legacy records in plain words (W4.4): each says how long it is kept (the
 * planned step, undecided, or for good) and what its references became.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keptFor, legacyAsText } from './legacy';
import { readMepExport } from './mepImport/legacy/readMepExport';
import { mapMepV14 } from './mepImport/map';
import type { LegacyRecord } from './schema';

const mapping = await mapMepV14(await readMepExport(new Uint8Array(readFileSync(join(__dirname, 'mepImport/fixtures/mep-v14-synthetic.zip')))));
const asRecord = (l: (typeof mapping.legacy)[number]) => ({ ...l, importRunId: 'run', deletedAt: null }) as unknown as LegacyRecord;

describe('legacy records in plain words', () => {
  it('says how long each is kept', () => {
    expect(keptFor({ temporary: true, plannedFor: 'F3' })).toBe('until Gus has this feature (planned: F3)');
    expect(keptFor({ temporary: true, plannedFor: 'undecided' })).toBe('until it’s decided where it belongs in Gus');
    expect(keptFor({ temporary: false, plannedFor: null })).toBe('for good: Gus has no plan to use it');
    // Records kept before F2 have no planned step.
    expect(keptFor({ temporary: true, plannedFor: undefined })).toBe('until Gus has this feature');
  });

  it('every kept row of the v14 fixture names its step and its resolved links', () => {
    for (const l of mapping.legacy) {
      const text = legacyAsText(asRecord(l));
      expect(text).toContain(`Kept ${keptFor(l)}`);
      for (const link of l.links) expect(text).toContain(`Linked (${link.field}): ${link.mepTable} ${link.mepId} → `);
    }
    const note = mapping.legacy.find((l) => l.sourceTable === 'notes' && l.links.some((k) => k.to));
    expect(note, 'a note linked to a mapped record').toBeDefined();
    const link = note!.links.find((k) => k.to)!;
    expect(legacyAsText(asRecord(note!))).toContain(`→ ${link.to!.kind} ${link.to!.id}`);
    const orphan = mapping.legacy.find((l) => l.reason === 'orphan')!;
    expect(legacyAsText(asRecord(orphan))).toContain('Kept for good');
  });
});
