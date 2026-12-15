/**
 * The captures linked to a record, on the record itself (F3.2; GUS §38): the
 * chef never has to search the Inbox for something already linked here. For
 * a preparation, also what's linked to its formulations. Evidence shows the
 * version it was kept against, and how that compares with the recipe now;
 * pending evidence can be worked from in the editor. Nothing here changes
 * the record.
 */

import { notebook } from '../../app/notebook';
import { capturesLinkedTo, type LinkedCapture } from '../../data/captureViews';
import type { RecordKind } from '../../domain/capture/types';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { evidenceNowText, formatDate, OUTCOME_TEXT } from '../../ui/words';

function detail(c: LinkedCapture): string {
  return [
    c.capturedAt ? formatDate(c.capturedAt) : 'date not known',
    c.role === 'evidence' ? `evidence for version ${c.revisionNumber ?? '?'}${c.outcome ? `, ${OUTCOME_TEXT[c.outcome]}` : ''}` : null,
    c.element ? `“${c.element}”` : null,
    c.part,
    c.now && c.now.state !== 'current' ? `kept against ${evidenceNowText(c.now)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function LinkedCaptures({ kind, id }: { kind: RecordKind; id: string }) {
  const linked = useLiveQuery(() => capturesLinkedTo(notebook, { kind, id }), [kind, id]);
  if (!linked || linked.length === 0) return null;
  return (
    <section class="flow linked-captures" aria-labelledby={`linked-captures-${id}`}>
      <h2 class="section-label" id={`linked-captures-${id}`}>
        Captures
      </h2>
      <ul class="record-list" role="list">
        {linked.map((c) => (
          <li key={c.associationId}>
            <a class="record-row" href={`/inbox/${c.captureId}`}>
              <span class="record-row__name">{c.label}</span>
              <span class="record-row__detail">{detail(c)}</span>
            </a>
            {c.role === 'evidence' && c.outcome === 'pending' && c.formulationId && c.now?.state !== 'gone' && (
              <a class="button linked-captures__work" href={`/library/edit/${c.formulationId}?from=${c.associationId}`}>
                Work from this<span class="visually-hidden"> ({c.label})</span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
