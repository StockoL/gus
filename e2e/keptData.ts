import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Retained manual-session data (D165 obligation 4). The test installation's
 * own data folder (…\AppData\Local\io.github.stockol.notebook.test) holds the
 * notebook of the kept manual-acceptance installation, and any folder there
 * may be someone's retained evidence. The journeys that need that folder
 * (installing, installation isolation) never use or remove it: when it exists
 * they are refused, and say so, instead of running against it. Move it aside
 * by hand (never delete it) to run them.
 */
export const TEST_INSTALLATION_FOLDER = join(process.env.LOCALAPPDATA ?? '', 'io.github.stockol.notebook.test');

export const KEPT_DATA_REFUSAL = `REFUSED (retained data): ${TEST_INSTALLATION_FOLDER} exists and may hold a kept manual session. This journey never uses it; move it aside to run.`;

/**
 * Present when the folder holds anything. An empty folder holds no session:
 * launching any test build creates it empty, even with the notebook and
 * WebView2 folders redirected (found in F3, 15 Dec 2026), so refusing on an
 * empty folder would refuse every run after the first.
 */
export function keptDataPresent(): boolean {
  return existsSync(TEST_INSTALLATION_FOLDER) && readdirSync(TEST_INSTALLATION_FOLDER).length > 0;
}

/** For code that would launch against the folder: throws instead. */
export function refuseKeptData(): void {
  if (keptDataPresent()) throw new Error(KEPT_DATA_REFUSAL);
}
