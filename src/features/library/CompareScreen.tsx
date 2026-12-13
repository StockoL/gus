/**
 * Comparing formulations, revisions, or a draft with its base (S2;
 * GUS_ARCHITECTURE §4.7, GUS §27). The arithmetic is in src/domain/comparison;
 * this screen only presents it.
 * - The basis is the chef's: as written, the same yield, or the same amount of
 *   one ingredient (an anchor).
 * - Quantities stay side by side on every screen; the methods sit side by side
 *   where there's room, and on narrow screens the chef switches between them.
 * - Differences are stated, never judged: no "better", no ranking. What isn't
 *   equivalent (different state or basis) or comparable (to taste, unknown,
 *   measured differently) says so in words.
 * The address holds the two sides (?a=…&b=…) and the basis, so a comparison
 * can be returned to.
 */

import { useLocation } from 'preact-iso';
import { useMemo, useState } from 'preact/hooks';
import { notebook } from '../../app/notebook';
import { comparisonData, targetName } from '../../data/development';
import { amountText, compare, type ComparedLine, type ComparisonBasis } from '../../domain/comparison/compare';
import { useLiveQuery } from '../../ui/hooks/useLiveQuery';
import { Icon } from '../../ui/primitives/Icon';
import { Notice, PageHeading } from '../../ui/primitives/Page';
import { useRoomFor } from '../../ui/compositions/Compositions';
import { RECIPE, REGION_GAP } from '../../ui/compositions/bounds';
import { CUE_TEXT } from './words';

const PROBLEM_TEXT: Record<string, string> = {
  'yield-not-recorded': 'One side has no yield recorded, so it can’t be brought to the same yield. Quantities are shown as written.',
  'yield-different-measure': 'One side’s yield is measured differently (weight against volume), so it can’t be brought to that yield.',
  'anchor-not-found': 'That line isn’t in the first recipe.',
  'anchor-only-one-side': 'That ingredient is in only one of the two, so it can’t anchor the comparison.',
  'anchor-not-calculable': 'That line has no amount Gus can calculate with, so it can’t anchor the comparison.',
};

const NOT_COMPARABLE_TEXT: Record<string, string> = {
  qualitative: 'not measured (to taste, as needed)',
  unknown: 'amount not recorded',
  relative: 'follows another line',
  'different-measure': 'measured differently (weight against volume)',
  'not-normalised': 'can’t be brought to the same basis',
  'not-scalable': 'can’t be scaled reliably',
};

function difference(line: ComparedLine): string {
  if (line.class === 'only-a') return 'only in the first';
  if (line.class === 'only-b') return 'only in the second';
  const notes: string[] = [];
  if (line.notEquivalent.includes('state')) notes.push(`not equivalent: ${line.a?.state || 'as listed'} against ${line.b?.state || 'as listed'}`);
  if (line.notEquivalent.includes('basis')) notes.push('not equivalent: weighed at different stages');
  if (line.notComparable) notes.push(`not comparable: ${NOT_COMPARABLE_TEXT[line.notComparable]}`);
  if (line.difference !== null && line.amountA) {
    if (Math.abs(line.difference) < 1e-9) notes.unshift('same');
    else notes.unshift(`${line.difference > 0 ? '+' : '−'}${amountText({ ...line.amountA, min: Math.abs(line.difference), max: Math.abs(line.difference), approximate: false })}`);
  } else if (line.class === 'quantitative' && notes.length === 0) notes.push('ranges: see both');
  if (line.converted) notes.push('converted with the recorded density');
  return notes.join('; ');
}

export function CompareScreen() {
  const location = useLocation();
  const q = location.query;
  const data = useLiveQuery(() => comparisonData(notebook, q.a ?? null, q.b ?? null), [q.a, q.b]);
  // Both methods side by side when each has a method's minimum line length (bounds.ts), measured on the space they share.
  const [stepsEl, setStepsEl] = useState<HTMLDivElement | null>(null);
  const wide = useRoomFor({ current: stepsEl }, stepsEl ? 2 * RECIPE.methodMin + REGION_GAP : null);
  const [method, setMethod] = useState<'a' | 'b'>('a');
  const go = (params: Record<string, string | null>) => {
    const next = { a: q.a ?? null, b: q.b ?? null, basis: q.basis ?? null, amount: q.amount ?? null, unit: q.unit ?? null, anchor: q.anchor ?? null, ...params };
    const search = Object.entries(next)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
      .join('&');
    location.route(`/library/compare?${search}`, true);
  };

  const basis: ComparisonBasis =
    q.basis === 'yield' && Number(q.amount) > 0 && q.unit
      ? { kind: 'yield', amount: Number(q.amount), unit: q.unit }
      : q.basis === 'anchor' && q.anchor
        ? { kind: 'anchor', lineIdA: q.anchor }
        : { kind: 'as-written' };

  const result = useMemo(() => {
    if (!data?.a || !data.b) return null;
    return compare(data.a, data.b, basis, { nameOf: (t) => targetName(t, data.names), weightsOf: (t) => (t.kind === 'ingredient' ? data.weights[t.ingredientId] : undefined) });
  }, [data, q.basis, q.amount, q.unit, q.anchor]);

  if (data === undefined) return <p>Opening…</p>;
  const back = data.a ? `/library/preparation/${data.a.preparationId}?f=${data.a.formulationId}` : '/library';
  const yieldA = data.a?.yield?.quantity.value;
  const defaultYield = yieldA && (yieldA.kind === 'exact' || yieldA.kind === 'approximate') ? { amount: yieldA.amount, unit: yieldA.unit } : null;
  const groups = [...new Set(data.options.map((o) => o.group))];
  const sidePicker = (which: 'a' | 'b', label: string) => (
    <label class="compare-pick">
      {label}
      <select class="select" value={q[which] ?? ''} onChange={(e) => go({ [which]: (e.currentTarget as HTMLSelectElement).value || null, ...(which === 'a' ? { anchor: null } : {}) })}>
        <option value="">Choose…</option>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {data.options
              .filter((o) => o.group === g)
              .map((o) => (
                <option key={o.token} value={o.token}>
                  {o.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );

  return (
    <div class="flow compare">
      <p>
        <a class="button" data-variant="ghost" href={back}>
          <Icon name="back" />
          <span>Back to the recipe</span>
        </a>
      </p>
      <PageHeading title="Compare">Compare</PageHeading>
      <div class="compare__sides cluster">
        {sidePicker('a', 'First')}
        <button type="button" class="button" data-variant="ghost" onClick={() => go({ a: q.b ?? null, b: q.a ?? null, anchor: null })}>
          Swap
        </button>
        {sidePicker('b', 'Second')}
      </div>
      {(!data.a || !data.b) && <p>Choose two to compare: formulations, revisions or a draft.</p>}
      {data.a && data.b && result && (
        <>
          <div class="segmented compare__basis" role="group" aria-label="Compare on">
            <button type="button" class="button" aria-pressed={basis.kind === 'as-written' ? 'true' : 'false'} onClick={() => go({ basis: null })}>
              As written
            </button>
            <button type="button" class="button" aria-pressed={basis.kind === 'yield' ? 'true' : 'false'} disabled={!defaultYield} onClick={() => defaultYield && go({ basis: 'yield', amount: String(q.amount ?? defaultYield.amount), unit: q.unit ?? defaultYield.unit })}>
              Same yield
            </button>
            <button type="button" class="button" aria-pressed={basis.kind === 'anchor' ? 'true' : 'false'} onClick={() => go({ basis: 'anchor', anchor: q.anchor ?? result.lines.find((l) => l.a && l.b && l.class !== 'not-comparable')?.a?.id ?? null })}>
              By ingredient
            </button>
          </div>
          {basis.kind === 'yield' && (
            <p class="compare-pick">
              <label for="compare-yield">Both making</label>
              <input id="compare-yield" class="input" inputMode="decimal" value={q.amount ?? ''} onInput={(e) => go({ amount: (e.currentTarget as HTMLInputElement).value })} />
              <span>{q.unit}</span>
            </p>
          )}
          {basis.kind === 'anchor' && (
            <label class="compare-pick">
              Same amount of
              <select class="select" value={q.anchor ?? ''} onChange={(e) => go({ anchor: (e.currentTarget as HTMLSelectElement).value })}>
                {result.lines
                  .filter((l) => l.a && l.b)
                  .map((l) => (
                    <option key={l.a!.id} value={l.a!.id}>
                      {targetName(l.a!.target, data.names)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {result.problem && <Notice tone="warning">{PROBLEM_TEXT[result.problem]}</Notice>}
          <p class="text-muted">Differences are shown, not judged. What they mean for the dish is yours to decide.</p>

          <table class="compare-table">
            <caption class="visually-hidden">Ingredients compared</caption>
            <thead>
              <tr>
                <th scope="col">Ingredient</th>
                <th scope="col">
                  First<span class="visually-hidden">: {data.a.label}</span>
                </th>
                <th scope="col">
                  Second<span class="visually-hidden">: {data.b.label}</span>
                </th>
                <th scope="col">Difference</th>
              </tr>
            </thead>
            <tbody>
              {result.lines.map((line, i) => {
                const name = targetName((line.a ?? line.b)!.target, data.names);
                const shown = (l: ComparedLine['a'], amount: ComparedLine['amountA']) =>
                  !l ? '—' : amount ? amountText(amount) + (amount.fixed ? ' (fixed)' : '') : l.quantity.text || 'not recorded';
                return (
                  <tr key={i} data-class={line.class}>
                    <th scope="row">{name}</th>
                    <td class="compare-table__amount">{shown(line.a, line.amountA)}</td>
                    <td class="compare-table__amount">{shown(line.b, line.amountB)}</td>
                    <td class="compare-table__note">{difference(line)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <section class="flow" aria-labelledby="compare-method">
            <h2 id="compare-method" class="section-label">
              Method
            </h2>
            {!wide && (
              <div class="segmented" role="group" aria-label="Show the method of">
                <button type="button" class="button" aria-pressed={method === 'a' ? 'true' : 'false'} onClick={() => setMethod('a')}>
                  First
                </button>
                <button type="button" class="button" aria-pressed={method === 'b' ? 'true' : 'false'} onClick={() => setMethod('b')}>
                  Second
                </button>
              </div>
            )}
            <div class="compare-steps" ref={setStepsEl} data-wide={wide ? 'true' : 'false'}>
              {(['a', 'b'] as const)
                .filter((side) => wide || side === method)
                .map((side) => (
                  <ol key={side} class="method-steps compare-steps__side" role="list" aria-label={`Method: ${side === 'a' ? data.a!.label : data.b!.label}`}>
                    {result.steps.map((pair, i) => {
                      const step = pair[side];
                      const changed = pair.same === false ? 'changed' : pair.a && pair.b ? null : step ? (side === 'a' ? 'only in the first' : 'only in the second') : null;
                      return step ? (
                        <li key={i} data-changed={changed ?? undefined}>
                          {step.text}
                          {changed && <span class="recipe-line__note"> · {changed}</span>}
                          {(step.cues ?? []).map((c) => (
                            <span key={c.id} class="recipe-line__note">
                              {' '}
                              · {CUE_TEXT[c.kind]}: {c.text}
                            </span>
                          ))}
                        </li>
                      ) : null;
                    })}
                  </ol>
                ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
