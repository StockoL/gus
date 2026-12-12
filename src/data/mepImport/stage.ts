/**
 * Writing an import candidate into a STAGING database, and checking it there
 * (GUS_MIGRATION §3 steps 5–6, §8.2). The working notebook isn't touched.
 * Records are stamped with the working installation's device identity, so
 * every imported change names a real device (D121); original Mep timestamps
 * are kept.
 *
 * Bounded (F2 W2): the mapping hands its output here a batch at a time
 * (`stagingSink`), each batch stamped and written as one commit; media rows
 * point at bytes the core already put in the content store; checking reads
 * staging back in batches (counts from the core, integrity in pieces, files
 * hashed by the core). Nothing here holds the whole candidate.
 */

import { rebuildIndexesInBatches } from '../indexes';
import { checkIntegrity, type IntegrityProblem } from '../integrity';
import { checkBlobFiles } from '../mediaStore';
import { stampNew } from '../records';
import type { DeviceMeta, GusDatabase, NotebookMeta } from '../schema';
import { engine } from '../store/engine';
import type { ImportedMedia, MappingSink, MappingSummary } from './map';
import { NAMESPACE } from './uuidv5';
import type { MepMediaInfo } from './source';

/** Writes the candidate's identity; staging must be empty. */
export async function beginCandidate(staging: GusDatabase, identity: { notebook: NotebookMeta; device: DeviceMeta }): Promise<void> {
  await staging.meta.bulkPut([
    { key: 'notebook', value: identity.notebook },
    { key: 'device', value: identity.device },
  ]);
}

/**
 * Where the mapping's batches go: stamped and added to staging, one commit a batch.
 *
 * F2-6 (Option A): the mechanical records are made by the core, so their rows
 * don't travel to it whole. Import-map entries go as compact entries (the core
 * makes each id as uuidv5.ts does, and stamps it); tables kept whole are kept
 * by the core straight from the scratch database (`keepWhole`). `native:
 * false` keeps everything in TypeScript: the reference path the tests compare with.
 */
export function stagingSink(staging: GusDatabase, runId: string, options: { native?: boolean } = {}): MappingSink {
  const native = options.native ?? true;
  const add = async (table: string, rows: { id: string }[]) => {
    if (rows.length) await staging.table(table).bulkAdd(await stampNew(staging, rows as never));
  };
  return {
    records: (table, rows) => add(table, rows),
    legacy: (rows) => add('legacyRecords', rows.map((l) => ({ ...l, importRunId: runId }))),
    importMap: async (rows) => {
      if (!native) return add('importMap', rows.map((m) => ({ ...m, importRunId: runId })));
      if (rows.length) await engine().mepImportMap({ staging: staging.name, runId, namespace: NAMESPACE, rows: rows.map((m) => [m.mepTable, m.mepId, m.gusKind, m.gusId, m.element]) });
    },
    ...(native ? { keepWhole: (request) => engine().mepKeepWhole({ ...request, staging: staging.name, runId }) } : {}),
  };
}

/**
 * Media: one `blobs` row per distinct file and every Mep media row as its own
 * record. The bytes are already in the content store (the core streamed them
 * there while reading the export); the reference source's bytes are stored
 * here through the core, one file at a time.
 */
export async function stageMedia(staging: GusDatabase, files: readonly MepMediaInfo[], media: readonly ImportedMedia[]): Promise<void> {
  const now = new Date().toISOString();
  const seen = new Set<string>();
  let blobRows: { hash: string; size: number; type: string; createdAt: string }[] = [];
  for (const m of files) {
    if (seen.has(m.hash)) continue;
    seen.add(m.hash);
    if (m.bytes) await engine().putBlob(m.bytes);
    blobRows.push({ hash: m.hash, size: m.size, type: m.type, createdAt: now });
    if (blobRows.length >= 500) {
      await staging.blobs.bulkPut(blobRows as never);
      blobRows = [];
    }
  }
  if (blobRows.length) await staging.blobs.bulkPut(blobRows as never);
  const dates = new Map(files.map((f) => [f.id, f]));
  for (let i = 0; i < media.length; i += 500) {
    const rows = media.slice(i, i + 500).map((m) => {
      const source = dates.get(m.id);
      return { id: m.id, blobHash: m.hash, type: m.type, size: m.size, restriction: m.restriction, inherentlyWorkplace: m.inherentlyWorkplace, original: false, createdAt: source?.createdAt || undefined, updatedAt: source?.updatedAt || undefined };
    });
    await staging.table('mediaRecords').bulkAdd(await stampNew(staging, rows as never));
  }
}

/** The derived indexes, rebuilt from staging a formulation and a dish at a time. */
export async function finishCandidate(staging: GusDatabase): Promise<void> {
  await rebuildIndexesInBatches(staging);
}

export interface CandidateCheck {
  integrity: IntegrityProblem[];
  counts: { table: string; expected: number; found: number }[];
  media: { id: string; problem: string }[];
}

/** Integrity (deep), counts against the mapping, every media record's bytes by hash and size. */
export async function verifyCandidate(staging: GusDatabase, summary: Pick<MappingSummary, 'created' | 'media'>): Promise<CandidateCheck> {
  const counts: CandidateCheck['counts'] = [];
  for (const [table, n] of Object.entries(summary.created)) {
    // Counted by the core: no rows come into the page.
    const { count: found } = await engine().count(staging.name, table);
    if (found !== n) counts.push({ table, expected: n, found });
  }
  const media: CandidateCheck['media'] = [];
  // Hashed by the storage core, streamed, a batch of files at a time: no bytes come into the page.
  for (let i = 0; i < summary.media.length; i += 500) {
    const part = summary.media.slice(i, i + 500);
    const files = await checkBlobFiles([...new Set(part.map((m) => m.hash))], { deep: true });
    const rows = await staging.blobs.bulkGet(part.map((m) => m.hash));
    part.forEach((m, j) => {
      const blob = rows[j];
      const file = files.get(m.hash);
      if (!blob || !file || file.size === null) media.push({ id: m.id, problem: 'bytes missing' });
      else if (blob.size !== m.size || file.size !== m.size) media.push({ id: m.id, problem: 'size differs' });
      else if (file.intact === false) media.push({ id: m.id, problem: 'bytes don’t match their hash' });
    });
  }
  return { integrity: await checkIntegrity(staging, { deep: true }), counts, media };
}
