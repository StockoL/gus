import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, invoke, test } from './app';
import { openApp } from './helpers';
import { KEPT_DATA_REFUSAL, keptDataPresent, refuseKeptData, TEST_INSTALLATION_FOLDER } from './keptData';

/**
 * Installation isolation (D160 L-1, F1-5), shown by trying to cross it, not by
 * comparing names. The test build runs in its own data folder (the one Windows
 * gives its identifier), a probe notebook is put in the development
 * installation's folder, and the page tries every way it has to reach it.
 * Production's folder is never touched.
 */
const LOCAL = process.env.LOCALAPPDATA ?? '';
const DEV_FOLDER = join(LOCAL, 'io.github.stockol.notebook.dev', 'notebook');
const PROBE = join(DEV_FOLDER, 'gus-isolation-probe.sqlite');
const TEST_FOLDER = TEST_INSTALLATION_FOLDER;

test.describe('installation isolation', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) !== 1400, 'once is enough');
  // The app must use the folder Windows gives its identifier, so retained data there refuses the journey (D165 obligation 4).
  test.skip(keptDataPresent(), KEPT_DATA_REFUSAL);
  test.use({ ownFolder: true });

  let madeDevFolder = false;
  // Set only once the journey has started on a folder that wasn't there: never true for retained data.
  let madeTestFolder = false;
  test.beforeAll(() => {
    refuseKeptData();
    madeTestFolder = true;
    madeDevFolder = !existsSync(DEV_FOLDER);
    if (existsSync(PROBE)) throw new Error(`A probe is already there: ${PROBE}`);
    mkdirSync(DEV_FOLDER, { recursive: true });
    writeFileSync(PROBE, 'not a real notebook: an isolation probe (synthetic)');
  });
  test.afterAll(() => {
    rmSync(PROBE, { force: true });
    if (madeDevFolder) rmSync(join(LOCAL, 'io.github.stockol.notebook.dev'), { recursive: true, force: true });
    // Only a folder this run made (retained data refuses the journey before it starts).
    if (madeTestFolder) rmSync(TEST_FOLDER, { recursive: true, force: true });
  });

  test('the test installation can’t list, open, read or delete another installation’s notebook', async ({ page }) => {
    const before = createHash('sha256').update(readFileSync(PROBE)).digest('hex');
    await openApp(page);
    const about = await invoke<{ identifier: string; dataFolder: string }>(page, 'about');
    expect(about.identifier).toBe('io.github.stockol.notebook.test');
    expect(about.dataFolder.toLowerCase()).toBe(join(TEST_FOLDER, 'notebook').toLowerCase());

    // Answers { ok } or { err: code }, caught in the page so the storage core's refusal code comes back intact.
    const store = (message: Record<string, unknown>) =>
      page.evaluate(async (m) => {
        try {
          return { ok: await (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke('store', { message: m }) };
        } catch (e) {
          return { err: (e as { code?: string }).code ?? String(e) };
        }
      }, message);
    // Its own databases only: the probe isn't among them.
    const listed = (await store({ op: 'list' })) as { ok: string[] };
    expect(listed.ok).not.toContain('gus-isolation-probe');

    // Every way of naming the other folder is refused before anything is opened.
    const decl = { version: 1, tables: [] };
    const attempts = [
      '../../io.github.stockol.notebook.dev/notebook/gus-isolation-probe',
      'gus/../../../io.github.stockol.notebook.dev/notebook/gus-isolation-probe',
      'gus-..\\..\\io.github.stockol.notebook.dev\\notebook\\gus-isolation-probe',
      PROBE,
      PROBE.replace('.sqlite', ''),
      'GUS-ISOLATION-PROBE',
      'gus-isolation-probe\u0000',
    ];
    for (const name of attempts) {
      expect(await store({ op: 'open', name, decl }), name).toEqual({ err: 'bad-name' });
      expect(await store({ op: 'drop', name }), name).toEqual({ err: 'bad-name' });
    }
    // A blob name is a hash, nothing else.
    expect(await store({ op: 'getBlob', hash: '../notebook/gus-isolation-probe.sqlite' })).toEqual({ err: 'bad-hash' });
    // The same name in its own folder is a new, empty notebook of its own, not the probe.
    expect(await store({ op: 'open', name: 'gus-isolation-probe', decl })).toMatchObject({ ok: { found: 0 } });
    await store({ op: 'close', name: 'gus-isolation-probe' });
    await store({ op: 'drop', name: 'gus-isolation-probe' });

    // Backups can't reach it either: the core only uses a file the chef chose in a dialog (src-tauri/src/files.rs).
    expect(await store({ op: 'readBackup', request: { path: PROBE, maxSchema: 99, tables: [] } })).toEqual({ err: 'not-chosen' });
    expect(await store({ op: 'writeBackup', request: { name: 'gus', out: PROBE, tables: [], mediaTable: 'mediaRecords', mediaField: 'blobHash', blobsTable: 'blobs', metaTable: 'meta', appVersion: 't', schemaVersion: 1, createdAt: '2026-01-01T00:00:00Z' } })).toEqual({ err: 'not-chosen' });

    // The page has no file, shell, dialog or network access of its own (src-tauri/capabilities/default.json).
    for (const command of ['plugin:fs|read_file', 'plugin:fs|read_dir', 'plugin:dialog|open', 'plugin:dialog|save', 'plugin:shell|execute', 'plugin:http|fetch']) {
      await expect(invoke(page, command, { path: PROBE }), command).rejects.toBeTruthy();
    }

    // The probe is untouched.
    expect(createHash('sha256').update(readFileSync(PROBE)).digest('hex')).toBe(before);
  });
});
