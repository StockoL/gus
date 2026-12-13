/**
 * The storage core inside the app: the same messages as the test bridge
 * (src-tauri/store/src/protocol.rs), sent through the app's `store` command.
 * Blob bytes go raw, not as base64. Commits made in another window arrive as
 * `gus:changed` events and are passed on to live views (engine.ts → onChange).
 *
 * It doesn't call Tauri itself: the root (main.tsx) hands it the app's
 * transport from src/platform/ipc.ts, the only place that does.
 */

import { notifyChange, StoreError, type BlobCheck, type BlobInfo, type Commit, type CommitResult, type Decl, type Engine, type ImportMapRequest, type Job, type JobKind, type KeepWholePart, type KeepWholeRequest, type MepExportSummary, type OpenInfo, type Query, type ReadBackupRequest, type ReadMepExportRequest, type RecoveryListing, type Row, type Rows, type WriteBackupRequest } from './engine';

/** How messages reach the app (src/platform/ipc.ts). */
export interface Transport {
  invoke<T>(command: string, args?: unknown): Promise<T>;
  listen<T>(event: string, handler: (payload: T) => void): Promise<unknown>;
  windowLabel(): string;
}

/** Errors from Rust arrive as `{ code, message }`. */
function asStoreError(error: unknown): unknown {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const e = error as { code: unknown; message: unknown };
    return new StoreError(String(e.code), String(e.message));
  }
  return error;
}

export class TauriEngine implements Engine {
  constructor(private readonly transport: Transport) {}

  private async send<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
    try {
      return await this.transport.invoke<T>('store', { message: { op, ...args } });
    } catch (error) {
      throw asStoreError(error);
    }
  }

  /** Starts passing other windows' commits to this window's live views. */
  async listenForChanges(): Promise<void> {
    const me = this.transport.windowLabel();
    await this.transport.listen<{ name: string; tables: string[]; window: string }>('gus:changed', (payload) => {
      // This window's own commits were announced when they were made.
      if (payload.window !== me) notifyChange(payload.name, payload.tables);
    });
  }

  open(name: string, decl: Decl): Promise<OpenInfo> {
    return this.send('open', { name, decl });
  }
  close(name: string): Promise<void> {
    return this.send('close', { name });
  }
  drop(name: string): Promise<void> {
    return this.send('drop', { name });
  }
  list(): Promise<string[]> {
    return this.send('list');
  }
  get(name: string, table: string, key: string): Promise<Row | null> {
    return this.send('get', { name, table, key });
  }
  bulkGet(name: string, table: string, keys: string[]): Promise<(Row | null)[]> {
    return this.send('bulkGet', { name, table, keys });
  }
  all(name: string, table: string): Promise<Rows> {
    return this.send('all', { name, table });
  }
  page(name: string, table: string, after: string | null, limit: number): Promise<Rows> {
    return this.send('page', { name, table, after, limit });
  }
  query(name: string, table: string, query: Query): Promise<Rows> {
    return this.send('query', { name, table, query });
  }
  commit(name: string, commit: Commit): Promise<CommitResult> {
    return this.send('commit', { name, commit });
  }
  count(name: string, table: string): Promise<{ count: number; rev: number }> {
    return this.send('count', { name, table });
  }
  prepareUpgrade(name: string): Promise<string> {
    return this.send('prepareUpgrade', { name });
  }
  async blobPiece(token: string, offset: number, bytes: Uint8Array): Promise<void> {
    await this.send('blobPiece', { token, offset, data: toBase64(bytes) });
  }
  blobFinish(token: string): Promise<BlobInfo> {
    return this.send('blobFinish', { token });
  }
  async blobAbort(token: string): Promise<void> {
    await this.send('blobAbort', { token });
  }
  async putBlob(bytes: Uint8Array): Promise<BlobInfo> {
    try {
      return await this.transport.invoke<BlobInfo>('store_put_blob', bytes);
    } catch (error) {
      throw asStoreError(error);
    }
  }
  async getBlob(hash: string): Promise<Uint8Array> {
    try {
      return new Uint8Array(await this.transport.invoke<ArrayBuffer>('store_get_blob', { hash }));
    } catch (error) {
      throw asStoreError(error);
    }
  }
  hasBlob(hash: string): Promise<boolean> {
    return this.send('hasBlob', { hash });
  }
  verifyBlob(hash: string): Promise<boolean> {
    return this.send('verifyBlob', { hash });
  }
  checkBlobs(hashes: readonly string[], deep: boolean): Promise<BlobCheck[]> {
    return this.send('checkBlobs', { hashes, deep });
  }
  writeBackup(request: WriteBackupRequest): Promise<unknown> {
    return this.send('writeBackup', { request });
  }
  readBackup(request: ReadBackupRequest): Promise<{ manifest: unknown; data: unknown; mediaRestored: number }> {
    return this.send('readBackup', { request });
  }
  adopt(from: string, reason?: 'restore' | 'import', seal?: string): Promise<{ recovery: string }> {
    return this.send('adopt', { from, ...(reason ? { reason } : {}), ...(seal ? { seal } : {}) });
  }
  seal(name: string): Promise<{ seal: string }> {
    return this.send('seal', { name });
  }
  verifying(): Promise<boolean> {
    return this.send('verifying', {});
  }
  async settleImport(): Promise<void> {
    await this.send('settleImport', {});
  }
  putBack(recovery: string): Promise<{ recovery: string }> {
    return this.send('putBack', { recovery });
  }
  recoveryCopies(): Promise<RecoveryListing> {
    return this.send('recoveryCopies', {});
  }
  async removeRecoveryCopy(file: string): Promise<void> {
    await this.send('removeRecoveryCopy', { file });
  }
  readMepExport(request: ReadMepExportRequest): Promise<MepExportSummary> {
    return this.send('readMepExport', { request });
  }
  pageFields(name: string, table: string, fields: readonly string[], after: string | null, limit: number): Promise<Rows> {
    return this.send('pageFields', { name, table, fields, after, limit });
  }
  checkRecords(name: string, table: string): Promise<{ id: string; problem: string }[]> {
    return this.send('checkRecords', { name, table });
  }
  mepKeepWhole(request: KeepWholeRequest): Promise<KeepWholePart> {
    return this.send('mepKeepWhole', { request });
  }
  mepImportMap(request: ImportMapRequest): Promise<{ written: number }> {
    return this.send('mepImportMap', { request });
  }
  mepProject(scratch: string, table: string, fields: readonly string[], after: number | null, limit: number): Promise<{ rows: { s: number; v: Record<string, unknown> }[] }> {
    return this.send('mepProject', { scratch, table, fields, after, limit });
  }
  addFile(path: string): Promise<{ hash: string; size: number }> {
    return this.send('addFile', { path });
  }
  async diskFree(): Promise<number | null> {
    return ((await this.send('diskFree')) as { free: number | null }).free;
  }
  startJob(name: string, kind: JobKind): Promise<Job> {
    return this.send('startJob', { name, kind });
  }
  resumeJobs(name: string): Promise<Job[]> {
    return this.send('resumeJobs', { name });
  }
  job(name: string, id: string): Promise<Job | null> {
    return this.send('job', { name, job: id });
  }
  cancelJob(name: string, id: string): Promise<void> {
    return this.send('cancelJob', { name, job: id });
  }
  installation(): Promise<{ installationId: string; createdAt: string }> {
    return this.send('installation');
  }
  sweep(graceMs: number): Promise<string[]> {
    return this.send('sweep', { graceMs });
  }
}

/** Base64 of a piece (bounded: a piece is a few megabytes), built in slices to keep the argument lists short. */
function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
