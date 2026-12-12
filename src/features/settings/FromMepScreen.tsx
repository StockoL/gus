/**
 * From Mep (GUS_MIGRATION §7, §10): the latest import's review, most urgent
 * first, and everything kept from Mep that Gus doesn't use yet, grouped by
 * where it came from. Each item can be kept, marked resolved, archived, or
 * copied as text. No badges or reminders anywhere else.
 */

import { useState } from 'preact/hooks';
import { latestImportReport } from '../../app/migration/importMepBackup';
import { notebook } from '../../app/notebook';
import { keptFor, legacyAsText, REASON_TEXT, setLegacyState } from '../../data/legacy';
import { fromMepView } from '../../data/library';
import { reportMarkdown } from '../../data/mepImport/report';
import { downloadBlob } from '../../platform/files';
import { Focused } from '../../ui/compositions/Compositions';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Notice, PageHeading } from '../../ui/primitives/Page';

const SECTIONS: [keyof NonNullable<Awaited<ReturnType<typeof latestImportReport>>>['review'], string][] = [
  ['blocking', 'Problems'],
  ['operational', 'Decisions to review'],
  ['historical', 'What Mep didn’t record'],
  ['corrections', 'Suggested corrections (optional)'],
  ['informational', 'For information'],
];

export function FromMepScreen() {
  const report = useLiveQuery(() => latestImportReport(notebook), []);
  const legacy = useLiveQuery(() => fromMepView(notebook), []);
  const [message, setMessage] = useState<string | null>(null);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Copied.');
    } catch {
      setMessage('Copying isn’t allowed here.');
    }
  };

  return (
    <Focused>
      <PageHeading title="From Mep">From Mep</PageHeading>
      <p>
        <a href="/settings">Back to Settings</a>
      </p>
      {report === undefined ? (
        <p>Opening…</p>
      ) : report === null ? (
        <p>Nothing has been imported from Mep yet.</p>
      ) : (
        <section class="flow" aria-labelledby="report">
          <h2 id="report" class="section-label">
            Import report
          </h2>
          <p>
            Imported {new Date(report.importedAt).toLocaleString('en-GB')} from a Mep backup made {report.exportedAt ? new Date(report.exportedAt).toLocaleDateString('en-GB') : 'at an unknown date'} (schema {report.schemaVersion}).
          </p>
          {SECTIONS.map(([key, title]) =>
            report.review[key].length ? (
              <details key={key} class="report-section" open={key === 'blocking' || key === 'operational'}>
                <summary>
                  {title} ({report.review[key].length})
                </summary>
                <ul role="list" class="flow">
                  {report.review[key].map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </details>
            ) : null,
          )}
          <p>
            <button type="button" class="button" onClick={() => downloadBlob(new Blob([reportMarkdown(report)], { type: 'text/markdown' }), `mep-import-report-${report.importedAt.slice(0, 10)}.md`)}>
              Save the report
            </button>
          </p>
        </section>
      )}

      <section class="flow" aria-labelledby="kept">
        <h2 id="kept" class="section-label">
          Kept from Mep
        </h2>
        <p>Things Gus doesn’t use yet, kept exactly as they were. They’re included in every backup.</p>
        {message && <Notice tone="info">{message}</Notice>}
        {legacy === undefined ? (
          <p>Opening…</p>
        ) : legacy.groups.length === 0 ? (
          <p>Nothing kept.</p>
        ) : (
          legacy.groups.map((g) => (
            <details key={`${g.table}-${g.reason}`} class="report-section">
              <summary>
                {g.table} ({g.records.length}): {REASON_TEXT[g.reason]}
                {`, kept ${keptFor(g)}`}
              </summary>
              <ul role="list" class="flow">
                {g.records.slice(0, 50).map((r) => (
                  <li key={r.id} class="flow legacy-item">
                    <pre class="tools-log" tabIndex={0} aria-label={`${g.table} ${r.sourceId ?? ''}`}>
                      {legacyAsText(r)}
                    </pre>
                    <div class="cluster">
                      <span class="text-muted">{r.state === 'unreviewed' ? 'Not reviewed' : r.state === 'kept' ? 'Kept' : r.state === 'resolved' ? 'Resolved' : 'Archived'}</span>
                      <button type="button" class="button" onClick={() => void setLegacyState(notebook, r.id, 'kept')}>
                        Keep
                      </button>
                      <button type="button" class="button" onClick={() => void setLegacyState(notebook, r.id, 'resolved')}>
                        Mark resolved
                      </button>
                      <button type="button" class="button" onClick={() => void setLegacyState(notebook, r.id, 'archived')}>
                        Archive
                      </button>
                      <button type="button" class="button" onClick={() => void copy(legacyAsText(r))}>
                        Copy as text
                      </button>
                    </div>
                  </li>
                ))}
                {g.records.length > 50 && <li class="text-muted">And {g.records.length - 50} more.</li>}
              </ul>
            </details>
          ))
        )}
      </section>
    </Focused>
  );
}
