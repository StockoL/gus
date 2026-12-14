import { join } from 'node:path';

/**
 * Each journey run keeps its evidence in its own folder, `e2e-runs/<run>/`
 * (git-ignored), so a later run, a targeted rerun included, never replaces an
 * earlier run's logs (H closure, §8). Playwright clears its output folder at
 * the start of every run, which is how a failure's app logs were lost once.
 *
 * The run's name is made once, in the main process when the config is read,
 * and passed to the workers through the environment (they inherit it). Set
 * GUS_E2E_RUN to name a run yourself.
 */
process.env.GUS_E2E_RUN ??= new Date().toISOString().replace(/[:.]/g, '-');

export const RUN = process.env.GUS_E2E_RUN;
export const RUN_DIR = join('e2e-runs', RUN);
