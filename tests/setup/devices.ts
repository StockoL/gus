/**
 * The chef's devices, for transfer tests (F9). Each device is its own storage
 * core in its own folder: its own installation, notebook and content store,
 * with its own device storage (localStorage). Packages pass only as files.
 * A device can be restarted (its core stopped and started on the same folder).
 * Synthetic data only.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GusDatabase } from '../../src/data/schema';
import { engine, setEngine, type Engine } from '../../src/data/store/engine';
import { CliEngine } from './cliEngine';

const binary = fileURLToPath(new URL(`../../src-tauri/target/debug/gus-store-cli${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url));

/** Device-local storage as a page has it. */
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

export class Device {
  core: CliEngine;
  readonly storage = new MemoryStorage();
  constructor(
    readonly name: string,
    readonly dir: string,
  ) {
    this.core = new CliEngine(binary, this.dir);
  }
  /** Runs `fn` on this device's working notebook. */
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
  /** The app stopped and started again. */
  async restart(): Promise<void> {
    this.core.stop();
    await this.core.ended;
    this.core = new CliEngine(binary, this.dir);
  }
  async stop(): Promise<void> {
    this.core.stop();
    await this.core.ended;
  }
}

/** A set of devices and package files in one temporary folder, removed by `close`. */
export function deviceSet(prefix: string) {
  const root = mkdtempSync(join(tmpdir(), `${prefix}-`));
  const devices: Device[] = [];
  let home: Engine | null = null;
  return {
    root,
    device(name: string): Device {
      home ??= engine();
      const d = new Device(name, mkdtempSync(join(root, `${name}-`)));
      devices.push(d);
      return d;
    },
    file(name: string): string {
      return join(root, `${name}-${crypto.randomUUID()}.gus-transfer`);
    },
    async close(): Promise<void> {
      if (home) setEngine(home);
      for (const d of devices) await d.stop().catch(() => undefined);
      rmSync(root, { recursive: true, force: true });
    },
  };
}
