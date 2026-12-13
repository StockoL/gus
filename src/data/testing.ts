/** Test helpers for the data layer. Every test file gets its own storage core (tests/setup/store.ts). */

import { checkIntegrity } from './integrity';
import { ensureNotebook } from './records';
import { GusDatabase } from './schema';
import { engine as storeEngine } from './store/engine';

/**
 * The working notebook (`gus`), replaced by a new empty one with its own
 * identity: the storage core switches an empty staging database in (the
 * notebook itself can't be dropped). The one it replaced stays in the test
 * folder as a recovery copy.
 */
export async function freshNotebook(): Promise<GusDatabase> {
  const empty = new GusDatabase(`gus-staging-reset-${crypto.randomUUID()}`);
  await empty.open();
  await ensureNotebook(empty);
  empty.close();
  // A new notebook has no import waiting to be checked after its switch (seal.rs).
  await storeEngine().settleImport();
  await storeEngine().adopt(empty.name);
  const db = new GusDatabase('gus'); // config/deployment → workingDatabaseName (not imported: the guards' tsconfig has no build constants)
  await db.open();
  return db;
}

/** A new, empty in-memory database with its notebook identity. Name starts `gus-unit-`. */
export async function freshDatabase(): Promise<GusDatabase> {
  const db = new GusDatabase(`gus-unit-${crypto.randomUUID()}`);
  await db.open();
  await ensureNotebook(db);
  return db;
}

/** An empty database without identity, as a staging target is. */
export async function emptyDatabase(): Promise<GusDatabase> {
  const db = new GusDatabase(`gus-unit-${crypto.randomUUID()}`);
  await db.open();
  return db;
}

/**
 * Makes the next commit fail as if the process were interrupted while saving
 * (nothing reaches the storage core). Returns a function that disarms it.
 */
export async function failNextCommit(message = 'interrupted'): Promise<() => void> {
  const { engine, setEngine } = await import('./store/engine');
  const real = engine();
  let armed = true;
  setEngine(
    new Proxy(real, {
      get(target, prop) {
        if (prop === 'commit' && armed) {
          armed = false;
          return () => Promise.reject(new Error(message));
        }
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    }),
  );
  return () => setEngine(real);
}

/**
 * Interleaved writers (F1-17, F2 W1): the first time a transaction on `db`
 * reaches the storage core with writes, `other` runs first, as another window
 * writing between this transaction's reads and its commit. Returns how many
 * commits of `db` were sent while armed, and a function that disarms it.
 */
export async function interleaveBeforeCommit(db: { name: string }, other: () => Promise<unknown>): Promise<{ commits: () => number; disarm: () => void }> {
  const { engine, setEngine } = await import('./store/engine');
  const real = engine();
  let armed = true;
  let commits = 0;
  setEngine(
    new Proxy(real, {
      get(target, prop) {
        if (prop === 'commit') {
          return async (name: string, commit: { writes: unknown[] }) => {
            if (name === db.name && commit.writes.length) {
              commits++;
              if (armed) {
                armed = false;
                setEngine(real); // the other writer commits straight through
                try {
                  await other();
                } finally {
                  setEngine(proxy);
                }
              }
            }
            return real.commit(name, commit as never);
          };
        }
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    }),
  );
  const proxy = engine();
  return { commits: () => commits, disarm: () => setEngine(real) };
}

/** Fails the test with the problems listed, if the database isn't sound. */
export async function expectIntegrity(db: GusDatabase): Promise<void> {
  const problems = await checkIntegrity(db, { deep: true });
  if (problems.length) throw new Error(`Integrity problems:\n${problems.map((p) => `  ${p.table} ${p.id}: ${p.problem}`).join('\n')}`);
}

/** A small synthetic "photo": bytes that differ per seed. */
export function syntheticImage(seed: number, size = 64): Blob {
  const bytes = new Uint8Array(size);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  for (let i = 2; i < size; i++) bytes[i] = (seed * 31 + i * 7) % 256;
  return new Blob([bytes], { type: 'image/jpeg' });
}

/**
 * Loads the S1 difficult-case fixtures (src/domain/culinary/difficultCases.ts)
 * as real records: kitchens, ingredients, products, preparations,
 * formulations, revisions, a suggestion, two dishes and their lines.
 */
export async function seedDifficultCases(db: import('./schema').GusDatabase): Promise<void> {
  const fx = await import('../domain/culinary/difficultCases');
  const { stampNew } = await import('./records');
  const { rebuildIndexes } = await import('./indexes');
  const kitchens = [
    { id: fx.KITCHEN, name: 'Example Kitchen', archived: false },
    { id: fx.BISTRO, name: 'Example Bistro', archived: false },
    { id: fx.ELSEWHERE, name: 'Example Café', archived: false },
  ];
  const tables: [string, { id: string; aggregateId?: string }[]][] = [
    ['kitchens', kitchens],
    ['ingredients', fx.ingredients],
    ['products', fx.products],
    ['preparations', fx.preparations],
    ['formulations', fx.formulations],
    ['formulationRevisions', fx.revisions.map((r) => ({ ...r, aggregateId: r.formulationId }))],
    ['formulationChoiceSuggestions', fx.suggestions],
    ['dishes', [fx.dish, fx.unresolvedDish]],
    ['dishLines', [...fx.dishLines, ...fx.unresolvedDishLines].map((l) => ({ ...l, aggregateId: l.dishId }))],
  ];
  for (const [name, rows] of tables) {
    const stamped = await stampNew(db, rows as never);
    await db.table(name).bulkAdd(stamped);
  }
  await rebuildIndexes(db);
}
