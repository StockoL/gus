import { useEffect, useState } from 'preact/hooks';

/** Where committed changes are heard (main.tsx connects the storage core; ui may not import data). */
type ChangeSource = (listener: () => void) => () => void;
let changes: ChangeSource = () => () => undefined;
export function setChangeSource(source: ChangeSource): void {
  changes = source;
}

/**
 * Reads data and re-reads it after any committed change (F1: the storage
 * core reports commits; coarser than Dexie's liveQuery, which tracked the
 * ranges read, but simple and never stale). The query must only read: no
 * writes inside. `undefined` while loading.
 */
export function useLiveQuery<T>(query: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    let latest = 0;
    let stopped = false;
    const run = () => {
      const ticket = ++latest;
      query().then(
        (result) => {
          // A slower, older read must not overwrite a newer one.
          if (!stopped && ticket === latest) setValue(() => result);
        },
        (error: unknown) => console.error(error),
      );
    };
    run();
    const stop = changes(run);
    return () => {
      stopped = true;
      stop();
    };
  }, deps);
  return value;
}
