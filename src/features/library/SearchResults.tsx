/**
 * Search results in the Library's collection region (W6; GUS_DESIGN §7: the
 * list beside a record has room for them, and returning keeps the search).
 *
 * The best matches lead whatever their kind, then the rest by kind; each row
 * says what the record is and why it matched, with the searched words marked.
 * What uses an ingredient or preparation named exactly follows the best
 * matches, as recorded relationships, set apart from text matches. Archived
 * records are left out unless asked, and the count of those left out says so.
 *
 * Tap counts: Library → type → a result = 1 + typing + 1.
 */

import type { RelatedRecords, SearchResult, SearchView } from '../../data/search';
import { isRestricted } from '../../domain/restriction/restriction';
import type { SearchKind } from '../../domain/search/entries';
import type { Segment } from '../../domain/search/rank';
import { RESTRICTION_TEXT } from './words';

const KIND_TEXT: Record<SearchKind, string> = { preparation: 'Preparation', formulation: 'Formulation', ingredient: 'Ingredient', product: 'Product', supplier: 'Supplier', dish: 'Dish', menu: 'Menu', capture: 'Capture' };
const GROUP_TEXT: Record<SearchKind, string> = { preparation: 'Preparations', formulation: 'Formulations', ingredient: 'Ingredients', product: 'Products', supplier: 'Suppliers', dish: 'Dishes', menu: 'Menus', capture: 'Captures' };

/** Where in a record the words were found. A record's own name needs no label: it's shown marked. */
const REASON_TEXT: Record<string, string> = {
  name: 'Formulation name',
  alias: 'Also called',
  type: 'Type',
  tag: 'Tag',
  line: 'Ingredient line',
  method: 'Method',
  working: 'Signs it’s working',
  ready: 'Ready when',
  watch: 'Watch out for',
  doneWhen: 'Done when',
  storage: 'Storage and use',
  note: 'Note',
  description: 'Description',
  plating: 'Plating',
  contact: 'Contact',
  captured: 'Captured',
};

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

function Marked({ segments }: { segments: Segment[] }) {
  return <>{segments.map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : s.text))}</>;
}

/** What it is: its kind (whose, for a product), then archived and restriction marks. */
function whatItIs(r: SearchResult): string {
  const kind = r.kind === 'formulation' ? (r.name ? `Formulation “${r.name}”` : 'Formulation') : r.kind === 'product' ? `Product${r.of ? ` of ${r.of}` : ''}` : KIND_TEXT[r.kind];
  return [kind, r.archived ? 'archived' : null, r.restriction && isRestricted(r.restriction) ? RESTRICTION_TEXT[r.restriction] : null].filter(Boolean).join(' · ');
}

function ResultRow({ r, current }: { r: SearchResult; current: boolean }) {
  // Matched by its own name: the name itself is marked. A formulation is shown under its preparation's name.
  const byName = r.reasons[0]?.kind === 'name' && r.kind !== 'formulation';
  const title = r.kind === 'formulation' ? (r.of ?? 'A preparation') : r.name;
  return (
    <li>
      <a class="record-row" href={r.href} aria-current={current ? 'page' : undefined} data-archived={r.archived ? 'true' : undefined}>
        <span class="record-row__name">{byName ? <Marked segments={r.reasons[0]!.segments} /> : title}</span>
        <span class="record-row__detail">{whatItIs(r)}</span>
        {r.reasons
          .filter((x) => !(byName && x.kind === 'name'))
          .map((x, i) => (
            <span class="search-reason" key={i}>
              {REASON_TEXT[x.kind]}: <Marked segments={x.segments} />
            </span>
          ))}
      </a>
    </li>
  );
}

/** What uses a record the search named exactly: recorded relationships, not text matches. */
function Related({ related }: { related: RelatedRecords }) {
  const label = `Using ${related.about.name}`;
  return (
    <>
      <h3 class="section-label">{label}</h3>
      <ul class="record-list" role="list" aria-label={label}>
        {related.usedIn.map((u) => (
          <li key={`${u.kind}:${u.id}`}>
            <a class="record-row" href={u.href} data-archived={u.archived ? 'true' : undefined}>
              <span class="record-row__name">{u.name}</span>
              <span class="record-row__detail">{[u.kind === 'dish' ? 'Dish' : 'Preparation', u.archived ? 'archived' : null].filter(Boolean).join(' · ')}</span>
            </a>
          </li>
        ))}
      </ul>
      {related.more > 0 && (
        <p class="text-muted">
          And {count(related.more, 'more', 'more')}: <a href={related.about.href}>see {related.about.name}</a>.
        </p>
      )}
    </>
  );
}

export function SearchResults(props: { view: SearchView | null | undefined; query: string; archived: boolean; onArchived: (shown: boolean) => void; current: string | null }) {
  const { view, archived } = props;
  if (!view) return <p aria-busy="true">Searching…</p>;
  // An earlier keystroke's results stay until this one's arrive, marked as still coming.
  const pending = view.query !== props.query;
  const shown = view.best.length + view.groups.reduce((n, g) => n + g.results.length, 0);
  const summary = shown === 0 ? `Nothing found for “${view.query.trim()}”.` : `${count(shown, 'result', 'results')}${view.beyond > 0 ? `, the closest of ${count(view.total, 'match', 'matches')}` : ''}.`;
  const leftOut = view.archivedLeftOut === 0 ? '' : view.archivedLeftOut === 1 ? ' 1 archived record matches but isn’t shown.' : ` ${view.archivedLeftOut.toLocaleString('en-GB')} archived records match but aren’t shown.`;
  return (
    <section class="flow search-results" aria-label="Search results" aria-busy={pending ? 'true' : undefined} data-query={view.query}>
      <p role="status" class="search-results__summary">
        {summary}
        {leftOut}
      </p>
      {(view.archivedLeftOut > 0 || archived) && (
        <label class="choice">
          <input type="checkbox" checked={archived} onChange={(e) => props.onArchived((e.currentTarget as HTMLInputElement).checked)} />
          <span>Include archived</span>
        </label>
      )}
      {view.best.length > 0 && (
        <>
          {view.groups.length > 0 && <h3 class="section-label">Best matches</h3>}
          <ul class="record-list" role="list" aria-label={view.groups.length > 0 ? 'Best matches' : 'Results'}>
            {view.best.map((r) => (
              <ResultRow key={r.key} r={r} current={props.current === r.opens} />
            ))}
          </ul>
        </>
      )}
      {view.related.map((rel) => (
        <Related key={rel.about.id} related={rel} />
      ))}
      {view.groups.map((g) => (
        <div class="flow" key={g.kind}>
          <h3 class="section-label">
            {GROUP_TEXT[g.kind]} <span class="library-list__count">{g.results.length}</span>
          </h3>
          <ul class="record-list" role="list" aria-label={GROUP_TEXT[g.kind]}>
            {g.results.map((r) => (
              <ResultRow key={r.key} r={r} current={props.current === r.opens} />
            ))}
          </ul>
        </div>
      ))}
      {view.beyond > 0 && <p class="text-muted">{count(view.beyond, 'more record matches', 'more records match')}: add a word to narrow the search.</p>}
    </section>
  );
}
