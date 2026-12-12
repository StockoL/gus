// The Windows program as built and as packaged (D165 obligation 3).
//
// Tauri's bundler writes a bundle-type marker into the program it packs: the
// text `__TAURI_BUNDLE_TYPE_VAR_UNK` becomes `__TAURI_BUNDLE_TYPE_VAR_NSS` in
// the copy inside the NSIS installer, and the file left in target/release
// keeps `UNK`. So the installed gus.exe differs from the built one in exactly
// those three bytes. A build record carries both hashes and that relationship,
// and `compareInstalled` says which one an installed program matches.

import crypto from 'node:crypto';

const MARKER = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_');
const UNKNOWN = Buffer.from('UNK');
const NSIS = Buffer.from('NSS');

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** Offset of the three marker bytes, or -1. Refuses a program with the marker more than once. */
export function markerOffset(bytes) {
  const at = bytes.indexOf(MARKER);
  if (at < 0) return -1;
  if (bytes.indexOf(MARKER, at + 1) >= 0) throw new Error('the bundle-type marker appears more than once');
  return at + MARKER.length;
}

/** The bytes the NSIS installer packs for a built program. */
export function packagedBytes(built) {
  const at = markerOffset(built);
  if (at < 0) throw new Error('the program has no bundle-type marker');
  const value = built.subarray(at, at + 3);
  if (!value.equals(UNKNOWN) && !value.equals(NSIS)) throw new Error(`unexpected bundle type "${value.toString('latin1')}"`);
  const out = Buffer.from(built);
  NSIS.copy(out, at);
  return out;
}

/** The record entry for a built Windows program. */
export function programRecord(built) {
  const at = markerOffset(built);
  const packaged = packagedBytes(built);
  return {
    file: 'gus.exe',
    bytes: built.length,
    built: { sha256: sha256(built), bundleType: built.subarray(at, at + 3).toString('latin1') },
    packaged: { sha256: sha256(packaged), bundleType: 'NSS' },
    relationship: `Identical except the three bundle-type bytes at offset ${at} (Tauri writes "NSS" into the copy it packs). The installed gus.exe should match "packaged".`,
    markerOffset: at,
  };
}

/**
 * Compares an installed program with a record's `program` entry: "packaged"
 * (expected), "built", or "neither", with whether it differs only at the marker.
 */
export function compareInstalled(installed, program) {
  const hash = sha256(installed);
  if (hash === program.packaged?.sha256) return { matches: 'packaged', sha256: hash };
  if (hash === program.built?.sha256 || hash === program.sha256) return { matches: 'built', sha256: hash };
  let onlyMarker = false;
  try {
    onlyMarker = installed.length === program.bytes && sha256(packagedBytes(installed)) === program.packaged?.sha256;
  } catch {
    onlyMarker = false;
  }
  return { matches: 'neither', sha256: hash, differsOnlyAtMarker: onlyMarker };
}
