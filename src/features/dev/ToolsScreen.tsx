/**
 * Testing tools for device checks (DEVICE_CHECKS.md), in non-production builds
 * only. Everything here uses synthetic data in the test notebook.
 * - Synthetic media, to fill the notebook to realistic sizes (V-2, V-9).
 * - Storage usage.
 * - Continuity probe P1 (CONTINUITY.md §8): PBKDF2 timing, and whether a
 *   non-extractable key survives closing and reopening the app.
 * The log at the foot collects results to copy into DEVICE_CHECKS.md §3.
 */

import { useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { addChosenFile } from '../../data/mediaStore';
import { addSyntheticMedia, removeSyntheticMedia, syntheticMediaSummary } from '../../data/testTools';
import { chooseFile } from '../../platform/files';
import { timePbkdf2 } from '../../platform/cryptoProbe';
import { storageState } from '../../platform/storagePersistence';
import { Focused } from '../../ui/compositions/Compositions';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Notice, PageHeading } from '../../ui/primitives/Page';

const SIZES: [number, number, string][] = [
  [25, 1, '25 × 1 MB'],
  [100, 1, '100 × 1 MB'],
  [100, 10, '100 × 10 MB (1 GB)'],
];

function mb(bytes: number | null | undefined): string {
  return bytes == null ? 'not known' : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function ToolsScreen() {
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const synthetic = useLiveQuery(() => syntheticMediaSummary(notebook), []);
  const storage = useLiveQuery(() => storageState(), [refresh, synthetic?.count]);

  const note = (line: string) => setLog((lines) => [...lines, `${new Date().toLocaleTimeString('en-GB')} ${line}`]);

  const run = async (label: string, work: () => Promise<string>) => {
    setBusy(label);
    const start = performance.now();
    try {
      const result = await work();
      note(`${label}: ${result} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
    } catch (error) {
      note(`${label}: FAILED: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(null);
      setRefresh((r) => r + 1);
    }
  };

  const copyLog = async () => {
    const text = [`Device: ${navigator.userAgent}`, `Build: ${__APP_VERSION__}`, ...log].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      note('Log copied.');
    } catch {
      note('Copying isn’t allowed here; select the log text instead.');
    }
  };

  return (
    <Focused>
      <PageHeading title="Testing tools">Testing tools</PageHeading>
      <Notice tone="warning">For device checks only. Everything here is synthetic and stays in this test notebook.</Notice>

      <section class="flow settings-section" aria-labelledby="tools-media">
        <h2 id="tools-media" class="section-label">
          Synthetic media
        </h2>
        <p>
          {synthetic ? `${synthetic.count} synthetic files, ${mb(synthetic.bytes)}.` : 'Counting…'} Storage used: {mb(storage?.usage)} of {mb(storage?.quota)}
          {storage?.persisted ? ' (kept)' : ''}.
        </p>
        <div class="cluster">
          {SIZES.map(([count, size, label]) => (
            <button
              key={label}
              type="button"
              class="button"
              disabled={busy !== null}
              onClick={() =>
                void run(`Add ${label}`, async () => {
                  await addSyntheticMedia(notebook, count, size, (done) => setBusy(`Adding ${done} of ${count}`));
                  return 'added';
                })
              }
            >
              Add {label}
            </button>
          ))}
          <button
            type="button"
            class="button"
            disabled={busy !== null}
            onClick={() =>
              // The core reads each chosen file itself (F2 W2.7). Asks again after each, until cancelled.
              void run('Add files from disk', async () => {
                let added = 0;
                for (let path = await chooseFile('addFile'); path; path = await chooseFile('addFile')) {
                  await addChosenFile(notebook, path, { restriction: 'personal' });
                  setBusy(`Added ${++added}`);
                }
                return `${added} added`;
              })
            }
          >
            Add files from disk
          </button>
          <button type="button" class="button" disabled={busy !== null} onClick={() => void run('Remove synthetic media', async () => `${await removeSyntheticMedia(notebook)} removed`)}>
            Remove all synthetic media
          </button>
        </div>
      </section>

      <section class="flow settings-section" aria-labelledby="tools-probe">
        <h2 id="tools-probe" class="section-label">
          Continuity probe (P1)
        </h2>
        <p>How long unlocking would take on this device. (Whether a protected key survives closing the app was a question about the browser’s storage; in the app, keys would be kept by the operating system’s key store, which isn’t built yet.)</p>
        <div class="cluster">
          <button type="button" class="button" disabled={busy !== null} onClick={() => void run('PBKDF2 600,000 iterations', async () => `${Math.round(await timePbkdf2())} ms`)}>
            Time unlocking
          </button>
        </div>
      </section>

      <section class="flow settings-section" aria-labelledby="tools-log">
        <h2 id="tools-log" class="section-label">
          Results
        </h2>
        <p aria-live="polite">{busy ? `${busy}…` : 'Ready.'}</p>
        <pre class="tools-log" tabIndex={0} aria-label="Results log">
          {log.length ? log.join('\n') : 'Nothing yet.'}
        </pre>
        <button type="button" class="button" onClick={() => void copyLog()} disabled={log.length === 0}>
          Copy the results
        </button>
      </section>
    </Focused>
  );
}
