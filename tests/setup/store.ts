/**
 * Vitest setup, for every test file: its own folder and its own storage core
 * process (the real Rust store through its line bridge), removed afterwards.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { CliEngine } from './cliEngine';
import { setEngine } from '../../src/data/store/engine';

/** The storage core's line bridge: a debug build, or an optimised one for measurements (GUS_STORE_RELEASE=1). */
export const binary = fileURLToPath(new URL(`../../src-tauri/target/${process.env.GUS_STORE_RELEASE === '1' ? 'release' : 'debug'}/gus-store-cli${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'gus-vitest-'));
const store = new CliEngine(binary, dir);
setEngine(store);

afterAll(async () => {
  store.stop();
  await new Promise((r) => setTimeout(r, 50));
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows may still hold the folder for a moment; the system's temp cleanup removes it.
  }
});
