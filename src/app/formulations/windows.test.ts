/**
 * D133: two (or more) windows editing one draft, locally. Nothing is ever
 * overwritten; each window's work is durable; switching is a genuine swap;
 * removal is explicit and undoable; adoption waits; stale windows can't
 * resurrect an adopted or discarded draft; it all survives reload and backup.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../../data/backup/restoreBackup';
import { backupToBlob } from '../../data/backup/writeBackup';
import { beginDraft, discardDraft, draftOf, DraftError, keptAlternatives, openDraft, removeAlternative, restoreAlternative, saveDraft, switchToAlternative, type SaveGuard } from '../../data/drafts';
import { updateLine } from '../../domain/formulations/editing';
import { GusDatabase } from '../../data/schema';
import { emptyDatabase, expectIntegrity, freshDatabase, seedDifficultCases } from '../../data/testing';
import { AdoptionError, adoptDraft } from './adopt';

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
const F = 'f-peppers';

/** A window: its own id, the version it holds, and where its work goes. */
async function window(db: GusDatabase, sessionId: string) {
  const draft = await openDraft(db, F);
  const guard: SaveGuard = { sessionId, expectedVersion: draft.contentVersion ?? 0, mode: 'draft' };
  // The window's own copy, as an editor holds it.
  const held = draft.content;
  return {
    guard,
    async save(state: string) {
      const content = updateLine(held, 'l-pep', { state });
      const result = await saveDraft(db, F, { content }, guard);
      if (result.kept === 'draft') guard.expectedVersion = result.version;
      else guard.mode = 'alternative';
      return result.kept;
    },
  };
}
const stateOf = (content: { groups: { lines: { id: string; state: string }[] }[] }) => content.groups[0]!.lines.find((l) => l.id === 'l-pep')!.state;

describe('two windows, one draft (D133)', () => {
  it('a stale save never overwrites: it is kept, durably, as that window’s alternative', async () => {
    const db = await seeded();
    const a = await window(db, 'A');
    const b = await window(db, 'B');
    expect(await a.save('from A')).toBe('draft');
    expect(await b.save('from B')).toBe('alternative');
    const draft = (await draftOf(db, F))!;
    expect(stateOf(draft.content)).toBe('from A');
    expect(keptAlternatives(draft).map((x) => [x.sessionId, stateOf(x.content)])).toEqual([['B', 'from B']]);
    await expectIntegrity(db);
  });

  it('further edits in either window never overwrite the other’s version', async () => {
    const db = await seeded();
    const a = await window(db, 'A');
    const b = await window(db, 'B');
    await a.save('A1');
    await b.save('B1');
    await a.save('A2');
    await b.save('B2');
    await a.save('A3');
    const draft = (await draftOf(db, F))!;
    expect(stateOf(draft.content)).toBe('A3');
    expect(keptAlternatives(draft).map((x) => stateOf(x.content))).toEqual(['B2']);
  });

  it('accommodates three or more windows, one alternative each', async () => {
    const db = await seeded();
    const [a, b, c] = [await window(db, 'A'), await window(db, 'B'), await window(db, 'C')];
    await a.save('A');
    await b.save('B');
    await c.save('C');
    await c.save('C again');
    expect(keptAlternatives((await draftOf(db, F))!).map((x) => [x.sessionId, stateOf(x.content)])).toEqual([
      ['B', 'B'],
      ['C', 'C again'],
    ]);
  });

  it('switching is a genuine swap: both versions are kept', async () => {
    const db = await seeded();
    const a = await window(db, 'A');
    const b = await window(db, 'B');
    await a.save('from A');
    await b.save('from B');
    const version = await switchToAlternative(db, F, 'B', 'B');
    const draft = (await draftOf(db, F))!;
    expect(stateOf(draft.content)).toBe('from B');
    expect(keptAlternatives(draft).map((x) => [x.sessionId, stateOf(x.content)])).toEqual([['A', 'from A']]);
    // B carries on with the draft; A's next save goes to A's own alternative.
    b.guard.expectedVersion = version;
    b.guard.mode = 'draft';
    expect(await b.save('B continues')).toBe('draft');
    expect(await a.save('A continues')).toBe('alternative');
    expect(keptAlternatives((await draftOf(db, F))!).map((x) => stateOf(x.content))).toEqual(['A continues']);
  });

  it('removal is explicit and undoable; adoption waits until only one version remains', async () => {
    const db = await seeded();
    const a = await window(db, 'A');
    const b = await window(db, 'B');
    await a.save('from A');
    await b.save('from B');
    const refusal = (await adoptDraft(db, F, { kind: 'revision', note: '' }).catch((e: unknown) => e)) as AdoptionError;
    expect(refusal.refusal).toEqual({ reason: 'alternatives', count: 1 });
    expect((await db.formulations.get(F))!.adoptedRevisionId).toBe('f-peppers-r1');
    await removeAlternative(db, F, 'B');
    await restoreAlternative(db, F, 'B');
    expect(keptAlternatives((await draftOf(db, F))!)).toHaveLength(1);
    await removeAlternative(db, F, 'B');
    const id = await adoptDraft(db, F, { kind: 'revision', note: '' });
    expect(stateOf((await db.formulationRevisions.get(id))!.content)).toBe('from A');
  });

  it('a removal that fails part-way changes nothing: the version is still kept, whole', async () => {
    const db = await seeded();
    const a = await window(db, 'A');
    const b = await window(db, 'B');
    await a.save('from A');
    await b.save('from B');
    const before = JSON.stringify(await draftOf(db, F));
    const interrupt = () => {
      throw new Error('interrupted');
    };
    db.formulationDrafts.hook('updating', interrupt);
    await expect(removeAlternative(db, F, 'B')).rejects.toThrow('interrupted');
    db.formulationDrafts.hook('updating').unsubscribe(interrupt);
    expect(JSON.stringify(await draftOf(db, F))).toBe(before);
    await expectIntegrity(db);
  });

  it('a stale window can’t resurrect an adopted or discarded draft', async () => {
    const db = await seeded();
    const openedAt = new Date().toISOString();
    const a = await window(db, 'A');
    await a.save('adopted');
    await adoptDraft(db, F, { kind: 'revision', note: '' });
    await expect(a.save('late')).rejects.toThrow(DraftError);
    // A window that had no draft when it opened can't start one over a draft adopted since.
    const head = (await db.formulations.get(F))!.adoptedRevisionId;
    await expect(beginDraft(db, F, head, (await db.formulationRevisions.get(head!))!.content, null, { sessionId: 'Z', openedAt })).rejects.toThrow(DraftError);
    // A new draft started after adoption isn't overwritten by the old window either.
    const fresh = await openDraft(db, F);
    expect(fresh.contentVersion).toBeGreaterThan(a.guard.expectedVersion);
    await discardDraft(db, F);
    await expect(a.save('later still')).rejects.toThrow(DraftError);
  });

  it('two windows starting a draft at once: the second keeps its work as an alternative', async () => {
    const db = await seeded();
    const base = (await db.formulations.get(F))!.adoptedRevisionId!;
    const content = (await db.formulationRevisions.get(base))!.content;
    const now = new Date().toISOString();
    const first = await beginDraft(db, F, base, updateLine(content, 'l-pep', { state: 'first' }), null, { sessionId: 'A', openedAt: now });
    const second = await beginDraft(db, F, base, updateLine(content, 'l-pep', { state: 'second' }), null, { sessionId: 'B', openedAt: now });
    expect([first.created, second.created]).toEqual([true, false]);
    const draft = (await draftOf(db, F))!;
    expect(stateOf(draft.content)).toBe('first');
    expect(keptAlternatives(draft).map((x) => stateOf(x.content))).toEqual(['second']);
  });

  it('both versions survive reload and travel through backup and restore', async () => {
    const db = await seeded();
    const a = await window(db, 'A');
    const b = await window(db, 'B');
    await a.save('from A');
    await b.save('from B');
    const name = db.name;
    db.close();
    const again = new GusDatabase(name);
    opened.push(again);
    await again.open();
    expect(keptAlternatives((await draftOf(again, F))!).map((x) => stateOf(x.content))).toEqual(['from B']);
    const { blob } = await backupToBlob(again, { appVersion: 'test' });
    const target = await emptyDatabase();
    opened.push(target);
    await restoreBackup(target, blob);
    const restored = (await draftOf(target, F))!;
    expect([stateOf(restored.content), ...keptAlternatives(restored).map((x) => stateOf(x.content))]).toEqual(['from A', 'from B']);
    await expectIntegrity(target);
  });
});
