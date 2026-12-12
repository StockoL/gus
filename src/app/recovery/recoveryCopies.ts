/**
 * Recovery copies (F2 W3; D165 obligation 1, D163): whole notebooks kept
 * beside the working one before an upgrade, a restore, an import or a
 * put-back. Kept indefinitely; the chef removes one only by confirming it,
 * copy by copy. Nothing here suggests removing one, by age, count or space.
 * The storage core lists and removes them (store/src/recovery.rs).
 */

import { engine, type RecoveryCopy, type RecoveryListing } from '../../data/store/engine';

export type { RecoveryCopy, RecoveryListing };

export function listRecoveryCopies(): Promise<RecoveryListing> {
  return engine().recoveryCopies();
}

/** Removes one copy: call only once the chef has confirmed. Its media go at the next cleanup, if nothing else uses them. */
export function removeRecoveryCopy(file: string): Promise<void> {
  return engine().removeRecoveryCopy(file);
}

const REASONS: Record<RecoveryCopy['reason'], string> = {
  'pre-upgrade': 'Before Gus upgraded its storage',
  restore: 'Before a restore',
  import: 'Before an import from Mep',
  'put-back': 'Before a recovery copy was put back',
};

function megabytes(bytes: number): string {
  return bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** What the chef reads about one copy: what it is, when, its size, and what removing it would free. */
export function describeRecoveryCopy(copy: RecoveryCopy, mediaUnknown: string | null): { title: string; when: string; size: string; media: string; removing: string } {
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
  };
}
