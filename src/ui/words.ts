/** Words every feature uses the same way (moved from the Library for capture, F3). */

import type { EvidenceNow, EvidenceOutcome, ResolutionKind, UncertaintyKind } from '../domain/capture/types';
import type { Restriction } from '../domain/restriction/restriction';

/** Disclosure restriction only (D112): never ownership, never rights. */
export const RESTRICTION_TEXT: Record<Restriction, string> = {
  workplace: 'Workplace material',
  personal: 'Not workplace material',
  unknown: 'Workplace status not known yet',
};

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** What became of a piece of evidence's version, line or step (F3.4), in the chef's words. */
export function evidenceNowText(now: EvidenceNow): string {
  switch (now.state) {
    case 'current':
      return 'still the current version';
    case 'earlier':
      return `an earlier version; the recipe is now version ${now.currentNumber}`;
    case 'element-same':
      return `an earlier version; it reads the same in version ${now.currentNumber}`;
    case 'element-changed':
      return `an earlier version; in version ${now.currentNumber} it reads “${now.now}”`;
    case 'element-removed':
      return `an earlier version; it isn’t in version ${now.currentNumber}`;
    case 'gone':
      return 'the recipe no longer exists';
  }
}

/** What the chef did with a piece of evidence. */
export const OUTCOME_TEXT: Record<EvidenceOutcome, string> = { pending: 'not yet worked in', 'worked-in': 'worked in', 'kept-separate': 'kept separate', 'set-aside': 'set aside' };

/** A size in bytes, as people say it. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** When something was captured, or that it isn't known. */
export function capturedText(iso: string | null): string {
  return iso ? formatDate(iso) : 'Date not known';
}

/** A photo, recording or file's name: its file name, or what it is. */
export function mediaName(m: { type: string; filename: string | null }): string {
  return m.filename ?? (m.type.startsWith('image/') ? 'Photo' : m.type.startsWith('audio/') ? 'Recording' : 'File');
}

/** A length of time as minutes and seconds: 0:07. */
export function lengthText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The choices for what was done with a piece of evidence. */
export const OUTCOME_CHOICES: { value: Exclude<EvidenceOutcome, 'pending'>; label: string; hint: string }[] = [
  { value: 'worked-in', label: 'Worked in', hint: 'The recipe now carries it. The recipe becomes at least as restricted as the capture.' },
  { value: 'kept-separate', label: 'Kept separate', hint: 'Considered, and kept apart from the recipe on purpose.' },
  { value: 'set-aside', label: 'Set aside', hint: 'Not used. It stays linked, in case.' },
];

/** The confirmation after recording an outcome, saying when the recipe was tightened. */
export function outcomeDoneText(outcome: Exclude<EvidenceOutcome, 'pending'>, tightenedTo: Restriction | null): string {
  const label = OUTCOME_CHOICES.find((o) => o.value === outcome)!.label;
  return tightenedTo ? `${label}. The recipe is now marked “${RESTRICTION_TEXT[tightenedTo]}”, like the capture.` : `${label}.`;
}

/** What the chef isn't sure of (F3-C, GUS §44), in their words. */
export const UNCERTAINTY_TEXT: Record<UncertaintyKind, string> = {
  'missing-quantity': 'Missing quantity',
  'ambiguous-unit': 'Unclear unit',
  'unclear-handwriting': 'Unclear handwriting',
  'inferred-ingredient': 'Guessed ingredient',
  'unconfirmed-instruction': 'Instruction not confirmed',
  'unknown-yield': 'Yield not known',
  'unknown-storage': 'Storage not known',
  'conflicting-evidence': 'Evidence disagrees',
  other: 'Something else',
};

/** Choices for recording one by hand. Disagreement is recorded from the evidence, not here. */
export const UNCERTAINTY_CHOICES: { value: Exclude<UncertaintyKind, 'conflicting-evidence'>; hint: string }[] = [
  { value: 'missing-quantity', hint: 'An amount isn’t given.' },
  { value: 'ambiguous-unit', hint: 'Teaspoon or tablespoon, grams or millilitres…' },
  { value: 'unclear-handwriting', hint: 'A word or number can’t be read for sure.' },
  { value: 'inferred-ingredient', hint: 'An ingredient is guessed, not written.' },
  { value: 'unconfirmed-instruction', hint: 'A step hasn’t been checked.' },
  { value: 'unknown-yield', hint: 'How much it makes isn’t known.' },
  { value: 'unknown-storage', hint: 'How it keeps, or for how long, isn’t known.' },
  { value: 'other', hint: 'Say what in the note.' },
];

/** How it was settled, by the chef. */
export const RESOLUTION_CHOICES: { value: ResolutionKind; label: string; hint: string }[] = [
  { value: 'corrected', label: 'Corrected', hint: 'The recipe now says what’s right.' },
  { value: 'separate', label: 'Kept as a separate recipe', hint: 'They are different recipes.' },
  { value: 'context', label: 'Both hold, in different contexts', hint: 'Say when each one applies.' },
  { value: 'confirmed', label: 'Confirmed as it is', hint: 'Checked, and nothing needs changing.' },
  { value: 'other', label: 'Something else', hint: 'Say what was decided.' },
];

export const RESOLUTION_TEXT: Record<ResolutionKind, string> = Object.fromEntries(RESOLUTION_CHOICES.map((c) => [c.value, c.label])) as Record<ResolutionKind, string>;
