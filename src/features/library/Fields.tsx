/**
 * Form fields the Library's dialogs share (W5). Lists the chef can edit
 * (types, tags, courses, menu types) are never hard-coded: a value is chosen
 * from the list or typed as a new one, which joins the list (DECISION 16).
 * Allergens are the fixed 14. Restriction: tightening needs nothing;
 * loosening is the chef's recorded assertion, and says so.
 */

import { useRef, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { findOrAddListValue, listValues, type ListName } from '../../data/lists';
import { ALLERGENS, type AllergenCode } from '../../domain/allergens/allergens';
import { isAtLeastAsStrict, type Restriction } from '../../domain/restriction/restriction';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { errorText } from './RecordActions';
import { RESTRICTION_TEXT } from './words';

/** One value from an editable list, or none; "New…" adds one. */
export function ListValueField({ id, label, list, value, onChange }: { id: string; label: string; list: ListName; value: string | null; onChange: (id: string | null) => void }) {
  const values = useLiveQuery(() => listValues(notebook, list), [list]);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const select = useRef<HTMLSelectElement>(null);
  const add = async () => {
    try {
      onChange(await findOrAddListValue(notebook, list, text));
      setAdding(false);
      setText('');
      // The little form goes, with the focus that was in it: back to the list, now showing the new value (06B.3 §4).
      setTimeout(() => select.current?.focus(), 0);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div class="flow field-group">
      <label for={id}>{label}</label>
      <div class="cluster">
        <select id={id} ref={select} class="select" value={value ?? ''} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value || null)}>
          <option value="">None</option>
          {(values ?? []).map((v) => (
            <option key={v.id} value={v.id}>
              {v.value}
            </option>
          ))}
        </select>
        {!adding && (
          <button type="button" class="button" data-variant="ghost" onClick={() => setAdding(true)}>
            New…
          </button>
        )}
      </div>
      {adding && (
        <div class="cluster">
          <label class="visually-hidden" for={`${id}-new`}>
            New {label.toLowerCase()}
          </label>
          <input
            id={`${id}-new`}
            class="input"
            value={text}
            placeholder={`New ${label.toLowerCase()}`}
            onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => {
              // Enter while an IME composition is open only ends it (W8).
              if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                void add();
              }
            }}
            autofocus
          />
          <button type="button" class="button" disabled={!text.trim()} onClick={() => void add()}>
            Add
          </button>
        </div>
      )}
      {error && <p class="recipe-line__note">{error}</p>}
    </div>
  );
}

/** Several values from the tags list; a new one can be typed. */
export function TagsField({ id, value, onChange }: { id: string; value: string[]; onChange: (ids: string[]) => void }) {
  const values = useLiveQuery(() => listValues(notebook, 'tags'), []);
  const [text, setText] = useState('');
  const add = async () => {
    if (!text.trim()) return;
    const tag = await findOrAddListValue(notebook, 'tags', text);
    if (!value.includes(tag)) onChange([...value, tag]);
    setText('');
  };
  return (
    <fieldset class="flow field-group">
      <legend>Tags</legend>
      {(values ?? []).length > 0 && (
        <div class="choice-grid">
          {(values ?? []).map((v) => (
            <label key={v.id} class="choice">
              <input type="checkbox" checked={value.includes(v.id)} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked ? [...value, v.id] : value.filter((x) => x !== v.id))} />
              <span>{v.value}</span>
            </label>
          ))}
        </div>
      )}
      <div class="cluster">
        <label class="visually-hidden" for={`${id}-new`}>
          New tag
        </label>
        <input
          id={`${id}-new`}
          class="input"
          value={text}
          placeholder="New tag"
          onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={(e) => {
            // Enter while an IME composition is open only ends it (W8).
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              void add();
            }
          }}
        />
        <button type="button" class="button" data-variant="ghost" disabled={!text.trim()} onClick={() => void add()}>
          Add tag
        </button>
      </div>
    </fieldset>
  );
}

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

/** Some of the fixed 14 (sub-types are kept as they are when already recorded). */
export function AllergenChoices({ legend, value, onChange }: { legend: string; value: readonly AllergenCode[]; onChange: (codes: AllergenCode[]) => void }) {
  const has = (id: string) => value.some((c) => c === id || c.startsWith(`${id}:`));
  return (
    <fieldset class="flow field-group">
      <legend>{legend}</legend>
      <div class="choice-grid">
        {ALLERGENS.map((a) => (
          <label key={a.id} class="choice">
            <input
              type="checkbox"
              checked={has(a.id)}
              onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked ? [...value, a.id] : value.filter((c) => c !== a.id && !c.startsWith(`${a.id}:`)))}
            />
            <span>{a.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** "a, b , c" → ["a", "b", "c"]: other names typed as a list. */
export const splitNames = (text: string) => text.split(',').map((t) => t.trim()).filter(Boolean);
