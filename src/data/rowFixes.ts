/**
 * Row fixes per schema version, shared by the database upgrade (schema.ts) and
 * by restoring a backup made at an earlier schema (restoreBackup.ts), so both
 * paths give the same rows. Pure. A released version's fix is never edited;
 * a later change is a new version with its own fix.
 *
 * Fixes are deterministic and don't touch change metadata (vv, dot): every
 * device that upgrades the same row gets the same result, so there's nothing
 * to reconcile (D121).
 */

type Row = Record<string, unknown>;

/**
 * v3 (D123): `personalPractice` on formulations. Never inferred from the
 * disclosure restriction or from derivation. Only preserved Mep provenance can
 * establish it: a formulation recorded in Mep as "Mine" is the chef's practice.
 * Everything else is not recorded (null), never "no". A row that already has
 * the field keeps it, so repeating the fix changes nothing.
 */
export function fixFormulationV3(row: Row): Row {
  if ('personalPractice' in row) return row;
  const legacy = row.legacy as { sourceCategory?: unknown } | null | undefined;
  row.personalPractice = legacy?.sourceCategory === 'mine' ? true : null;
  return row;
}

/**
 * v7 (D169): the retired legacy field. A formulation whose field records
 * nothing (null, or every part empty) loses it here. One that records
 * something keeps it for the v7 upgrade (upgrades/v7.ts), which turns it into a
 * source as a recorded change; this fix never discards information.
 */
export function fixFormulationV7(row: Row): Row {
  if (!('legacy' in row)) return row;
  const legacy = row.legacy as Record<string, unknown> | null;
  if (legacy === null || legacy === undefined || Object.values(legacy).every((v) => v === null || v === undefined || v === '')) delete row.legacy;
  return row;
}

/** v7 (D169): every choice made before v7 was the chef's. */
export function fixChoiceV7(row: Row): Row {
  if (!('madeBy' in row)) row.madeBy = 'chef';
  return row;
}

/**
 * v8 (W5.7): ingredients, products, suppliers, dishes and menus can be archived.
 * Everything before v8 was in use: `archivedAt` null. A row that has it keeps it.
 */
export function fixArchivedV8(row: Row): Row {
  if (!('archivedAt' in row)) row.archivedAt = null;
  return row;
}

/** The tables v8's fix applies to. */
export const ARCHIVABLE_V8 = ['ingredients', 'products', 'suppliers', 'dishes', 'menus'] as const;

/**
 * v11 (F3): media records say where they came from. Everything before v11 is
 * `unknown` (it was never recorded), with no file name, an unknown capture
 * time and no derivatives. A row that has them keeps them.
 */
export function fixMediaV11(row: Row): Row {
  if (!('origin' in row)) row.origin = 'unknown';
  if (!('filename' in row)) row.filename = null;
  if (!('capturedAt' in row)) row.capturedAt = null;
  if (!('derivatives' in row)) row.derivatives = [];
  return row;
}

const FIXES: { version: number; table: string; fix: (row: Row) => Row }[] = [
  { version: 3, table: 'formulations', fix: fixFormulationV3 },
  { version: 7, table: 'formulations', fix: fixFormulationV7 },
  { version: 7, table: 'formulationChoices', fix: fixChoiceV7 },
  ...ARCHIVABLE_V8.map((table) => ({ version: 8, table, fix: fixArchivedV8 })),
  { version: 11, table: 'mediaRecords', fix: fixMediaV11 },
];

/** The tables with a row fix after `fromVersion`: those a restore of an older backup must go through. */
export function tablesWithFixes(fromVersion: number): string[] {
  return [...new Set(FIXES.filter((f) => f.version > fromVersion).map((f) => f.table))];
}

/** Brings rows from a backup at `fromVersion` up to the current schema. Copies; the input is left alone. */
export function upgradeRows(table: string, rows: readonly unknown[], fromVersion: number): unknown[] {
  const fixes = FIXES.filter((f) => f.table === table && f.version > fromVersion);
  if (fixes.length === 0) return [...rows];
  return rows.map((row) => fixes.reduce((r, f) => f.fix(r), structuredClone(row) as Row));
}
