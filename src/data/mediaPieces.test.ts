/**
 * Files into the store without the page holding them whole (F2 W2.7): bytes
 * the page has go to the core a piece at a time; a file the chef chose on
 * disk is read by the core itself.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { addChosenFile, getBlob, PIECE_BYTES, putBlob, sendBytes } from './mediaStore';
import type { GusDatabase } from './schema';
import { engine, StoreError } from './store/engine';
import { expectIntegrity, freshDatabase } from './testing';

const dir = mkdtempSync(join(tmpdir(), 'gus-media-pieces-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let db: GusDatabase | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await db?.delete();
  db = undefined;
});

/** Different bytes everywhere, so a misplaced piece changes the hash. */
const bytesOf = (size: number) => {
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = (i * 31 + (i >> 8)) & 0xff;
  return out;
};
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

describe('bytes from the page go a piece at a time', () => {
  it('a file larger than a piece is sent in pieces no larger than one, and stored whole under its hash', async () => {
    db = await freshDatabase();
    const bytes = bytesOf(2 * PIECE_BYTES + 12345);
    const pieces = vi.spyOn(engine(), 'blobPiece');
    const whole = vi.spyOn(engine(), 'putBlob');
    const stored = await putBlob(db, new Blob([bytes], { type: 'image/jpeg' }));
    expect(stored).toEqual({ hash: sha(bytes), size: bytes.length, type: 'image/jpeg' });
    expect(whole).not.toHaveBeenCalled();
    expect(pieces).toHaveBeenCalledTimes(3);
    for (const [, , piece] of pieces.mock.calls) expect(piece.length).toBeLessThanOrEqual(PIECE_BYTES);
    expect(pieces.mock.calls.map(([, offset]) => offset)).toEqual([0, PIECE_BYTES, 2 * PIECE_BYTES]);
    expect(await db.blobs.get(stored.hash)).toMatchObject({ size: bytes.length, type: 'image/jpeg' });
    expect(new Uint8Array(await (await getBlob(db, stored.hash))!.arrayBuffer())).toEqual(bytes);
    await expectIntegrity(db);
  });

  it('the same bytes twice are stored once', async () => {
    const bytes = bytesOf(PIECE_BYTES + 1);
    const a = await sendBytes(new Blob([bytes]));
    const b = await sendBytes(new Blob([bytes]));
    expect(b).toMatchObject({ hash: a.hash, size: a.size, created: false });
  });

  it('a piece out of order is refused, and an abandoned file leaves nothing stored', async () => {
    const token = crypto.randomUUID();
    await engine().blobPiece(token, 0, bytesOf(10));
    await expect(engine().blobPiece(token, 20, bytesOf(10))).rejects.toMatchObject({ code: 'bad-piece' });
    await engine().blobAbort(token);
    await expect(engine().blobFinish(token)).rejects.toBeInstanceOf(StoreError);
  });
});

describe('a file the chef chose on disk', () => {
  it('is read by the core, never by the page, and recorded with its type', async () => {
    db = await freshDatabase();
    const bytes = bytesOf(3 * PIECE_BYTES);
    const path = join(dir, 'plating.JPG');
    writeFileSync(path, bytes);
    const pieces = vi.spyOn(engine(), 'blobPiece');
    const whole = vi.spyOn(engine(), 'putBlob');
    const id = await addChosenFile(db, path, { restriction: 'personal' });
    expect(pieces).not.toHaveBeenCalled();
    expect(whole).not.toHaveBeenCalled();
    expect(await db.mediaRecords.get(id)).toMatchObject({ blobHash: sha(bytes), size: bytes.length, type: 'image/jpeg', restriction: 'personal', original: true });
    await expectIntegrity(db);
  });

  it('a file that isn’t there is refused', async () => {
    db = await freshDatabase();
    await expect(addChosenFile(db, join(dir, 'gone.jpg'))).rejects.toMatchObject({ code: 'not-found' });
    expect(await db.mediaRecords.count()).toBe(0);
  });
});
