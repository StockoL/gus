/**
 * The migration register (F2 W4.1): every Mep v14 table, field and settings key
 * has exactly one treatment, and GUS_MIGRATION.md §7.1 is generated from it.
 *
 * - A fixture holding a table, field or settings key the register doesn't
 *   list fails here, so nothing new can vanish silently.
 * - Run with GUS_WRITE_REGISTER=1 to rewrite §7.1 after changing the register.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MEP_V14_TABLES, readMepExport } from './legacy/readMepExport';
import { mapMepV14 } from './map';
import { REGISTER, registerMarkdown, settingEntry, SETTINGS } from './register';

const dir = join(__dirname, 'fixtures');
const fixtures = readdirSync(dir).filter((f) => /^mep-v\d\d(-states|-showcase)?-synthetic\.zip$/.test(f)).sort();
const doc = join(__dirname, '../../../docs/gus/GUS_MIGRATION.md');
const START = '### 7.1 Migration register';
const END = '\n## 8.';

describe('the migration register', () => {
  it('lists exactly the 43 tables Mep v14 knew', () => {
    expect(Object.keys(REGISTER).sort()).toEqual([...MEP_V14_TABLES].sort());
    expect(Object.keys(REGISTER)).toHaveLength(43);
  });

  it('gives every legacy table a release (or null for permanent) and every relation a known target', () => {
    for (const [name, t] of Object.entries(REGISTER)) {
      if (t.kind === 'legacy') expect(t.release, name).not.toBeUndefined();
      for (const [field, f] of Object.entries(t.fields)) {
        if (f.treatment === 'relation') expect(MEP_V14_TABLES as readonly string[], `${name}.${field}`).toContain(f.target);
      }
    }
  });

  it('settings patterns don’t overlap', () => {
    for (const s of SETTINGS) {
      const sample = s.key.endsWith('.*') ? `${s.key.slice(0, -1)}x` : s.key;
      expect(settingEntry(sample)?.key, s.key).toBe(s.key);
    }
  });

  it.each(fixtures)('%s: every table, field and settings key is in the register', async (file) => {
    const backup = await readMepExport(new Uint8Array(readFileSync(join(dir, file))));
    const missing: string[] = [];
    for (const [table, rows] of Object.entries(backup.tables)) {
      const entry = REGISTER[table];
      if (!entry) { missing.push(table); continue; }
      if (table === 'settings') {
        for (const row of rows) if (!settingEntry(String(row.key))) missing.push(`settings key ${String(row.key)}`);
        continue;
      }
      for (const row of rows) for (const field of Object.keys(row)) if (!(field in entry.fields)) missing.push(`${table}.${field}`);
    }
    expect([...new Set(missing)]).toEqual([]);
    expect(Object.keys(backup.unexpectedTables)).toEqual([]);
  });

  it.each(fixtures)('%s: the summary accounts for every field present (none unexpected)', async (file) => {
    const backup = await readMepExport(new Uint8Array(readFileSync(join(dir, file))));
    const mapping = await mapMepV14(backup);
    const unexpected = Object.entries(mapping.summary.fields).flatMap(([table, byField]) =>
      Object.entries(byField).filter(([, counts]) => counts.unexpected).map(([field]) => `${table}.${field}`));
    expect(unexpected).toEqual([]);
    // Every mapped table present is accounted field by field.
    for (const [table, rows] of Object.entries(backup.tables)) {
      if (rows.length && REGISTER[table]?.kind === 'mapped' && table !== 'settings') expect(mapping.summary.fields[table], table).toBeDefined();
    }
  });

  it('GUS_MIGRATION.md §7.1 is the register', () => {
    const text = readFileSync(doc, 'utf8').replace(/\r\n/g, '\n');
    const start = text.indexOf(START);
    expect(start, '§7.1 heading').toBeGreaterThan(0);
    const end = text.indexOf(END, start);
    const generated = `${START}\n\n${registerMarkdown()}\n`;
    if (process.env.GUS_WRITE_REGISTER === '1') {
      writeFileSync(doc, text.slice(0, start) + generated + text.slice(end));
      return;
    }
    expect(text.slice(start, end)).toBe(generated);
  });
});
