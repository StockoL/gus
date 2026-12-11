/**
 * Which installation this build is (GUS_ARCHITECTURE §2, D109, D160 L-1).
 * Each kind is a separate app with its own identifier, so the operating
 * system gives it its own data folder; none can open another's notebook:
 *   production   io.github.stockol.notebook        the authoritative notebook
 *   development  io.github.stockol.notebook.dev    `npm run app:dev` on this computer
 *   test         io.github.stockol.notebook.test   automated and manual testing; disposable
 * Inside each, the notebook is the storage core's database `gus`.
 *
 * `src/config` imports nothing and may be imported by any layer: it holds
 * only build-time constants. Guards in tests/guards check that nothing else
 * names a database or a storage key.
 */

export type DeploymentKind = 'development' | 'test' | 'production';

/** Chosen at build time (vite.config.ts), never at run time. */
export const DEPLOYMENT: DeploymentKind = __GUS_DEPLOYMENT__;

/** Each installation's identifier (src-tauri/tauri*.conf.json). */
export const IDENTIFIERS: Record<DeploymentKind, string> = {
  production: 'io.github.stockol.notebook',
  development: 'io.github.stockol.notebook.dev',
  test: 'io.github.stockol.notebook.test',
};

/** The notebook's name in every installation (the installation, not the name, keeps them apart). */
export function workingDatabaseName(): string {
  return 'gus';
}

/** Candidates for import and restore are prepared in their own database, one per run (§8.6). */
export const STAGING_DATABASE_PREFIX = 'gus-staging-';

/** Every localStorage and sessionStorage key starts with this. */
export const STORAGE_PREFIX = 'gus.';

export function stagingDatabaseName(runId: string): string {
  if (!/^[a-z0-9-]+$/i.test(runId)) throw new Error(`A staging run id must be letters, digits and hyphens: "${runId}"`);
  return `${STAGING_DATABASE_PREFIX}${runId}`;
}

/** Notices that make a non-production build impossible to mistake for the real notebook. */
export const DEPLOYMENT_NOTICE: Record<DeploymentKind, string | null> = {
  production: null,
  development: 'Development build: data here is for testing.',
  test: 'Testing build: data here is disposable.',
};
