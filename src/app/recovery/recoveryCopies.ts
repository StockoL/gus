/**
 * Recovery copies (F2 W3; D165 obligation 1, D163): whole notebooks kept
 * beside the working one before an upgrade, a restore, an import or a
 * put-back. Kept indefinitely; the chef removes one only by confirming it,
 * copy by copy. Nothing here suggests removing one, by age, count or space.
 * The storage core lists and removes them (store/src/recovery.rs) and puts
 * one back (store/src/switch.rs).
 */

import { engine, StoreError, type RecoveryCopy, type RecoveryListing } from '../../data/store/engine';
import { withLock } from '../../platform/locks';
import { saveEverything } from '../leaving';

export type { RecoveryCopy, RecoveryListing };

export function listRecoveryCopies(): Promise<RecoveryListing> {
  return engine().recoveryCopies();
}

/** Removes one copy: call only once the chef has confirmed. Its media go at the next cleanup, if nothing else uses them. */
export function removeRecoveryCopy(file: string): Promise<void> {
  return engine().removeRecoveryCopy(file);
}

export type PutBackOutcome = { ok: true; recovery: string } | { ok: false; message: string };

/**
 * Puts a recovery copy back as the notebook: call only once the chef has
 * confirmed. Typing still being saved is saved first, into the notebook as it
 * is now, which the storage core then keeps as a recovery copy in turn
 * ("before put-back"), so nothing is lost. The core gives the copy a new epoch
 * and device identity before switching it in, by a recorded step a restart
 * finishes (store/src/switch.rs → put_back), and every window starts again on
 * it (main.tsx → gus:replaced). A copy from before a storage upgrade is then
 * upgraded again by this version of Gus as it opens, with its own copy first.
 * Refused, with nothing changed, while another window is open.
 */
export async function putBackRecoveryCopy(file: string): Promise<PutBackOutcome> {
  return withLock('notebook-write', async () => {
    await saveEverything();
    try {
      const { recovery } = await engine().putBack(file);
      return { ok: true, recovery };
    } catch (error) {
      if (error instanceof StoreError && (error.code === 'other-windows' || error.code === 'not-found' || error.code === 'bad-name' || error.code === 'bad-data')) return { ok: false, message: error.message };
      throw error;
    }
  });
}

const REASONS: Record<RecoveryCopy['reason'], string> = {
  'pre-upgrade': 'Before Gus upgraded its storage',
  restore: 'Before a restore',
  import: 'Before an import from Mep',
  'put-back': 'Before a recovery copy was put back',
  receive: 'Before a package from another device was received',
};

function megabytes(bytes: number): string {
  return bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** What the chef reads about one copy: what it is, when, its size, and what removing it would free. */
export function describeRecoveryCopy(
  copy: RecoveryCopy,
  mediaUnknown: string | null,
): { title: string; when: string; size: string; media: string; removing: string; putBackLabel: string; puttingBack: string } {
  const when = new Date(copy.madeAtMs).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const media =
    copy.reclaimableFiles === null || copy.reclaimableBytes === null
      ? `How much media removing it would free can’t be worked out now${mediaUnknown ? ` (${mediaUnknown.replace(/\.$/, '')})` : ''}.`
      : copy.reclaimableFiles === 0
        ? 'Removing it would free no photos or files: everything it uses is also in your notebook or another copy.'
        : `Removing it would let the next cleanup free ${copy.reclaimableFiles} photo${copy.reclaimableFiles === 1 ? '' : 's'} or file${copy.reclaimableFiles === 1 ? '' : 's'} (${megabytes(copy.reclaimableBytes)}) that only it uses.`;
  return {
    title: REASONS[copy.reason],
    when,
    size: `Notebook copy: ${megabytes(copy.databaseBytes)}.`,
    media,
    removing: `Removing it means you can’t go back to the notebook as it was then (${when}). This can’t be undone.`,
    // H-CLOSURE §6: never "undo the update" or "go back to the earlier version"; say which Gus opens it.
    putBackLabel: copy.reason === 'pre-upgrade' ? 'Put back and update it' : 'Put back this notebook',
    puttingBack:
      copy.reason === 'pre-upgrade'
        ? `Your notebook goes back to how it was before the update on ${when}, then this version of Gus updates it again. Gus keeps working as it does now: putting back the notebook doesn’t bring back how the earlier version worked. The notebook you have now is kept here as a recovery copy.`
        : `Your notebook goes back to how it was on ${when}. The notebook you have now is kept here as a recovery copy. Gus starts again on the notebook you put back.`,
  };
}
