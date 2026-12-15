/**
 * The chef's working-quantity intentions (F2-S, D174): the last scale asked for
 * on each formulation, and the portions asked for on each dish. Local
 * application state on this installation, in localStorage (`platform/storage`):
 * never part of the notebook, so never in a backup, a revision, a transfer or
 * a conflict, and never written to a formulation.
 *
 * What's kept is what the chef asked ("from 350 g dill"), not the multiplier it
 * gave, together with the revision it was asked of. Applying it to another
 * revision is the chef's decision (the page offers it), never automatic, so a
 * scale is never silently carried onto changed content.
 *
 * Every window of the app shares it: a change in one is picked up by the others
 * through the browser's `storage` event.
 */

import { useEffect, useState } from 'preact/hooks';
import type { ScaleIntent } from '../../domain/scaling/intent';
import { readStored, storageKey, writeStored } from '../../platform/storage';

export interface FormulationScale {
  intent: ScaleIntent;
  /** The revision it was asked of. */
  revisionId: string;
  setAt: string;
}

export interface DishPortions {
  portions: number;
  setAt: string;
}

const FORMULATIONS = 'scale.formulations';
const DISHES = 'scale.dishes';
/** Enough for every recipe in regular use; the oldest are forgotten first. */
const KEEP = 300;

type Kept<T> = Record<string, T & { setAt: string }>;

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function put<T extends { setAt: string }>(name: string, id: string, value: T | null) {
  const all = { ...readStored<Kept<T>>(name, {}) };
  if (value === null) delete all[id];
  else all[id] = value;
  const ids = Object.keys(all);
  if (ids.length > KEEP) {
    for (const old of ids.sort((a, b) => all[a]!.setAt.localeCompare(all[b]!.setAt)).slice(0, ids.length - KEEP)) delete all[old];
  }
  writeStored(name, all);
  changed();
}

export function formulationScale(formulationId: string): FormulationScale | null {
  return readStored<Kept<FormulationScale>>(FORMULATIONS, {})[formulationId] ?? null;
}

export function setFormulationScale(formulationId: string, intent: ScaleIntent, revisionId: string): void {
  put<FormulationScale>(FORMULATIONS, formulationId, { intent, revisionId, setAt: new Date().toISOString() });
}

/** Back to the quantities as written. */
export function clearFormulationScale(formulationId: string): void {
  put<FormulationScale>(FORMULATIONS, formulationId, null);
}

export function dishPortions(dishId: string): DishPortions | null {
  return readStored<Kept<DishPortions>>(DISHES, {})[dishId] ?? null;
}

export function setDishPortions(dishId: string, portions: number): void {
  put<DishPortions>(DISHES, dishId, { portions, setAt: new Date().toISOString() });
}

export function clearDishPortions(dishId: string): void {
  put<DishPortions>(DISHES, dishId, null);
}

/** Re-renders when this window or another changes a working quantity; the number changes each time. */
export function useScaleChanges(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const fromOtherWindow = (e: StorageEvent) => {
      if (e.key === storageKey(FORMULATIONS) || e.key === storageKey(DISHES)) bump();
    };
    listeners.add(bump);
    window.addEventListener('storage', fromOtherWindow);
    return () => {
      listeners.delete(bump);
      window.removeEventListener('storage', fromOtherWindow);
    };
  }, []);
  return version;
}

export function useDishPortions(dishId: string): DishPortions | null {
  useScaleChanges();
  return dishPortions(dishId);
}
