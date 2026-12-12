/**
 * Legacy records in plain words (W4.4): each says how long it is kept (the
 * planned step, undecided, or for good) and what its references became.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { keptFor, legacyAsText } from './legacy';
import { readMepExport } from './mepImport/legacy/readMepExport';
import { mapMepV14 } from './mepImport/map';
import { buildReport } from './mepImport/report';
import type { LegacyRecord } from './schema';

const mapping = await mapMepV14(await readMepExport(new Uint8Array(readFileSync(join(__dirname, 'mepImport/fixtures/mep-v14-synthetic.zip')))));
const asRecord = (l: (typeof mapping.legacy)[number]) => ({ ...l, importRunId: 'run', deletedAt: null }) as unknown as LegacyRecord;

describe('legacy records in plain words', () => {
  it('says how long each is kept', () => {
    expect(keptFor({ temporary: true, plannedFor: 'F3' })).toBe('until Gus has this feature (planned: F3)');
    expect(keptFor({ temporary: true, plannedFor: 'undecided' })).toBe('until it’s decided where it belongs in Gus');
    expect(keptFor({ temporary: false, plannedFor: null })).toBe('for good: Gus has decided to keep it only as it was');
    expect(keptFor({ temporary: false, plannedFor: null, reason: 'orphan' })).toBe('as it was, for review: what it pointed at isn’t there');
    // Unexpected material is never described as a decision made.
    const unreviewed = 'until it’s reviewed: Gus didn’t expect it, and nothing has been decided about it yet';
    expect(keptFor({ temporary: false, plannedFor: 'unclassified' })).toBe(unreviewed);
    expect(keptFor({ temporary: false, plannedFor: null, reason: 'unexpected-table' })).toBe(unreviewed); // kept before the distinction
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
    expect(legacyAsText(asRecord(orphan))).toContain('Kept as it was, for review');
  });

  it('material the register doesn’t know (a table, a field, a setting key) is kept whole as not yet classified, never as permanent', async () => {
    const files = unzipSync(new Uint8Array(readFileSync(join(__dirname, 'mepImport/fixtures/mep-v14-synthetic.zip'))));
    const data = JSON.parse(strFromU8(files['data.json']!)) as { tables: Record<string, Record<string, unknown>[]> };
    data.tables.futureThings = [{ id: 'future-1', name: 'Something a later Mep added' }];
    data.tables.components![0]!.futureField = 'a detail Gus doesn’t know';
    data.tables.settings!.push({ key: 'future.setting', value: 1 });
    files['data.json'] = strToU8(JSON.stringify(data));
    const m = await mapMepV14(await readMepExport(zipSync(files)));
    const unclassified = m.legacy.filter((l) => l.plannedFor === 'unclassified');
    expect(unclassified.map((l) => l.sourceTable).sort()).toEqual(['components', 'futureThings', 'settings']);
    for (const l of unclassified) {
      expect(l.temporary).toBe(false);
      expect(keptFor(l)).toMatch(/^until it’s reviewed/);
    }
    expect(unclassified.find((l) => l.sourceTable === 'components')!.data).toEqual({ futureField: 'a detail Gus doesn’t know' });
    // Fields the register keeps for good stay apart from the unknown one.
    expect(m.legacy.filter((l) => l.sourceTable === 'components' && l.sourceId === data.tables.components![0]!.id).every((l) => l.plannedFor !== 'unclassified' || Object.keys(l.data as object).join() === 'futureField')).toBe(true);
    expect(m.summary.unclassifiedLegacy).toEqual({ components: 1, futureThings: 1, settings: 1 });
    expect(m.summary.fields.components!.futureField).toEqual({ unexpected: 1 });
    const report = buildReport('run', { logicalHash: 'h', schemaVersion: 14, exportedAt: null, transformations: [] }, m.summary, { integrity: [], counts: [], media: [] });
    expect(report.unclassifiedLegacy).toEqual([{ table: 'components', rows: 1 }, { table: 'futureThings', rows: 1 }, { table: 'settings', rows: 1 }]);
    expect(report.review.informational.join(' ')).toContain('Not yet classified: components (1), futureThings (1), settings (1).');
    expect(report.review.informational.filter((line) => line.startsWith('Kept for later') && line.includes('futureThings'))).toEqual([]);
  });
});
