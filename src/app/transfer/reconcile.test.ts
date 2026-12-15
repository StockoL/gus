/**
 * F9 checkpoint 3: divergence and reconciliation (F9_PLAN §3 "Divergence",
 * §4 checkpoint 3; D178 U-1; review of checkpoint 2, §7–§8). Synthetic data only.
 *
 * Two (or three) devices, each its own storage core in its own folder. The
 * usual way two branches begin (S-13): the tablet hands the notebook to the
 * desk, the package seems lost, the tablet takes editing back by exceptional
 * recovery, and both are edited before a package from the desk arrives.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { deviceSet, type Device } from '../../../tests/setup/devices';
import { recordOutcome, useAsEvidence } from '../capture/interpret';
import { restoreBackupFile, writeBackupFile } from '../../data/backup/fileBackup';
import { createCapture, deleteCapture, editCapture, link, setCaptureRestriction } from '../../data/captures';
import { checkIntegrity } from '../../data/integrity';
import { addDishLine, createDish } from '../../data/dishes';
import { addMedia, collectUnreferencedBlobs, getBlob, sha256Hex } from '../../data/mediaStore';
import { ensureNotebook, updateRecord } from '../../data/records';
import { GusDatabase, RECORD_TABLES, type BranchRecord, type Capture, type RecordBase } from '../../data/schema';
import { syntheticImage } from '../../data/testing';
import { holdsAuthority, takeAuthorityHere } from '../../data/transfer/authority';
import { notebookVector, receivePackage, writePackage, type Receipt } from '../../data/transfer/package';
import { bringCapturesAcross, keepThisVersion, outstandingCount, reconciliationView, ReconcileError, settleSubject, useVersion } from '../../data/transfer/reconcile';
import { recordUncertainty, resolveUncertainty } from '../../data/uncertainties';
import { covers } from '../../domain/versions/versionVector';
import { engine } from '../../data/store/engine';
import { confirmTransfer, handOver, receiveHandover, saveAgain, transferDecision } from './handover';

// Two or three storage cores at once, several receipts each: slower than a single-store test.
vi.setConfig({ testTimeout: 120_000 });

const set = deviceSet('gus-reconcile');
afterAll(() => set.close());
const APP = 'test';
const FIXTURE = `${__dirname}/../../../tests/fixtures/notebooks/scaling.zip`;

interface Common {
  /** Captures both devices have before the branches begin. */
  c0: string;
  d1: string;
  d2: string;
  /** Two preparations. */
  p1: string;
  p2: string;
  /** An uncertainty about c0. */
  u: string;
}

/** A tablet with the scaling notebook and a few captures, handed whole to a new desk; the tablet then takes editing back (S-13). */
async function twoBranches(): Promise<{ tablet: Device; desk: Device; ids: Common }> {
  const tablet = set.device('tablet');
  const ids = await tablet.run(async (db) => {
    await restoreBackupFile(db, FIXTURE, { newEpoch: true });
    await takeAuthorityHere(db);
    await ensureNotebook(db);
    confirmTransfer();
    const [p1, p2] = (await db.preparations.toArray()).filter((p) => !p.deletedAt).map((p) => p.id);
    const c0 = await createCapture(db, { title: 'Stock reduction', body: 'Reduce by half' });
    const u = await recordUncertainty(db, { kind: 'unclear-handwriting', about: { kind: 'capture', id: c0 }, note: 'Half or a third?' });
    return { c0, d1: await createCapture(db, { body: 'Will be deleted on the tablet' }), d2: await createCapture(db, { body: 'Deleted on both' }), p1: p1!, p2: p2!, u };
  });
  const p1 = set.file('p1');
  await tablet.run((db) => handOver(db, p1, APP));
  const desk = set.device('desk');
  expect((await desk.run((db) => receiveHandover(db, p1))).kind).toBe('adopt');
  await desk.run(async () => confirmTransfer());
  // The package seemed lost: editing is taken back on the tablet, knowingly.
  await tablet.run((db) => takeAuthorityHere(db));
  return { tablet, desk, ids };
}

/** Every record of every record table, by id. */
async function records(db: GusDatabase): Promise<Record<string, RecordBase[]>> {
  const out: Record<string, RecordBase[]> = {};
  for (const name of RECORD_TABLES) out[name] = ((await db.table<RecordBase>(name).toArray()) as RecordBase[]).sort((a, b) => a.id.localeCompare(b.id));
  return out;
}
const kept = async (db: GusDatabase, key: string) => (await db.branchRecords.where('recordKey').equals(key).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
const fingerprintOf = async (db: GusDatabase, key: string) => (await reconciliationView(db)).subjects.flatMap((s) => s.differences).find((d) => d.recordKey === key)!.fingerprint;

describe('two branches received (detection by vectors)', () => {
  it('keeps the notebook as it is and every differing record of the other branch beside it, exactly', async () => {
    const { tablet, desk, ids } = await twoBranches();
    // The tablet, after taking editing back.
    await tablet.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Stock reduction (tablet)' });
      await deleteCapture(db, ids.d1);
      await deleteCapture(db, ids.d2);
      await updateRecord(db, 'preparations', ids.p1, { name: 'Brown stock (tablet)' } as never);
      await resolveUncertainty(db, ids.u, { kind: 'confirmed', note: 'Half' }, (await db.uncertainties.get(ids.u))!.dot);
    });
    // The desk, which has the package, works too.
    const deskMade = await desk.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Stock reduction (desk)' });
      await editCapture(db, ids.d1, { body: 'Kept and corrected at the desk' });
      await deleteCapture(db, ids.d2);
      await updateRecord(db, 'preparations', ids.p2, { name: 'Second preparation (desk)' } as never);
      await resolveUncertainty(db, ids.u, { kind: 'corrected', note: 'A third' }, (await db.uncertainties.get(ids.u))!.dot);
      const photo = await addMedia(db, syntheticImage(71), { restriction: 'personal', origin: 'camera' });
      const k = await createCapture(db, { body: 'New at the desk', mediaRecordIds: [photo] });
      await link(db, { kind: 'capture', id: k }, { kind: 'preparation', id: ids.p1 }, { role: 'about' });
      return { k, photo, hash: (await db.mediaRecords.get(photo))!.blobHash };
    });
    const back = set.file('back');
    const handed = await desk.run((db) => handOver(db, back, APP));
    const deskRows = await desk.run(records);
    const before = await tablet.run(records);

    const receipt = (await tablet.run((db) => receiveHandover(db, back))) as Receipt;
    expect(receipt.kind).toBe('diverged');
    expect(receipt.kept).toBeGreaterThan(0);
    expect(receipt.equivalent).toBeGreaterThanOrEqual(1);

    await tablet.run(async (db) => {
      // Editing moved with the package; the notebook's own records are as they were here.
      expect(await holdsAuthority(db)).toBe(true);
      const after = await records(db);
      for (const name of RECORD_TABLES) if (name !== 'branchRecords') expect(after[name], name).toEqual(before[name]);
      // The notebook has seen everything the desk had: a replay is never a new divergence.
      expect(covers(await notebookVector(db), handed.manifest.transfer.head)).toBe(true);
      expect(await checkIntegrity(db, { deep: true })).toEqual([]);

      // Each of the desk's differing records is kept exactly as the desk has it: identity, vector, dot, epoch, times, restriction, deletion.
      const deskRow = (table: string, id: string) => deskRows[table]!.find((r) => r.id === id);
      const expectKept = async (table: string, id: string, state: BranchRecord['state']) => {
        const rows = await kept(db, `${table}:${id}`);
        expect(rows.length, `${table} ${id}`).toBe(1);
        expect(rows[0]!.version).toEqual(deskRow(table, id));
        expect(rows[0]!.state).toBe(state);
        expect(rows[0]!.arrival).toMatchObject({ packageId: handed.manifest.transfer.packageId, senderDeviceId: handed.manifest.transfer.senderDeviceId });
        expect(covers(rows[0]!.vv, rows[0]!.version.vv)).toBe(true);
      };
      await expectKept('captures', ids.c0, 'outstanding'); // changed on both
      await expectKept('captures', ids.d1, 'outstanding'); // deleted here, changed there
      await expectKept('preparations', ids.p2, 'outstanding'); // changed only there
      await expectKept('uncertainties', ids.u, 'outstanding'); // resolved differently on both
      await expectKept('captures', ids.d2, 'equivalent'); // deleted on both: nothing to choose
      await expectKept('captures', deskMade.k, 'outstanding'); // new there
      await expectKept('mediaRecords', deskMade.photo, 'outstanding');
      // The new photo's original bytes are here, and survive media cleanup.
      await collectUnreferencedBlobs(db);
      await engine().sweep(0);
      const bytes = await getBlob(db, deskMade.hash);
      expect(await sha256Hex(await bytes!.arrayBuffer())).toBe(deskMade.hash);
      // What the tablet changed alone isn't kept as anything: it is the notebook's own.
      expect(await kept(db, `preparations:${ids.p1}`)).toEqual([]);
    });

    // A replay of the same package changes nothing.
    const replay = await tablet.run(records);
    await expect(tablet.run((db) => receiveHandover(db, back))).rejects.toMatchObject({ problem: expect.stringMatching(/duplicate|stale/) });
    expect(await tablet.run(records)).toEqual(replay);

    // In the chef's terms: grouped by what it is about; new captures can come together.
    const view = await tablet.run(reconciliationView);
    const differences = view.subjects.flatMap((s) => s.differences);
    expect(differences.find((d) => d.recordKey === `captures:${ids.c0}`)).toMatchObject({ kind: 'changed-both', status: 'Changed on both devices.', differs: ['title'] });
    expect(differences.find((d) => d.recordKey === `captures:${ids.d1}`)).toMatchObject({ kind: 'changed-both', status: 'Deleted here, and changed on the other device.' });
    expect(differences.find((d) => d.recordKey === `preparations:${ids.p2}`)).toMatchObject({ kind: 'changed-there', status: 'Changed only on the other device.', differs: ['name'] });
    expect(differences.find((d) => d.recordKey === `uncertainties:${ids.u}`)!.differs).toContain('resolution');
    expect(view.subjects.find((s) => s.key === `capture:${deskMade.k}`)).toMatchObject({ additive: true });
    expect(view.subjects.find((s) => s.key === `capture:${ids.c0}`)!.affected).toContain('Uncertainty: Half or a third?');
    expect(await tablet.run(outstandingCount)).toBe(view.outstanding);
  });
});

describe('settling, deliberately', () => {
  it('uses one version, keeps another, keeps both resolutions, brings captures across together, refuses stale choices, and the result travels', async () => {
    const { tablet, desk, ids } = await twoBranches();
    await tablet.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Tablet title' });
      await deleteCapture(db, ids.d1);
      await resolveUncertainty(db, ids.u, { kind: 'confirmed', note: 'Half' }, (await db.uncertainties.get(ids.u))!.dot);
    });
    const deskMade = await desk.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Desk title' });
      await editCapture(db, ids.d1, { body: 'Corrected at the desk' });
      await updateRecord(db, 'preparations', ids.p2, { name: 'Desk name' } as never);
      await resolveUncertainty(db, ids.u, { kind: 'corrected', note: 'A third' }, (await db.uncertainties.get(ids.u))!.dot);
      const photo = await addMedia(db, syntheticImage(72), { restriction: 'personal', origin: 'camera' });
      const k = await createCapture(db, { body: 'New at the desk', mediaRecordIds: [photo] });
      await link(db, { kind: 'capture', id: k }, { kind: 'preparation', id: ids.p1 }, { role: 'about' });
      return { k, photo };
    });
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    await tablet.run((db) => receiveHandover(db, back));

    await tablet.run(async (db) => {
      const c0 = `captures:${ids.c0}`;
      // A choice made on what was shown is refused once that has changed, and changes nothing.
      const shown = await fingerprintOf(db, c0);
      await editCapture(db, ids.c0, { title: 'Tablet title, again' });
      const [alt] = await kept(db, c0);
      const unchanged = await records(db);
      await expect(useVersion(db, c0, alt!.id, shown)).rejects.toMatchObject({ problem: 'stale' });
      expect(await records(db)).toEqual(unchanged);

      // Use the desk's version: its content, as a change that covers both.
      const tabletC0 = (await db.captures.get(ids.c0))!;
      await useVersion(db, c0, alt!.id, await fingerprintOf(db, c0));
      const settled = (await db.captures.get(ids.c0))!;
      expect(settled.title).toBe('Desk title');
      expect(covers(settled.vv, tabletC0.vv) && covers(settled.vv, alt!.version.vv)).toBe(true);
      expect((await kept(db, c0))[0]).toMatchObject({ state: 'used', version: alt!.version });

      // Deleted here, corrected there: bring the correction back.
      const d1 = `captures:${ids.d1}`;
      await useVersion(db, d1, (await kept(db, d1))[0]!.id, await fingerprintOf(db, d1));
      expect((await db.captures.get(ids.d1))).toMatchObject({ deletedAt: null, body: 'Corrected at the desk' });

      // Changed only there: keep this notebook's name; the desk's stays, not used, as history.
      const p2 = `preparations:${ids.p2}`;
      const nameHere = (await db.preparations.get(ids.p2))!.name;
      await keepThisVersion(db, p2, await fingerprintOf(db, p2));
      expect((await db.preparations.get(ids.p2))!.name).toBe(nameHere);
      expect((await kept(db, p2))[0]).toMatchObject({ state: 'not-used', version: { name: 'Desk name' } });

      // Resolved differently on both: keep this one; the desk's resolution is kept among the earlier ones.
      const u = `uncertainties:${ids.u}`;
      await keepThisVersion(db, u, await fingerprintOf(db, u));
      const resolved = (await db.uncertainties.get(ids.u))!;
      expect(resolved.resolution).toMatchObject({ kind: 'confirmed', note: 'Half' });
      expect(resolved.earlierResolutions).toEqual([expect.objectContaining({ kind: 'corrected', note: 'A third' })]);

      // The desk's new capture, with its photo and its link, together.
      const view = await reconciliationView(db);
      const additive = Object.fromEntries(view.subjects.filter((s) => s.additive).map((s) => [s.key, s.fingerprint]));
      expect(Object.keys(additive)).toEqual([`capture:${deskMade.k}`]);
      await bringCapturesAcross(db, additive);
      expect((await db.captures.get(deskMade.k))!.mediaRecordIds).toEqual([deskMade.photo]);
      expect((await db.associations.where('fromKey').equals(`capture:${deskMade.k}`).toArray()).length).toBe(1);

      expect(await outstandingCount(db)).toBe(0);
      expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    });

    // With nothing outstanding the next package carries only changes, and the desk ends up the same: the choices travel.
    const again = set.file('again');
    const handed = await tablet.run((db) => handOver(db, again, APP));
    expect(handed.manifest.kind).toBe('changes');
    expect(((await desk.run((db) => receiveHandover(db, again))) as Receipt).kind).toBe('apply');
    expect(await desk.run(records)).toEqual(await tablet.run(records));
    await desk.run(async (db) => expect(await checkIntegrity(db)).toEqual([]));
  });

  it('settles a subject whole, and refuses to bring across something that needs what was left out', async () => {
    const { tablet, desk, ids } = await twoBranches();
    await tablet.run((db) => editCapture(db, ids.c0, { title: 'Tablet' }));
    const deskMade = await desk.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Desk' });
      const photo = await addMedia(db, syntheticImage(73), { restriction: 'personal', origin: 'camera' });
      const k = await createCapture(db, { body: 'With a photo', mediaRecordIds: [photo] });
      return { k, photo };
    });
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    await tablet.run((db) => receiveHandover(db, back));
    await tablet.run(async (db) => {
      // Leave the new photo out on its own; the capture that shows it then can't come across without it.
      const photoKey = `mediaRecords:${deskMade.photo}`;
      await keepThisVersion(db, photoKey, await fingerprintOf(db, photoKey));
      expect((await db.mediaRecords.get(deskMade.photo))!.deletedAt).toBeTruthy();
      const k = `captures:${deskMade.k}`;
      await expect(useVersion(db, k, (await kept(db, k))[0]!.id, await fingerprintOf(db, k))).rejects.toBeInstanceOf(ReconcileError);
      await keepThisVersion(db, k, await fingerprintOf(db, k));
      // The whole of c0's subject, the desk's way.
      const subject = (await reconciliationView(db)).subjects.find((s) => s.key === `capture:${ids.c0}`)!;
      await settleSubject(db, subject.key, 'theirs', subject.fingerprint);
      expect((await db.captures.get(ids.c0))!.title).toBe('Desk');
      expect(await outstandingCount(db)).toBe(0);
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });
});

describe('what a version needs comes with it', () => {
  it('using a new capture alone brings its photo, with the bytes, and nothing it doesn’t need', async () => {
    const { tablet, desk, ids } = await twoBranches();
    await tablet.run((db) => editCapture(db, ids.c0, { title: 'Tablet' }));
    const made = await desk.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Desk' });
      const photo = await addMedia(db, syntheticImage(76), { restriction: 'unknown', origin: 'camera' });
      return { k: await createCapture(db, { body: 'Photo of the sauce', mediaRecordIds: [photo] }), photo, hash: (await db.mediaRecords.get(photo))!.blobHash };
    });
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    await tablet.run((db) => receiveHandover(db, back));
    await tablet.run(async (db) => {
      const k = `captures:${made.k}`;
      const { written } = await useVersion(db, k, (await kept(db, k))[0]!.id, await fingerprintOf(db, k));
      expect(written.sort()).toEqual([k, `mediaRecords:${made.photo}`].sort());
      expect((await db.mediaRecords.get(made.photo))!.deletedAt).toBeNull();
      expect(await sha256Hex(await (await getBlob(db, made.hash))!.arrayBuffer())).toBe(made.hash);
      // The competing edit of c0 is untouched: still to choose.
      expect((await db.captures.get(ids.c0))!.title).toBe('Tablet');
      expect(await outstandingCount(db)).toBe(1);
      expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    });
  });
});

describe('relationships and aggregates', () => {
  it('using a new dish line brings its new dish with it; a line whose dish was left out is refused', async () => {
    const { tablet, desk, ids } = await twoBranches();
    await tablet.run((db) => editCapture(db, ids.c0, { title: 'Tablet' }));
    const made = await desk.run(async (db) => {
      const ingredientId = (await db.ingredients.toArray()).find((i) => !i.deletedAt)!.id;
      const a = await createDish(db, { name: 'Desk dish A', classification: 'unknown', kitchenId: null });
      const b = await createDish(db, { name: 'Desk dish B', classification: 'unknown', kitchenId: null });
      const target = { kind: 'ingredient' as const, ingredientId, productId: null };
      return { a, b, la: await addDishLine(db, a, target, { quantityText: '60 g' }), lb: await addDishLine(db, b, target) };
    });
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    expect(((await tablet.run((db) => receiveHandover(db, back))) as Receipt).kind).toBe('diverged');
    await tablet.run(async (db) => {
      // The line alone: its dish comes with it, so the dish is never without its aggregate root.
      const la = `dishLines:${made.la}`;
      const { written } = await useVersion(db, la, (await kept(db, la))[0]!.id, await fingerprintOf(db, la));
      expect(written.sort()).toEqual([`dishes:${made.a}`, la].sort());
      expect((await db.dishLines.get(made.la))!.dishId).toBe(made.a);
      expect((await db.dishes.get(made.a))!.deletedAt).toBeNull();

      // Dish B left out: its line can't come across without it, and nothing changes.
      const b = `dishes:${made.b}`;
      await keepThisVersion(db, b, await fingerprintOf(db, b));
      const lb = `dishLines:${made.lb}`;
      const unchanged = await records(db);
      await expect(useVersion(db, lb, (await kept(db, lb))[0]!.id, await fingerprintOf(db, lb))).rejects.toBeInstanceOf(ReconcileError);
      expect(await records(db)).toEqual(unchanged);
      await keepThisVersion(db, lb, await fingerprintOf(db, lb));
      expect(await outstandingCount(db)).toBe(0);
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });
});

describe('repeated divergence', () => {
  it('keeps more than two versions of one record, never overwriting an earlier one, until one is chosen', async () => {
    const { tablet, desk, ids } = await twoBranches();
    // The desk hands on to a phone; that package seems lost too, so the desk takes editing back.
    // The phone is new, so it needs the whole notebook: the same handover saved again, complete.
    const toPhone = set.file('to-phone');
    await desk.run((db) => handOver(db, set.file('to-phone-changes'), APP));
    await desk.run((db) => saveAgain(db, toPhone, APP, { complete: true }));
    const phone = set.device('phone');
    await phone.run((db) => receiveHandover(db, toPhone));
    await phone.run(async () => confirmTransfer());
    await desk.run((db) => takeAuthorityHere(db));
    // Three devices edit the same capture.
    await tablet.run((db) => editCapture(db, ids.c0, { title: 'Tablet' }));
    await desk.run((db) => editCapture(db, ids.c0, { title: 'Desk' }));
    await phone.run((db) => editCapture(db, ids.c0, { title: 'Phone' }));
    const fromPhone = set.file('from-phone');
    await phone.run((db) => handOver(db, fromPhone, APP));
    expect(((await tablet.run((db) => receiveHandover(db, fromPhone))) as Receipt).kind).toBe('diverged');
    const fromDesk = set.file('from-desk');
    await desk.run((db) => handOver(db, fromDesk, APP));
    expect(((await tablet.run((db) => receiveHandover(db, fromDesk))) as Receipt).kind).toBe('diverged');

    await tablet.run(async (db) => {
      const key = `captures:${ids.c0}`;
      const versions = await kept(db, key);
      expect(versions.map((v) => (v.version as unknown as Capture).title).sort()).toEqual(['Desk', 'Phone']);
      expect((await db.captures.get(ids.c0))!.title).toBe('Tablet');
      const difference = (await reconciliationView(db)).subjects.flatMap((s) => s.differences).find((d) => d.recordKey === key)!;
      expect(difference.others).toHaveLength(2);
      // "The other device's version" is ambiguous with two: a subject-wide choice is refused.
      const subject = (await reconciliationView(db)).subjects.find((s) => s.key === `capture:${ids.c0}`)!;
      await expect(settleSubject(db, subject.key, 'theirs', subject.fingerprint)).rejects.toMatchObject({ problem: 'needs' });
      // Choosing the phone's settles all three; the desk's is kept, not used.
      const phoneVersion = versions.find((v) => (v.version as unknown as Capture).title === 'Phone')!;
      const all = [(await db.captures.get(ids.c0))!.vv, ...versions.map((v) => v.version.vv)];
      await useVersion(db, key, phoneVersion.id, difference.fingerprint);
      const settled = (await db.captures.get(ids.c0))!;
      expect(settled.title).toBe('Phone');
      for (const vv of all) expect(covers(settled.vv, vv)).toBe(true);
      expect((await kept(db, key)).map((v) => [(v.version as unknown as Capture).title, v.state]).sort()).toEqual([
        ['Desk', 'not-used'],
        ['Phone', 'used'],
      ]);
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });

  it('versions still to settle survive restart, backup and restore, and travel in a handover, so both devices show the same', async () => {
    const { tablet, desk, ids } = await twoBranches();
    await tablet.run((db) => editCapture(db, ids.c0, { title: 'Tablet' }));
    const hash = await desk.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Desk' });
      const photo = await addMedia(db, syntheticImage(74), { restriction: 'workplace', origin: 'camera' });
      await createCapture(db, { body: 'Workplace photo at the desk', mediaRecordIds: [photo] });
      return (await db.mediaRecords.get(photo))!.blobHash;
    });
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    await tablet.run((db) => receiveHandover(db, back));
    await tablet.restart();
    const outstanding = await tablet.run(outstandingCount);
    expect(outstanding).toBeGreaterThan(0);

    // A backup taken before reconciling restores both branches, with the kept photo's bytes.
    const backup = set.file('backup').replace('.gus-transfer', '.zip');
    await tablet.run((db) => writeBackupFile(db, backup, { appVersion: APP }));
    const elsewhere = set.device('elsewhere');
    await elsewhere.run(async (db) => {
      await restoreBackupFile(db, backup, { newEpoch: true });
      expect(await outstandingCount(db)).toBe(outstanding);
      expect(await getBlob(db, hash)).toBeTruthy();
      expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    });

    // Handing over before reconciling: the whole notebook travels, and the desk shows the same notebook and the same choices.
    const onward = set.file('onward');
    const handed = await tablet.run((db) => handOver(db, onward, APP));
    expect(handed.manifest.kind).toBe('complete');
    expect(((await desk.run((db) => receiveHandover(db, onward))) as Receipt).kind).toBe('apply');
    expect(await desk.run(records)).toEqual(await tablet.run(records));
    const shownOnDesk = await desk.run(reconciliationView);
    const shownOnTablet = await tablet.run(reconciliationView);
    expect(shownOnDesk.subjects.map((s) => [s.key, s.fingerprint])).toEqual(shownOnTablet.subjects.map((s) => [s.key, s.fingerprint]));
    await desk.run(async (db) => {
      expect((await db.captures.get(ids.c0))!.title).toBe('Tablet');
      // The desk's own version is kept there too, to choose.
      expect((await kept(db, `captures:${ids.c0}`))[0]).toMatchObject({ state: 'outstanding', version: { title: 'Desk' } });
      expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    });
  });
});

describe('out of order, partial and delayed packages', () => {
  it('refuses two branches it can’t compare (base unknown here) and an older package arriving late, changing nothing', async () => {
    const { tablet, desk, ids } = await twoBranches();
    await tablet.run((db) => editCapture(db, ids.c0, { title: 'Tablet' }));
    // The desk works, records what it had, then works more; a package based on the middle state leaves out the first changes.
    const middle = await desk.run(async (db) => {
      await editCapture(db, ids.c0, { title: 'Desk 1' });
      return notebookVector(db);
    });
    await desk.run((db) => editCapture(db, ids.d1, { body: 'Desk 2' }));
    const partial = set.file('partial');
    await desk.run((db) => writePackage(db, partial, { appVersion: APP, base: middle }));
    const before = await tablet.run(records);
    await expect(tablet.run((db) => receivePackage(db, partial))).rejects.toMatchObject({ problem: 'needs-complete' });
    expect(await tablet.run(records)).toEqual(before);

    // The whole package is received; then an older one from the desk turns up late (S-13): nothing changes.
    const early = set.file('early');
    await desk.run((db) => writePackage(db, early, { appVersion: APP }));
    await desk.run((db) => editCapture(db, ids.d1, { body: 'Desk 3' }));
    const late = set.file('late');
    await desk.run((db) => handOver(db, late, APP));
    expect(((await tablet.run((db) => receiveHandover(db, late))) as Receipt).kind).toBe('diverged');
    const after = await tablet.run(records);
    await expect(tablet.run((db) => receivePackage(db, early))).rejects.toMatchObject({ problem: 'stale' });
    expect(await tablet.run(records)).toEqual(after);
  });
});

describe('restriction and evidence', () => {
  it('never loosens: a version made workplace on the other device keeps the result and its photos workplace, and the handover needs the confirmation', async () => {
    const { tablet, desk, ids } = await twoBranches();
    const photo = await tablet.run(async (db) => {
      const photo = await addMedia(db, syntheticImage(75), { restriction: (await db.captures.get(ids.c0))!.restriction });
      await editCapture(db, ids.c0, { body: 'Reduce by half, tablet' });
      await updateRecord(db, 'captures', ids.c0, { mediaRecordIds: [photo] } as never);
      return photo;
    });
    await desk.run(async (db) => {
      await setCaptureRestriction(db, ids.c0, 'workplace', null);
    });
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    await tablet.run((db) => receiveHandover(db, back));
    await tablet.run(async (db) => {
      const key = `captures:${ids.c0}`;
      expect((await kept(db, key))[0]!.restriction).toBe('workplace');
      // Without the confirmation, a package holding the kept workplace version is refused whole, naming it.
      const refusal = await transferDecision(db, false);
      expect(refusal.allowed).toBe(false);
      expect(refusal.refused.map((r) => r.id)).toContain((await kept(db, key))[0]!.id);
      await keepThisVersion(db, key, await fingerprintOf(db, key));
      const c = (await db.captures.get(ids.c0))!;
      expect(c.body).toBe('Reduce by half, tablet');
      expect(c.restriction).toBe('workplace');
      expect((await db.mediaRecords.get(photo))!.restriction).toBe('workplace');
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });

  it('shows a disagreement as affected when a piece of its evidence changed on the other device', async () => {
    const tablet = set.device('tablet');
    const ids = await tablet.run(async (db) => {
      await restoreBackupFile(db, FIXTURE, { newEpoch: true });
      await takeAuthorityHere(db);
      await ensureNotebook(db);
      confirmTransfer();
      const formulation = (await db.formulations.toArray()).find((f) => f.adoptedRevisionId && !f.deletedAt)!;
      const revision = (await db.formulationRevisions.get(formulation.adoptedRevisionId!))!;
      const lineId = revision.content.groups[0]!.lines[0]!.id;
      const a = await createCapture(db, { body: 'Card: 10 s' });
      const b = await createCapture(db, { body: 'Page: 30 s' });
      const ea = await useAsEvidence(db, a, { formulationId: formulation.id, elementId: lineId, part: null });
      const eb = await useAsEvidence(db, b, { formulationId: formulation.id, elementId: lineId, part: null });
      const disagreement = await recordUncertainty(db, { kind: 'conflicting-evidence', about: { kind: 'formulation', id: formulation.id }, evidenceIds: [ea, eb], note: 'Which time?' });
      return { a, ea, disagreement };
    });
    const p1 = set.file('p1');
    await tablet.run((db) => handOver(db, p1, APP));
    const desk = set.device('desk');
    await desk.run((db) => receiveHandover(db, p1));
    await desk.run(async () => confirmTransfer());
    await tablet.run((db) => takeAuthorityHere(db));
    // The tablet settles the disagreement; the desk changes what one piece of evidence came to.
    await tablet.run(async (db) => resolveUncertainty(db, ids.disagreement, { kind: 'separate', note: 'Both kept' }, (await db.uncertainties.get(ids.disagreement))!.dot));
    await desk.run((db) => recordOutcome(db, ids.ea, 'set-aside'));
    const back = set.file('back');
    await desk.run((db) => handOver(db, back, APP));
    await tablet.run((db) => receiveHandover(db, back));
    await tablet.run(async (db) => {
      const subject = (await reconciliationView(db)).subjects.find((s) => s.differences.some((d) => d.recordKey === `associations:${ids.ea}`))!;
      expect(subject.key).toBe(`capture:${ids.a}`);
      expect(subject.affected.some((x) => x.startsWith('Disagreement about') && x.endsWith('(resolved)'))).toBe(true);
      expect(subject.differences.find((d) => d.recordKey === `associations:${ids.ea}`)!.differs).toContain('outcome');
    });
  });
});
