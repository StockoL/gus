/**
 * The ingredient editor (S2, refined in S2.1): writing a recipe like writing in a
 * notebook, not administering records.
 *
 * - One compact row per ingredient: the line as the chef wrote it (D131), with a
 *   short, quiet summary of how Gus read it beside it (or under it on narrow
 *   screens), and a Details button at the end. The 48 px targets are kept.
 * - An always-ready empty row ends each group. Typing in it makes it an ingredient
 *   in place: the same input element carries on, so no keystroke waits for focus.
 *   It isn't content: displaying it saves nothing and makes no draft.
 * - Enter goes to the next ingredient (the ready row after the last). ↑/↓ move
 *   between rows. Backspace in an empty row removes it and returns to the one above.
 *   Pasting several lines makes one ingredient per line; commas never split (D132).
 *   Keys are ignored while text is being composed (IME).
 * - Details hold what isn't written in the line, and corrections: the link to an
 *   ingredient, preparation and kept-as-written text (D132), scaling, when an amount
 *   was measured (measured amounts only), the formulation used, moving and removing.
 * - Exact names link on their own. Close matches and new ingredients are always the
 *   chef's deliberate choice, per row (Details) or all together ("Review").
 * - Unlinked ingredients stay valid content; calculations say what they can't do.
 */

import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { createIngredient } from '../../data/culinary';
import { targetName, type EditorView } from '../../data/development';
import type { FormulationContent, FormulationRevision, IngredientLine, LineTarget } from '../../domain/culinary/types';
import { addGroup, addLines, moveLine, newLine, removeGroup, removeLine, renameGroup, updateLine, type LineFields } from '../../domain/formulations/editing';
import { readIngredientLine, readIngredientList, type Known } from '../../domain/formulations/reading';
import { namesMatch, nameContains, normalizeName, singular } from '../../domain/ingredients/names';
import { composeLine, displayQuantity } from '../../domain/quantity/format';
import { Dialog } from '../../ui/primitives/Dialog';
import { Icon } from '../../ui/primitives/Icon';
import { baseIndex, useRowKeys } from './editorRows';
import { BASIS_TEXT, SCALING_TEXT } from './words';

interface Props {
  content: FormulationContent;
  change: (fn: (c: FormulationContent) => FormulationContent) => void;
  view: EditorView;
  known: Known;
  base: FormulationRevision | null;
}

/** The line's text when the chef's own wording isn't there (imported, or stale): composed from its reading. */
function composedText(line: IngredientLine, names: Record<string, string>): string {
  const name = line.target.kind === 'unresolved' ? line.target.text : targetName(line.target, names);
  return composeLine({ name, state: line.state || null, qualifier: line.qualifier || undefined, basis: line.basis, quantity: line.quantity, reference: null, uncertainties: [] });
}

/** What the chef sees in the row: their own wording (D131), else Gus's composed text. */
export function lineText(line: IngredientLine, names: Record<string, string>): string {
  return line.written ?? composedText(line, names);
}

const quantityText = (line: IngredientLine) => (line.quantity.value.kind === 'unknown' ? '' : displayQuantity({ name: '', state: null, basis: null, quantity: line.quantity, reference: null, uncertainties: [] }));

/** A reading in a few words: "200g · salted butter · cubed · “unsalted”". */
function summaryOf(fields: { target: LineTarget; quantity: IngredientLine['quantity']; state?: string | null; qualifier?: string }, names: Record<string, string>): string {
  const name = fields.target.kind === 'unresolved' ? fields.target.text : targetName(fields.target, names);
  const amount = fields.quantity.value.kind === 'unknown' ? '' : displayQuantity({ name: '', state: null, basis: null, quantity: fields.quantity, reference: null, uncertainties: [] });
  return [amount, name, fields.state, fields.qualifier ? `“${fields.qualifier}”` : ''].filter(Boolean).join(' · ');
}

/** The name the line gives its ingredient: the record's when linked, else the words read as the name. */
const nameOf = (line: IngredientLine, names: Record<string, string>) => (line.target.kind === 'unresolved' ? line.target.text : targetName(line.target, names));

export function IngredientsEditor({ content, change, view, known, base }: Props) {
  const rows = useRowKeys();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [ready, setReady] = useState<Record<string, number>>({});
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [paste, setPaste] = useState('');
  const index = baseIndex(base);
  const readyKey = (groupId: string) => `ready:${groupId}:${ready[groupId] ?? 0}`;

  // Every input in order, ready rows included: what ↑/↓, Enter and Backspace move through.
  const order: { key: string; groupId: string; line: IngredientLine | null }[] = content.groups.flatMap((g) => [
    ...g.lines.map((line) => ({ key: rows.key(line.id), groupId: g.id, line })),
    { key: readyKey(g.id), groupId: g.id, line: null },
  ]);
  const focus = (key: string | undefined) => key && inputs.current.get(key)?.focus();
  const unlinked = content.groups.flatMap((g) => g.lines).filter((l) => l.target.kind === 'unresolved' && l.target.text);

  /** Typing into a row: read it, keep the wording, judge identity against the base (§4.6). */
  const commit = (line: IngredientLine, text: string) => {
    const fields = readIngredientLine(text, known, view.preparation.id);
    const current = line.target;
    const sameRecord =
      (current.kind === 'ingredient' && fields.target.kind === 'ingredient' && current.ingredientId === fields.target.ingredientId) ||
      (current.kind === 'preparation' && fields.target.kind === 'preparation' && current.preparationId === fields.target.preparationId);
    // A deliberate link (made in Details or Review) stays while the words still name the same thing.
    const keepLink = current.kind !== 'unresolved' && fields.target.kind === 'unresolved' && line.written !== null && line.written !== undefined && namesMatch(nameFromWords(line.written, known, view), fields.target.text);
    const changes: Partial<LineFields> = {
      target: sameRecord || keepLink ? current : fields.target,
      quantity: fields.quantity,
      state: fields.state,
      qualifier: fields.qualifier ?? '',
      uncertainties: fields.uncertainties,
      written: fields.written ?? null,
      ...(fields.basis ? { basis: fields.basis } : {}),
    };
    const against: LineTarget | null = index.lines.get(line.id)?.target ?? null;
    change((c) => {
      const position = c.groups.flatMap((g) => g.lines).findIndex((l) => l.id === line.id);
      const next = updateLine(c, line.id, changes, undefined, against);
      const after = next.groups.flatMap((g) => g.lines)[position];
      if (after) rows.carry(line.id, after.id);
      return next;
    });
  };

  /** The ready row's first keystroke: it becomes an ingredient in place (same input element). */
  const create = (groupId: string, key: string, texts: string[]) => {
    const lines = texts.map((text) => newLine(readIngredientLine(text, known, view.preparation.id)));
    if (!lines.length) return;
    rows.assign(lines[lines.length - 1]!.id, key);
    change((c) => addLines(c, groupId, lines));
    setReady((r) => ({ ...r, [groupId]: (r[groupId] ?? 0) + 1 }));
  };

  const insertAfter = (line: IngredientLine, groupId: string, texts: string[]) => {
    const lines = texts.map((text) => newLine(readIngredientLine(text, known, view.preparation.id)));
    change((c) => {
      const group = c.groups.find((g) => g.id === groupId)!;
      return addLines(c, groupId, lines, group.lines.findIndex((l) => l.id === line.id) + 1);
    });
  };

  const link = (line: IngredientLine, target: LineTarget) => change((c) => updateLine(c, line.id, { target }, undefined, index.lines.get(line.id)?.target ?? null));

  // D134: using the original wording again re-reads it, so text and structure agree; Undo puts the line back as it was.
  const [restored, setRestored] = useState<{ groupId: string; index: number; previous: IngredientLine } | null>(null);
  const useOriginal = (line: IngredientLine, groupId: string) => {
    const group = content.groups.find((g) => g.id === groupId)!;
    setRestored({ groupId, index: group.lines.findIndex((l) => l.id === line.id), previous: structuredClone(line) });
    commit(line, line.writtenOriginal!);
  };
  const undoOriginal = () => {
    if (!restored) return;
    const { groupId, index: at, previous } = restored;
    change((c) => {
      const now = c.groups.find((g) => g.id === groupId)?.lines[at];
      if (!now) return c;
      const { id: _id, ...fields } = previous;
      // The same row, put back exactly: wording, reading and link as they were before.
      return updateLine(c, now.id, { ...fields, written: previous.written ?? null }, undefined, null);
    });
    setRestored(null);
  };

  return (
    <section class="flow editor-section" id="ingredients" aria-labelledby="edit-ingredients">
      <h2 id="edit-ingredients" class="section-label">
        Ingredients
      </h2>
      {content.groups.map((group, groupIndex) => (
        <div key={group.id} class="flow editor-group">
          {(content.groups.length > 1 || group.name) && (
            <div class="editor-group__head cluster">
              <label class="visually-hidden" for={`group-${group.id}`}>
                Group heading
              </label>
              <input
                id={`group-${group.id}`}
                class="input editor-group__name"
                value={group.name ?? ''}
                placeholder={groupIndex === 0 ? 'Main ingredients' : 'Heading, for example Filling'}
                onInput={(e) => {
                  const value = (e.currentTarget as HTMLInputElement).value;
                  change((c) => renameGroup(c, group.id, value));
                }}
              />
              {content.groups.length > 1 && (
                <button type="button" class="button" data-variant="ghost" onClick={() => change((c) => removeGroup(c, group.id))}>
                  Remove heading<span class="visually-hidden"> {group.name ?? groupIndex + 1} (its ingredients stay)</span>
                </button>
              )}
            </div>
          )}
          <ul class="editor-lines" role="list" aria-label={group.name ? `Ingredients: ${group.name}` : 'Ingredients'}>
            {[...group.lines, null].map((line) => {
              const key = line ? rows.key(line.id) : readyKey(group.id);
              const at = order.findIndex((o) => o.key === key);
              const open = line !== null && openKey === key;
              return (
                <IngredientRow
                  key={key}
                  line={line}
                  view={view}
                  inputRef={(el) => void (el ? inputs.current.set(key, el) : inputs.current.delete(key))}
                  open={open}
                  onToggleDetails={() => setOpenKey(open ? null : key)}
                  onText={(text) => (line ? commit(line, text) : text.trim() && create(group.id, key, [text]))}
                  onLeave={(text) => {
                    if (line && !text.trim()) change((c) => removeLine(c, line.id));
                  }}
                  onEnter={() => focus(order[at + 1]?.key)}
                  onArrow={(delta) => focus(order[at + delta]?.key)}
                  onBackspaceEmpty={() => {
                    const previous = order[at - 1]?.key;
                    if (line) change((c) => removeLine(c, line.id));
                    focus(previous);
                  }}
                  onPasteLines={(first, rest) => {
                    if (line) {
                      commit(line, first);
                      if (rest.length) insertAfter(line, group.id, rest);
                      return first;
                    }
                    // The ready row becomes the last pasted line (create), so it shows that line.
                    create(group.id, key, [first, ...rest]);
                    return rest.length ? rest[rest.length - 1]! : first;
                  }}
                >
                  {open && line && (
                    <LineDetails
                      line={line}
                      view={view}
                      known={known}
                      canMoveUp={at > 0 && order[at - 1]!.line !== null}
                      canMoveDown={order[at + 1]?.line != null}
                      onChange={(changes) => change((c) => updateLine(c, line.id, changes, undefined, index.lines.get(line.id)?.target ?? null))}
                      onLink={(target) => link(line, target)}
                      onMove={(delta) => {
                        const flat = content.groups.flatMap((g) => g.lines.map((l) => ({ g, l })));
                        const i = flat.findIndex((f) => f.l.id === line.id);
                        const target = flat[i + delta];
                        if (target) change((c) => moveLine(c, line.id, target.g.id, target.g.lines.findIndex((l) => l.id === target.l.id)));
                      }}
                      onRemove={() => {
                        // The focus goes to the row that takes its place (else the one before), not the page.
                        const next = order[at + 1]?.key ?? order[at - 1]?.key;
                        setOpenKey(null);
                        change((c) => removeLine(c, line.id));
                        focus(next);
                      }}
                      onUseOriginal={() => useOriginal(line, group.id)}
                      restoredHere={restored !== null && restored.groupId === group.id && group.lines[restored.index]?.id === line.id}
                      onUndoOriginal={undoOriginal}
                    />
                  )}
                </IngredientRow>
              );
            })}
          </ul>
        </div>
      ))}
      <div class="editor-section__foot cluster">
        {unlinked.length > 0 && (
          <button type="button" class="button editor-review" data-variant="ghost" onClick={() => setReviewing(true)}>
            {unlinked.length} not linked yet · Review
          </button>
        )}
        <button type="button" class="button" data-variant="ghost" onClick={() => change((c) => addGroup(c, ''))}>
          Add a group heading
        </button>
      </div>
      <details class="editor-paste">
        <summary>Paste a list</summary>
        <div class="flow">
          <label for="paste-lines">One ingredient per line, as written. Commas stay part of the line.</label>
          <textarea id="paste-lines" class="input" rows={5} value={paste} onInput={(e) => setPaste((e.currentTarget as HTMLTextAreaElement).value)} />
          <p>
            <button
              type="button"
              class="button"
              disabled={!paste.trim()}
              onClick={() => {
                const lines = readIngredientList(paste, known, view.preparation.id).map((fields) => newLine(fields));
                change((c) => addLines(c, c.groups[c.groups.length - 1]!.id, lines));
                setPaste('');
              }}
            >
              Add these ingredients
            </button>
          </p>
        </div>
      </details>
      <UnlinkedReview open={reviewing} onClose={() => setReviewing(false)} lines={unlinked} view={view} known={known} onLink={link} />
    </section>
  );
}

/** The ingredient name the chef's words give, for keeping a deliberate link while they edit other parts. */
function nameFromWords(written: string, known: Known, view: EditorView): string {
  const t = readIngredientLine(written, known, view.preparation.id).target;
  return t.kind === 'unresolved' ? t.text : targetName(t, view.names);
}

function IngredientRow(props: {
  line: IngredientLine | null;
  view: EditorView;
  inputRef: (el: HTMLInputElement | null) => void;
  open: boolean;
  onToggleDetails: () => void;
  onText: (text: string) => void;
  onLeave: (text: string) => void;
  onEnter: () => void;
  onArrow: (delta: number) => void;
  onBackspaceEmpty: () => void;
  /** Returns the text this row holds afterwards (the ready row becomes the last pasted line). */
  onPasteLines: (first: string, rest: string[]) => string;
  children?: ComponentChildren;
}) {
  const { line, view } = props;
  // While the chef types, the row shows exactly what they typed.
  const [typing, setTyping] = useState<string | null>(null);
  const shown = typing ?? (line ? lineText(line, view.names) : '');
  const id = useMemo(() => `ing-${Math.random().toString(36).slice(2)}`, []);
  const name = line ? nameOf(line, view.names) : '';
  const linked = line && line.target.kind !== 'unresolved';
  const summary = line ? [quantityText(line), name, line.state, line.qualifier ? `“${line.qualifier}”` : ''].filter(Boolean).join(' · ') : '';

  return (
    <li class="editor-line" data-ready={line ? undefined : 'true'} data-open={props.open ? 'true' : undefined}>
      <div class="editor-line__row">
        <label class="visually-hidden" for={id}>
          {line ? `Ingredient: ${name || 'not written yet'}` : 'New ingredient'}
        </label>
        <input
          id={id}
          ref={props.inputRef}
          class="input editor-line__text"
          value={shown}
          placeholder={line ? '' : 'Add ingredient, for example 200g butter, diced'}
          autocomplete="off"
          spellcheck={false}
          onFocus={() => setTyping(shown)}
          onInput={(e) => {
            const value = (e.currentTarget as HTMLInputElement).value;
            setTyping(value);
            props.onText(value);
          }}
          onBlur={(e) => {
            setTyping(null);
            props.onLeave((e.currentTarget as HTMLInputElement).value);
          }}
          onPaste={(e) => {
            const text = e.clipboardData?.getData('text') ?? '';
            if (!/\r?\n/.test(text.trim())) return;
            e.preventDefault();
            const input = e.currentTarget as HTMLInputElement;
            const [first, ...rest] = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            const value = `${input.value.slice(0, input.selectionStart ?? input.value.length)}${first ?? ''}${input.value.slice(input.selectionEnd ?? input.value.length)}`;
            setTyping(props.onPasteLines(value, rest));
          }}
          onKeyDown={(e) => {
            if (e.isComposing) return;
            const input = e.currentTarget as HTMLInputElement;
            if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              props.onEnter();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              props.onArrow(1);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              props.onArrow(-1);
            } else if (e.key === 'Backspace' && input.value === '' && !e.repeat) {
              e.preventDefault();
              props.onBackspaceEmpty();
            }
          }}
        />
        {line && (
          <p class="editor-line__summary" data-linked={linked ? 'true' : 'false'}>
            {!linked && name && <span class="editor-line__unlinked">not linked</span>}
            <span class="editor-line__reading-text">{summary}</span>
          </p>
        )}
        {line && (
          <button type="button" class="button editor-line__details" data-variant="ghost" aria-expanded={props.open ? 'true' : 'false'} onClick={props.onToggleDetails}>
            <Icon name="more" />
            <span class="visually-hidden">Details for {name || 'this ingredient'}</span>
          </button>
        )}
      </div>
      {props.children}
    </li>
  );
}

function LineDetails(props: {
  line: IngredientLine;
  view: EditorView;
  known: Known;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (changes: Partial<LineFields>) => void;
  onLink: (target: LineTarget) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onUseOriginal: () => void;
  restoredHere: boolean;
  onUndoOriginal: () => void;
}) {
  const { line, view } = props;
  const t = line.target;
  const original = line.writtenOriginal && line.writtenOriginal !== lineText(line, view.names) ? line.writtenOriginal : null;
  // How Gus would read the original, so the culinary change is clear before it's made.
  const originalReading = original ? summaryOf(readIngredientLine(original, props.known, view.preparation.id), view.names) : '';
  const [changingLink, setChangingLink] = useState(false);
  const measured = line.quantity.measurement === 'measured' || line.basis !== null;
  return (
    <div class="editor-line__options" role="group" aria-label={`Details for ${nameOf(line, view.names) || 'this ingredient'}`}>
      <div class="editor-detail">
        <span class="editor-detail__label">Ingredient</span>
        {t.kind === 'unresolved' || changingLink ? (
          <LinkChooser name={t.kind === 'unresolved' ? t.text : targetName(t, view.names)} view={view} known={props.known} onLink={(target) => (props.onLink(target), setChangingLink(false))} />
        ) : (
          <p class="cluster editor-detail__value">
            <span>
              {t.kind === 'ingredient' ? 'Linked to' : 'Preparation:'} <strong>{targetName(t, view.names)}</strong>
              {view.archived.includes(t.kind === 'ingredient' ? t.ingredientId : t.preparationId) && <span class="recipe-line__note">archived</span>}
            </span>
            <button type="button" class="button" data-variant="ghost" onClick={() => setChangingLink(true)}>
              Change link
            </button>
          </p>
        )}
      </div>
      <label class="editor-detail">
        <span class="editor-detail__label">Preparation</span>
        <input class="input" value={line.state} placeholder="for example finely chopped" onInput={(e) => props.onChange({ state: (e.currentTarget as HTMLInputElement).value })} />
      </label>
      <label class="editor-detail">
        <span class="editor-detail__label">Kept as written</span>
        <input class="input" value={line.qualifier ?? ''} placeholder="for example or vegetable stock" onInput={(e) => props.onChange({ qualifier: (e.currentTarget as HTMLInputElement).value })} />
        <span class="editor-detail__hint">Gus doesn’t interpret this. While it’s here, allergens and costs say they don’t take it into account.</span>
      </label>
      {line.qualifier && (
        <p>
          <button type="button" class="button" data-variant="ghost" onClick={() => props.onChange({ state: [line.state, line.qualifier].filter(Boolean).join(', '), qualifier: '' })}>
            It’s preparation: move it there
          </button>
        </p>
      )}
      {line.written && <p class="editor-detail__hint">Changing preparation or kept text here shows Gus’s wording instead; yours is kept below.</p>}
      {original && (
        <div class="editor-detail editor-original">
          <span class="editor-detail__label">Originally written</span>
          <p class="editor-detail__value">“{original}”</p>
          <p class="editor-detail__hint">Using it again reads it afresh: {originalReading}.</p>
          <p>
            <button type="button" class="button" data-variant="ghost" onClick={props.onUseOriginal}>
              Use this wording again
            </button>
          </p>
        </div>
      )}
      {props.restoredHere && (
        <p class="cluster editor-detail__hint" role="status">
          Original wording used again.
          <button type="button" class="button" data-variant="ghost" onClick={props.onUndoOriginal}>
            Undo
          </button>
        </p>
      )}
      <label class="editor-detail">
        <span class="editor-detail__label">Scaling</span>
        <select class="select" value={line.scaling ?? 'default'} onChange={(e) => props.onChange({ scaling: ((e.currentTarget as HTMLSelectElement).value === 'default' ? null : (e.currentTarget as HTMLSelectElement).value) as LineFields['scaling'] })}>
          {Object.entries(SCALING_TEXT).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      {measured && (
        <label class="editor-detail">
          <span class="editor-detail__label">Amount measured</span>
          <select class="select" value={line.basis ?? 'none'} onChange={(e) => props.onChange({ basis: ((e.currentTarget as HTMLSelectElement).value === 'none' ? null : (e.currentTarget as HTMLSelectElement).value) as LineFields['basis'] })}>
            {Object.entries(BASIS_TEXT).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
      )}
      {t.kind === 'preparation' && (
        <label class="editor-detail">
          <span class="editor-detail__label">Formulation used</span>
          <select class="select" value={t.formulationId ?? ''} onChange={(e) => props.onLink({ ...t, formulationId: (e.currentTarget as HTMLSelectElement).value || null })}>
            <option value="">The one in force (follows the kitchen)</option>
            {(view.formulationsByPreparation[t.preparationId] ?? []).map((f) => (
              <option key={f.id} value={f.id}>
                Always {f.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div class="cluster">
        <button type="button" class="button" data-variant="ghost" disabled={!props.canMoveUp} onClick={() => props.onMove(-1)}>
          Move up
        </button>
        <button type="button" class="button" data-variant="ghost" disabled={!props.canMoveDown} onClick={() => props.onMove(1)}>
          Move down
        </button>
        <button type="button" class="button" data-variant="ghost" onClick={props.onRemove}>
          Remove ingredient<span class="visually-hidden"> {nameOf(props.line, props.view.names) || lineText(props.line, props.view.names)}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Close matches for a name, for the chef to choose from (never chosen for them):
 * the same name in another form (singular, plural, alias), or a record whose name
 * shares the main word.
 */
export function closeMatches(name: string, known: Known): { target: LineTarget; label: string }[] {
  const words = normalizeName(name).split(' ').filter((w) => w.length > 2).map(singular);
  if (!words.length) return [];
  const score = (item: { name: string; aliases: string[] }) => {
    if (namesMatch(item.name, name) || item.aliases.some((a) => namesMatch(a, name))) return 3;
    const theirs = normalizeName(item.name).split(' ').map(singular);
    const shared = words.filter((w) => theirs.includes(w)).length;
    return shared ? shared / Math.max(words.length, theirs.length) : nameContains(item, name) ? 0.2 : 0;
  };
  return [
    ...known.ingredients.map((i) => ({ item: i, target: { kind: 'ingredient' as const, ingredientId: i.id, productId: null }, kind: 'ingredient' })),
    ...known.preparations.map((p) => ({ item: p, target: { kind: 'preparation' as const, preparationId: p.id, formulationId: null }, kind: 'preparation' })),
  ]
    .map((c) => ({ ...c, score: score(c.item) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((c) => ({ target: c.target, label: `${c.item.name}${c.kind === 'preparation' ? ' (preparation)' : ''}` }));
}

/** Linking a name deliberately: a close match, any record found by name, or a new ingredient (named by the chef). */
function LinkChooser({ name, view, known, onLink }: { name: string; view: EditorView; known: Known; onLink: (target: LineTarget) => void }) {
  const [newName, setNewName] = useState(name);
  const [search, setSearch] = useState('');
  useEffect(() => setNewName(name), [name]);
  const matches = closeMatches(search || name, known);
  return (
    <div class="flow link-chooser">
      {matches.length > 0 && (
        <p class="cluster">
          {matches.map((m) => (
            <button key={m.label} type="button" class="button" onClick={() => onLink(m.target)}>
              Link to {m.label}
            </button>
          ))}
        </p>
      )}
      <label class="editor-detail">
        <span class="editor-detail__label">Find another</span>
        <input class="input" type="search" value={search} placeholder="Ingredient or preparation" onInput={(e) => setSearch((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <div class="cluster editor-detail">
        <label class="visually-hidden" for={`new-${view.formulation.id}-${name}`}>
          Name for a new ingredient
        </label>
        <input id={`new-${view.formulation.id}-${name}`} class="input" value={newName} onInput={(e) => setNewName((e.currentTarget as HTMLInputElement).value)} />
        <button
          type="button"
          class="button"
          disabled={!newName.trim()}
          onClick={async () => {
            const id = await createIngredient(notebook, newName);
            onLink({ kind: 'ingredient', ingredientId: id, productId: null });
          }}
        >
          Add as a new ingredient
        </button>
      </div>
    </div>
  );
}

/** Every unlinked ingredient in one quiet place, for writing first and linking later. */
function UnlinkedReview({ open, onClose, lines, view, known, onLink }: { open: boolean; onClose: () => void; lines: IngredientLine[]; view: EditorView; known: Known; onLink: (line: IngredientLine, target: LineTarget) => void }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="review-title">
      <h2 id="review-title">Not linked yet</h2>
      <p class="text-muted">Linking lets Gus work out allergens, costs and where each ingredient is used. Leaving one unlinked is fine: it stays as you wrote it, and those calculations say so.</p>
      {lines.length === 0 && <p>Everything is linked.</p>}
      <ul class="review-list" role="list">
        {lines.map((line) => (
          <li key={line.id} class="flow">
            <p>
              <strong>{nameOf(line, view.names)}</strong> <span class="text-muted">· {lineText(line, view.names)}</span>
            </p>
            <LinkChooser name={nameOf(line, view.names)} view={view} known={known} onLink={(target) => onLink(line, target)} />
          </li>
        ))}
      </ul>
      <p>
        <button type="button" class="button" data-variant="primary" onClick={onClose} autofocus>
          Done
        </button>
      </p>
    </Dialog>
  );
}
