/**
 * Tests only (Node): the Rust storage core through its line bridge
 * (src-tauri/store/src/bin/cli.rs), so data tests run against the real
 * storage, not a second implementation of it (F1_PLAN §5.1, R-6).
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { BlobCheck, BlobInfo, Commit, CommitResult, Decl, Engine, ImportMapRequest, Job, JobKind, KeepWholePart, KeepWholeRequest, MepExportSummary, OpenInfo, Query, ReadBackupRequest, ReadMepExportRequest, RecoveryListing, Row, Rows, WriteBackupRequest } from '../../src/data/store/engine';
import { StoreError } from '../../src/data/store/engine';

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

export class CliEngine implements Engine {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private next = 1;
  private exited: Error | null = null;

  /** The core's folder (tests that damage a file on purpose need it). */
  constructor(binary: string, readonly dir: string) {
    this.child = spawn(binary, [dir], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      const msg = JSON.parse(line) as { id: number; ok?: unknown; err?: { code: string; message: string } };
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.err) p.reject(new StoreError(msg.err.code, msg.err.message));
      else p.resolve(msg.ok);
    });
    let stderr = '';
    this.child.stderr.on('data', (d) => (stderr += String(d)));
    this.child.on('exit', (code) => {
      this.exited = new Error(`gus-store-cli exited (${code}): ${stderr}`);
      for (const p of this.pending.values()) p.reject(this.exited);
      this.pending.clear();
    });
  }

  private call<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
    if (this.exited) return Promise.reject(this.exited);
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.child.stdin.write(`${JSON.stringify({ id, op, ...args })}\n`);
    });
  }

  stop(): void {
    this.child.stdin.end();
  }

  open(name: string, decl: Decl): Promise<OpenInfo> {
    return this.call('open', { name, decl });
  }
  close(name: string): Promise<void> {
    return this.call('close', { name });
  }
  drop(name: string): Promise<void> {
    return this.call('drop', { name });
  }
  list(): Promise<string[]> {
    return this.call('list');
  }
  get(name: string, table: string, key: string): Promise<Row | null> {
    return this.call('get', { name, table, key });
  }
  bulkGet(name: string, table: string, keys: string[]): Promise<(Row | null)[]> {
    return this.call('bulkGet', { name, table, keys });
  }
  all(name: string, table: string): Promise<Rows> {
    return this.call('all', { name, table });
  }
  page(name: string, table: string, after: string | null, limit: number): Promise<Rows> {
    return this.call('page', { name, table, after, limit });
  }
  count(name: string, table: string): Promise<{ count: number; rev: number }> {
    return this.call('count', { name, table });
  }
  query(name: string, table: string, query: Query): Promise<Rows> {
    return this.call('query', { name, table, query });
  }
  commit(name: string, commit: Commit): Promise<CommitResult> {
    return this.call('commit', { name, commit });
  }
  prepareUpgrade(name: string): Promise<string> {
    return this.call('prepareUpgrade', { name });
  }
  async blobPiece(token: string, offset: number, bytes: Uint8Array): Promise<void> {
    await this.call('blobPiece', { token, offset, data: Buffer.from(bytes).toString('base64') });
  }
  blobFinish(token: string): Promise<BlobInfo> {
    return this.call('blobFinish', { token });
  }
  async blobAbort(token: string): Promise<void> {
    await this.call('blobAbort', { token });
  }
  putBlob(bytes: Uint8Array): Promise<BlobInfo> {
    return this.call('putBlob', { data: Buffer.from(bytes).toString('base64') });
  }
  async getBlob(hash: string): Promise<Uint8Array> {
    return new Uint8Array(Buffer.from(await this.call<string>('getBlob', { hash }), 'base64'));
  }
  hasBlob(hash: string): Promise<boolean> {
    return this.call('hasBlob', { hash });
  }
  verifyBlob(hash: string): Promise<boolean> {
    return this.call('verifyBlob', { hash });
  }
  checkBlobs(hashes: readonly string[], deep: boolean): Promise<BlobCheck[]> {
    return this.call('checkBlobs', { hashes, deep });
  }
  writeBackup(request: WriteBackupRequest): Promise<unknown> {
    return this.call('writeBackup', { request });
  }
  readBackup(request: ReadBackupRequest): Promise<{ manifest: unknown; data: unknown; mediaRestored: number }> {
    return this.call('readBackup', { request });
  }
  adopt(from: string, reason?: 'restore' | 'import', seal?: string): Promise<{ recovery: string }> {
    return this.call('adopt', { from, ...(reason ? { reason } : {}), ...(seal ? { seal } : {}) });
  }
  seal(name: string): Promise<{ seal: string }> {
    return this.call('seal', { name });
  }
  verifying(): Promise<boolean> {
    return this.call('verifying', {});
  }
  async settleImport(): Promise<void> {
    await this.call('settleImport', {});
  }
  /** Test builds only: the core's private bytes now and at their peak (0 where not measured). */
  testPrivateMemory(): Promise<{ privateBytes: number; peakPrivateBytes: number }> {
    return this.call('testPeakMemory', {});
  }
  /** Test builds only: the core process's peak working set so far, in bytes (0 where not measured). */
  async testPeakMemory(): Promise<number> {
    return (await this.call<{ peakBytes: number }>('testPeakMemory', {})).peakBytes;
  }
  putBack(recovery: string): Promise<{ recovery: string }> {
    return this.call('putBack', { recovery });
  }
  recoveryCopies(): Promise<RecoveryListing> {
    return this.call('recoveryCopies', {});
  }
  async removeRecoveryCopy(file: string): Promise<void> {
    await this.call('removeRecoveryCopy', { file });
  }
  readMepExport(request: ReadMepExportRequest): Promise<MepExportSummary> {
    return this.call('readMepExport', { request });
  }
  pageFields(name: string, table: string, fields: readonly string[], after: string | null, limit: number): Promise<Rows> {
    return this.call('pageFields', { name, table, fields, after, limit });
  }
  checkRecords(name: string, table: string): Promise<{ id: string; problem: string }[]> {
    return this.call('checkRecords', { name, table });
  }
  mepKeepWhole(request: KeepWholeRequest): Promise<KeepWholePart> {
    return this.call('mepKeepWhole', { request });
  }
  mepImportMap(request: ImportMapRequest): Promise<{ written: number }> {
    return this.call('mepImportMap', { request });
  }
  mepProject(scratch: string, table: string, fields: readonly string[], after: number | null, limit: number): Promise<{ rows: { s: number; v: Record<string, unknown> }[] }> {
    return this.call('mepProject', { scratch, table, fields, after, limit });
  }
  addFile(path: string): Promise<{ hash: string; size: number }> {
    return this.call('addFile', { path });
  }
  async diskFree(): Promise<number | null> {
    return ((await this.call('diskFree', {})) as { free: number | null }).free;
  }
  startJob(name: string, kind: JobKind): Promise<Job> {
    return this.call('startJob', { name, kind });
  }
  resumeJobs(name: string): Promise<Job[]> {
    return this.call('resumeJobs', { name });
  }
  job(name: string, id: string): Promise<Job | null> {
    return this.call('job', { name, job: id });
  }
  cancelJob(name: string, id: string): Promise<void> {
    return this.call('cancelJob', { name, job: id });
  }
  installation(): Promise<{ installationId: string; createdAt: string }> {
    return this.call('installation');
  }
  sweep(graceMs: number): Promise<string[]> {
    return this.call('sweep', { graceMs });
  }
}
