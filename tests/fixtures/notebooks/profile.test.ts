/**
 * Large-notebook profile (H, §2). LOCAL and on request: skipped unless
 * GUS_PROFILE lists the sizes (preparations) to profile.
 *
 *   $env:GUS_PROFILE = '100,500,1000,2000,5000'; $env:GUS_PROFILE_REPORT = 'F:\…\profile.json'
 *   npx vitest run tests/fixtures/notebooks/profile.test.ts
 *
 * At each size a notebook is made efficiently (bulk.ts, checked), then each
 * ordinary operation runs a few times through an instrumented storage engine,
 * which counts, per operation: calls to the core by kind, rows read and from
 * which tables, whole-table reads, rows written (records and derived index
 * rows), the commit's preconditions, bytes each way, and time: the core's own
 * (reported by the test bridge), the bridge's (protocol and JSON), and the rest
 * (TypeScript). The median run is reported. Synthetic only.
 *
 * The bridge is the test one (a pipe to gus-store-cli); the app's is Tauri's.
 * Their costs per call differ; the counts don't.
 */
import { writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { adoptDraft } from '../../../src/app/formulations/adopt';
import { createPreparation } from '../../../src/app/formulations/create';
import { archiveFormulation, formulationArchivePlan, restoreFormulation, setArchived } from '../../../src/data/archive';
import { addIngredient, loadCulinaryDataFor, updatePreparation } from '../../../src/data/culinary';
import { deletionBlockers } from '../../../src/data/deletion';
import { draftsWaiting, editorView } from '../../../src/data/development';
import { addDishLine } from '../../../src/data/dishes';
import { openDraft, saveDraft } from '../../../src/data/drafts';
import { dishView, ingredientView, libraryIndex, menuView, pickable, preparationView, supplierView } from '../../../src/data/library';
import type { GusDatabase } from '../../../src/data/schema';
import { searchNotebook } from '../../../src/data/search';
import { engine, setEngine, type Engine } from '../../../src/data/store/engine';
import { freshNotebook } from '../../../src/data/testing';
import { addLines, newLine } from '../../../src/domain/formulations/editing';
import { readIngredientLine } from '../../../src/domain/formulations/reading';
import type { CliEngine } from '../../setup/cliEngine';
import { bulkNotebook, largeSpec } from './bulk';

const SIZES = (process.env.GUS_PROFILE ?? '').split(',').map(Number).filter((n) => n > 0);
const RUNS = Number(process.env.GUS_PROFILE_RUNS ?? 5);

interface Counters {
  calls: Record<string, number>;
  rowsRead: Record<string, number>;
  wholeTableReads: Record<string, number>;
  rowsWritten: Record<string, number>;
  preconditions: { rows: number; tables: number };
  bytesIn: number;
  bytesOut: number;
  engineMs: number;
  coreMs: number;
  wallMs: number;
}

const blank = (): Counters => ({ calls: {}, rowsRead: {}, wholeTableReads: {}, rowsWritten: {}, preconditions: { rows: 0, tables: 0 }, bytesIn: 0, bytesOut: 0, engineMs: 0, coreMs: 0, wallMs: 0 });
const add = (m: Record<string, number>, k: string, n = 1) => void (m[k] = (m[k] ?? 0) + n);

/** Runs `work` with every engine call counted. */
async function measured<T>(work: () => Promise<T>): Promise<{ result: T; c: Counters }> {
  const real = engine();
  const cli = real as unknown as CliEngine;
  const c = blank();
  // Calls can overlap (Promise.all): time waiting on the engine is the union of their intervals.
  let active = 0;
  let since = 0;
  const proxy = new Proxy(real, {
    get(target, prop: string) {
      const value = Reflect.get(target, prop) as unknown;
      if (typeof value !== 'function') return value;
      return async (...args: unknown[]) => {
        add(c.calls, prop);
        const table = typeof args[1] === 'string' ? args[1] : '';
        if (prop === 'commit') {
          const commit = args[1] as { writes: { op: string; table: string }[]; expectRows: unknown[]; expectTables: unknown[] };
          for (const w of commit.writes) add(c.rowsWritten, w.table ?? w.op);
          c.preconditions.rows += commit.expectRows.length;
          c.preconditions.tables += commit.expectTables.length;
          c.bytesOut += JSON.stringify(commit).length;
        }
        if (prop === 'all') add(c.wholeTableReads, table);
        if (active++ === 0) since = performance.now();
        let out: unknown;
        try {
          out = await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        } finally {
          if (--active === 0) c.engineMs += performance.now() - since;
        }
        const rows = Array.isArray(out) ? out.length : (out as { rows?: unknown[] } | null)?.rows?.length ?? (out && prop === 'get' ? 1 : 0);
        if (rows) add(c.rowsRead, table || prop, rows);
        if (prop !== 'getBlob') c.bytesIn += out === undefined ? 0 : JSON.stringify(out).length;
        return out;
      };
    },
  }) as Engine;
  setEngine(proxy);
  const core0 = cli.coreNs;
  const t = performance.now();
  try {
    const result = await work();
    c.wallMs = performance.now() - t;
    // The core handles one message at a time: its time is the total it reported.
    c.coreMs = (cli.coreNs - core0) / 1e6;
    return { result, c };
  } finally {
    setEngine(real);
  }
}

function summary(c: Counters) {
  const round = (n: number) => Math.round(n * 10) / 10;
  const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
  return {
    wallMs: round(c.wallMs),
    coreMs: round(c.coreMs),
    bridgeMs: round(c.engineMs - c.coreMs),
    typescriptMs: round(c.wallMs - c.engineMs),
    calls: sum(c.calls),
    callsByKind: c.calls,
    rowsRead: sum(c.rowsRead),
    rowsReadByTable: c.rowsRead,
    wholeTableReads: c.wholeTableReads,
    rowsWritten: c.rowsWritten,
    preconditions: c.preconditions,
    kbIn: round(c.bytesIn / 1000),
    kbOut: round(c.bytesOut / 1000),
  };
}

/** The median run of `op` by wall time. */
async function profile(op: (i: number) => Promise<unknown>) {
  const runs: Counters[] = [];
  for (let i = 0; i < RUNS; i++) runs.push((await measured(() => op(i))).c);
  runs.sort((a, b) => a.wallMs - b.wallMs);
  return summary(runs[Math.floor(runs.length / 2)]!);
}

async function operations(db: GusDatabase, kitchenId: string, n: number) {
  const preparations = (await db.preparations.toArray()).sort((a, b) => a.name.localeCompare(b.name));
  const formulations = await db.formulations.toArray();
  const formulationOf = (preparationId: string) => formulations.find((f) => f.preparationId === preparationId)!.id;
  // Each run works on its own preparation, in the middle of the collection.
  const target = (i: number) => preparations[Math.floor(n / 2) + i]!;
  const ingredient = (await db.ingredients.toArray())[0]!;
  const known = { ingredients: [{ id: ingredient.id, name: ingredient.name, aliases: [] }], preparations: [] };
  const edited = (base: Awaited<ReturnType<typeof openDraft>>) => addLines(base.content, base.content.groups[0]!.id, [newLine(readIngredientLine(`10g ${ingredient.name}`, known, base.formulationId))]);
  const out: Record<string, unknown> = {};
  out.createPreparation = await profile((i) => createPreparation(db, { name: `Profiled ${n}-${i}`, classification: 'workplace', kitchenId }));
  out.readPreparation = await profile((i) => preparationView(db, target(i).id, kitchenId));
  out.createDraft = await profile((i) => openDraft(db, formulationOf(target(i).id)));
  out.editDraft = await profile(async (i) => {
    const id = formulationOf(target(i).id);
    const draft = (await db.formulationDrafts.get(id))!;
    return saveDraft(db, id, { content: edited(draft) });
  });
  // The formulation editor's preview: what it reads when the draft names something new.
  out.previewDraft = await profile(async (i) => {
    const id = formulationOf(target(i).id);
    const draft = (await db.formulationDrafts.get(id))!;
    const preview = { id: 'draft-preview', formulationId: id, number: 0, parentRevisionId: null, changeKind: 'revision', changeNote: '', adoptedAt: '', adoptedBy: null, uncertainties: [], content: draft.content, yield: draft.yield ?? null } as never;
    return loadCulinaryDataFor(db, { preparationIds: [target(i).id], revisions: [preview] }, [kitchenId]);
  });
  out.adoptFormulation = await profile((i) => adoptDraft(db, formulationOf(target(i).id), { kind: 'revision', note: 'profiled' }));
  out.renamePreparation = await profile((i) => updatePreparation(db, target(i).id, { name: `${target(i).name} (renamed)` }));
  // The dish page: largeSpec's dishes (two preparations and two ingredients each, W5).
  const dishes = (await db.dishes.toArray()).sort((a, b) => a.name.localeCompare(b.name)).map((d) => d.id);
  const dish = (i: number) => dishes[Math.floor(dishes.length / 2) + i]!;
  out.readDish = await profile((i) => dishView(db, dish(i), kitchenId));
  // W5 collection operations (F2_PLAN §0.5): the Library list, the ingredient page, matching by name, the editor's pickers.
  out.readCollection = await profile(() => libraryIndex(db));
  const used = (await db.ingredients.toArray()).filter((x) => !x.archivedAt).sort((a, b) => a.name.localeCompare(b.name));
  out.readIngredient = await profile((i) => ingredientView(db, used[i]!.id));
  out.matchIngredientByName = await profile((i) => addIngredient(db, used[i]!.name.toLowerCase()));
  out.openEditor = await profile((i) => editorView(db, formulationOf(target(i).id)));
  // W5 writes and their checks.
  out.addDishLine = await profile((i) => addDishLine(db, dish(i), { kind: 'preparation', preparationId: target(i).id, formulationId: null }));
  out.archivePlan = await profile((i) => formulationArchivePlan(db, formulationOf(target(i + RUNS).id)));
  out.archiveFormulation = await profile(async (i) => {
    const id = formulationOf(target(i + 2 * RUNS).id);
    const plan = await formulationArchivePlan(db, id);
    await archiveFormulation(db, id, Object.fromEntries(plan.servesIn.flatMap((s) => (s.contextId ? [[s.contextId, { keep: true }]] : []))), plan.signature);
  });
  out.restoreFormulation = await profile((i) => restoreFormulation(db, formulationOf(target(i + 2 * RUNS).id)));
  out.archiveDish = await profile((i) => setArchived(db, 'dishes', dish(i + RUNS), true));
  out.deletionCheck = await profile((i) => deletionBlockers(db, 'ingredients', used[i + RUNS]!.id));
  // An ingredient nothing uses: every check runs to the end (the revision and draft scans included).
  out.deletionCheckUnused = await profile(async (i) => deletionBlockers(db, 'ingredients', (await addIngredient(db, `Unused ${n}-${i}`)).id));
  // W5 pages and pickers added with the editing UI.
  const menus = (await db.menus.toArray()).map((m) => m.id);
  out.readMenu = await profile((i) => menuView(db, menus[i % menus.length]!));
  const suppliers = (await db.suppliers.toArray()).map((sp) => sp.id);
  out.readSupplier = await profile((i) => supplierView(db, suppliers[i % suppliers.length]!));
  out.draftsWaiting = await profile(() => draftsWaiting(db));
  out.addLinePicker = await profile(() => Promise.all([pickable(db, 'ingredients'), pickable(db, 'preparations')]));
  // W6 search (F2-12): one search per keystroke, ranked, explained and named, as the Library asks for it.
  const search = (text: string) => searchNotebook(db, text, { archived: false, kitchenId });
  const pad = (k: number, w: number) => String(k).padStart(w, '0');
  out.searchExactName = await profile((i) => search(`Preparation ${pad(Math.floor(n / 2) + i + 1, 5)}`));
  out.searchContentWord = await profile((i) => search(`ingredient ${pad(42 + i, 3)}`));
  // Every formulation says "combine": the most a single word can match.
  out.searchEveryFormulation = await profile(() => search('combine'));
  out.searchOneLetter = await profile(() => search('p'));
  out.searchWithArchived = await profile((i) => searchNotebook(db, `ingredient ${pad(60 + i, 3)}`, { archived: true, kitchenId }));
  // Typing: every prefix of a few phrases, one search each, as the field sends them.
  const phrases = ['Preparation 02500', 'ingredient 123', 'combine then cook', 'Dish 00450', 'Menu 01'];
  const typed: number[] = [];
  for (const phrase of phrases) for (let k = 1; k <= phrase.length; k++) typed.push((await measured(() => search(phrase.slice(0, k)))).c.wallMs);
  typed.sort((a, b) => a - b);
  const at = (p: number) => Math.round(typed[Math.min(typed.length - 1, Math.ceil((p / 100) * typed.length) - 1)]! * 10) / 10;
  out.searchTyping = { keystrokes: typed.length, p50Ms: at(50), p95Ms: at(95), maxMs: at(100) };
  return out;
}

describe.skipIf(!SIZES.length)('large-notebook profile (synthetic, on request)', () => {
  it('profiles the ordinary operations at each size', { timeout: 240 * 60_000 }, async () => {
    const report: Record<string, unknown>[] = [];
    for (const n of SIZES) {
      const db = await freshNotebook();
      const t = performance.now();
      const { kitchenId, timings } = await bulkNotebook(db, largeSpec(n));
      const generation = { totalMs: Math.round(performance.now() - t), ...timings };
      // One round trip that does nothing much: the bridge's fixed cost per call.
      const ping = await profile(() => engine().count(db.name, 'kitchens'));
      const entry = { preparations: n, generation, pingMs: ping.wallMs, operations: await operations(db, kitchenId, n) };
      report.push(entry);
      console.log(JSON.stringify(entry));
      db.close();
      if (process.env.GUS_PROFILE_REPORT) writeFileSync(process.env.GUS_PROFILE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
    }
  });
});
