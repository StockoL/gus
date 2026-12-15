/**
 * Importing a folder of notes, photos and files into the Inbox (F3.5; A-11):
 * for material exported from another app, or kept in folders over the years.
 * The chef chooses the folder; Gus says what's in it before anything is
 * imported; each file becomes a capture with its original kept; the import
 * can be stopped between files and carried on later, even after closing Gus.
 * No other app is connected to: only files the chef chose are read.
 */

import { useRef, useState } from 'preact/hooks';
import { finishRun, folderName, rememberRun, runFor, unfinishedRuns, type UnfinishedRun } from '../../app/capture/importRun';
import { notebook } from '../../app/notebook';
import { importFolder, kindOf, planImport, type ImportedKind, type ImportPlan, type ImportProgress } from '../../data/captureImport';
import { chooseFile, listFolder, type ListedFile } from '../../platform/files';
import { errorText, type Message } from '../../ui/primitives/Actions';
import { Dialog } from '../../ui/primitives/Dialog';
import { Notice } from '../../ui/primitives/Page';

type Stage =
  | { at: 'closed' }
  | {
      at: 'review';
      /** The run carried on, when this exact folder has one unfinished. */
      resume: UnfinishedRun | null;
      /** What carrying it on would do. */
      plan: ImportPlan | null;
      /** A new run, if the chef starts afresh. */
      fresh: UnfinishedRun;
      /** An unfinished import of another folder with the same name. */
      namesake: UnfinishedRun | null;
      files: ListedFile[];
      skipped: number;
      truncated: boolean;
    }
  | { at: 'importing'; run: UnfinishedRun; progress: ImportProgress | null };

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
  const [unfinished, setUnfinished] = useState(unfinishedRuns);
  const stopRef = useRef<() => void>(() => undefined);

  const choose = async () => {
    setError(null);
    try {
      const path = await chooseFile('importFolder');
      if (!path) return;
      const listing = await listFolder(path);
      const folder = folderName(path);
      // Carried on only for this exact folder (its canonical location), never one that shares its name.
      const found = runFor(listing.folder);
      const resume = found ? { ...found, total: listing.entries.length } : null;
      const plan = resume ? await planImport(notebook, resume, listing.entries) : null;
      const fresh: UnfinishedRun = { id: crypto.randomUUID(), folder, startedAt: new Date().toISOString(), total: listing.entries.length, location: listing.folder };
      const namesake = resume ? null : (unfinishedRuns().find((r) => r.folder === folder) ?? null);
      setStage({ at: 'review', resume, plan, fresh, namesake, files: listing.entries, skipped: listing.skipped, truncated: listing.truncated });
    } catch (e) {
      setError(`That folder couldn’t be read: ${errorText(e)}`);
    }
  };

  const start = async (run: UnfinishedRun, files: ListedFile[]) => {
    rememberRun(run);
    setUnfinished(unfinishedRuns());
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
      const changed =
        result.changed.length === 1
          ? ` 1 file had changed since it was first imported, so it was imported again as a new capture; the earlier one is as it was: ${result.changed[0]}.`
          : result.changed.length > 1
            ? ` ${result.changed.length} files had changed since they were first imported, so they were imported again as new captures; the earlier ones are as they were: ${result.changed.join(', ')}.`
            : '';
      if (result.stopped) {
        onDone({ text: `Stopped after ${result.done} of ${result.total} files from “${run.folder}”${kinds ? ` (${kinds})` : ''}. Choose the folder again to carry on.${changed}${failed}` });
      } else {
        finishRun(run.id);
        setUnfinished(unfinishedRuns());
        onDone({ text: `Imported from “${run.folder}” into the Inbox: ${kinds || 'nothing new'}.${result.alreadyDone ? ` ${result.alreadyDone} already imported.` : ''}${changed}${failed}` });
      }
    } catch (e) {
      onDone({ text: `The import stopped: ${errorText(e)}. What was imported is complete; choose the folder again to carry on.` });
    } finally {
      setStage({ at: 'closed' });
    }
  };
  const forget = (id: string) => {
    finishRun(id);
    setUnfinished(unfinishedRuns());
  };

  return (
    <div class="flow inbox-import">
      {stage.at === 'closed' &&
        unfinished.map((u) => (
          <Notice key={u.id} tone="info">
            An import from “{u.folder}” didn’t finish. What it imported is complete and in the Inbox. Choose the same folder again to carry on.{' '}
            <button type="button" class="button" data-variant="ghost" onClick={() => forget(u.id)}>
              Don’t carry on<span class="visually-hidden"> importing “{u.folder}”</span>
            </button>
          </Notice>
        ))}
      <p>
        <button type="button" class="button" onClick={() => void choose()} disabled={stage.at !== 'closed'}>
          {unfinished.length ? 'Import or carry on…' : 'Import a folder…'}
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
            <h2 id="import-review-title">{stage.resume ? `Carry on importing “${stage.resume.folder}”?` : `Import “${stage.fresh.folder}”?`}</h2>
            {stage.files.length === 0 ? (
              <p>There are no files in that folder to import.</p>
            ) : (
              <>
                <p>
                  {plural(stage.files.length, 'file', 'files')}: {kindsText(countKinds(stage.files))}.
                </p>
                {stage.resume && stage.plan && (
                  <p>
                    {stage.plan.already.length} already imported by this import and unchanged; they’re skipped. {plural(stage.plan.fresh.length, 'file is', 'files are')} still to import.
                  </p>
                )}
                {stage.plan && stage.plan.changed.length > 0 && (
                  <Notice tone="warning">
                    {plural(stage.plan.changed.length, 'file has', 'files have')} changed since this import first took {stage.plan.changed.length === 1 ? 'it' : 'them'}: {stage.plan.changed.map((f) => f.relative).join(', ')}. Carrying on imports {stage.plan.changed.length === 1 ? 'it' : 'them'} again as new captures; the earlier ones stay as they are.
                  </Notice>
                )}
                {stage.namesake && (
                  <Notice tone="info">
                    This isn’t the folder of the unfinished import “{stage.namesake.folder}”, only one with the same name. It will be a new import; the other can still be carried on.
                  </Notice>
                )}
                {stage.skipped > 0 && <p class="text-muted">{plural(stage.skipped, 'hidden or system file, or link,', 'hidden or system files and links')} left out.</p>}
                {stage.truncated && <Notice tone="warning">That’s more than one import takes. Import the rest from its folders separately.</Notice>}
                <p>Each file becomes a capture in the Inbox, with the file kept exactly as it is. Notes are shown as text; photos are shown; other files are kept unread.</p>
                <p class="text-muted">When each was captured isn’t known, so it’s recorded as not known. The date the file last changed is kept with it. Their workplace status starts as not known.</p>
                {stage.resume && <p class="text-muted">Starting a new import instead imports every file again as new captures, alongside the ones already imported.</p>}
              </>
            )}
            <div class="cluster">
              <button type="button" class="button" onClick={() => setStage({ at: 'closed' })}>
                Cancel
              </button>
              {stage.files.length > 0 && stage.resume && (
                <button
                  type="button"
                  class="button"
                  onClick={() => {
                    // Deliberately afresh: the unfinished import of this folder isn't carried on any more.
                    finishRun(stage.resume!.id);
                    void start(stage.fresh, stage.files);
                  }}
                >
                  Start a new import
                </button>
              )}
              {stage.files.length > 0 && (
                <button type="button" class="button" data-variant="primary" onClick={() => void start(stage.resume ?? stage.fresh, stage.files)}>
                  {stage.resume ? 'Carry on' : 'Import'}
                </button>
              )}
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
