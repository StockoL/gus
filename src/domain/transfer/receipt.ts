/**
 * What a receiving device does with a transfer package (F9_PLAN §3;
 * FPU_RECONCILIATION §5.1 a–b). Decided from identities and version vectors
 * only, never from times or the order packages arrive in.
 *
 * A notebook's vector is the join of its records' vectors. Every package
 * holds every record its base doesn't cover and is applied whole or not at
 * all, so a notebook's vector always describes everything it has seen.
 * Comparing it with a package's head and base is then exact:
 *   - head the same as ours: we already have it (a duplicate, ignored);
 *   - head before ours: an older package (refused, nothing overwritten);
 *   - head and ours concurrent: there have been two writers (divergence);
 *   - head after ours: it carries what we lack, provided we have its base
 *     (otherwise a complete package is needed).
 * Pure.
 */

import { compareVersions, covers, type VersionVector } from '../versions/versionVector';

/** What a package says about itself (the manifest's identity and `transfer` header). */
export interface PackageFacts {
  notebookId: string;
  epoch: string;
  /** Everything the sender had seen when it wrote the package. */
  head: VersionVector;
  /** What the receiver was known to have; null for a complete package (every record). */
  base: VersionVector | null;
}

/** What the receiving notebook is. */
export interface ReceiverFacts {
  notebookId: string;
  epoch: string;
  vector: VersionVector;
  /** It holds no records at all (a new installation): it can take a complete package whole. */
  empty: boolean;
}

export type ReceiptKind =
  /** A new, empty notebook takes the whole notebook from a complete package. */
  | 'adopt'
  /** Every record the package holds is brought forward. */
  | 'apply'
  /** Already received: nothing to do. */
  | 'duplicate'
  /** Based on an older state than this notebook's: refused, nothing overwritten. */
  | 'stale'
  /** Leaves out changes this notebook doesn't have: refused; a complete package is needed. */
  | 'needs-complete'
  /** Both sides have changes the other hasn't seen: two branches (F9 checkpoint 3). */
  | 'diverged'
  /** A different notebook altogether. */
  | 'other-notebook'
  /** The same notebook after a whole replacement (restore, put-back) on one side (C4). */
  | 'other-epoch';

export function classifyReceipt(pkg: PackageFacts, receiver: ReceiverFacts): ReceiptKind {
  if (receiver.empty) return pkg.base === null ? 'adopt' : 'needs-complete';
  if (pkg.notebookId !== receiver.notebookId) return 'other-notebook';
  if (pkg.epoch !== receiver.epoch) return 'other-epoch';
  switch (compareVersions(pkg.head, receiver.vector)) {
    case 'same':
      return 'duplicate';
    case 'before':
      return 'stale';
    case 'concurrent':
      return 'diverged';
    case 'after':
      return pkg.base === null || covers(receiver.vector, pkg.base) ? 'apply' : 'needs-complete';
  }
}

/** What to do with one record the package holds, given this notebook's copy of it. */
export type RecordStep = 'add' | 'replace' | 'keep' | 'conflict';

export function recordStep(incoming: VersionVector, local: VersionVector | undefined): RecordStep {
  if (!local) return 'add';
  switch (compareVersions(incoming, local)) {
    case 'after':
      return 'replace';
    case 'same':
    case 'before':
      return 'keep';
    case 'concurrent':
      return 'conflict';
  }
}

