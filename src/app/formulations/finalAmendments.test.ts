/**
 * S2.1 final correctness amendments (D134–D136):
 * - the chef's original wording survives structured edits, and travels through
 *   adoption, derivation, backup and restore; it's never invented;
 * - removed draft versions stay recoverable while the draft exists, adoption
 *   checks what the chef saw atomically, and failed recovery is never silent;
 * - schema 5: a schema 4 notebook upgrades without loss, older backups still
 *   restore, and schema 5 backups keep every new field.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { restoreBackup } from '../../data/backup/restoreBackup';
import { backupToBlob } from '../../data/backup/writeBackup';
import { DATA_FILE, MANIFEST_FILE } from '../../data/backup/format';
import { sha256Hex } from '../../data/mediaStore';
import { draftOf, draftSnapshot, DraftError, openDraft, removeAlternative, removedAlternatives, restoreAlternative, saveDraft, type SaveGuard } from '../../data/drafts';
import { GusDatabase, SCHEMA_VERSION, RECORD_TABLES } from '../../data/schema';
import { emptyDatabase, expectIntegrity, freshDatabase, seedDifficultCases } from '../../data/testing';
import { addLines, newLine, updateLine } from '../../domain/formulations/editing';
import { readIngredientLine } from '../../domain/formulations/reading';
import { AdoptionError, adoptDraft } from './adopt';
import { deriveFormulation } from './create';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
async function seeded() {
  const db = await freshDatabase();
  opened.push(db);
  await seedDifficultCases(db);
  return db;
}
const none = { ingredients: [], preparations: [] };
const F = 'f-peppers';

/** A draft of peppers with one written line, then a structured edit that replaces its wording. */
async function withEditedWording(db: GusDatabase) {
  const draft = await openDraft(db, F);
  const typed = newLine(readIngredientLine('200g salted butter, cubed', none), () => 'l-butter');
  let content = addLines(draft.content, draft.content.groups[0]!.id, [typed]);
  content = updateLine(content, 'l-butter', { state: 'cubed and softened' });
  content = updateLine(content, 'l-butter', { qualifier: 'or ghee' });
  await saveDraft(db, F, { content });
  return content;
}
const butterOf = (content: { groups: { lines: { id: string }[] }[] }) => content.groups[0]!.lines.find((l) => l.id === 'l-butter') as ReturnType<typeof newLine>;

describe('original wording (D134)', () => {
  it('is kept through repeated structured edits, apart from the current wording', async () => {
    const db = await seeded();
    const line = butterOf(await withEditedWording(db));
    expect(line.writtenOriginal).toBe('200g salted butter, cubed');
    expect(line.written).toBeNull();
    expect([line.state, line.qualifier]).toEqual(['cubed and softened', 'or ghee']);
  });

  it('using it again re-reads it, so wording and structure agree; the original stays', () => {
    const line = newLine(readIngredientLine('200g salted butter, cubed', none), () => 'l');
    const edited = updateLine({ groups: [{ id: 'g', name: null, lines: [line] }], steps: [], doneWhen: [], storageAndUse: [] }, 'l', { state: 'diced' });
    const again = updateLine(edited, 'l', { ...readIngredientLine(edited.groups[0]!.lines[0]!.writtenOriginal!, none) });
    const restored = again.groups[0]!.lines[0]!;
    expect([restored.written, restored.state, restored.writtenOriginal]).toEqual(['200g salted butter, cubed', 'cubed', '200g salted butter, cubed']);
  });

  it('is never invented for imported or earlier lines, and a different ingredient starts without it', async () => {
    const db = await seeded();
    const draft = await openDraft(db, F);
    const imported = updateLine(draft.content, 'l-pep', { state: 'charred' });
    expect(imported.groups[0]!.lines[0]!.writtenOriginal ?? null).toBeNull();
    const typed = addLines(draft.content, draft.content.groups[0]!.id, [newLine(readIngredientLine('200g salted butter', none), () => 'b')]);
    const relinked = updateLine(updateLine(typed, 'b', { state: 'cubed' }), 'b', { target: { kind: 'ingredient', ingredientId: 'ing-butter', productId: null } }, () => 'b2', { kind: 'ingredient', ingredientId: 'ing-oil', productId: null });
    expect(relinked.groups[0]!.lines.find((l) => l.id === 'b2')!.writtenOriginal).toBeNull();
  });

  it('travels through adoption, derivation, backup and restore', async () => {
    const db = await seeded();
    await withEditedWording(db);
    const revisionId = await adoptDraft(db, F, { kind: 'revision', note: '' });
    expect(butterOf((await db.formulationRevisions.get(revisionId))!.content).writtenOriginal).toBe('200g salted butter, cubed');
    const { formulationId } = await deriveFormulation(db, F, { relation: 'copy', name: 'Copy' });
    const copied = (await draftOf(db, formulationId))!.content.groups[0]!.lines.find((l) => l.derivedFromLineId === 'l-butter')!;
    expect(copied.writtenOriginal).toBe('200g salted butter, cubed');
    const { blob } = await backupToBlob(db, { appVersion: 'test' });
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, blob);
    expect(butterOf((await target.formulationRevisions.get(revisionId))!.content).writtenOriginal).toBe('200g salted butter, cubed');
    await expectIntegrity(target);
  });
});

describe('removed draft versions and adoption (D135)', () => {
  async function twoWindows(db: GusDatabase) {
    const d = await openDraft(db, F);
    const a: SaveGuard = { sessionId: 'A', expectedVersion: d.contentVersion ?? 0, mode: 'draft' };
    const b: SaveGuard = { sessionId: 'B', expectedVersion: d.contentVersion ?? 0, mode: 'draft' };
    const r = await saveDraft(db, F, { content: updateLine(d.content, 'l-pep', { state: 'A' }) }, a);
    if (r.kept === 'draft') a.expectedVersion = r.version;
    await saveDraft(db, F, { content: updateLine(d.content, 'l-pep', { state: 'B' }) }, b);
    return { a, b };
  }

  it('a removed version stays recoverable through reload and backup while the draft exists', async () => {
    const db = await seeded();
    await twoWindows(db);
    await removeAlternative(db, F, 'B');
    const name = db.name;
    db.close();
    const again = new GusDatabase(name);
    opened.push(again);
    await again.open();
    expect(removedAlternatives(await draftOf(again, F)).map((x) => x.sessionId)).toEqual(['B']);
    const { blob } = await backupToBlob(again, { appVersion: 'test' });
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, blob);
    await restoreAlternative(target, F, 'B');
    expect(removedAlternatives(await draftOf(target, F))).toEqual([]);
  });

  it('adoption checks, atomically, what the chef saw: a concurrent recovery or edit is detected, nothing deleted', async () => {
    const db = await seeded();
    const { a } = await twoWindows(db);
    await removeAlternative(db, F, 'B');
    const seen = draftSnapshot((await draftOf(db, F))!);
    expect(seen.removed).toHaveLength(1);
    // Another window brings the removed version back after the chef looked: it's kept again, so adoption waits.
    await restoreAlternative(db, F, 'B');
    expect(((await adoptDraft(db, F, { kind: 'revision', note: '', expect: seen }).catch((e: unknown) => e)) as AdoptionError).refusal.reason).toBe('alternatives');
    // ...and edits it (the B window saves into its own version), then removes it again: a different version
    // from the one the chef saw would be deleted, so adoption is refused.
    const d = (await draftOf(db, F))!;
    await new Promise((r) => setTimeout(r, 5));
    await saveDraft(db, F, { content: updateLine(d.content, 'l-pep', { state: 'B, later' }) }, { sessionId: 'B', expectedVersion: -1, mode: 'alternative' });
    await removeAlternative(db, F, 'B');
    const err = (await adoptDraft(db, F, { kind: 'revision', note: '', expect: seen }).catch((e: unknown) => e)) as AdoptionError;
    expect(err.refusal).toEqual({ reason: 'changed' });
    // Another window edits the draft after the chef looked: refused too.
    const fresh = draftSnapshot((await draftOf(db, F))!);
    await saveDraft(db, F, { content: (await draftOf(db, F))!.content }, a);
    expect(((await adoptDraft(db, F, { kind: 'revision', note: '', expect: fresh }).catch((e: unknown) => e)) as AdoptionError).refusal).toEqual({ reason: 'changed' });
    expect(removedAlternatives(await draftOf(db, F))).toHaveLength(1);
    // Looking again, then adopting: the removed version is deleted with the draft, as the chef was told.
    await adoptDraft(db, F, { kind: 'revision', note: '', expect: draftSnapshot((await draftOf(db, F))!) });
    expect(await draftOf(db, F)).toBeNull();
  });

  it('an active alternative still blocks adoption', async () => {
    const db = await seeded();
    await twoWindows(db);
    const err = (await adoptDraft(db, F, { kind: 'revision', note: '', expect: draftSnapshot((await draftOf(db, F))!) }).catch((e: unknown) => e)) as AdoptionError;
    expect(err.refusal).toEqual({ reason: 'alternatives', count: 1 });
  });

  it('recovery that can’t happen says so (never silent)', async () => {
    const db = await seeded();
    await twoWindows(db);
    await removeAlternative(db, F, 'B');
    await restoreAlternative(db, F, 'B');
    await removeAlternative(db, F, 'B');
    await adoptDraft(db, F, { kind: 'revision', note: '' });
    await expect(restoreAlternative(db, F, 'B')).rejects.toThrow(DraftError);
    await openDraft(db, F);
    await expect(restoreAlternative(db, F, 'B')).rejects.toThrow('no longer kept');
  });
});

describe('storage compatibility (D136): schema 5 and later', () => {
  it('is the current schema (7 since H: Mep compatibility retired, D169)', () => {
    expect(SCHEMA_VERSION).toBe(7);
  });

  it.each([4, 5])('a schema %i notebook upgrades without loss: every record byte for byte', async (old) => {
    const source = await seeded();
    await withEditedWording(source);
    const before: Record<string, unknown[]> = {};
    for (const t of RECORD_TABLES) before[t] = await source.table(t).toArray();
    const name = `gus-unit-v${old}-${crypto.randomUUID()}`;
    // A notebook written by an older build (by declaring only versions up to it).
    const v4 = new GusDatabase(name, { maxVersion: old });
    await v4.open();
    expect(v4.verno).toBe(old);
    // Tables added later (menus, schema 6) are empty here and absent from an older notebook.
    const inV4 = new Set(v4.tables.map((t) => t.name));
    for (const t of RECORD_TABLES) if (inV4.has(t)) await v4.table(t).bulkPut(before[t]!);
    else expect(before[t], t).toEqual([]);
    await v4.meta.bulkPut(await source.meta.toArray());
    await v4.close();
    const v5 = new GusDatabase(name);
    opened.push(v5);
    await v5.open();
    expect(v5.verno).toBe(SCHEMA_VERSION);
    for (const t of RECORD_TABLES) expect(await v5.table(t).toArray(), t).toEqual(before[t]);
  });

  it('a schema 4 backup still restores; a schema 5 backup keeps wording, qualifiers and draft versions', async () => {
    const source = await seeded();
    await withEditedWording(source);
    const d = (await draftOf(source, F))!;
    await saveDraft(source, F, { content: d.content }, { sessionId: 'B', expectedVersion: -1, mode: 'draft' });
    const files = unzipSync(new Uint8Array(await (await backupToBlob(source, { appVersion: 'test' })).blob.arrayBuffer()));
    expect(JSON.parse(strFromU8(files[MANIFEST_FILE]!)).schemaVersion).toBe(SCHEMA_VERSION);

    const target5 = await emptyDatabase();
    opened.push(target5);
    await restoreBackup(target5, zipSync(files));
    const restored = (await draftOf(target5, F))!;
    expect(butterOf(restored.content)).toMatchObject({ writtenOriginal: '200g salted butter, cubed', qualifier: 'or ghee' });
    expect(restored.alternatives?.map((x) => x.sessionId)).toEqual(['B']);

    const manifest = JSON.parse(strFromU8(files[MANIFEST_FILE]!));
    const dataBytes = files[DATA_FILE]!;
    Object.assign(manifest, { schemaVersion: 4, data: { ...manifest.data, sha256: await sha256Hex(dataBytes), size: dataBytes.length } });
    const target4 = await emptyDatabase();
    opened.push(target4);
    await restoreBackup(target4, zipSync({ ...files, [MANIFEST_FILE]: strToU8(JSON.stringify(manifest)) }));
    expect(await target4.formulations.count()).toBe(await source.formulations.count());
    await expectIntegrity(target4);
  });
});

describe('this build refuses a newer notebook (D136)', () => {
  it('the storage core refuses a newer notebook before reading anything (F1-21)', async () => {
    const { openChecked, NewerNotebookError } = await import('../notebook');
    const db = await freshDatabase();
    const name = db.name;
    await db.close();
    // A future Gus moves the notebook to the next storage version, nothing else changed.
    class FutureGus extends GusDatabase {
      constructor(n: string) {
        super(n);
        this.version(SCHEMA_VERSION + 1).stores({});
      }
    }
    const future = new FutureGus(name);
    await future.open();
    expect(future.verno).toBe(SCHEMA_VERSION + 1);
    await future.close();
    await expect(openChecked(new GusDatabase(name))).rejects.toThrow(NewerNotebookError);
    await GusDatabase.delete(name);
  });

  it('a current notebook passes', async () => {
    const { openChecked } = await import('../notebook');
    const db = await freshDatabase();
    opened.push(db);
    await expect(openChecked(db)).resolves.toBeUndefined();
  });
});
