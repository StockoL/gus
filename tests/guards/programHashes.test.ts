// Built and packaged program hashes (D165 obligation 3; scripts/programHashes.mjs).
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs build script without types
import { compareInstalled, packagedBytes, programRecord } from '../../scripts/programHashes.mjs';

const program = (type: string) => Buffer.concat([Buffer.from('MZ head '), Buffer.from(`__TAURI_BUNDLE_TYPE_VAR_${type}`), Buffer.from(' tail')]);

describe('program hashes', () => {
  it('records built and packaged hashes that differ only in the marker', () => {
    const r = programRecord(program('UNK'));
    expect(r.built.bundleType).toBe('UNK');
    expect(r.packaged.sha256).not.toBe(r.built.sha256);
    expect(packagedBytes(program('UNK')).equals(program('NSS'))).toBe(true);
  });
  it('says which an installed program matches', () => {
    const r = programRecord(program('UNK'));
    expect(compareInstalled(program('NSS'), r).matches).toBe('packaged');
    expect(compareInstalled(program('UNK'), r).matches).toBe('built');
    const other = compareInstalled(program('XYZ'), r);
    expect(other.matches).toBe('neither');
  });
  it('refuses a program without the marker or with it twice', () => {
    expect(() => programRecord(Buffer.from('MZ nothing'))).toThrow();
    expect(() => programRecord(Buffer.concat([program('UNK'), program('UNK')]))).toThrow(/more than once/);
  });
});
