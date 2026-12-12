/**
 * Import from Mep (S1; GUS_MIGRATION §3, §8). The working notebook is replaced
 * only after the candidate is verified, and only with the chef's confirmation
 * when it already has records. The review afterwards is ordered by urgency.
 *
 * Tap counts: Settings → Choose a Mep backup → pick the file = 3 (+1 to confirm replacing).
 * The storage core reads the file (F2 W2); the page never holds it.
 */

import { useEffect, useState } from 'preact/hooks';
import { importMepBackup, importOutcomeSince, type ImportOutcome, type ImportQuestion } from '../../app/migration/importMepBackup';
import { notebook } from '../../app/notebook';
import { chooseFile } from '../../platform/files';
import { readStored, removeStored, writeStored } from '../../platform/storage';
import { useStored } from '../../ui/hooks/useStored';
import { Notice } from '../../ui/primitives/Page';

function created(report: Extract<ImportOutcome, { kind: 'imported' }>['report']): string {
  const c = report.created;
  return `${c.preparations ?? 0} preparations, ${c.formulations ?? 0} formulations, ${c.dishes ?? 0} dishes, ${c.ingredients ?? 0} ingredients, ${c.mediaRecords ?? 0} photos and recordings`;
}

/** When this window started an import (session storage): the switch reloads the window before the import returns. */
const STARTED = 'mepImport.started';

/** A question the import is waiting on, with the answer to give it. */
interface Pending {
  question: ImportQuestion;
  answer: (go: boolean) => void;
}

export function MepImportSection() {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | { kind: 'failed'; message: string } | null>(null);
  const [kitchen, setKitchen] = useStored<string | null>('kitchen', null);

  // After the switch reloaded this window: the outcome of the import it started.
  useEffect(() => {
    const started = readStored<string | null>(STARTED, null, 'session');
    if (!started) return;
    removeStored(STARTED, 'session');
    void importOutcomeSince(notebook, started).then((result) => {
      if (!result) return;
      setOutcome(result);
      if (result.kind === 'imported' && result.report.place && !kitchen) setKitchen(result.report.place);
    });
  }, []);

  // The storage core reads the chosen file itself (F2 W2): the page never holds it.
  // A chosen file can be read once, so questions are asked while the import waits.
  const run = async () => {
    const path = await chooseFile('openMepExport');
    if (!path) return;
    setBusy(true);
    setOutcome(null);
    writeStored(STARTED, new Date().toISOString(), 'session');
    try {
      const result = await importMepBackup(notebook, path, {
        decide: (question) =>
          new Promise<boolean>((resolve) =>
            setPending({
              question,
              answer: (go) => {
                setPending(null);
                resolve(go);
              },
            }),
          ),
      });
      setOutcome(result);
      if (result.kind === 'imported' && result.report.place && !kitchen) setKitchen(result.report.place);
    } catch (error) {
      setOutcome({ kind: 'failed', message: error instanceof Error ? error.message : 'The import didn’t finish. Nothing was lost: your notebook is as it was.' });
    } finally {
      removeStored(STARTED, 'session');
      setPending(null);
      setBusy(false);
    }
  };

  return (
    <section class="flow settings-section" aria-labelledby="mep-import">
      <h2 id="mep-import" class="section-label">
        Import from Mep
      </h2>
      <p>Bring a Mep backup into Gus. Gus checks everything before changing your notebook, and keeps what it can’t use yet so nothing is lost.</p>
      <p>
        <button type="button" class="button" onClick={() => void run()} disabled={busy}>
          Choose a Mep backup
        </button>
      </p>
      <div aria-live="polite" class="flow">
        {busy && !pending && <Notice tone="info">Reading and checking the backup…</Notice>}
        {pending?.question.kind === 'already-imported' && (
          <div class="alert flow" data-variant="info" role="status">
            <p>This backup was already imported on {new Date(pending.question.on).toLocaleDateString('en-GB')}.</p>
            <p class="cluster">
              <button type="button" class="button" onClick={() => pending.answer(true)}>
                Import it again
              </button>
              <button type="button" class="button" data-variant="ghost" onClick={() => pending.answer(false)}>
                Don’t import
              </button>
            </p>
          </div>
        )}
        {pending?.question.kind === 'needs-confirmation' && (
          <div class="alert flow" data-variant="warning" role="status">
            <p>Your Gus notebook already has records. Importing replaces them with what’s in the backup. Gus keeps your current notebook as a recovery copy (Settings → Recovery copies), so nothing is lost.</p>
            <p class="cluster">
              <button type="button" class="button" data-variant="danger" onClick={() => pending.answer(true)}>
                Replace with the Mep backup
              </button>
              <button type="button" class="button" data-variant="ghost" onClick={() => pending.answer(false)}>
                Keep my notebook
              </button>
            </p>
          </div>
        )}
        {outcome?.kind === 'imported' && (
          <Notice tone="success">
            Imported: {created(outcome.report)}. {outcome.report.review.operational.length ? `${outcome.report.review.operational.length} things to review. ` : ''}
            <a href="/settings/from-mep">Read the import report</a>.
          </Notice>
        )}
        {outcome?.kind === 'cancelled' && <Notice tone="info">Not imported. Your notebook wasn’t changed.</Notice>}
        {outcome?.kind === 'refused' && <Notice tone="danger">Not imported: {outcome.message} Your notebook wasn’t changed.</Notice>}
        {outcome?.kind === 'failed' && <Notice tone="danger">{outcome.message}</Notice>}
      </div>
      <p>
        <a href="/settings/from-mep">What came from Mep</a>
      </p>
    </section>
  );
}
