/**
 * F9 checkpoint 2: checked handover, editing authority, interruption and
 * recovery (FPU §5.1; D151, D178). Synthetic data only.
 *
 * Every device is its own storage core in its own folder: its own installation,
 * notebook and content store. Packages pass only as files. A device can be
 * restarted (its core stopped and started again on the same folder), or
 * started with a kill point so its core ends part-way through an operation.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CliEngine } from '../../../tests/setup/cliEngine';
import { backUpNotebook, restoreNotebook, settleBackupStaging } from '../backup/backup';
import { restoreBackupFile } from '../../data/backup/fileBackup';
import { createCapture, deleteCapture, editCapture, linksFrom } from '../../data/captures';
import { checkIntegrity } from '../../data/integrity';
import { addMedia, getBlob, sha256Hex } from '../../data/mediaStore';
import { syntheticImage } from '../../data/testing';
import { createRecord, ensureNotebook, readNotebookIdentity, tombstone } from '../../data/records';
import { GusDatabase, type Association } from '../../data/schema';
import { engine, setEngine, type Engine } from '../../data/store/engine';
import {
  cancelHandover,
  confirmationCode,
  confirmHandover,
  holdsAuthority,
  readAuthority,
  takeAuthorityHere,
} from '../../data/transfer/authority';
import { CAPTURE_STORE, openCaptureStore, waitingCaptures } from '../../data/transfer/captureStore';
import { notebookVector } from '../../data/transfer/package';
import {
  captureTarget,
  confirmTransfer,
  handOver,
  HandoverError,
  receiveHandover,
  receivedCode,
  revokeTransferConfirmation,
  saveAgain,
  sendCapturesOnly,
  settleTransfers,
  transferConfirmed,
} from './handover';

const binary = fileURLToPath(new URL(`../../../src-tauri/target/debug/gus-store-cli${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'gus-handover-'));
const APP = 'test';
const FIXTURE = join(__dirname, '..', '..', '..', 'tests', 'fixtures', 'notebooks', 'scaling.zip');
let home: Engine;

/** Device-local storage as a page has it (the confirmation is kept there, per device). */
class MemoryStorage {
  private items = new Map<string, string>();
  getItem(k: string) {
    return this.items.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.items.set(k, v);
  }
  removeItem(k: string) {
    this.items.delete(k);
  }
  clear() {
    this.items.clear();
  }
}

/** One of the chef's devices: a storage core on its own folder, with its own device storage. */
class Device {
  core: CliEngine;
  readonly storage = new MemoryStorage();
  constructor(readonly name: string, readonly dir = mkdtempSync(join(root, `${name}-`))) {
    this.core = new CliEngine(binary, this.dir);
  }
  async run<T>(fn: (db: GusDatabase) => Promise<T>): Promise<T> {
    const was = engine();
    setEngine(this.core);
    (globalThis as { window?: unknown }).window = { localStorage: this.storage, sessionStorage: new MemoryStorage() };
    try {
      const db = new GusDatabase('gus');
      await db.open();
      return await fn(db);
    } finally {
      delete (globalThis as { window?: unknown }).window;
      setEngine(was);
    }
  }
  /** The app stopped and started again: the core reopens the folder (finishing any recorded switch). */
  async restart(env: Record<string, string> = {}): Promise<void> {
    this.core.stop();
    await this.core.ended;
    const saved = { ...process.env };
    Object.assign(process.env, env);
    try {
      this.core = new CliEngine(binary, this.dir);
    } finally {
      for (const k of Object.keys(env)) if (saved[k] === undefined) delete process.env[k];
    }
  }
  async stop(): Promise<void> {
    this.core.stop();
    await this.core.ended;
  }
}

const devices: Device[] = [];
const device = (name: string) => {
  const d = new Device(name);
  devices.push(d);
  return d;
};
const file = (name: string) => join(root, `${name}-${crypto.randomUUID()}.gus-transfer`);

beforeAll(() => {
  home = engine();
});
afterAll(async () => {
  setEngine(home);
  for (const d of devices) await d.stop().catch(() => undefined);
  rmSync(root, { recursive: true, force: true });
});

/** A tablet holding a notebook (the scaling fixture restored, authority then taken deliberately), with disclosure confirmed. */
async function tabletWithNotebook(): Promise<Device> {
  const tablet = device('tablet');
  await tablet.run(async (db) => {
    await restoreBackupFile(db, FIXTURE, { newEpoch: true });
    await takeAuthorityHere(db);
    await ensureNotebook(db);
    confirmTransfer();
  });
  return tablet;
}

const recordsOf = async (db: GusDatabase) => {
  const out: Record<string, unknown[]> = {};
  for (const t of ['captures', 'preparations', 'formulations', 'associations', 'mediaRecords']) out[t] = (await db.table<{ id: string }>(t).toArray()).sort((a, b) => a.id.localeCompare(b.id));
  return out;
};

describe('an ordinary day of transfer (S-10)', () => {
  it('hands over, receives, confirms by code, works, and hands back by a changes-only package', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');

    // Disclosure first: without the confirmation, nothing is handed over and the tablet still edits.
    await tablet.run(async (db) => {
      revokeTransferConfirmation();
      expect(transferConfirmed()).toBe(false);
      await expect(handOver(db, file('refused'), APP)).rejects.toMatchObject({ problem: 'needs-confirmation' });
      expect(await holdsAuthority(db)).toBe(true);
      await createCapture(db, { body: 'Still editing here' });
      confirmTransfer();
    });

    // Hand over at 22:00: read-only from now, durably (a restart doesn't give it back).
    const evening = file('evening');
    const handed = await tablet.run((db) => handOver(db, evening, APP));
    expect(handed.manifest.kind).toBe('complete');
    await tablet.restart();
    await tablet.run(async (db) => {
      expect(await readAuthority(db)).toMatchObject({ state: 'relinquished', handed: { packageId: handed.manifest.transfer.packageId, written: true, confirmed: false } });
      expect(await holdsAuthority(db)).toBe(false);
      await expect(createCapture(db, { body: 'Not into the read-only copy' })).rejects.toMatchObject({ code: 'read-only' });
      // Reading still works.
      expect((await db.preparations.toArray()).length).toBeGreaterThan(0);
    });

    // The desk is new: it takes the whole notebook and editing authority, and shows a code.
    const receipt = await desk.run((db) => receiveHandover(db, evening));
    expect(receipt.kind).toBe('adopt');
    const code = await desk.run(async (db) => {
      expect(await holdsAuthority(db)).toBe(true);
      expect(await checkIntegrity(db, { deep: true })).toEqual([]);
      return (await receivedCode(db))!;
    });
    expect(code).toBe(await confirmationCode(handed.manifest.transfer.packageId));

    // Confirmed on the tablet with the code (a wrong one is refused); it stays read-only.
    await tablet.run(async (db) => {
      await expect(confirmHandover(db, 'WRONG1')).rejects.toThrow(/doesn’t match/);
      await confirmHandover(db, code.toLowerCase());
      expect(await readAuthority(db)).toMatchObject({ state: 'relinquished', handed: { confirmed: true } });
      expect(await holdsAuthority(db)).toBe(false);
    });

    // The desk works, then hands back at 08:00: only the changes travel.
    const morning = file('morning');
    const back = await desk.run(async (db) => {
      confirmTransfer();
      await createCapture(db, { body: 'Adopted two drafts at the desk' });
      return handOver(db, morning, APP);
    });
    expect(back.manifest.kind).toBe('changes');
    expect(back.manifest.counts.captures).toBe(1);
    const applied = await tablet.run((db) => receiveHandover(db, morning));
    expect(applied.kind).toBe('apply');
    await tablet.run(async (db) => {
      expect(await holdsAuthority(db)).toBe(true);
      const a = await readAuthority(db);
      // The desk's package confirms the evening's handover too.
      expect(a.lastConfirmed).toBeTruthy();
      expect((await db.captures.toArray()).some((c) => c.body === 'Adopted two drafts at the desk')).toBe(true);
    });
    await desk.run(async (db) => expect(await holdsAuthority(db)).toBe(false));
    expect(await tablet.run(notebookVector)).toEqual(await desk.run(notebookVector));
    expect(await tablet.run(recordsOf)).toEqual(await desk.run(recordsOf));
  });
});

describe('resending, replay and stale packages', () => {
  it('a damaged package is refused, the same package saved again is received once, and an older one is refused', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const first = file('first');
    const handed = await tablet.run((db) => handOver(db, first, APP));
    const damaged = file('damaged');
    const bytes = Buffer.from(readFileSync(first));
    bytes[Math.floor(bytes.length / 2)]! ^= 0xff;
    writeFileSync(damaged, bytes);
    await expect(desk.run((db) => receiveHandover(db, damaged))).rejects.toMatchObject({ problem: 'damaged' });
    await desk.run(async (db) => expect((await db.preparations.count())).toBe(0));

    // Authority in transit: the tablet stays read-only and saves the same package again.
    const again = file('again');
    const resent = await tablet.run((db) => saveAgain(db, again, APP));
    expect(resent.manifest.transfer.packageId).toBe(handed.manifest.transfer.packageId);
    expect(resent.manifest.transfer.head).toEqual(handed.manifest.transfer.head);
    await tablet.run(async (db) => expect(await holdsAuthority(db)).toBe(false));
    expect((await desk.run((db) => receiveHandover(db, again))).kind).toBe('adopt');

    // The first copy arriving later is the same package: recognised and ignored.
    await expect(desk.run((db) => receiveHandover(db, first))).rejects.toMatchObject({ problem: 'duplicate' });
    // After the desk works, the old package is older than the desk: refused, nothing overwritten.
    await desk.run((db) => createCapture(db, { body: 'Newer than the package' }));
    const before = await desk.run(recordsOf);
    await expect(desk.run((db) => receiveHandover(db, again))).rejects.toMatchObject({ problem: 'stale' });
    expect(await desk.run(recordsOf)).toEqual(before);
  });

  it('a handover whose package was never written can be cancelled; one that may exist cannot', async () => {
    const tablet = await tabletWithNotebook();
    await expect(tablet.run((db) => handOver(db, join(root, 'no-such-folder', 'x.gus-transfer'), APP))).rejects.toThrow();
    await tablet.run(async (db) => {
      expect(await readAuthority(db)).toMatchObject({ state: 'relinquished', handed: { written: false, writeFailed: true } });
      await cancelHandover(db);
      expect(await holdsAuthority(db)).toBe(true);
    });
    await tablet.run((db) => handOver(db, file('written'), APP));
    await expect(tablet.run((db) => cancelHandover(db))).rejects.toThrow(/may already exist/);
    await tablet.run(async (db) => expect(await holdsAuthority(db)).toBe(false));
  });
});

describe('receiving fails safely', () => {
  it('a package that fails the integrity check changes nothing: notebook, authority, no staging left', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const whole = file('whole');
    await tablet.run((db) => handOver(db, whole, APP));
    await desk.run((db) => receiveHandover(db, whole));
    // The desk, holding, writes a record that breaks the notebook's integrity (an association to nothing).
    const broken = file('broken');
    await desk.run(async (db) => {
      const capture = await createCapture(db, { body: 'Points at nothing' });
      await createRecord<Association>(db, 'associations', {
        from: { kind: 'capture', id: capture },
        to: { kind: 'preparation', id: crypto.randomUUID() },
        fromKey: `capture:${capture}`,
        toKey: 'preparation:missing',
        role: 'about',
        status: 'direct',
        createdBy: 'chef',
        part: null,
        outcome: null,
      } as never);
      confirmTransfer();
      await handOver(db, broken, APP);
    });
    const before = await tablet.run(recordsOf);
    const vector = await tablet.run(notebookVector);
    await expect(tablet.run((db) => receiveHandover(db, broken))).rejects.toMatchObject({ problem: 'integrity' });
    await tablet.run(async (db) => {
      expect(await recordsOf(db)).toEqual(before);
      expect(await notebookVector(db)).toEqual(vector);
      // Still read-only: a failed receipt never grants authority.
      expect(await holdsAuthority(db)).toBe(false);
      expect((await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'))).toEqual([]);
    });
  });

  const points = ['receive:copied', 'restore:staged', 'adopt:authority', 'switch:recorded', 'switch:old-moved', 'switch:new-moved'];
  for (const point of points) {
    it(`an interruption at ${point} leaves the notebook either as it was or wholly received, never between`, async () => {
      const tablet = await tabletWithNotebook();
      const desk = device('desk');
      const whole = file('whole');
      await tablet.run((db) => handOver(db, whole, APP));
      await desk.run((db) => receiveHandover(db, whole));
      const changes = file('changes');
      await desk.run(async (db) => {
        await createCapture(db, { body: `Across ${point}` });
        confirmTransfer();
        await handOver(db, changes, APP);
      });
      const before = await tablet.run(notebookVector);
      const after = await desk.run(notebookVector);
      const [authorityBefore, identityBefore] = await tablet.run(async (db) => [await readAuthority(db), await readNotebookIdentity(db)] as const);
      const packageId = JSON.parse(strFromU8(unzipSync(readFileSync(changes), { filter: (f) => f.name === 'manifest.json' })['manifest.json']!)).transfer.packageId as string;
      const copies = async () => (await tablet.run(async () => (await engine().recoveryCopies()).copies)).filter((c) => c.reason === 'receive').length;
      const copiesBefore = await copies();

      await tablet.restart({ GUS_KILL_AT: point });
      await expect(tablet.run((db) => receiveHandover(db, changes))).rejects.toThrow();
      await tablet.restart();
      const [vector, holds, problems, authority, identity] = await tablet.run(async (db) => {
        await settleTransfers(db);
        return [await notebookVector(db), await holdsAuthority(db), await checkIntegrity(db), await readAuthority(db), await readNotebookIdentity(db)] as const;
      });
      expect(problems).toEqual([]);
      // The switch is never left half-done: no switch record waits, and the notebook is the same notebook.
      expect(existsSync(join(tablet.dir, 'switch.json'))).toBe(false);
      expect(identity?.notebookId).toBe(identityBefore?.notebookId);
      if (JSON.stringify(vector) === JSON.stringify(before)) {
        // Not received: records, identity and the durable authority exactly as they were; no recovery copy made.
        expect(holds).toBe(false);
        expect(authority).toEqual(authorityBefore);
        expect(identity).toEqual(identityBefore);
        expect(await copies()).toBe(copiesBefore);
        // Receiving again completes it.
        expect((await tablet.run((db) => receiveHandover(db, changes))).kind).toBe('apply');
        await tablet.run(async (db) => expect(await holdsAuthority(db)).toBe(true));
      } else {
        // Received whole, with the authority it brings, durably, and the notebook as it was kept.
        expect(vector).toEqual(after);
        expect(holds).toBe(true);
        expect(authority).toMatchObject({ state: 'holder', received: { packageId } });
        expect(await copies()).toBe(copiesBefore + 1);
      }
      await tablet.run(async () => expect((await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'))).toEqual([]));
    });
  }
});

describe('restoring fails safely (F10 stage A; the restore:staged gap in F2-FINAL §3)', () => {
  for (const point of ['restore:staged', 'switch:recorded', 'switch:old-moved', 'switch:new-moved']) {
    it(`an interruption of a restore at ${point} leaves the notebook as it was or wholly restored, never between`, async () => {
      const tablet = await tabletWithNotebook();
      const backup = join(root, `tablet-${crypto.randomUUID()}.zip`);
      await tablet.run((db) => backUpNotebook(db, APP, async () => backup));
      const backedUp = await tablet.run(recordsOf);
      // Work after the backup: what a completed restore replaces, and an incomplete one must keep.
      await tablet.run((db) => createCapture(db, { body: `After the backup (${point})` }));
      const current = await tablet.run(recordsOf);
      const identityBefore = await tablet.run(readNotebookIdentity);
      const restoreCopies = async () => (await tablet.run(async () => (await engine().recoveryCopies()).copies)).filter((c) => c.reason === 'restore').length;
      const copiesBefore = await restoreCopies();

      await tablet.restart({ GUS_KILL_AT: point });
      await expect(tablet.run(async () => restoreNotebook(backup))).rejects.toThrow();
      await tablet.restart();
      // What the app does at start.
      await tablet.run(() => settleBackupStaging());
      const [records, problems, identity] = await tablet.run(async (db) => [await recordsOf(db), await checkIntegrity(db, { deep: true }), await readNotebookIdentity(db)] as const);
      expect(problems).toEqual([]);
      expect(existsSync(join(tablet.dir, 'switch.json'))).toBe(false);
      expect(identity?.notebookId).toBe(identityBefore?.notebookId);
      await tablet.run(async () => expect((await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'))).toEqual([]));
      if (JSON.stringify(records) === JSON.stringify(current)) {
        // Not restored: the notebook, its identity and the recovery copies exactly as they were; restoring again completes it.
        expect(identity).toEqual(identityBefore);
        expect(await restoreCopies()).toBe(copiesBefore);
        expect(await tablet.run(async () => restoreNotebook(backup))).toMatchObject({ ok: true });
        await tablet.restart();
        expect(await tablet.run(recordsOf)).toEqual(backedUp);
      } else {
        // Restored whole: the backup's records in a new epoch, with the notebook as it was kept as a recovery copy.
        expect(records).toEqual(backedUp);
        expect(identity?.epoch).not.toBe(identityBefore?.epoch);
        expect(await restoreCopies()).toBe(copiesBefore + 1);
      }
    });
  }
});

describe('authority across restore and put-back (D178 U-2)', () => {
  it('a relinquished device stays relinquished after restoring its own earlier backup and restarting', async () => {
    const tablet = await tabletWithNotebook();
    const backup = join(root, `tablet-${crypto.randomUUID()}.zip`);
    await tablet.run((db) => backUpNotebook(db, APP, async () => backup));
    await tablet.run((db) => handOver(db, file('away'), APP));
    await tablet.run(async () => expect(await restoreNotebook(backup)).toMatchObject({ ok: true }));
    await tablet.restart();
    await tablet.run(async (db) => {
      expect(await holdsAuthority(db)).toBe(false);
      expect(await readAuthority(db)).toMatchObject({ state: 'relinquished' });
      await expect(createCapture(db, { body: 'x' })).rejects.toMatchObject({ code: 'read-only' });
    });
  });

  it('a holder keeps authority restoring its own backup; a fresh installation restoring it gains none', async () => {
    const tablet = await tabletWithNotebook();
    const backup = join(root, `holder-${crypto.randomUUID()}.zip`);
    await tablet.run((db) => backUpNotebook(db, APP, async () => backup));
    await tablet.run(async () => expect(await restoreNotebook(backup)).toMatchObject({ ok: true }));
    await tablet.restart();
    await tablet.run(async (db) => {
      expect(await holdsAuthority(db)).toBe(true);
      await createCapture(db, { body: 'Still the holder' });
    });

    const fresh = device('fresh');
    await fresh.run(async () => expect(await restoreNotebook(backup)).toMatchObject({ ok: true }));
    await fresh.restart();
    await fresh.run(async (db) => {
      expect(await holdsAuthority(db)).toBe(false);
      await expect(createCapture(db, { body: 'x' })).rejects.toMatchObject({ code: 'read-only' });
      // Only the deliberate route gives it authority.
      await takeAuthorityHere(db);
      await createCapture(db, { body: 'Taken here knowingly' });
    });
  });

  it('putting back a copy made while it held authority doesn’t give a relinquished device authority back, nor the reverse', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const whole = file('whole');
    await tablet.run((db) => handOver(db, whole, APP));
    await desk.run((db) => receiveHandover(db, whole));
    const back = file('back');
    await desk.run(async (db) => {
      confirmTransfer();
      await handOver(db, back, APP);
    });
    // The tablet receives: the notebook as it was (relinquished) is kept as a recovery copy.
    await tablet.run((db) => receiveHandover(db, back));
    const copy = (await tablet.run(async () => (await engine().recoveryCopies()).copies)).find((c) => c.file.includes('before-receive'))!;
    expect(copy).toBeTruthy();
    // Put back while holding: still the holder (the copy's relinquished state is history).
    await tablet.run(async () => engine().putBack(copy.file));
    await tablet.restart();
    await tablet.run(async (db) => expect(await holdsAuthority(db)).toBe(true));

    // The desk, relinquished, puts back the copy made when it received (it was empty then, holding nothing).
    const deskCopies = await desk.run(async () => (await engine().recoveryCopies()).copies);
    await desk.run(async () => engine().putBack(deskCopies.find((c) => c.file.includes('before-receive'))!.file));
    await desk.restart();
    await desk.run(async (db) => expect(await holdsAuthority(db)).toBe(false));
  });
});

describe('exceptional recovery', () => {
  it('takes authority here deliberately, starting a branch; the next package is complete', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const whole = file('whole');
    await tablet.run((db) => handOver(db, whole, APP));
    await desk.run((db) => receiveHandover(db, whole));
    await desk.run(async (db) => {
      confirmTransfer();
      await handOver(db, file('left-on-a-stick'), APP);
    });
    // The package never arrives; the desk takes authority back knowingly.
    await desk.run(async (db) => {
      const a = await takeAuthorityHere(db);
      expect(a.recovered?.branch).toBeTruthy();
      await createCapture(db, { body: 'On the new branch' });
    });
    await desk.restart();
    const next = await desk.run((db) => handOver(db, file('after-recovery'), APP));
    expect(next.manifest.kind).toBe('complete');
  });
});

describe('capture without authority (S-12; D178 U-3)', () => {
  it('captures go to the capture store, survive restart and restore, reach the holder by a capture-only package, and join the notebook when authority returns', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const whole = file('whole');
    await tablet.run((db) => handOver(db, whole, APP));
    await desk.run((db) => receiveHandover(db, whole));
    const [kept, gone] = await desk.run(async (db) => (await db.preparations.toArray()).slice(0, 2).map((p) => p.id));

    // At work, the tablet is read-only but captures, with what the chef was looking at.
    const backup = join(root, `ro-${crypto.randomUUID()}.zip`);
    await tablet.run((db) => backUpNotebook(db, APP, async () => backup));
    const [first, second] = await tablet.run(async (db) => {
      const target = await captureTarget(db);
      expect(target.name).toBe(CAPTURE_STORE);
      const a = await createCapture(target, { body: 'New plating, photographed', context: { kind: 'preparation', id: kept! } });
      const b = await createCapture(target, { body: 'Chef says 24 h minimum', context: { kind: 'preparation', id: gone! } });
      return [a, b];
    });
    await tablet.restart();
    await tablet.run(async () => expect(await restoreNotebook(backup)).toMatchObject({ ok: true }));
    await tablet.restart();
    await tablet.run(async (db) => expect(await waitingCaptures(await openCaptureStore(db))).toBe(2));

    // Meanwhile the desk deletes one of the preparations the captures point at.
    await desk.run((db) => tombstone(db, 'preparations', gone!));

    // Sent to the desk without moving authority: they join its notebook, associations assessed.
    const onlyCaptures = file('captures');
    await tablet.run((db) => sendCapturesOnly(db, onlyCaptures, APP));
    const sent = await desk.run((db) => receiveHandover(db, onlyCaptures));
    expect(sent.kind).toBe('captures');
    if (sent.kind !== 'captures') return;
    expect(sent.incorporation.assessed.map((a) => a.state).sort()).toEqual(['current', 'deleted']);
    await desk.run(async (db) => {
      expect(await holdsAuthority(db)).toBe(true);
      expect((await db.captures.get(first!))?.body).toBe('New plating, photographed');
      expect((await linksFrom(db, { kind: 'capture', id: second! }))[0]?.to).toEqual({ kind: 'preparation', id: gone });
    });
    await tablet.run(async (db) => expect(await holdsAuthority(db)).toBe(false));

    // Evening: authority comes back; the captures, already in the notebook, leave the store; nothing is doubled.
    const evening = file('evening');
    await desk.run(async (db) => {
      confirmTransfer();
      await handOver(db, evening, APP);
    });
    // The tablet's notebook was replaced by its restore (a new epoch): the changes-only package can't
    // apply, and a complete one replaces it only with the chef's agreement, keeping a recovery copy (U-2).
    await expect(tablet.run((db) => receiveHandover(db, evening))).rejects.toMatchObject({ problem: 'other-epoch', replaceable: false });
    const whole2 = file('evening-whole');
    expect((await desk.run((db) => saveAgain(db, whole2, APP, { complete: true }))).manifest.kind).toBe('complete');
    await expect(tablet.run((db) => receiveHandover(db, whole2))).rejects.toMatchObject({ problem: 'other-epoch', replaceable: true, unshared: 0 });
    await tablet.run(async (db) => expect(await waitingCaptures(await openCaptureStore(db))).toBe(2));
    const replaced = await tablet.run((db) => receiveHandover(db, whole2, { replace: true }));
    expect(replaced).toMatchObject({ kind: 'replace' });
    expect('recovery' in replaced && replaced.recovery).toContain('before-receive');
    await tablet.restart();
    await tablet.run(async (db) => {
      await settleTransfers(db);
      expect(await waitingCaptures(await openCaptureStore(db))).toBe(0);
      const mine = (await db.captures.toArray()).filter((c) => c.id === first || c.id === second);
      expect(mine).toHaveLength(2);
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });

  it('a photo captured without authority travels with its original bytes, checked, to the device that edits', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const whole = file('whole');
    await tablet.run((db) => handOver(db, whole, APP));
    await desk.run((db) => receiveHandover(db, whole));
    const photo = syntheticImage(7);
    const original = await sha256Hex(new Uint8Array(await photo.arrayBuffer()));
    const id = await tablet.run(async (db) => {
      const store = await captureTarget(db);
      const media = await addMedia(store, photo, { origin: 'camera' });
      return createCapture(store, { body: 'Photo of the pass', mediaRecordIds: [media] });
    });
    const onlyCaptures = file('photo');
    await tablet.run((db) => sendCapturesOnly(db, onlyCaptures, APP));
    const sent = await desk.run((db) => receiveHandover(db, onlyCaptures));
    expect(sent.kind).toBe('captures');
    await desk.run(async (db) => {
      const capture = await db.captures.get(id);
      const media = await db.mediaRecords.get(capture!.mediaRecordIds[0]!);
      expect(media?.blobHash).toBe(original);
      const bytes = await getBlob(db, media!.blobHash);
      expect(await sha256Hex(new Uint8Array(await bytes!.arrayBuffer()))).toBe(original);
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });

  it('media cleanup keeps the bytes of a photo waiting in the capture store (C7)', async () => {
    const tablet = await tabletWithNotebook();
    await tablet.run((db) => handOver(db, file('away'), APP));
    const photo = syntheticImage(9);
    const hash = await sha256Hex(new Uint8Array(await photo.arrayBuffer()));
    await tablet.run(async (db) => {
      const store = await captureTarget(db);
      await createCapture(store, { body: 'Photo', mediaRecordIds: [await addMedia(store, photo)] });
      // The notebook refers to nothing new; cleanup there, then the core's sweep of the folder.
      await engine().sweep(0);
      expect(await getBlob(store, hash)).toBeTruthy();
      await takeAuthorityHere(db);
      await settleTransfers(db);
      await engine().sweep(0);
      expect(await getBlob(db, hash)).toBeTruthy();
    });
  });

  it('a capture waiting on the device can be reread, corrected or deleted before it joins; a deleted one never reaches the notebook', async () => {
    const tablet = await tabletWithNotebook();
    await tablet.run((db) => handOver(db, file('away'), APP));
    const [kept, dropped] = await tablet.run(async (db) => {
      const store = await captureTarget(db);
      const a = await createCapture(store, { body: 'Chef sais 24 h' });
      const b = await createCapture(store, { body: 'Wrong page' });
      await editCapture(store, a, { body: 'Chef says 24 h' });
      await deleteCapture(store, b);
      expect((await store.captures.get(a))?.body).toBe('Chef says 24 h');
      return [a, b];
    });
    await tablet.run(async (db) => {
      await takeAuthorityHere(db);
      await settleTransfers(db);
      expect((await db.captures.get(kept))?.body).toBe('Chef says 24 h');
      expect(await db.captures.get(dropped)).toBeUndefined();
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });

  it('captures made without authority join the notebook on exceptional recovery, with their own times', async () => {
    const tablet = await tabletWithNotebook();
    await tablet.run((db) => handOver(db, file('away'), APP));
    const at = '2026-12-15T10:05:00.000Z';
    const id = await tablet.run(async (db) => createCapture(await captureTarget(db), { body: 'Page 12', capturedAt: at }));
    await tablet.run(async (db) => {
      await takeAuthorityHere(db);
      const done = await settleTransfers(db);
      expect(done?.added.captures).toBe(1);
      expect((await db.captures.get(id))?.capturedAt).toBe(at);
      expect(await waitingCaptures(await openCaptureStore(db))).toBe(0);
      expect(await checkIntegrity(db)).toEqual([]);
    });
  });
});

describe('the confirmation for private transfer (D178 U-4)', () => {
  it('a capture-only package needs it too; it changes no restriction, in either kind of package', async () => {
    const tablet = await tabletWithNotebook();
    const desk = device('desk');
    const whole = file('whole');
    await tablet.run((db) => handOver(db, whole, APP));
    await desk.run((db) => receiveHandover(db, whole));
    const restrictions = async (db: GusDatabase) => {
      const out: Record<string, unknown> = {};
      for (const t of ['captures', 'preparations', 'formulations', 'formulationRevisions', 'mediaRecords', 'associations']) for (const r of await db.table<{ id: string; restriction?: unknown }>(t).toArray()) out[`${t}:${r.id}`] = r.restriction ?? null;
      return out;
    };
    expect(await desk.run(restrictions)).toEqual(await tablet.run(restrictions));

    const id = await tablet.run(async (db) => createCapture(await captureTarget(db), { body: 'Not known whose' }));
    await tablet.run(async (db) => {
      revokeTransferConfirmation();
      await expect(sendCapturesOnly(db, file('refused'), APP)).rejects.toMatchObject({ problem: 'needs-confirmation' });
      confirmTransfer();
    });
    const sent = file('captures');
    await tablet.run((db) => sendCapturesOnly(db, sent, APP));
    await desk.run((db) => receiveHandover(db, sent));
    await desk.run(async (db) => expect((await db.captures.get(id))?.restriction).toBe('unknown'));
  });

  it('is per device and revocable, and refuses the whole handover without it', async () => {
    const tablet = await tabletWithNotebook();
    const other = device('other');
    await other.run(async () => expect(transferConfirmed()).toBe(false));
    await tablet.run(async (db) => {
      expect(transferConfirmed()).toBe(true);
      revokeTransferConfirmation();
      await expect(handOver(db, file('x'), APP)).rejects.toBeInstanceOf(HandoverError);
      expect(await holdsAuthority(db)).toBe(true);
    });
  });
});

