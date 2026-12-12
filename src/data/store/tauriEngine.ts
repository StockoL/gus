/**
 * The storage core inside the app: the same messages as the test bridge
 * (src-tauri/store/src/protocol.rs), sent through Tauri's `store` command.
 * Blob bytes go raw, not as base64. Commits made in another window arrive as
 * `gus:changed` events and are passed on to live views (engine.ts → onChange).
 */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { notifyChange, StoreError, type BlobInfo, type Commit, type CommitResult, type Decl, type Engine, type Job, type JobKind, type OpenInfo, type Query, type ReadBackupRequest, type Row, type Rows, type WriteBackupRequest } from './engine';

/** True inside the Gus app (Tauri puts its bridge on the window). */
export function inApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Errors from Rust arrive as `{ code, message }`. */
function asStoreError(error: unknown): unknown {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const e = error as { code: unknown; message: unknown };
    return new StoreError(String(e.code), String(e.message));
  }
  return error;
}

async function send<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    return await invoke<T>('store', { message: { op, ...args } });
  } catch (error) {
    throw asStoreError(error);
  }
}

export class TauriEngine implements Engine {
  /** Starts passing other windows' commits to this window's live views. */
  static async listenForChanges(): Promise<void> {
    const me = getCurrentWindow().label;
    await listen<{ name: string; tables: string[]; window: string }>('gus:changed', ({ payload }) => {
      // This window's own commits were announced when they were made.
      if (payload.window !== me) notifyChange(payload.name, payload.tables);
    });
    // A restore replaced the notebook: every window starts again on the new one.
    await listen('gus:replaced', () => window.location.reload());
  }

  open(name: string, decl: Decl): Promise<OpenInfo> {
    return send('open', { name, decl });
  }
  close(name: string): Promise<void> {
    return send('close', { name });
  }
  drop(name: string): Promise<void> {
    return send('drop', { name });
  }
  list(): Promise<string[]> {
    return send('list');
  }
  get(name: string, table: string, key: string): Promise<Row | null> {
    return send('get', { name, table, key });
  }
  bulkGet(name: string, table: string, keys: string[]): Promise<(Row | null)[]> {
    return send('bulkGet', { name, table, keys });
  }
  all(name: string, table: string): Promise<Rows> {
    return send('all', { name, table });
  }
  query(name: string, table: string, query: Query): Promise<Rows> {
    return send('query', { name, table, query });
  }
  commit(name: string, commit: Commit): Promise<CommitResult> {
    return send('commit', { name, commit });
  }
  prepareUpgrade(name: string): Promise<string> {
    return send('prepareUpgrade', { name });
  }
  async putBlob(bytes: Uint8Array): Promise<BlobInfo> {
    try {
      return await invoke<BlobInfo>('store_put_blob', bytes);
    } catch (error) {
      throw asStoreError(error);
    }
  }
  async getBlob(hash: string): Promise<Uint8Array> {
    try {
      return new Uint8Array(await invoke<ArrayBuffer>('store_get_blob', { hash }));
    } catch (error) {
      throw asStoreError(error);
    }
  }
  hasBlob(hash: string): Promise<boolean> {
    return send('hasBlob', { hash });
  }
  verifyBlob(hash: string): Promise<boolean> {
    return send('verifyBlob', { hash });
  }
  writeBackup(request: WriteBackupRequest): Promise<unknown> {
    return send('writeBackup', { request });
  }
  readBackup(request: ReadBackupRequest): Promise<{ manifest: unknown; data: unknown; mediaRestored: number }> {
    return send('readBackup', { request });
  }
  adopt(from: string): Promise<{ recovery: string }> {
    return send('adopt', { from });
  }
  startJob(name: string, kind: JobKind): Promise<Job> {
    return send('startJob', { name, kind });
  }
  resumeJobs(name: string): Promise<Job[]> {
    return send('resumeJobs', { name });
  }
  job(name: string, id: string): Promise<Job | null> {
    return send('job', { name, job: id });
  }
  cancelJob(name: string, id: string): Promise<void> {
    return send('cancelJob', { name, job: id });
  }
  installation(): Promise<{ installationId: string; createdAt: string }> {
    return send('installation');
  }
  sweep(graceMs: number): Promise<string[]> {
    return send('sweep', { graceMs });
  }
}
