/**
 * The quiet Inbox (F3.2; GUS §38): captures waiting to be sorted, for as long
 * as the chef likes. No overdue marks, no counts that read as work owed.
 * Set-aside captures are kept apart and can be brought back.
 *
 * Collection and detail (D124): the list beside the capture where both fit,
 * otherwise one at a time. A capture's page reads like a record: no inputs on
 * it (DEVELOPMENT §5); changes happen in dialogs.
 */

import { useRoute, useLocation } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { inboxView, type InboxItem } from '../../data/captureViews';
import { mediaSummary } from '../../domain/capture/capture';
import { isRestricted } from '../../domain/restriction/restriction';
import { CollectionDetail } from '../../ui/compositions/Compositions';
import { LIBRARY_COLLECTION, RECORD } from '../../ui/compositions/bounds';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { useStored } from '../../ui/hooks/useStored';
import { MessageNotice, type Message } from '../../ui/primitives/Actions';
import { EmptyState, PageHeading } from '../../ui/primitives/Page';
import { capturedText, RESTRICTION_TEXT } from '../../ui/words';
import { CapturePage } from './CapturePage';
import { ImportFolder } from './ImportFolder';
import { useWaitingCaptures, WaitingCapturePage } from './WaitingCapture';

/** How many captures the list shows at first; more on request, so a large import stays quick to open. */
const PAGE = 200;

/** "15 Dec 2026", or that the date isn't known. */
export { capturedText };

function detailOf(item: InboxItem): string {
  return [
    capturedText(item.capturedAt),
    mediaSummary(item.media) || null,
    item.links ? 'linked' : null,
    item.imported ? 'imported' : null,
    isRestricted(item.restriction) && item.restriction === 'workplace' ? RESTRICTION_TEXT.workplace : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function InboxScreen() {
  const { params, path } = useRoute();
  const location = useLocation();
  const id = params.id;
  // A capture kept on this device without editing authority (F9; D178 U-3): /inbox/waiting/:id.
  const waitingId = path.startsWith('/inbox/waiting/') ? id : undefined;
  const waiting = useWaitingCaptures() ?? [];
  const [showSetAside, setShowSetAside] = useStored<boolean>('inbox.setAside', false);
  const [message, setMessage] = useState<Message | null>(null);
  const [shown, setShown] = useState(PAGE);
  const view = useLiveQuery(() => inboxView(notebook, showSetAside ? 'set-aside' : 'open'), [showSetAside]);
  const items = view?.items ?? [];
  const current = waitingId ? waiting.find((i) => i.id === id) : items.find((i) => i.id === id);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 12_000);
    return () => clearTimeout(t);
  }, [message]);

  const collection = (
    <div class="flow">
      <h2 class="section-label" id="inbox-list">
        {showSetAside ? 'Set aside' : 'Waiting to be sorted'}
      </h2>
      {view && items.length === 0 ? (
        <EmptyState heading={showSetAside ? 'Nothing set aside' : 'Nothing waiting'}>
          {showSetAside ? <p>Captures you set aside are kept here, and can be brought back.</p> : <p>What you capture waits here, for as long as you like, until you sort it. Capture is in the navigation, on every screen.</p>}
        </EmptyState>
      ) : (
        <ul class="record-list" role="list" aria-labelledby="inbox-list">
          {items.slice(0, shown).map((item) => (
            <li key={item.id}>
              <a class="record-row" href={`/inbox/${item.id}`} aria-current={item.id === id ? 'page' : undefined}>
                <span class="record-row__name">{item.label}</span>
                <span class="record-row__detail">{detailOf(item)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {items.length > shown && (
        <p>
          <button type="button" class="button" onClick={() => setShown(shown + PAGE)}>
            Show {Math.min(PAGE, items.length - shown)} more <span class="text-muted">of {items.length - shown}</span>
          </button>
        </p>
      )}
      {view && (showSetAside || view.setAside > 0) && (
        <label class="choice">
          <input
            type="checkbox"
            checked={showSetAside}
            onChange={(e) => {
              setShowSetAside((e.currentTarget as HTMLInputElement).checked);
              if (id) location.route('/inbox');
            }}
          />
          <span>Show set aside{showSetAside ? '' : ` (${view.setAside})`}</span>
        </label>
      )}
      {!showSetAside && waiting.length > 0 && (
        <>
          <h2 class="section-label" id="inbox-waiting">
            Kept on this device
          </h2>
          <p class="text-muted">Captured while editing is on your other device. They join the notebook when editing returns here.</p>
          <ul class="record-list" role="list" aria-labelledby="inbox-waiting">
            {waiting.map((item) => (
              <li key={item.id}>
                <a class="record-row" href={`/inbox/waiting/${item.id}`} aria-current={item.id === waitingId ? 'page' : undefined}>
                  <span class="record-row__name">{item.label}</span>
                  <span class="record-row__detail">{detailOf(item)}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {!showSetAside && <ImportFolder onDone={setMessage} />}
    </div>
  );

  const detail = waitingId ? (
    <WaitingCapturePage
      id={waitingId}
      onDone={(m, leave) => {
        setMessage(m);
        if (leave) location.route('/inbox');
      }}
    />
  ) : id ? (
    <CapturePage
      id={id}
      onDone={(m, leave) => {
        setMessage(m);
        if (leave) location.route('/inbox');
      }}
    />
  ) : (
    <p class="text-muted">Choose a capture from the list.</p>
  );

  return (
    <div class="flow">
      <PageHeading title={current?.label ?? 'Inbox'}>{current ? <span class="visually-hidden">{current.label} · </span> : null}Inbox</PageHeading>
      <MessageNotice message={message} onDone={() => setMessage(null)} />
      <CollectionDetail
        name="inbox"
        active={id ? 'detail' : 'collection'}
        bounds={[LIBRARY_COLLECTION, RECORD]}
        alone={id ? null : 'collection'}
        onActiveChange={(region) => {
          if (region === 'collection') location.route('/inbox');
        }}
        collection={{ id: 'collection', label: 'Inbox', content: collection }}
        detail={{ id: 'detail', label: current?.label ?? 'Capture', content: detail }}
      />
    </div>
  );
}
