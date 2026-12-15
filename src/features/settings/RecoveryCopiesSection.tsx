/**
 * Recovery copies (F2 W3): every whole notebook Gus kept before replacing
 * the working one, with what it is, when, its size, and what removing it
 * would actually free. Kept until the chef removes one, copy by copy, after
 * confirming. Gus never removes one by itself or suggests removing one.
 *
 * Tap counts: Settings → Remove (on a copy) → Remove this copy = 3;
 * Settings → Put back… (on a copy) → Put back this notebook = 3, then Gus
 * starts again on it (H-CLOSURE §6).
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { describeRecoveryCopy, listRecoveryCopies, putBackRecoveryCopy, removeRecoveryCopy, type RecoveryListing } from '../../app/recovery/recoveryCopies';
import { Notice } from '../../ui/primitives/Page';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `afterRestart` keeps a message to show once Gus has started again on the put-back notebook (or clears it with null). */
export function RecoveryCopiesSection({ afterRestart }: { afterRestart: (text: string | null) => void }) {
  const [listing, setListing] = useState<RecoveryListing | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ file: string; action: 'remove' | 'put-back' } | null>(null);
  const [status, setStatus] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // The button pressed is replaced (by the confirmation, or back): focus goes to its counterpart, not the page (W8).
  const focusNext = useRef<string | null>(null);
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    section.current?.querySelector<HTMLButtonElement>(`button[data-focus-key="${CSS.escape(focusNext.current)}"]`)?.focus();
    focusNext.current = null;
  }, [confirming]);
  const ask = (file: string, action: 'remove' | 'put-back') => {
    focusNext.current = `keep:${file}`;
    setConfirming({ file, action });
  };
  const cancel = () => {
    if (confirming) focusNext.current = `${confirming.action}:${confirming.file}`;
    setConfirming(null);
  };

  const load = () =>
    listRecoveryCopies()
      .then((l) => {
        setListing(l);
        setFailed(null);
      })
      .catch((error: unknown) => setFailed(errorText(error)));
  useEffect(() => void load(), []);

  const remove = async (file: string, title: string) => {
    setBusy(true);
    try {
      await removeRecoveryCopy(file);
      setStatus({ tone: 'success', text: `Removed the recovery copy “${title}”. Photos and files only it used go at the next cleanup.` });
    } catch (error) {
      setStatus({ tone: 'danger', text: `The copy wasn’t removed: ${errorText(error)}` });
    } finally {
      setConfirming(null);
      setBusy(false);
      await load();
    }
  };

  const putBack = async (file: string, when: string) => {
    setBusy(true);
    setStatus({ tone: 'info', text: `Putting back your notebook as it was on ${when}…` });
    // Kept before the switch: every window starts again as soon as the core has switched.
    afterRestart(`Your notebook is back as it was on ${when}. The notebook you had before is kept on this computer as a recovery copy.`);
    try {
      const outcome = await putBackRecoveryCopy(file);
      if (outcome.ok) return; // Gus starts again on the put-back notebook.
      afterRestart(null);
      setStatus({ tone: 'danger', text: `Nothing was changed. ${outcome.message}` });
    } catch (error) {
      afterRestart(null);
      setStatus({ tone: 'danger', text: `The copy wasn’t put back: ${errorText(error)}` });
    }
    setConfirming(null);
    setBusy(false);
    await load();
  };

  return (
    <section ref={section} class="flow settings-section" aria-labelledby="recovery-copies">
      <h2 id="recovery-copies" class="section-label">
        Recovery copies
      </h2>
      <p>Before a restore, an import or a storage upgrade replaces your notebook, Gus keeps the notebook as it was, here on this computer. They stay until you remove them. Putting one back brings back your notebook as it was then; it doesn’t change which version of Gus you have.</p>
      {failed && <Notice tone="danger">The recovery copies couldn’t be listed: {failed}</Notice>}
      {listing && listing.copies.length === 0 && <p>There are no recovery copies.</p>}
      {listing && listing.copies.length > 0 && (
        <ul class="flow" role="list">
          {[...listing.copies].reverse().map((copy) => {
            const d = describeRecoveryCopy(copy, listing.mediaUnknown);
            return (
              <li key={copy.file} class="flow">
                <p>
                  <strong>{d.title}</strong>, {d.when}
                </p>
                <p>
                  {d.size} {d.media}
                </p>
                {confirming?.file === copy.file && confirming.action === 'put-back' ? (
                  <div class="alert flow" data-variant="warning" role="status">
                    <p>{d.puttingBack}</p>
                    <p class="cluster">
                      <button type="button" class="button" disabled={busy} onClick={() => void putBack(copy.file, d.when)}>
                        {d.putBackLabel}
                      </button>
                      <button type="button" class="button" data-variant="ghost" data-focus-key={`keep:${copy.file}`} disabled={busy} onClick={cancel}>
                        Keep my notebook as it is
                      </button>
                    </p>
                  </div>
                ) : confirming?.file === copy.file ? (
                  <div class="alert flow" data-variant="warning" role="status">
                    <p>{d.removing}</p>
                    <p class="cluster">
                      <button type="button" class="button" data-variant="danger" disabled={busy} onClick={() => void remove(copy.file, d.title)}>
                        Remove this copy
                      </button>
                      <button type="button" class="button" data-variant="ghost" data-focus-key={`keep:${copy.file}`} disabled={busy} onClick={cancel}>
                        Keep it
                      </button>
                    </p>
                  </div>
                ) : (
                  <p class="cluster">
                    <button type="button" class="button" data-variant="ghost" data-focus-key={`put-back:${copy.file}`} disabled={busy} onClick={() => ask(copy.file, 'put-back')}>
                      Put back…
                    </button>
                    <button type="button" class="button" data-variant="ghost" data-focus-key={`remove:${copy.file}`} disabled={busy} onClick={() => ask(copy.file, 'remove')}>
                      Remove…
                    </button>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div aria-live="polite" class="flow">
        {status && <Notice tone={status.tone}>{status.text}</Notice>}
      </div>
    </section>
  );
}
