/** The workplace-status field (moved from the Library for capture, F3). */

import { isAtLeastAsStrict, type Restriction } from '../../domain/restriction/restriction';
import { RESTRICTION_TEXT } from '../words';

/** Workplace status: tightening is free; loosening needs the chef's assertion (shown only then). */
export function RestrictionField({ id, current, value, onChange, asserted, onAsserted, what }: { id: string; current: Restriction; value: Restriction; onChange: (r: Restriction) => void; asserted: boolean; onAsserted: (a: boolean) => void; what: string }) {
  const loosening = !isAtLeastAsStrict(value, current);
  return (
    <div class="flow field-group">
      <label for={id}>Workplace status</label>
      <select id={id} class="select" value={value} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value as Restriction)}>
        {(['workplace', 'unknown', 'personal'] as Restriction[]).map((r) => (
          <option key={r} value={r}>
            {RESTRICTION_TEXT[r]}
          </option>
        ))}
      </select>
      {loosening && (
        <label class="choice">
          <input type="checkbox" checked={asserted} onChange={(e) => onAsserted((e.currentTarget as HTMLInputElement).checked)} />
          <span>
            I’m recording that this {what} is {RESTRICTION_TEXT[value].toLowerCase()}.
            <span class="choice__hint">This is your assertion, kept with the {what}. It doesn’t establish ownership or rights.</span>
          </span>
        </label>
      )}
    </div>
  );
}
