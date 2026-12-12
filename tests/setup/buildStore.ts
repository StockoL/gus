/**
 * Vitest global setup: builds the storage core's line bridge once, so data tests
 * run against the real Rust storage (F1_PLAN §5.1). Needs Rust (docs/gus/BUILDING.md).
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export default function setup(): void {
  const manifest = fileURLToPath(new URL('../../src-tauri/Cargo.toml', import.meta.url));
  try {
    execFileSync('cargo', ['build', '--quiet', '--manifest-path', manifest, '-p', 'gus-store', '--bin', 'gus-store-cli', '--features', 'test-hooks'], { stdio: 'inherit', windowsHide: true });
  } catch (e) {
    throw new Error(`Couldn't build the storage core for the tests (is Rust installed? docs/gus/BUILDING.md): ${String(e)}`);
  }
}
