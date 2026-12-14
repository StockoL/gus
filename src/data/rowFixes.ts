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

const FIXES: { version: number; table: string; fix: (row: Row) => Row }[] = [
  { version: 3, table: 'formulations', fix: fixFormulationV3 },
  { version: 7, table: 'formulations', fix: fixFormulationV7 },
  { version: 7, table: 'formulationChoices', fix: fixChoiceV7 },
];

/** Brings rows from a backup at `fromVersion` up to the current schema. Copies; the input is left alone. */
export function upgradeRows(table: string, rows: readonly unknown[], fromVersion: number): unknown[] {
  const fixes = FIXES.filter((f) => f.table === table && f.version > fromVersion);
  if (fixes.length === 0) return [...rows];
  return rows.map((row) => fixes.reduce((r, f) => f.fix(r), structuredClone(row) as Row));
}
