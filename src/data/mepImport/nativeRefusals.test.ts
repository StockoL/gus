/**
 * The storage core refuses what the reference reader refuses (F2 W2): every
 * malformed, newer, damaged or incomplete export is refused with the same
 * problem by both, before anything is mapped, and the scratch database the
 * core wrote into is all there is to drop. Built from the synthetic v14
 * fixture, changed one fault at a time.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, describe, expect, it } from 'vitest';
import { mepFixture } from '../../../tests/setup/fixtures';
import { MepImportError, readMepExport } from './legacy/readMepExport';
import { readMepExportNative } from './source';
import { GusDatabase } from '../schema';

const dir = mkdtempSync(join(tmpdir(), 'gus-mep-refusals-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const original = unzipSync(new Uint8Array(readFileSync(mepFixture('14'))));
const data = () => JSON.parse(strFromU8(original['data.json']!)) as { tables: Record<string, Record<string, unknown>[]> } & Record<string, unknown>;
/** The fixture with data.json (or other entries) replaced. */
const zipWith = (changes: Record<string, Uint8Array | null>) => {
  const files: Record<string, Uint8Array> = { ...original };
  for (const [name, bytes] of Object.entries(changes)) {
    if (bytes) files[name] = bytes;
    else delete files[name];
  }
  return zipSync(files);
};
const withData = (change: (d: ReturnType<typeof data>) => unknown) => {
  const d = data();
  const replaced = change(d);
  return zipWith({ 'data.json': strToU8(typeof replaced === 'string' ? replaced : JSON.stringify(replaced ?? d)) });
};

/** One flipped byte inside data.json's compressed bytes: the zip opens, the data doesn't inflate. */
function damagedDeflate(): Uint8Array {
  const zip = zipSync({ 'data.json': [original['data.json']!, { level: 9 }] });
  zip[60]! ^= 0xff;
  zip[61]! ^= 0xff;
  return zip;
}

/** A case's problem, or [reference, storage core] where they deliberately differ. */
type Expected = string | [string, string];
const cases: [string, () => Uint8Array, Expected][] = [
  ['not a zip', () => strToU8('not a zip at all'), 'not-a-mep-backup'],
  ['no data.json', () => zipWith({ 'data.json': null }), 'not-a-mep-backup'],
  ['another format', () => withData((d) => ({ ...d, format: 'something-else' })), 'not-a-mep-backup'],
  ['data.json not an object', () => withData(() => '[1, 2, 3]'), 'not-a-mep-backup'],
  ['format version 2', () => withData((d) => ({ ...d, formatVersion: 2 })), 'unsupported-format'],
  ['schema 15', () => withData((d) => ({ ...d, schemaVersion: 15 })), 'newer-schema'],
  ['schema 0', () => withData((d) => ({ ...d, schemaVersion: 0 })), 'newer-schema'],
  ['schema as text', () => withData((d) => ({ ...d, schemaVersion: '14' })), 'newer-schema'],
  ['schema missing', () => withData(({ schemaVersion: _, ...d }) => d), 'newer-schema'],
  ['truncated data.json', () => withData((d) => JSON.stringify(d).slice(0, 5000)), 'damaged'],
  ['tables not an object', () => withData((d) => ({ ...d, tables: [] })), 'damaged'],
  ['a v14 table not a list', () => withData((d) => ({ ...d, tables: { ...d.tables, components: { not: 'a list' } } })), 'damaged'],
  ['a row without its id', () => withData((d) => ({ ...d, tables: { ...d.tables, ingredients: [...d.tables.ingredients!, { name: 'no id' }] } })), 'missing-key'],
  ['a setting without its key', () => withData((d) => ({ ...d, tables: { ...d.tables, settings: [{ value: 1 }] } })), 'missing-key'],
  ['a row that isn’t an object', () => withData((d) => ({ ...d, tables: { ...d.tables, ingredients: [...d.tables.ingredients!, 'text' as never] } })), 'missing-key'],
  ['a row that is a list', () => withData((d) => ({ ...d, tables: { ...d.tables, ingredients: [...d.tables.ingredients!, ['id'] as never] } })), 'missing-key'],
  ['a null row', () => withData((d) => ({ ...d, tables: { ...d.tables, ingredients: [...d.tables.ingredients!, null as never] } })), 'missing-key'],
  ['an id that isn’t text', () => withData((d) => ({ ...d, tables: { ...d.tables, ingredients: [...d.tables.ingredients!, { id: 5 }] } })), 'missing-key'],
  ['a photo missing from the zip', () => zipWith({ [String(data().tables.media![0]!.file)]: null }), 'missing-media'],
  // The reference reader inflates the whole zip first and calls any failure unopenable;
  // the core reads entry by entry, so it can say which part is damaged. Both refuse.
  ['damaged compressed data', damagedDeflate, ['not-a-mep-backup', 'damaged']],
];

describe('the storage core refuses what the reference reader refuses', () => {
  it.each(cases)('%s', async (name, make, expected) => {
    const [problem, nativeProblem] = typeof expected === 'string' ? [expected, expected] : expected;
    const bytes = make();
    const path = join(dir, `${name.replace(/\W+/g, '-')}.zip`);
    writeFileSync(path, bytes);

    const reference = await readMepExport(bytes).then(
      () => null,
      (e: unknown) => (e instanceof MepImportError ? e.problem : `threw ${String(e)}`),
    );
    expect(reference, 'reference reader').toBe(problem);

    const scratch = `gus-staging-refusal-${crypto.randomUUID()}`;
    const native = await readMepExportNative(path, scratch).then(
      () => null,
      (e: unknown) => (e instanceof MepImportError ? e.problem : `threw ${String(e)}`),
    );
    expect(native, 'storage core').toBe(nativeProblem);

    // The caller drops the scratch database; nothing else was made.
    await GusDatabase.delete(scratch);
    expect((await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-refusal-'))).toEqual([]);
  });
});

/**
 * The key check moved into the core (F2 W4 review B2); the refusal is still
 * TypeScript's: the same problem and the same words, naming the first table in
 * Mep's own order, whichever comes first in the file, and a damaged table
 * earlier in that order is still named before a keyless one.
 */
describe('the core’s key check refuses in the reference reader’s order and words', () => {
  const both = async (name: string, bytes: Uint8Array) => {
    const path = join(dir, `${name}.zip`);
    writeFileSync(path, bytes);
    const said = (e: unknown) => (e instanceof MepImportError ? `${e.problem}: ${e.message}` : `threw ${String(e)}`);
    const reference = await readMepExport(bytes).then(() => 'read', said);
    const scratch = `gus-staging-refusal-${crypto.randomUUID()}`;
    const native = await readMepExportNative(path, scratch).then(() => 'read', said);
    await GusDatabase.delete(scratch);
    return { reference, native };
  };
  const reorder = (tables: Record<string, unknown>, first: string) => ({ [first]: tables[first], ...Object.fromEntries(Object.entries(tables).filter(([k]) => k !== first)) });

  it.each([
    ['keyless in two tables, the later one first in the file', (d: ReturnType<typeof data>) => ({ ...d, tables: reorder({ ...d.tables, ingredients: [{ name: 'no id' }], settings: [{ value: 1 }] }, 'settings') })],
    ['a damaged table before a keyless one', (d: ReturnType<typeof data>) => ({ ...d, tables: { ...d.tables, components: { not: 'a list' }, settings: [{ value: 1 }] } })],
    ['a keyless table before a damaged one', (d: ReturnType<typeof data>) => ({ ...d, tables: { ...d.tables, kitchens: [{ name: 'no id' }], settings: { not: 'a list' } } })],
  ])('%s', async (name, change) => {
    const { reference, native } = await both(name.replace(/\W+/g, '-'), withData(change as never));
    expect(reference).not.toBe('read');
    expect(native).toBe(reference);
  });

  it('a well-formed export is read, and every row keeps its key', async () => {
    const { reference, native } = await both('well-formed', zipWith({}));
    expect([reference, native]).toEqual(['read', 'read']);
  });
});
