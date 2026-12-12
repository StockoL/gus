/**
 * Recovery copies (F2 W3): every whole notebook Gus kept before replacing
 * the working one, with what it is, when, its size, and what removing it
 * would actually free. Kept until the chef removes one, copy by copy, after
 * confirming. Gus never removes one by itself or suggests removing one.
 *
 * Tap counts: Settings → Remove (on a copy) → Remove this copy = 3.
 */

import { useEffect, useState } from 'preact/hooks';
import { describeRecoveryCopy, listRecoveryCopies, removeRecoveryCopy, type RecoveryListing } from '../../app/recovery/recoveryCopies';
import { Notice } from '../../ui/primitives/Page';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function RecoveryCopiesSection() {
  const [listing, setListing] = useState<RecoveryListing | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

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

  return (
    <section class="flow settings-section" aria-labelledby="recovery-copies">
      <h2 id="recovery-copies" class="section-label">
        Recovery copies
      </h2>
      <p>Before a restore, an import or a storage upgrade replaces your notebook, Gus keeps the notebook as it was, here on this computer. They stay until you remove them.</p>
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
                {confirming === copy.file ? (
                  <div class="alert flow" data-variant="warning" role="status">
                    <p>{d.removing}</p>
                    <p class="cluster">
                      <button type="button" class="button" data-variant="danger" disabled={busy} onClick={() => void remove(copy.file, d.title)}>
                        Remove this copy
                      </button>
                      <button type="button" class="button" data-variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>
                        Keep it
                      </button>
                    </p>
                  </div>
                ) : (
                  <p>
                    <button type="button" class="button" data-variant="ghost" disabled={busy} onClick={() => setConfirming(copy.file)}>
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
