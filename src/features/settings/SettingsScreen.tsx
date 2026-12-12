/**
 * Settings (S0): appearance, backing up and checking a backup, storage, and
 * what this build is. Every action confirms itself in words.
 *
 * Tap counts (common paths):
 *   Back up now: Settings → Back up now → Save in the dialog = 3 taps
 *   Check a saved backup: Settings → Check a saved backup → choose the file = 3 taps
 *   Restore: Settings → Restore from a backup → Choose backup and restore → choose the file = 4 taps
 */

import { useState } from 'preact/hooks';
import { backUpNotebook, restoreNotebook, verifyBackupFile, type VerifyOutcome } from '../../app/backup/backup';
import { notebook } from '../../app/notebook';
import { DEPLOYMENT, workingDatabaseName } from '../../config/deployment';
import { readNotebookIdentity } from '../../data/records';
import { chooseFile, fileNameOf } from '../../platform/files';
import { readStored, removeStored, writeStored } from '../../platform/storage';
import { hasWebLocks } from '../../platform/locks';
import { requestPersistence, storageState } from '../../platform/storagePersistence';
import { Focused } from '../../ui/compositions/Compositions';
import { MepImportSection } from './MepImportSection';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Notice, PageHeading } from '../../ui/primitives/Page';

type Status = { tone: 'success' | 'danger' | 'info'; text: string } | null;

function seconds(started: number): string {
  return `${((performance.now() - started) / 1000).toFixed(1)} s`;
}

/** Survives the restart after a restore, so the result can be shown on the new notebook. */
const RESTORED = 'restored';

function takeRestoredMessage(): string | null {
  const text = readStored<string | null>(RESTORED, null, 'session');
  removeStored(RESTORED, 'session');
  return text;
}

function megabytes(bytes: number | null): string {
  return bytes === null ? 'not known' : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export function SettingsScreen() {
  const [backupStatus, setBackupStatus] = useState<Status>(null);
  const [checkStatus, setCheckStatus] = useState<Status>(null);
  const [restoreStatus, setRestoreStatus] = useState<Status>(() => {
    const text = takeRestoredMessage();
    return text ? { tone: 'success', text } : null;
  });
  const [confirmingRestore, setConfirmingRestore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [storageVersion, setStorageVersion] = useState(0);

  const identity = useLiveQuery(() => readNotebookIdentity(notebook), []);
  const counts = useLiveQuery(async () => ({ settings: await notebook.settings.count(), media: await notebook.mediaRecords.count() }), []);
  const storage = useLiveQuery(() => storageState(), [storageVersion]);

  const backUp = async () => {
    setBusy(true);
    setBackupStatus({ tone: 'info', text: 'Backing up…' });
    const started = performance.now();
    try {
      const outcome = await backUpNotebook(notebook, __APP_VERSION__);
      if (outcome.kind === 'cancelled') setBackupStatus(null);
      else {
        const { counts: c, media } = outcome.manifest;
        const total = Object.values(c).reduce((a, b) => a + b, 0);
        setBackupStatus({
          tone: 'success',
          text: `Backup saved as ${fileNameOf(outcome.path)} in ${seconds(started)}: ${total} records and ${media.length} media files. Check it below to be sure it can be restored.`,
        });
      }
    } catch (error) {
      setBackupStatus({ tone: 'danger', text: error instanceof Error ? error.message : 'The backup didn’t finish.' });
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    const path = await chooseFile('openBackup');
    if (!path) return;
    const name = fileNameOf(path);
    setBusy(true);
    setCheckStatus({ tone: 'info', text: `Checking ${name}…` });
    const started = performance.now();
    try {
      const outcome: VerifyOutcome = await verifyBackupFile(path);
      setCheckStatus(
        outcome.ok
          ? {
              tone: 'success',
              text: `${name} is complete and can be restored (checked in ${seconds(started)}): ${Object.values(outcome.result.counts).reduce((a, b) => a + b, 0)} records and ${outcome.result.mediaRestored} media files, every file checked.`,
            }
          : { tone: 'danger', text: `${name} can’t be trusted: ${outcome.message}` },
      );
    } catch (error) {
      setCheckStatus({ tone: 'danger', text: error instanceof Error ? error.message : 'The check didn’t finish.' });
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    const path = await chooseFile('openBackup');
    if (!path) return;
    const name = fileNameOf(path);
    setConfirmingRestore(false);
    setBusy(true);
    setRestoreStatus({ tone: 'info', text: `Checking and restoring ${name}…` });
    try {
      const outcome = await restoreNotebook(path);
      if (outcome.ok) {
        const total = Object.values(outcome.result.counts).reduce((a, b) => a + b, 0);
        // The app starts again on the restored notebook; this is shown when it has.
        writeStored(RESTORED, `Restored from ${name}: ${total} records and ${outcome.result.mediaRestored} media files. The notebook as it was before is kept on this computer as ${outcome.recovery}.`, 'session');
      } else {
        setRestoreStatus({ tone: 'danger', text: `Nothing was changed. ${outcome.problem === 'other-windows' ? outcome.message : `${name} can’t be restored: ${outcome.message}`}` });
      }
    } catch (error) {
      setRestoreStatus({ tone: 'danger', text: error instanceof Error ? `The restore didn’t finish: ${error.message}` : 'The restore didn’t finish.' });
    } finally {
      setBusy(false);
    }
  };

  const keepStorage = async () => {
    await requestPersistence();
    setStorageVersion((v) => v + 1);
  };

  return (
    <Focused>
      <PageHeading title="Settings">Settings</PageHeading>

      <section class="flow settings-section" aria-labelledby="appearance">
        <h2 id="appearance" class="section-label">Appearance</h2>
        <p>
          <button type="button" class="button" data-theme-toggle>
            Colour theme: <span data-theme-label>Auto</span>
          </button>
        </p>
      </section>

      <section class="flow settings-section" aria-labelledby="backups">
        <h2 id="backups" class="section-label">Backups</h2>
        <p>A backup holds your whole notebook, photos included. Keep it somewhere safe, away from this device.</p>
        <div class="cluster">
          <button type="button" class="button" data-variant="primary" onClick={backUp} disabled={busy}>
            Back up now
          </button>
          <button type="button" class="button" onClick={() => void check()} disabled={busy}>
            Check a saved backup
          </button>
        </div>
        <div aria-live="polite" class="flow">
          {backupStatus && <Notice tone={backupStatus.tone}>{backupStatus.text}</Notice>}
          {checkStatus && <Notice tone={checkStatus.tone}>{checkStatus.text}</Notice>}
        </div>
        <h3 class="section-label">Restore</h3>
        {confirmingRestore ? (
          <div class="flow">
            <p>Restoring replaces the whole notebook with the backup. The notebook as it is now is kept on this computer as a recovery copy.</p>
            <div class="cluster">
              <button type="button" class="button" onClick={() => void restore()} disabled={busy}>
                Choose backup and restore
              </button>
              <button type="button" class="button" onClick={() => setConfirmingRestore(false)} disabled={busy}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p>
            <button type="button" class="button" onClick={() => setConfirmingRestore(true)} disabled={busy}>
              Restore from a backup
            </button>
          </p>
        )}
        <div aria-live="polite" class="flow">
          {restoreStatus && <Notice tone={restoreStatus.tone}>{restoreStatus.text}</Notice>}
        </div>
      </section>

      <MepImportSection />

      <section class="flow settings-section" aria-labelledby="storage">
        <h2 id="storage" class="section-label">Storage on this device</h2>
        {storage === undefined ? (
          <p>Checking…</p>
        ) : !storage.supported ? (
          <p>This browser doesn’t say whether it will keep Gus’s storage. Back up often.</p>
        ) : (
          <>
            <p>
              {storage.persisted ? 'This browser has agreed to keep Gus’s storage.' : 'This browser may clear Gus’s storage if the device runs short of space.'} Using{' '}
              {megabytes(storage.usage)} of {megabytes(storage.quota)}.
            </p>
            {!storage.persisted && (
              <button type="button" class="button" onClick={keepStorage}>
                Ask to keep storage
              </button>
            )}
          </>
        )}
      </section>

      <section class="flow settings-section" aria-labelledby="about">
        <h2 id="about" class="section-label">About this build</h2>
        <dl class="details-list">
          <dt>Version</dt>
          <dd>{__APP_VERSION__}</dd>
          <dt>Built from</dt>
          <dd data-testid="build-id">{__GUS_BUILD__}</dd>
          <dt>Build</dt>
          <dd data-testid="deployment">{DEPLOYMENT}</dd>
          <dt>Notebook database</dt>
          <dd data-testid="database">{workingDatabaseName()}</dd>
          <dt>Notebook</dt>
          <dd>{identity ? identity.notebookId.slice(0, 8) : '…'}</dd>
          <dt>Records</dt>
          <dd>{counts ? `${counts.settings} settings, ${counts.media} media` : '…'}</dd>
          <dt>Cross-tab locks</dt>
          <dd>{hasWebLocks() ? 'Available' : 'Not available in this browser'}</dd>
        </dl>
        {DEPLOYMENT !== 'production' && (
          <ul class="flow" role="list">
            <li>
              <a href="/dev/compositions">Check the screen layouts</a>
            </li>
            <li>
              <a href="/dev/tools">Testing tools</a>
            </li>
          </ul>
        )}
      </section>
    </Focused>
  );
}
