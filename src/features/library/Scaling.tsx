/**
 * Working quantities on the reading pages (F2-S; GUS §23, D102, D174).
 *
 * A preparation scales by a multiplier (shortcuts ×½ ×1 ×2 ×4, or any other in
 * Scale…), to make a yield, or from what the chef has of one of its direct
 * lines, a nested preparation's included. A dish scales by portions. What
 * was asked is kept on this installation (app/scaling/workingQuantities.ts),
 * shown above the ingredients while it applies, and changed or reset from
 * there. Nothing here writes to the notebook: the recipe, its revisions and
 * everything that uses it stay exactly as they are.
 *
 * Tap counts: ×2 = 1; scale from what I have = Scale… 1 + the line 1 + the
 * amount + Enter (the method is remembered, and "From what I have" comes first);
 * reset = 1 (×1 or "Show as written"); portions = Portions… 1 + number + Enter.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { clearFormulationScale, setDishPortions, setFormulationScale } from '../../app/scaling/workingQuantities';
import type { ScaleView } from '../../data/library';
import type { IngredientLine, RevisionYield } from '../../domain/culinary/types';
import { displayQuantity } from '../../domain/quantity/format';
import { readLine, readNumber } from '../../domain/quantity/read';
import { anchorBasis, MAX_FACTOR, midpoint, readAmount, resolveScale, type ScaleIntent, type ScaleProblem, type ScaleResult } from '../../domain/scaling/intent';
import { formatAmount } from '../../domain/scaling/rounding';
import type { Weights } from '../../domain/scaling/scaling';
import { ActionDialog } from './RecordActions';

export const SHORTCUTS: [number, string][] = [
  [0.5, '×½'],
  [1, '×1'],
  [2, '×2'],
  [4, '×4'],
];

export const PROBLEM_TEXT: Record<ScaleProblem, string> = {
  'factor-out-of-range': `Give a multiplier between 0.01 and ${MAX_FACTOR.toLocaleString('en-GB')}.`,
  'have-not-positive': 'Give an amount more than nothing.',
  'yield-not-recorded': 'No yield is recorded for this recipe, so it can’t be scaled to make an amount. Use a multiplier, or scale from what you have.',
  'yield-range': 'The yield is recorded as a range, so a target can’t be worked out from it. Use a multiplier, or scale from what you have.',
  'yield-not-calculable': 'The yield isn’t recorded as an amount Gus can calculate with.',
  'yield-different-measure': 'That’s measured differently from the yield. Give it in the same kind of measure.',
  'anchor-not-found': 'That line isn’t in this revision of the recipe.',
  'anchor-not-calculable': 'Its amount isn’t one Gus can scale from: it’s to taste, not recorded, or relative to another line.',
  'anchor-fixed': 'It stays the same at any batch size, so it can’t set the others.',
  'anchor-adjust': 'It’s adjusted to taste, so it can’t set the others.',
  'anchor-not-scalable': 'It can’t be scaled reliably, so it can’t set the others.',
  'anchor-needs-reference': 'It’s written as a range: choose the amount within it to scale from.',
  'anchor-reference-outside': 'Choose an amount within the recorded range.',
  'anchor-different-measure': 'That’s a different kind of measure, and no density or weight is recorded to convert it. Give it as the recipe measures it, or record a weight on the ingredient.',
};

/** Why a line can't be chosen, in a few words beside it. */
const NOT_ANCHOR_SHORT: Partial<Record<ScaleProblem, string>> = {
  'anchor-not-calculable': 'no amount to scale from',
  'anchor-fixed': 'same at any batch size',
  'anchor-adjust': 'adjusted to taste',
  'anchor-not-scalable': 'can’t be scaled reliably',
};

/** "×1.75"; "×½"; at most two decimals. */
export function factorText(f: number): string {
  const shortcut = SHORTCUTS.find(([v]) => v === f);
  return shortcut ? shortcut[1] : `×${Number(f.toFixed(2)).toLocaleString('en-GB', { maximumFractionDigits: 2 })}`;
}

/** What a line is called on the reading page. */
export function lineName(line: IngredientLine, names: Record<string, string>): string {
  const t = line.target;
  return t.kind === 'unresolved' ? t.text || 'a line not linked to an ingredient' : (names[t.kind === 'ingredient' ? t.ingredientId : t.preparationId] ?? 'a missing ingredient');
}

const written = (line: IngredientLine) => displayQuantity({ name: '', state: null, basis: null, quantity: line.quantity, reference: null, uncertainties: [] });

/** The intention in the chef's own terms: "from 350g dill", "to make 3l", "×1.75". */
export function intentText(intent: ScaleIntent, lines: readonly IngredientLine[], names: Record<string, string>): string {
  if (intent.by === 'factor') return factorText(intent.factor);
  if (intent.by === 'yield') return `to make ${formatAmount(intent.amount, intent.unit)}`;
  const line = lines.find((l) => l.id === intent.lineId);
  const what = line ? lineName(line, names).toLowerCase() : 'an ingredient no longer in the recipe';
  const basis = line ? anchorBasis(line) : null;
  const reference = intent.reference !== null && basis?.kind === 'range' ? `, taking ${formatAmount(intent.reference, basis.unit)} of the ${written(line!)} written` : '';
  return `from ${formatAmount(intent.have.amount, intent.have.unit)} ${what}${reference}`;
}

const readTyped = (text: string) => {
  const r = readLine(text);
  return { value: r.quantity.value, name: r.name };
};

type Method = ScaleIntent['by'];
/** The method last used, offered first next time (this session). */
let lastMethod: Method = 'anchor';

/** The shortcuts and Scale… beside the Recipe heading. */
export function ScaleControls(props: { formulationId: string; revisionId: string; scale: ScaleView | null; lines: readonly IngredientLine[]; names: Record<string, string>; recipeYield: RevisionYield | null; weights: Record<string, Weights> }) {
  const [open, setOpen] = useState(false);
  const applied = props.scale?.status === 'applied' ? props.scale : null;
  const current = applied ? (applied.intent.by === 'factor' ? applied.intent.factor : null) : 1;
  return (
    <div class="scale-controls cluster">
      <div class="segmented scale-control" role="group" aria-label="Scale by">
        {SHORTCUTS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            class="button"
            aria-pressed={current === value ? 'true' : 'false'}
            onClick={() => (value === 1 ? clearFormulationScale(props.formulationId) : setFormulationScale(props.formulationId, { by: 'factor', factor: value }, props.revisionId))}
          >
            {label}
          </button>
        ))}
      </div>
      <button type="button" class="button scale-controls__more" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Scale…
      </button>
      <ScaleDialog open={open} onClose={() => setOpen(false)} {...props} />
    </div>
  );
}

/** Scale…: by a multiplier, to make an amount, or from what I have. */
export function ScaleDialog(props: {
  open: boolean;
  onClose: () => void;
  formulationId: string;
  revisionId: string;
  scale: ScaleView | null;
  lines: readonly IngredientLine[];
  names: Record<string, string>;
  recipeYield: RevisionYield | null;
  weights: Record<string, Weights>;
}) {
  const [method, setMethod] = useState<Method>(lastMethod);
  const [factor, setFactor] = useState('');
  const [target, setTarget] = useState('');
  const [lineId, setLineId] = useState<string | null>(null);
  const [have, setHave] = useState('');
  const [reference, setReference] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);

  // Opening starts from what's kept, so Change… adjusts rather than starts again.
  useEffect(() => {
    if (!props.open) return;
    const kept = props.scale?.intent ?? null;
    setMethod(kept?.by ?? lastMethod);
    setFactor(kept?.by === 'factor' ? String(kept.factor) : '');
    setTarget(kept?.by === 'yield' ? formatAmount(kept.amount, kept.unit) : '');
    setLineId(kept?.by === 'anchor' ? kept.lineId : null);
    setHave(kept?.by === 'anchor' ? formatAmount(kept.have.amount, kept.have.unit) : '');
    setReference(kept?.by === 'anchor' && kept.reference !== null ? String(kept.reference) : '');
  }, [props.open]);

  const line = props.lines.find((l) => l.id === lineId) ?? null;
  const basis = line ? anchorBasis(line) : null;
  const yieldValue = props.recipeYield?.quantity.value;
  const yieldUnit = yieldValue && 'unit' in yieldValue ? yieldValue.unit : 'portion';

  // The intention as typed so far, or nothing yet.
  let intent: ScaleIntent | null = null;
  if (method === 'factor') {
    const f = readNumber(factor);
    if (f !== null) intent = { by: 'factor', factor: f };
  } else if (method === 'yield') {
    const amount = readAmount(target, yieldUnit, readTyped, readNumber);
    if (amount) intent = { by: 'yield', ...amount };
  } else if (line && basis && basis.kind !== 'not-anchor') {
    const amount = readAmount(have, basis.unit, readTyped, readNumber);
    const ref = basis.kind === 'range' ? readNumber(reference) : null;
    if (amount) intent = { by: 'anchor', lineId: line.id, have: amount, reference: ref };
  }
  const result: ScaleResult | null = intent
    ? resolveScale(intent, { lines: props.lines, yield: props.recipeYield, weightsOf: (l) => (l.target.kind === 'ingredient' ? (props.weights[l.target.ingredientId] ?? {}) : {}) })
    : null;
  // Whether "To make" can work at all: asked for the recipe's own yield (×1), so only the yield itself is judged.
  const ownYield = yieldValue && (yieldValue.kind === 'exact' || yieldValue.kind === 'approximate') ? { amount: yieldValue.amount, unit: yieldValue.unit } : { amount: 1, unit: yieldUnit };
  const yieldProblem = method === 'yield' ? resolveScale({ by: 'yield', ...ownYield }, { lines: [], yield: props.recipeYield, weightsOf: () => ({}) }) : null;

  const apply = () => {
    if (!intent || !result?.ok) return;
    lastMethod = intent.by;
    setFormulationScale(props.formulationId, intent, props.revisionId);
    props.onClose();
  };
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      apply();
    }
  };
  const choose = (m: Method) => {
    setMethod(m);
    lastMethod = m;
  };

  return (
    <ActionDialog id="scale" local open={props.open} onClose={props.onClose} title="Scale this recipe" confirm="Scale" disabled={!result?.ok} onConfirm={async () => apply()}>
      <p class="text-muted">Working quantities only: the recipe itself doesn’t change.</p>
      <div class="segmented scale-methods" role="group" aria-label="How to scale">
        {(
          [
            ['anchor', 'From what I have'],
            ['yield', 'To make'],
            ['factor', 'Multiply'],
          ] as const
        ).map(([m, label]) => (
          <button key={m} type="button" class="button" aria-pressed={method === m ? 'true' : 'false'} onClick={() => choose(m)}>
            {label}
          </button>
        ))}
      </div>

      {method === 'factor' && (
        <>
          <label for="scale-factor">Multiply by</label>
          <input id="scale-factor" class="input" inputMode="decimal" autocomplete="off" placeholder="1.75" value={factor} onInput={(e) => setFactor((e.currentTarget as HTMLInputElement).value)} onKeyDown={onEnter} autofocus />
        </>
      )}

      {method === 'yield' &&
        (yieldProblem && !yieldProblem.ok ? (
          <p>{PROBLEM_TEXT[yieldProblem.problem]}</p>
        ) : (
          <>
            <label for="scale-target">Make</label>
            <p class="text-muted" id="scale-target-hint">
              It makes {props.recipeYield ? displayQuantity({ name: '', state: null, basis: null, quantity: props.recipeYield.quantity, reference: null, uncertainties: [] }) : ''} as written.
            </p>
            <input id="scale-target" class="input" autocomplete="off" aria-describedby="scale-target-hint" placeholder={yieldUnit === 'portion' ? '40 portions' : `3${yieldUnit}`} value={target} onInput={(e) => setTarget((e.currentTarget as HTMLInputElement).value)} onKeyDown={onEnter} autofocus />
          </>
        ))}

      {method === 'anchor' && (
        <>
          <fieldset class="scale-lines">
            <legend>Which do you have?</legend>
            {props.lines.length === 0 && <p>No ingredients are recorded.</p>}
            {props.lines.map((l) => {
              const b = anchorBasis(l);
              const reason = b.kind === 'not-anchor' ? NOT_ANCHOR_SHORT[b.problem] : null;
              return (
                <label key={l.id} class="scale-lines__option" data-disabled={reason ? 'true' : undefined}>
                  <input
                    type="radio"
                    name="scale-line"
                    value={l.id}
                    checked={lineId === l.id}
                    disabled={Boolean(reason)}
                    onChange={() => {
                      setLineId(l.id);
                      setReference('');
                      queueMicrotask(() => amountRef.current?.focus());
                    }}
                  />
                  <span>
                    <span class="scale-lines__quantity">{written(l) === 'not recorded' ? '—' : written(l)}</span> {lineName(l, props.names)}
                    {reason && <span class="recipe-line__note"> {reason}</span>}
                    {b.kind === 'amount' && b.approximate && <span class="recipe-line__note"> approximate</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
          {line && basis?.kind === 'range' && (
            <>
              <label for="scale-reference">Scale from how much of the {written(line)}?</label>
              <p class="text-muted" id="scale-reference-hint">
                The recipe gives a range. Choose the amount within it that you want to scale from.
              </p>
              <div class="cluster">
                <input id="scale-reference" class="input scale-reference" inputMode="decimal" autocomplete="off" aria-describedby="scale-reference-hint" placeholder={`${basis.min}–${basis.max}`} value={reference} onInput={(e) => setReference((e.currentTarget as HTMLInputElement).value)} onKeyDown={onEnter} />
                <button type="button" class="button" data-variant="ghost" onClick={() => setReference(String(midpoint(basis.min, basis.max)))}>
                  Use the middle, {formatAmount(midpoint(basis.min, basis.max), basis.unit)}
                </button>
              </div>
            </>
          )}
          {line && basis && basis.kind !== 'not-anchor' && (
            <>
              <label for="scale-have">How much {lineName(line, props.names).toLowerCase()} do you have?</label>
              <input ref={amountRef} id="scale-have" class="input" autocomplete="off" placeholder={`350${basis.unit}`} value={have} onInput={(e) => setHave((e.currentTarget as HTMLInputElement).value)} onKeyDown={onEnter} />
            </>
          )}
        </>
      )}

      <p class="scale-result" role="status" aria-live="polite">
        {result === null
          ? ''
          : result.ok
            ? `That’s ${factorText(result.factor)}${result.approximate ? ', approximately: it’s worked out from an approximate amount' : ''}.`
            : PROBLEM_TEXT[result.problem]}
      </p>
    </ActionDialog>
  );
}

/** Above the ingredients: what the working quantities are, and how to change or leave them. */
export function ScaleStatus(props: {
  formulationId: string;
  revisionId: string;
  scale: ScaleView | null;
  lines: readonly IngredientLine[];
  names: Record<string, string>;
  revisionNumber: (id: string) => number | null;
  needJudgement: number;
  recipeYield: RevisionYield | null;
  weights: Record<string, Weights>;
}) {
  const [open, setOpen] = useState(false);
  const s = props.scale;
  if (!s) return null;
  const what = intentText(s.intent, props.lines, props.names);
  const reset = () => clearFormulationScale(props.formulationId);
  return (
    <div class="working-scale flow" data-status={s.status} role="status">
      {s.status === 'applied' && (
        <>
          <p class="working-scale__what">
            <strong>Working quantities {s.intent.by === 'factor' ? `at ${what}` : `${what} (${factorText(s.factor)})`}.</strong>
            {s.approximate && ' Approximate: worked out from an approximate amount.'}
          </p>
          <p class="working-scale__more">
            Times and temperatures aren’t scaled. The recipe itself is unchanged.
            {props.needJudgement > 0 && ` ${props.needJudgement === 1 ? 'One line needs' : `${props.needJudgement} lines need`} your judgement; ${props.needJudgement === 1 ? 'it’s' : 'they’re'} marked.`}
          </p>
        </>
      )}
      {s.status === 'other-revision' && (
        <p class="working-scale__what">
          Last time you worked {s.intent.by === 'factor' ? `at ${what}` : what}, on {props.revisionNumber(s.revisionId) !== null ? `revision ${props.revisionNumber(s.revisionId)}` : 'another revision'}. This revision is shown as written.
        </p>
      )}
      {s.status === 'problem' && (
        <p class="working-scale__what">
          Your scale {s.intent.by === 'factor' ? `at ${what}` : what} can’t be worked out now: {PROBLEM_TEXT[s.problem]} Shown as written.
        </p>
      )}
      <p class="cluster">
        {s.status === 'other-revision' && (
          <button type="button" class="button" onClick={() => setFormulationScale(props.formulationId, s.intent, props.revisionId)}>
            Use it on this revision
          </button>
        )}
        <button type="button" class="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          Change…
        </button>
        <button type="button" class="button" data-variant="ghost" onClick={reset}>
          {s.status === 'applied' ? 'Show as written' : 'Forget it'}
        </button>
      </p>
      <ScaleDialog open={open} onClose={() => setOpen(false)} formulationId={props.formulationId} revisionId={props.revisionId} scale={s} lines={props.lines} names={props.names} recipeYield={props.recipeYield} weights={props.weights} />
    </div>
  );
}

/** A dish: what a number of portions needs, worked out from what goes on one. */
export function PortionsDialog({ open, onClose, dishId, portions }: { open: boolean; onClose: () => void; dishId: string; portions: number | null }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (open) setText(portions ? String(portions) : '');
  }, [open]);
  const n = readNumber(text);
  const valid = n !== null && Number.isInteger(n) && n >= 1 && n <= 10_000;
  const apply = () => {
    if (!valid) return;
    setDishPortions(dishId, n!);
    onClose();
  };
  return (
    <ActionDialog id="portions" local open={open} onClose={onClose} title="How many portions?" confirm="Show amounts" disabled={!valid} onConfirm={async () => apply()}>
      <p class="text-muted">Working quantities only: the dish itself doesn’t change.</p>
      <label for="portions-count">Portions</label>
      <input
        id="portions-count"
        class="input"
        inputMode="numeric"
        autocomplete="off"
        placeholder="40"
        value={text}
        onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            apply();
          }
        }}
        autofocus
      />
      {text.trim() !== '' && !valid && <p role="status">Give a whole number of portions, from 1 to 10,000.</p>}
    </ActionDialog>
  );
}

