/**
 * Importing a folder of notes, photos and files into the Inbox (F3.5; A-11):
 * for material exported from another app, or kept in folders over the years.
 * The chef chooses the folder; Gus says what's in it before anything is
 * imported; each file becomes a capture with its original kept; the import
 * can be stopped between files and carried on later, even after closing Gus.
 * No other app is connected to: only files the chef chose are read.
 */

import { useRef, useState } from 'preact/hooks';
import { finishRun, folderName, rememberRun, unfinishedRun } from '../../app/capture/importRun';
import { notebook } from '../../app/notebook';
import { importedIn, importFolder, kindOf, type ImportedKind, type ImportProgress, type ImportRun } from '../../data/captureImport';
import { chooseFile, listFolder, type ListedFile } from '../../platform/files';
import { errorText, type Message } from '../../ui/primitives/Actions';
import { Dialog } from '../../ui/primitives/Dialog';
import { Notice } from '../../ui/primitives/Page';

type Stage =
  | { at: 'closed' }
  | { at: 'review'; run: ImportRun; files: ListedFile[]; skipped: number; truncated: boolean; alreadyDone: number; carryingOn: boolean }
  | { at: 'importing'; run: ImportRun; progress: ImportProgress | null };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function kindsText(counts: Record<ImportedKind, number>): string {
  return [
    counts.text ? plural(counts.text, 'note', 'notes') : null,
    counts.image ? plural(counts.image, 'photo', 'photos') : null,
    counts.other ? `${plural(counts.other, 'other file', 'other files')} kept as they are` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

function countKinds(files: readonly ListedFile[]): Record<ImportedKind, number> {
  const counts = { text: 0, image: 0, other: 0 };
  for (const f of files) counts[kindOf(f.relative)] += 1;
  return counts;
}

export function ImportFolder({ onDone }: { onDone: (m: Message) => void }) {
  const [stage, setStage] = useState<Stage>({ at: 'closed' });
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [unfinished, setUnfinished] = useState(unfinishedRun);
  const stopRef = useRef<() => void>(() => undefined);

  const choose = async () => {
    setError(null);
    try {
      const path = await chooseFile('importFolder');
      if (!path) return;
      const listing = await listFolder(path);
      const folder = folderName(path);
      // The same folder as an import that stopped: carry that run on, skipping what it did.
      const carryingOn = Boolean(unfinished && unfinished.folder === folder);
      const run: ImportRun = carryingOn ? { ...unfinished!, total: listing.entries.length } : { id: crypto.randomUUID(), folder, startedAt: new Date().toISOString(), total: listing.entries.length };
      const alreadyDone = carryingOn ? (await importedIn(notebook, run.id)).size : 0;
      setStage({ at: 'review', run, files: listing.entries, skipped: listing.skipped, truncated: listing.truncated, alreadyDone, carryingOn });
    } catch (e) {
      setError(`That folder couldn’t be read: ${errorText(e)}`);
    }
  };

  const start = async (run: ImportRun, files: ListedFile[]) => {
    rememberRun(run);
    setUnfinished(run);
    setStopping(false);
    let stop = false;
    stopRef.current = () => {
      stop = true;
      setStopping(true);
    };
    setStage({ at: 'importing', run, progress: null });
    try {
      const result = await importFolder(notebook, run, files, { onProgress: (progress) => setStage({ at: 'importing', run, progress }), stop: () => stop });
      const kinds = kindsText(result.counts);
      const failed = result.failed.length ? ` ${plural(result.failed.length, 'file', 'files')} couldn’t be read: ${result.failed.map((f) => f.relative).join(', ')}.` : '';
      if (result.stopped) {
        onDone({ text: `Stopped after ${result.done} of ${result.total} files from “${run.folder}”${kinds ? ` (${kinds})` : ''}. Choose the folder again to carry on.${failed}` });
      } else {
        finishRun();
        setUnfinished(null);
        onDone({ text: `Imported from “${run.folder}” into the Inbox: ${kinds || 'nothing new'}.${result.alreadyDone ? ` ${result.alreadyDone} already imported.` : ''}${failed}` });
      }
    } catch (e) {
      onDone({ text: `The import stopped: ${errorText(e)}. What was imported is complete; choose the folder again to carry on.` });
    } finally {
      setStage({ at: 'closed' });
    }
  };
  const forget = () => {
    finishRun();
    setUnfinished(null);
  };

  return (
    <div class="flow inbox-import">
      {unfinished && stage.at === 'closed' && (
        <Notice tone="info">
          An import from “{unfinished.folder}” didn’t finish. What it imported is complete and in the Inbox. Choose the same folder again to carry on.{' '}
          <button type="button" class="button" data-variant="ghost" onClick={forget}>
            Don’t carry on
          </button>
        </Notice>
      )}
      <p>
        <button type="button" class="button" onClick={() => void choose()} disabled={stage.at !== 'closed'}>
          {unfinished ? 'Carry on importing…' : 'Import a folder…'}
        </button>
      </p>
      {error && <Notice tone="warning">{error}</Notice>}
      {stage.at === 'importing' && (
        <p class="inbox-import__progress" role="status">
          {stopping ? 'Stopping after this file…' : `Importing ${stage.progress?.done ?? 0} of ${stage.run.total} from “${stage.run.folder}”…`}{' '}
          {!stopping && (
            <button type="button" class="button" data-variant="ghost" onClick={() => stopRef.current()}>
              Stop
            </button>
          )}
        </p>
      )}
      <Dialog open={stage.at === 'review'} onClose={() => setStage({ at: 'closed' })} labelledBy="import-review-title">
        {stage.at === 'review' && (
          <>
            <h2 id="import-review-title">Import “{stage.run.folder}”?</h2>
            {stage.files.length === 0 ? (
              <p>There are no files in that folder to import.</p>
            ) : (
              <>
                <p>
                  {plural(stage.files.length, 'file', 'files')}: {kindsText(countKinds(stage.files))}.
                  {stage.carryingOn && stage.alreadyDone > 0 ? ` ${stage.alreadyDone} were imported before and are skipped.` : ''}
                </p>
                {stage.skipped > 0 && <p class="text-muted">{plural(stage.skipped, 'hidden or system file, or link,', 'hidden or system files and links')} left out.</p>}
                {stage.truncated && <Notice tone="warning">That’s more than one import takes. Import the rest from its folders separately.</Notice>}
                <p>Each file becomes a capture in the Inbox, with the file kept exactly as it is. Notes are shown as text; photos are shown; other files are kept unread.</p>
                <p class="text-muted">When each was captured isn’t known, so it’s recorded as not known. The date the file last changed is kept with it. Their workplace status starts as not known.</p>
              </>
            )}
            <div class="cluster">
              <button type="button" class="button" onClick={() => setStage({ at: 'closed' })}>
                Cancel
              </button>
              {stage.files.length > 0 && (
                <button type="button" class="button" data-variant="primary" onClick={() => void start(stage.run, stage.files)}>
                  {stage.carryingOn ? 'Carry on' : 'Import'}
                </button>
              )}
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
