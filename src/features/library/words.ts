/** How Library reading puts things into words. One place, so screens agree. */

import type { UnscaledReason } from '../../domain/formulations/walk';
import type { ScaleNote } from '../../domain/quantity/format';
import type { Restriction } from '../../domain/restriction/restriction';

/** Disclosure restriction only (D112): never ownership, never rights. */
export const RESTRICTION_TEXT: Record<Restriction, string> = {
  workplace: 'Workplace material',
  personal: 'Not workplace material',
  unknown: 'Workplace status not known yet',
};

/** Personal practice (D123). Not recorded says nothing: it isn't a "no". */
export const PERSONAL_PRACTICE_TEXT = { yes: 'Your personal practice', no: 'Not your personal practice' } as const;

export const SCALE_NOTE_TEXT: Record<ScaleNote, string> = {
  fixed: 'same at any batch size',
  adjust: 'scaled; adjust to taste',
  'not-scalable': 'can’t be scaled reliably',
  qualitative: '',
  unknown: '',
  'follows-reference': 'follows the line it refers to',
};

export const UNSCALED_TEXT: Record<UnscaledReason, string> = {
  'yield-not-recorded': 'as needed; yield not recorded',
  'quantity-not-calculable': 'as needed; amount not calculable',
  'different-measure': 'as needed; measured differently from its yield',
};

export const CHANGE_KIND_TEXT: Record<string, string> = {
  initial: 'first version',
  correction: 'correction',
  revision: 'revision',
  restore: 'restored',
  import: 'imported',
};

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Step cues (D129). Observations and hypotheses aren't cues: they go to the Journal. */
export const CUE_TEXT: Record<'working' | 'ready' | 'watch', string> = {
  working: 'Signs it’s working',
  ready: 'Ready when',
  watch: 'Watch out for',
};

/** How history describes a change (D128): a correction fixes the record, a revision changes the recipe. */
export const CHANGE_KIND_LONG: Record<string, string> = {
  initial: 'First adopted',
  correction: 'Corrected (it was recorded wrongly)',
  revision: 'Revised (the recipe changed)',
  restore: 'Restored from an earlier revision',
  import: 'Imported from an earlier notebook',
};

export const SCALING_TEXT: Record<string, string> = {
  default: 'Scales with the batch',
  fixed: 'Same at any batch size',
  adjust: 'Scales; adjust to taste',
  'not-scalable': 'Can’t be scaled reliably',
};

/** When a measured amount was measured (S2.1: plain culinary words; never asked of counts). */
export const BASIS_TEXT: Record<string, string> = {
  none: 'Not recorded',
  'as-listed': 'As written',
  'before-preparation': 'Before preparing',
  'after-preparation': 'After preparing',
};
