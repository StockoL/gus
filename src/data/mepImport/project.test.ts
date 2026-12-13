/**
 * The core's projection of a Mep scratch database (F2 W4 review B2) gives
 * exactly the fields TypeScript would read from the rows in the file: a field
 * a row lacks is left out (not null), values are as written, `len:<f>` is a
 * list's length or null. Checked on every synthetic fixture, every table, every
 * field any row of it has.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { GusDatabase } from '../schema';
import { engine } from '../store/engine';
import { readMepExportNative } from './source';

const dir = join(__dirname, 'fixtures');
const fixtures = readdirSync(dir).filter((f) => /^mep-v\d\d(-states|-showcase)?-synthetic\.zip$/.test(f)).sort();

describe('the core’s projection of Mep rows', () => {
  it.each(fixtures)('%s: every table, every field, as the file has it', async (file) => {
    const path = join(dir, file);
    const tables = (JSON.parse(strFromU8(unzipSync(new Uint8Array(readFileSync(path)))['data.json']!)) as { tables: Record<string, unknown> }).tables;
    const scratch = `gus-staging-project-${crypto.randomUUID()}`;
    await readMepExportNative(path, scratch);
    try {
      for (const [table, rows] of Object.entries(tables)) {
        if (!Array.isArray(rows)) continue;
        const fields = [...new Set(rows.flatMap((r) => Object.keys(r as object)))];
        const asked = [...fields, 'len:parts', 'notAField'];
        const got: Record<string, unknown>[] = [];
        let after: number | null = null;
        for (;;) {
          // A small page, so paging is exercised too.
          const { rows: part } = await engine().mepProject(scratch, table, asked, after, 7);
          got.push(...part.map((r) => r.v));
          if (part.length < 7) break;
          after = part[part.length - 1]!.s;
        }
        const expected = (rows as Record<string, unknown>[]).map((r) => ({
          ...Object.fromEntries(fields.filter((f) => f in r).map((f) => [f, r[f]])),
          'len:parts': Array.isArray(r.parts) ? r.parts.length : null,
        }));
        expect(got, `${file} ${table}`).toEqual(expected);
      }
    } finally {
      await GusDatabase.delete(scratch);
    }
  });
});
