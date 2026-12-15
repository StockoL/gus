/**
 * Schema v7 (D169): retiring Mep compatibility without losing what was in
 * force or where formulations came from. Synthetic notebooks only.
 *
 *  - an ordinary native v6 notebook upgrades with nothing made;
 *  - a v6 notebook holding Mep-derived records keeps every effective
 *    resolution, as choices marked as the upgrade's, never the chef's;
 *  - historical revisions, provenance and restrictions are kept;
 *  - an older Gus backup restores through the same upgrade;
 *  - an upgrade interrupted before its commit leaves the v6 notebook as it was;
 *  - identity and change metadata stay sound;
 *  - media cleanup after the retired tables go stays conservative.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../backup/restoreBackup';
import { restoreBackupFile } from '../backup/fileBackup';
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, DATA_FILE, MANIFEST_FILE, mediaPath, type BackupManifest } from '../backup/format';
import { loadCulinaryData } from '../culinary';
import { addMedia, collectUnreferencedBlobs, sha256Hex } from '../mediaStore';
import { ensureNotebook, stampNew } from '../records';
import { GusDatabase, RECORD_TABLES, RETIRED_TABLES_V7, SCHEMA_VERSION, type DeviceMeta, type NotebookMeta } from '../schema';
import { engine } from '../store/engine';
import { emptyDatabase, expectIntegrity, failNextCommit, syntheticImage } from '../testing';
import { resolveInForce } from '../../domain/formulations/inForce';
import { readLine } from '../../domain/quantity/read';
import { planV7, UPGRADE_REPORT, v6InForce } from './v7';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
const dir = mkdtempSync(join(tmpdir(), 'gus-v7-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Row = Record<string, unknown>;
const K1 = 'kitchen-1';
const K2 = 'kitchen-2';
const legacy = (sourceCategory: string | null, readiness: string | null = null, attributionText: string | null = null) => ({ sourceCategory, readiness, attributionText });

/** A formulation row as schema 6 stored it. */
function formulation(id: string, preparationId: string, extra: Row = {}): Row & { id: string } {
  return {
    id,
    preparationId,
    name: '',
    restriction: 'unknown',
    kitchenId: null,
    personalPractice: null,
    sourceRefs: [],
    derivedFrom: null,
    development: null,
    labelIds: [],
    note: '',
    batchLimit: null,
    adoptedRevisionId: `${id}-r1`,
    archivedAt: null,
    legacy: null,
    ...extra,
  };
}

function revision(formulationId: string, extra: Row = {}): Row & { id: string } {
  return {
    id: `${formulationId}-r1`,
    aggregateId: formulationId,
    formulationId,
    number: 1,
    parentRevisionId: null,
    changeKind: 'import',
    changeNote: '',
    adoptedAt: '2025-03-01T10:00:00.000Z',
    adoptedBy: null,
    uncertainties: [],
    content: { groups: [{ id: `${formulationId}-g1`, name: null, lines: [] }], steps: [], doneWhen: [], storageAndUse: [] },
    yield: { quantity: readLine('yield 1l').quantity, provenance: 'mep-variation-level', note: '' },
    savedAt: '2025-03-01T10:00:00.000Z',
    ...extra,
  };
}

const choice = (id: string, contextId: string, preparationId: string, formulationId: string): Row & { id: string } => ({ id, contextKind: 'kitchen', contextId, preparationId, formulationId, chosenAt: '2025-03-02T10:00:00.000Z' });

/**
 * The Mep-derived notebook, as a v6 Gus notebook held it after a Mep import.
 * Each preparation exercises one way the retired rule could decide.
 */
const MEP_DERIVED = {
  kitchens: [
    { id: K1, name: 'Example Kitchen', archived: false },
    { id: K2, name: 'Example Bistro', archived: false },
  ],
  preparations: ['p-house', 'p-mine', 'p-idea', 'p-several', 'p-stale-choice', 'p-chosen', 'p-blank-legacy', 'p-native'].map((id) => ({ id, name: id, aliases: [], typeId: null, tagIds: [], archivedAt: null })),
  formulations: [
    // The retired rule alone put this in force in K1.
    formulation('f-house', 'p-house', { kitchenId: K1, restriction: 'workplace', legacy: legacy('house', 'ready', 'Head chef, 2024') }),
    // "Mine": personal practice (v3), in force in every kitchen through the personal tier.
    formulation('f-mine', 'p-mine', { personalPractice: true, restriction: 'personal', legacy: legacy('mine') }),
    // An idea: never in force automatically, before or after.
    formulation('f-idea', 'p-idea', { kitchenId: K1, legacy: legacy('idea', 'draft') }),
    // Two eligible in K1 before: unresolved before, so nothing to keep.
    formulation('f-several-own', 'p-several', { kitchenId: K1, development: 'established' }),
    formulation('f-several-mep', 'p-several', { kitchenId: K1, legacy: legacy('house') }),
    // The chef's choice no longer applied (archived); the retired rule decided.
    formulation('f-stale-old', 'p-stale-choice', { kitchenId: K1, archivedAt: '2025-04-01T10:00:00.000Z', legacy: legacy('house') }),
    formulation('f-stale-mep', 'p-stale-choice', { kitchenId: K1, legacy: legacy('book') }),
    // The chef chose it: the choice decides, before and after.
    formulation('f-chosen', 'p-chosen', { kitchenId: K1, legacy: legacy('house') }),
    // A legacy field that records nothing still counted as Mep for the rule.
    formulation('f-blank', 'p-blank-legacy', { kitchenId: K2, legacy: legacy(null) }),
    // Made in Gus: untouched.
    formulation('f-native', 'p-native', { kitchenId: K1, development: 'established', restriction: 'personal' }),
    // Deleted, with provenance: it stays deleted and keeps its provenance.
    formulation('f-deleted', 'p-house', { kitchenId: K2, legacy: legacy('house') }),
  ],
  choices: [choice('c-stale', K1, 'p-stale-choice', 'f-stale-old'), choice('c-chosen', K1, 'p-chosen', 'f-chosen')],
  suggestions: [{ id: 's-1', contextId: K1, preparationId: 'p-several', formulationId: 'f-several-mep', origin: 'mep-import' }],
};

/** A v6 notebook with the Mep-derived records, written as a v6 build wrote them. */
async function v6Notebook(name: string, withMep: boolean): Promise<{ mediaHash: string }> {
  const db = new GusDatabase(name, { maxVersion: 6 });
  await db.open();
  await ensureNotebook(db);
  const mediaId = await addMedia(db, syntheticImage(7));
  const mediaHash = (await db.mediaRecords.get(mediaId))!.blobHash;
  const formulations = withMep ? MEP_DERIVED.formulations : MEP_DERIVED.formulations.filter((f) => f.id === 'f-native');
  const tables: [string, (Row & { id: string })[]][] = [
    ['kitchens', MEP_DERIVED.kitchens],
    ['preparations', MEP_DERIVED.preparations],
    ['formulations', formulations.map((f) => ({ ...f, aggregateId: f.id }))],
    ['formulationRevisions', formulations.map((f) => revision(f.id as string, f.id === 'f-native' ? { changeKind: 'initial', yield: null } : {}))],
  ];
  if (withMep) {
    tables.push(
      ['formulationChoices', MEP_DERIVED.choices],
      ['formulationChoiceSuggestions', MEP_DERIVED.suggestions],
      ['legacyRecords', [{ id: 'l-1', importRunId: 'run-1', sourceTable: 'photos', sourceId: '1', reason: 'no-equivalent', temporary: false, data: { mediaId }, related: { kind: 'media', id: mediaId }, restriction: 'workplace', state: 'unreviewed', resolution: '' }]],
      ['importMap', [{ id: 'm-1', importRunId: 'run-1', mepTable: 'components', mepId: '1', gusKind: 'formulation', gusId: 'f-house', element: null }]],
    );
  } else {
    tables.push(['formulationChoices', [choice('c-native', K1, 'p-native', 'f-native')]]);
  }
  for (const [table, rows] of tables) await db.table(table).bulkAdd(await stampNew(db, rows as never));
  if (withMep) {
    const deleted = (await db.formulations.get('f-deleted'))!;
    await db.formulations.put({ ...deleted, deletedAt: '2025-05-01T10:00:00.000Z', deletedBy: deleted.dot });
  }
  db.close();
  return { mediaHash };
}

async function rowsOf(name: string, maxVersion: number): Promise<Record<string, Row[]>> {
  const db = new GusDatabase(name, { maxVersion });
  await db.open();
  const out: Record<string, Row[]> = {};
  // Tables added after the version being read (F3's captures) don't exist there yet: empty.
  const declared = new Set(db.tables.map((t) => t.name));
  for (const table of [...RECORD_TABLES, ...(maxVersion < 7 ? RETIRED_TABLES_V7 : [])]) out[table] = declared.has(table) ? ((await db.table(table).toArray()) as Row[]) : [];
  out.meta = (await db.meta.toArray()) as unknown as Row[];
  db.close();
  return out;
}

/** In force in each kitchen for each preparation, by the v6 rule, from v6 rows. */
function v6Results(rows: Record<string, Row[]>): Map<string, string | null> {
  const live = (r: Row[]) => r.filter((x) => !x.deletedAt);
  const out = new Map<string, string | null>();
  for (const p of rows.preparations!) for (const k of [K1, K2]) out.set(`${k}/${p.id as string}`, v6InForce(p.id as string, k, live(rows.formulations!) as never, live(rows.formulationChoices!) as never));
  return out;
}

async function v7Results(db: GusDatabase): Promise<Map<string, string | null>> {
  const data = await loadCulinaryData(db);
  const out = new Map<string, string | null>();
  for (const p of await db.preparations.toArray())
    for (const k of [K1, K2]) {
      const r = resolveInForce(p.id, [k], data);
      out.set(`${k}/${p.id}`, r.status === 'resolved' ? r.formulationId : null);
    }
  return out;
}

async function openCurrent(name: string): Promise<GusDatabase> {
  const db = new GusDatabase(name);
  opened.push(db);
  await db.open();
  return db;
}

/** Opens `name` at the current schema, recording the tables its upgrade commit removes. */
async function openWatchingDrops(name: string): Promise<{ db: GusDatabase; dropped: string[] }> {
  const { setEngine } = await import('../store/engine');
  const real = engine();
  const dropped: string[] = [];
  setEngine(
    new Proxy(real, {
      get(target, prop) {
        if (prop === 'commit')
          return (n: string, commit: { writes: { op: string; table: string }[]; setVersion?: number }) => {
            if (n === name && commit.setVersion) dropped.push(...commit.writes.filter((w) => w.op === 'drop').map((w) => w.table));
            return real.commit(n, commit as never);
          };
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    }),
  );
  try {
    return { db: await openCurrent(name), dropped };
  } finally {
    setEngine(real);
  }
}

describe('an ordinary native v6 notebook', () => {
  it('upgrades with nothing made: choices are the chef’s, no source, no record changed, retired tables removed', async () => {
    const name = `gus-unit-v7-native-${crypto.randomUUID()}`;
    await v6Notebook(name, false);
    const before = await rowsOf(name, 6);
    const { db, dropped } = await openWatchingDrops(name);
    expect(db.verno).toBe(SCHEMA_VERSION);
    // Removed in the upgrade's own commit (the storage core's kill tests show it's all or nothing).
    expect(dropped.sort()).toEqual([...RETIRED_TABLES_V7].sort());
    expect((await db.meta.get(UPGRADE_REPORT))?.value).toMatchObject({ choicesKept: 0, sourcesMade: 0, newlyResolved: [], noKitchenChanges: [] });
    const choices = await db.formulationChoices.toArray();
    expect(choices.map((c) => [c.id, c.madeBy])).toEqual([['c-native', 'chef']]);
    expect(await db.sources.count()).toBe(0);
    // Content and change metadata as they were, apart from the field the row fixes settle.
    for (const table of ['formulations', 'formulationRevisions', 'kitchens', 'preparations', 'mediaRecords'] as const) {
      const after = (await db.table(table).toArray()) as Row[];
      expect(after, table).toEqual(before[table]!.map((r) => {
        const { legacy: _, ...rest } = r;
        return table === 'formulations' ? rest : r;
      }));
    }
    expect((await db.formulationChoices.toArray()).map(({ madeBy: _, ...c }) => c)).toEqual(before.formulationChoices);
    expect(await db.meta.get('device')).toEqual(before.meta!.find((m) => m.key === 'device'));
    await expectIntegrity(db);
  });
});

describe('a v6 notebook with Mep-derived records', () => {
  it('keeps every effective resolution, as choices the upgrade made, never as the chef’s', async () => {
    const name = `gus-unit-v7-mep-${crypto.randomUUID()}`;
    await v6Notebook(name, true);
    const before = await rowsOf(name, 6);
    const expected = v6Results(before);
    const db = await openCurrent(name);
    // Every formulation that was in force still is. The one exception can't be kept: two could be
    // in force in K1 before (undecided); without the retired rule only the established one can.
    expect(expected.get(`${K1}/p-several`)).toBeNull();
    expect(await v7Results(db)).toEqual(new Map([...expected, [`${K1}/p-several`, 'f-several-own']]));
    expect((await db.meta.get(UPGRADE_REPORT))?.value).toMatchObject({
      choicesKept: 5,
      sourcesMade: 8,
      newlyResolved: [{ kitchenId: K1, preparationId: 'p-several', formulationId: 'f-several-own' }],
      noKitchenChanges: ['p-mine'],
    });

    const byKey = new Map((await db.formulationChoices.toArray()).map((c) => [`${c.contextId}/${c.preparationId}`, c]));
    const made = [...byKey.values()].filter((c) => c.madeBy === 'upgrade').map((c) => `${c.contextId}/${c.preparationId}→${c.formulationId}`).sort();
    expect(made).toEqual([
      `${K1}/p-house→f-house`,
      `${K1}/p-mine→f-mine`,
      `${K1}/p-stale-choice→f-stale-mep`,
      `${K2}/p-blank-legacy→f-blank`,
      `${K2}/p-mine→f-mine`,
    ]);
    // Nothing chosen where nothing was in force (an idea; several candidates).
    expect(byKey.has(`${K1}/p-idea`)).toBe(false);
    expect(byKey.has(`${K1}/p-several`)).toBe(false);
    // The chef's valid choice is untouched; the stale one is the same record, now the upgrade's.
    const chosen = byKey.get(`${K1}/p-chosen`)!;
    expect(chosen.madeBy).toBe('chef');
    expect(chosen.vv).toEqual(before.formulationChoices!.find((c) => c.id === 'c-chosen')!.vv);
    expect(byKey.get(`${K1}/p-stale-choice`)!.id).toBe('c-stale');
    await expectIntegrity(db);
  });

  it('keeps provenance as sources, with the formulation’s restriction, and leaves revisions and restrictions alone', async () => {
    const name = `gus-unit-v7-provenance-${crypto.randomUUID()}`;
    await v6Notebook(name, true);
    const before = await rowsOf(name, 6);
    const db = await openCurrent(name);

    expect(await db.formulationRevisions.toArray()).toEqual(before.formulationRevisions);
    const formulations = await db.formulations.toArray();
    for (const f of formulations) {
      expect('legacy' in f, f.id).toBe(false);
      expect(f.restriction).toBe(before.formulations!.find((b) => b.id === f.id)!.restriction);
    }
    const sources = new Map((await db.sources.toArray()).map((s) => [s.id, s]));
    const house = formulations.find((f) => f.id === 'f-house')!;
    expect(house.sourceRefs).toEqual([{ sourceId: 'v7-source:f-house', locator: null }]);
    expect(sources.get('v7-source:f-house')).toMatchObject({
      kind: 'unknown',
      title: 'An earlier notebook (Mep)',
      note: 'Recorded there as a house recipe. Marked ready. Attribution as recorded: Head chef, 2024',
      restriction: 'workplace',
    });
    expect(sources.get('v7-source:f-mine')).toMatchObject({ note: 'Recorded there as the chef’s own.', restriction: 'personal' });
    expect(sources.get('v7-source:f-idea')).toMatchObject({ note: 'Recorded there as an idea. Marked a draft.' });
    // A field that recorded nothing makes no source; a Gus formulation never had one.
    expect(sources.has('v7-source:f-blank')).toBe(false);
    expect(sources.has('v7-source:f-native')).toBe(false);
    // Deleted stays deleted, with its provenance.
    const deleted = formulations.find((f) => f.id === 'f-deleted')!;
    expect(deleted.deletedAt).toBe('2025-05-01T10:00:00.000Z');
    expect(deleted.sourceRefs).toEqual([{ sourceId: 'v7-source:f-deleted', locator: null }]);
    // Personal practice set by v3 from "Mine" is unchanged.
    expect(formulations.find((f) => f.id === 'f-mine')!.personalPractice).toBe(true);
    await expectIntegrity(db);
  });

  it('keeps identity and change metadata sound: the same notebook, this device’s new dots, each used once', async () => {
    const name = `gus-unit-v7-identity-${crypto.randomUUID()}`;
    await v6Notebook(name, true);
    const before = await rowsOf(name, 6);
    const notebookBefore = before.meta!.find((m) => m.key === 'notebook')!.value as NotebookMeta;
    const deviceBefore = before.meta!.find((m) => m.key === 'device')!.value as DeviceMeta;
    const db = await openCurrent(name);
    const notebook = (await db.meta.get('notebook'))!.value as NotebookMeta;
    const device = (await db.meta.get('device'))!.value as DeviceMeta;
    expect(notebook).toEqual(notebookBefore);
    expect(device.deviceId).toBe(deviceBefore.deviceId);

    const changed: { dot: { deviceId: string; counter: number }; vv: Record<string, number>; epoch: string }[] = [];
    for (const table of RECORD_TABLES) {
      const old = new Map(before[table]!.map((r) => [r.id, JSON.stringify(r.vv)]));
      for (const r of (await db.table(table).toArray()) as Row[]) if (old.get(r.id) !== JSON.stringify(r.vv)) changed.push(r as never);
    }
    // 5 choices (4 new, 1 replaced), 8 sources and the 8 formulations they're on: each a new change of this device.
    expect(changed.length).toBe(5 + 8 + 8);
    const counters = changed.map((r) => r.dot.counter);
    expect(new Set(counters).size).toBe(counters.length);
    for (const r of changed) {
      expect(r.dot.deviceId).toBe(device.deviceId);
      expect(r.dot.counter).toBeGreaterThan(deviceBefore.counter);
      expect(r.vv[device.deviceId]).toBe(r.dot.counter);
      expect(r.epoch).toBe(notebook.epoch);
    }
    expect(device.counter).toBe(Math.max(...counters));
    await expectIntegrity(db);
  });

  it('cleans media up conservatively once the retired tables are gone: a photo a retired record pointed at is kept', async () => {
    const name = `gus-unit-v7-media-${crypto.randomUUID()}`;
    const { mediaHash } = await v6Notebook(name, true);
    const db = await openCurrent(name);
    expect(await collectUnreferencedBlobs(db)).not.toContain(mediaHash);
    expect(await db.blobs.get(mediaHash)).toBeTruthy();
    expect(await db.mediaRecords.count()).toBe(1);
  });

  it('an upgrade interrupted before its commit leaves the v6 notebook exactly as it was, and the next open finishes it', async () => {
    const name = `gus-unit-v7-interrupted-${crypto.randomUUID()}`;
    await v6Notebook(name, true);
    const before = await rowsOf(name, 6);
    const disarm = await failNextCommit();
    const first = new GusDatabase(name);
    try {
      await expect(first.open()).rejects.toThrow();
    } finally {
      disarm();
      first.close();
    }
    // Still schema 6 (a v6 build opens it), every row as it was, the retired tables included.
    expect(await rowsOf(name, 6)).toEqual(before);

    const db = await openCurrent(name);
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect(await v7Results(db)).toEqual(new Map([...v6Results(before), [`${K1}/p-several`, 'f-several-own']]));
    await expectIntegrity(db);
  });
});

describe('the plan', () => {
  it('is the same from the same rows (so an upgrade and a restore agree) and leaves its input alone', async () => {
    const name = `gus-unit-v7-plan-${crypto.randomUUID()}`;
    await v6Notebook(name, true);
    const rows = await rowsOf(name, 6);
    const input = { kitchens: rows.kitchens!, formulations: rows.formulations!, choices: rows.formulationChoices! };
    const copy = structuredClone(input);
    expect(planV7(input)).toEqual(planV7(copy));
    expect(input).toEqual(copy);
    expect(planV7(input).noKitchenChanges).toEqual(['p-mine']);
  });
});

/** A complete backup as a v6 build wrote it: the retired tables included, schemaVersion 6. */
async function v6Backup(name: string): Promise<Uint8Array> {
  const rows = await rowsOf(name, 6);
  const notebook = rows.meta!.find((m) => m.key === 'notebook')!.value as NotebookMeta;
  const tables = Object.fromEntries([...RECORD_TABLES, ...RETIRED_TABLES_V7].map((t) => [t, rows[t]!]));
  const data = strToU8(JSON.stringify({ notebook, tables }));
  const hashes = [...new Set(rows.mediaRecords!.map((m) => m.blobHash as string))];
  const media = await Promise.all(hashes.map(async (hash) => ({ hash, bytes: await engine().getBlob(hash) })));
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    backupFormatVersion: BACKUP_FORMAT_VERSION,
    appVersion: 'v6-test',
    schemaVersion: 6,
    kind: 'complete',
    createdAt: new Date().toISOString(),
    notebookId: notebook.notebookId,
    epoch: notebook.epoch,
    counts: Object.fromEntries(Object.entries(tables).map(([t, r]) => [t, r.length])),
    data: { file: DATA_FILE, sha256: await sha256Hex(data), size: data.length },
    media: media.map((m) => ({ hash: m.hash, size: m.bytes.length, type: 'image/png' })),
    omitted: [],
  };
  return zipSync({ [MANIFEST_FILE]: strToU8(JSON.stringify(manifest)), [DATA_FILE]: data, ...Object.fromEntries(media.map((m) => [mediaPath(m.hash), m.bytes])) });
}

describe('restoring an older Gus backup (schema 6)', () => {
  for (const reader of ['in-page', 'storage core'] as const) {
    it(`goes through the same upgrade (${reader} reader): same resolutions, same choices and sources, retired tables discarded`, async () => {
      const name = `gus-unit-v7-backup-${crypto.randomUUID()}`;
      await v6Notebook(name, true);
      const before = await rowsOf(name, 6);
      const zip = await v6Backup(name);
      const target = await emptyDatabase();
      opened.push(target);
      if (reader === 'in-page') await restoreBackup(target, zip);
      else {
        const path = join(dir, `${name}.zip`);
        writeFileSync(path, zip);
        await restoreBackupFile(target, path);
      }
      expect(await v7Results(target)).toEqual(new Map([...v6Results(before), [`${K1}/p-several`, 'f-several-own']]));
      expect((await target.meta.get(UPGRADE_REPORT))?.value).toMatchObject({ choicesKept: 5, sourcesMade: 8 });
      const upgraded = await openCurrent(name);
      const summary = async (db: GusDatabase) => ({
        choices: (await db.formulationChoices.toArray()).map((c) => [c.id, c.contextId, c.preparationId, c.formulationId, c.madeBy]).sort(),
        sources: (await db.sources.toArray()).map((s) => [s.id, s.title, s.note, s.restriction]).sort(),
        refs: (await db.formulations.toArray()).map((f) => [f.id, f.sourceRefs, f.deletedAt]).sort(),
        revisions: await db.formulationRevisions.toArray(),
      });
      expect(await summary(target)).toEqual(await summary(upgraded));
      // Never written: a v7 notebook has no such tables, and the restore reads none back.
      for (const table of RETIRED_TABLES_V7) await expect(engine().count(target.name, table)).rejects.toThrow();
      await expectIntegrity(target);
    });
  }

  it('a backup at schema 7 holding a retired table is refused', async () => {
    const name = `gus-unit-v7-refuse-${crypto.randomUUID()}`;
    await v6Notebook(name, true);
    const zip = await v6Backup(name);
    // The same file, claiming schema 7.
    const { unzipSync, strFromU8 } = await import('fflate');
    const files = unzipSync(zip);
    const manifest = JSON.parse(strFromU8(files[MANIFEST_FILE]!)) as BackupManifest;
    files[MANIFEST_FILE] = strToU8(JSON.stringify({ ...manifest, schemaVersion: 7 }));
    const target = await emptyDatabase();
    opened.push(target);
    await expect(restoreBackup(target, zipSync(files))).rejects.toThrow(/doesn’t know/);
  });
});

describe('the working notebook', () => {
  it('is copied, checked, before the upgrade; putting the copy back gives the v6 notebook, retired tables and all', async () => {
    const staging = `gus-staging-v7-${crypto.randomUUID()}`;
    await v6Notebook(staging, true);
    const before = await rowsOf(staging, 6);
    await engine().adopt(staging);
    const copiesBefore = new Set((await engine().recoveryCopies()).copies.map((c) => c.file));

    const db = new GusDatabase('gus');
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
    db.close();
    const made = (await engine().recoveryCopies()).copies.filter((c) => !copiesBefore.has(c.file));
    expect(made).toEqual([expect.objectContaining({ reason: 'pre-upgrade', storageVersion: 6 })]);

    await engine().putBack(made[0]!.file);
    const back = new GusDatabase('gus', { maxVersion: 6 });
    await back.open();
    try {
      expect(back.verno).toBe(6);
      for (const table of RETIRED_TABLES_V7) expect(await back.table(table).toArray(), table).toEqual(before[table]);
      expect(await back.formulations.toArray()).toEqual(before.formulations);
      // Recovery identity (D121): the same notebook, a new epoch and a new device, so no dot is issued twice.
      const notebookBefore = before.meta!.find((m) => m.key === 'notebook')!.value as NotebookMeta;
      const deviceBefore = before.meta!.find((m) => m.key === 'device')!.value as DeviceMeta;
      const notebook = (await back.meta.get('notebook'))!.value as NotebookMeta;
      expect(notebook.notebookId).toBe(notebookBefore.notebookId);
      expect(notebook.epoch).not.toBe(notebookBefore.epoch);
      expect(((await back.meta.get('device'))!.value as DeviceMeta).deviceId).not.toBe(deviceBefore.deviceId);
    } finally {
      back.close();
    }
  });
});
