/**
 * Writing an import candidate into a STAGING database, and checking it there
 * (GUS_MIGRATION §3 steps 5–6, §8.2). The working notebook isn't touched.
 * Records are stamped with the working installation's device identity, so
 * every imported change names a real device (D121); original Mep timestamps
 * are kept.
 */

import { rebuildIndexes } from '../indexes';
import { checkIntegrity, type IntegrityProblem } from '../integrity';
import { checkBlobFiles } from '../mediaStore';
import { stampNew } from '../records';
import type { DeviceMeta, GusDatabase, NotebookMeta } from '../schema';
import type { MepBackup } from './legacy/readMepExport';
import type { MappingResult } from './map';

/** Writes the mapped records, media, legacy rows and import map. Staging must be empty. */
export async function writeCandidate(staging: GusDatabase, backup: MepBackup, mapping: MappingResult, identity: { notebook: NotebookMeta; device: DeviceMeta }, runId: string): Promise<void> {
  await staging.meta.bulkPut([
    { key: 'notebook', value: identity.notebook },
    { key: 'device', value: identity.device },
  ]);
  const r = mapping.records;
  const tables: [string, { id: string }[]][] = [
    ['kitchens', r.kitchens],
    ['listValues', r.listValues],
    ['ingredients', r.ingredients],
    ['suppliers', r.suppliers],
    ['products', r.products],
    ['preparations', r.preparations],
    ['sources', r.sources],
    ['formulations', r.formulations],
    ['formulationRevisions', r.formulationRevisions],
    ['formulationChoiceSuggestions', r.formulationChoiceSuggestions],
    ['dishes', r.dishes],
    ['dishLines', r.dishLines],
    ['legacyRecords', mapping.legacy.map((l) => ({ ...l, importRunId: runId }))],
    ['importMap', mapping.importMap.map((m) => ({ ...m, importRunId: runId }))],
  ];
  for (const [name, rows] of tables) {
    if (!rows.length) continue;
    await staging.table(name).bulkAdd(await stampNew(staging, rows as never));
  }
  // Media: the bytes once per hash, and every Mep media row as its own record.
  const bytesByHash = new Map(backup.media.map((m) => [m.hash, m]));
  const now = new Date().toISOString();
  await staging.blobs.bulkPut([...bytesByHash.values()].map((m) => ({ hash: m.hash, blob: new Blob([m.bytes as Uint8Array<ArrayBuffer>], { type: m.type }), size: m.size, type: m.type, createdAt: now })));
  const mediaRows = mapping.media.map((m) => {
    const source = backup.media.find((b) => b.id === m.id);
    return { id: m.id, blobHash: m.hash, type: m.type, size: m.size, restriction: m.restriction, inherentlyWorkplace: m.inherentlyWorkplace, original: false, createdAt: source?.createdAt || undefined, updatedAt: source?.updatedAt || undefined };
  });
  if (mediaRows.length) await staging.table('mediaRecords').bulkAdd(await stampNew(staging, mediaRows as never));
  await rebuildIndexes(staging);
}

export interface CandidateCheck {
  integrity: IntegrityProblem[];
  counts: { table: string; expected: number; found: number }[];
  media: { id: string; problem: string }[];
}

/** Integrity (deep), counts against the mapping, every media record's bytes by hash and size. */
export async function verifyCandidate(staging: GusDatabase, mapping: MappingResult): Promise<CandidateCheck> {
  const expected: Record<string, number> = {
    ...Object.fromEntries(Object.entries(mapping.records).map(([name, rows]) => [name, rows.length])),
    mediaRecords: mapping.media.length,
    legacyRecords: mapping.legacy.length,
    importMap: mapping.importMap.length,
  };
  const counts: CandidateCheck['counts'] = [];
  for (const [table, n] of Object.entries(expected)) {
    const found = await staging.table(table).count();
    if (found !== n) counts.push({ table, expected: n, found });
  }
  const media: CandidateCheck['media'] = [];
  // Hashed by the storage core, streamed: the staged bytes aren't read back into the page.
  const files = await checkBlobFiles([...new Set(mapping.media.map((m) => m.hash))], { deep: true });
  for (const m of mapping.media) {
    const blob = await staging.blobs.get(m.hash);
    const file = files.get(m.hash);
    if (!blob || !file || file.size === null) media.push({ id: m.id, problem: 'bytes missing' });
    else if (blob.size !== m.size || file.size !== m.size) media.push({ id: m.id, problem: 'size differs' });
    else if (file.intact === false) media.push({ id: m.id, problem: 'bytes don’t match their hash' });
  }
  return { integrity: await checkIntegrity(staging, { deep: true }), counts, media };
}
