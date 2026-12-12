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
