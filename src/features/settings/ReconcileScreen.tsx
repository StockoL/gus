/**
 * Settling versions from another device (F9 checkpoint 3; F9_PLAN §3
 * "Divergence"; D178 U-1). When both devices were edited before a package
 * arrived, the notebook stays as it was here and the other device's differing
 * versions are kept beside it. This screen shows them as the chef thinks of
 * them: by preparation, dish, menu or capture; what differs; what else is
 * affected; and, whichever is chosen, that the other version is kept as
 * history. Nothing is chosen for the chef, by time or by device.
 *
 * Not a branch manager: there is no list of branches, no merging of fields,
 * no undoing a settlement here. Each choice is a change like any other.
 *
 * Tap counts (common paths):
 *   From the notice: Settle… = 1 tap; then one choice per difference = 1 tap each
 *   A whole preparation, dish or menu one way: 1 tap
 *   All new captures from the other device: 1 tap
 */

import { useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import {
  bringCapturesAcross,
  keepThisVersion,
  reconciliationView,
  settleSubject,
  useVersion,
  type DifferenceView,
  type SubjectView,
  type VersionView,
} from '../../data/transfer/reconcile';
import { Focused } from '../../ui/compositions/Compositions';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { errorText } from '../../ui/primitives/Actions';
import { EmptyState, Notice, PageHeading } from '../../ui/primitives/Page';
import { READ_ONLY_TEXT, useReadOnly } from '../../ui/readOnly';

type Status = { tone: 'success' | 'warning'; text: string } | null;

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

const RESTRICTION_WORDS = { personal: 'yours', workplace: 'workplace material', unknown: 'whose not known' } as const;

function Version({ v, label }: { v: VersionView; label: string }) {
  return (
    <div class="flow reconcile-version">
      <p>
        <strong>{label}</strong>
        {v.earlier ? ' (an earlier version from there)' : ''}
      </p>
      <p>{v.deleted ? <em>Deleted</em> : v.summary}</p>
      <p class="text-muted">
        {v.deleted ? 'Deleted' : 'Changed'} {v.madeHere ? 'on this device' : 'on another device'}, {when(v.changedAt)}
        {v.restriction ? ` · ${RESTRICTION_WORDS[v.restriction]}` : ''}
      </p>
    </div>
  );
}

function Difference({ d, busy, act }: { d: DifferenceView; busy: boolean; act: (work: () => Promise<unknown>, done: string) => void }) {
  const isNew = d.kind === 'new';
  return (
    <li class="flow reconcile-difference" data-testid="reconcile-difference">
      <p>
        <strong>{d.what}</strong>: {d.status}
      </p>
      {d.differs.length > 0 && <p class="text-muted">What differs: {d.differs.join(', ')}.</p>}
      <div class="flow">
        {d.current && <Version v={d.current} label="In this notebook" />}
        {d.others.map((o, i) => (
          <Version key={o.id} v={o} label={d.others.length > 1 ? `From another device (${i + 1} of ${d.others.length})` : 'From the other device'} />
        ))}
      </div>
      <div class="cluster">
        {d.others.map((o, i) => (
          <button
            key={o.id}
            type="button"
            class="button"
            disabled={busy}
            onClick={() => act(() => useVersion(notebook, d.recordKey, o.id!, d.fingerprint), isNew ? `Added: ${d.what.toLowerCase()}.` : `Using the other device’s version: ${d.what.toLowerCase()}. This notebook’s is kept as history.`)}
          >
            {isNew ? 'Add it to the notebook' : d.others.length > 1 ? `Use version ${i + 1}` : 'Use the other device’s'}
          </button>
        ))}
        <button
          type="button"
          class="button"
          data-variant="ghost"
          disabled={busy}
          onClick={() => act(() => keepThisVersion(notebook, d.recordKey, d.fingerprint), isNew ? `Left out: ${d.what.toLowerCase()}. It is kept as history.` : `Kept this notebook’s: ${d.what.toLowerCase()}. The other version is kept as history.`)}
        >
          {isNew ? 'Leave it out' : 'Keep this notebook’s'}
        </button>
      </div>
    </li>
  );
}

function Subject({ s, busy, act }: { s: SubjectView; busy: boolean; act: (work: () => Promise<unknown>, done: string) => void }) {
  const single = s.differences.every((d) => d.others.filter((o) => !o.earlier).length === 1);
  return (
    <section class="flow reconcile-subject" aria-labelledby={`subject-${s.key}`} data-testid="reconcile-subject">
      <h2 id={`subject-${s.key}`} class="section-label">
        {s.name}
      </h2>
      {s.affected.length > 0 && (
        <div class="flow">
          <p class="text-muted">Whichever you keep, this affects:</p>
          <ul role="list" class="flow">
            {s.affected.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}
      {s.differences.length > 1 && (
        <div class="cluster">
          {single && (
            <button type="button" class="button" disabled={busy} onClick={() => act(() => settleSubject(notebook, s.key, 'theirs', s.fingerprint), `${s.name}: the other device’s versions are used. This notebook’s are kept as history.`)}>
              Use the other device’s for all {s.differences.length}
            </button>
          )}
          <button type="button" class="button" data-variant="ghost" disabled={busy} onClick={() => act(() => settleSubject(notebook, s.key, 'ours', s.fingerprint), `${s.name}: this notebook’s are kept. The other versions are kept as history.`)}>
            Keep this notebook’s for all {s.differences.length}
          </button>
        </div>
      )}
      <ul role="list" class="flow">
        {s.differences.map((d) => (
          <Difference key={d.recordKey} d={d} busy={busy} act={act} />
        ))}
      </ul>
    </section>
  );
}

export function ReconcileScreen() {
  const view = useLiveQuery(() => reconciliationView(notebook), []);
  const readOnly = useReadOnly();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const act = (work: () => Promise<unknown>, done: string) => {
    void (async () => {
      setBusy(true);
      try {
        await work();
        setStatus({ tone: 'success', text: done });
      } catch (error) {
        setStatus({ tone: 'warning', text: errorText(error) });
      } finally {
        setBusy(false);
      }
    })();
  };

  if (!view) return null;
  const additive = view.subjects.filter((s) => s.additive);
  const others = view.subjects.filter((s) => !s.additive);
  const blocked = busy || readOnly;

  return (
    <Focused>
      <PageHeading title="Versions to settle">Versions to settle</PageHeading>
      <p>
        Both of your devices were edited before a package arrived. Nothing was lost: this notebook is as it was here, and the other device’s versions are kept
        beside it until you choose. Gus doesn’t choose for you, by time or by device. Whichever you choose, the other version stays in the notebook’s history,
        with its photos.
      </p>
      {readOnly && <Notice tone="warning">{READ_ONLY_TEXT}</Notice>}
      <div aria-live="polite" class="flow">
        {status && <Notice tone={status.tone}>{status.text}</Notice>}
      </div>

      {view.outstanding === 0 && (
        <EmptyState heading="Nothing to settle">
          <p>Every version from your other devices has been settled.</p>
        </EmptyState>
      )}

      {additive.length > 0 && (
        <section class="flow reconcile-subject" aria-labelledby="reconcile-new-captures">
          <h2 id="reconcile-new-captures" class="section-label">
            New captures from the other device
          </h2>
          <ul role="list" class="flow">
            {additive.map((s) => (
              <li key={s.key}>{s.name.replace(/^Capture: /, '')}</li>
            ))}
          </ul>
          <p class="text-muted">Nothing in this notebook is replaced by adding them. A link to something not in this notebook stays to settle with it.</p>
          <p>
            <button
              type="button"
              class="button"
              data-variant="primary"
              disabled={blocked}
              onClick={() =>
                act(
                  () => bringCapturesAcross(notebook, Object.fromEntries(additive.map((s) => [s.key, s.fingerprint]))),
                  `Added ${additive.length} ${additive.length === 1 ? 'capture' : 'captures'} to the notebook, with their photos and links.`,
                )
              }
            >
              Add {additive.length === 1 ? 'it' : `all ${additive.length}`} to the notebook
            </button>
          </p>
        </section>
      )}

      {others.map((s) => (
        <Subject key={s.key} s={s} busy={blocked} act={act} />
      ))}

      {view.settled.length > 0 && (
        <details class="flow">
          <summary>Settled earlier ({view.settled.length})</summary>
          <ul role="list" class="flow">
            {view.settled.map((b) => (
              <li key={b.id}>
                {b.what}: {b.summary} ·{' '}
                {b.state === 'used' ? 'used' : b.state === 'not-used' ? 'not used, kept as history' : b.state === 'equivalent' ? 'the same on both devices' : 'already included'}
                {b.settledAt ? `, ${when(b.settledAt)}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      <p>
        <a href="/settings#transfer">Back to Transfer</a>
      </p>
    </Focused>
  );
}
