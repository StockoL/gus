/**
 * Architecture and isolation guards (GUS_ARCHITECTURE §2, §10, §15). Pure
 * checks over file contents, so tests can prove each one fails when it
 * should (tests/guards) before applying it to the real repository.
 */

// ─── Dependency boundaries (§15) ──────────────────────────────────────────

export type Layer = 'domain' | 'data' | 'app' | 'platform' | 'ui' | 'features' | 'config' | 'styles' | 'core' | 'root';

/**
 * Who may import whom. `config` holds build-time constants only and is open
 * to every layer. `app` may use `platform` for locks and files (§8.3, §8.6).
 * `core` is Mep's pure logic awaiting its slice: it may use `domain`, and
 * nothing new may depend on it. The root (main.tsx, App.tsx) wires everything.
 */
export const ALLOWED: Record<Layer, Layer[]> = {
  domain: ['domain', 'config'],
  data: ['data', 'domain', 'config'],
  app: ['app', 'data', 'domain', 'platform', 'config'],
  platform: ['platform', 'config'],
  ui: ['ui', 'domain', 'platform', 'config', 'styles'],
  features: ['features', 'app', 'data', 'ui', 'domain', 'platform', 'config'],
  config: ['config'],
  styles: ['styles'],
  core: ['core', 'domain'],
  root: ['root', 'domain', 'data', 'app', 'platform', 'ui', 'features', 'config', 'styles'],
};

/** src/<layer>/… → layer; a file directly in src (main.tsx, App.tsx) → root. Forward slashes, relative to the repo. */
export function layerOf(path: string): Layer | null {
  const parts = path.split('/');
  if (parts[0] !== 'src' || parts.length < 2) return null;
  if (parts.length === 2) return 'root';
  const top = parts[1] as Layer;
  return top in ALLOWED ? top : null;
}

/** Relative import specifiers in a source file. */
export function importsOf(source: string): string[] {
  const found: string[] = [];
  const pattern = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  for (const m of source.matchAll(pattern)) found.push((m[1] ?? m[2] ?? m[3])!);
  return found;
}

/** "src/features/a/b.tsx" + "../../data/x" → "src/data/x". */
export function resolve(from: string, specifier: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const piece of specifier.split('/')) {
    if (piece === '.' || piece === '') continue;
    if (piece === '..') parts.pop();
    else parts.push(piece);
  }
  return parts.join('/');
}

export interface Violation {
  file: string;
  problem: string;
}

/** Checks every import between layers, and that no feature imports another feature. */
export function checkBoundaries(files: { path: string; source: string }[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, source } of files) {
    const from = layerOf(path);
    if (!from) continue;
    for (const specifier of importsOf(source)) {
      const target = resolve(path, specifier);
      const to = layerOf(target);
      if (!to) continue;
      if (!ALLOWED[from].includes(to)) violations.push({ file: path, problem: `${from} may not import ${to} (${specifier})` });
      if (from === 'features' && to === 'features') {
        const mine = path.split('/')[2];
        const theirs = target.split('/')[2];
        if (mine !== theirs) violations.push({ file: path, problem: `a feature may not import another feature (${specifier})` });
      }
    }
  }
  return violations;
}

// ─── Isolation from Mep (§2) ──────────────────────────────────────────────

/** Source without comments, so a guard reads code, not documentation about it. */
export function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** Opening a database anywhere but data/schema.ts, or naming Mep's database, fails. */
export function checkDatabases(files: { path: string; source: string }[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, source: raw } of files) {
    if (/\.test\.tsx?$/.test(path)) continue;
    const source = withoutComments(raw);
    if (path !== 'src/data/schema.ts' && /new\s+Dexie\s*\(/.test(source)) violations.push({ file: path, problem: 'opens a Dexie database outside src/data/schema.ts' });
    if (/indexedDB\s*\.\s*open\s*\(/.test(source)) violations.push({ file: path, problem: 'opens IndexedDB directly' });
    if (/['"`]mep['"`]/.test(source)) violations.push({ file: path, problem: "names Mep's database ('mep')" });
  }
  return violations;
}

/** localStorage and sessionStorage only through src/platform/storage.ts, which adds the `gus.` prefix. */
export function checkStorage(files: { path: string; source: string }[]): Violation[] {
  return files
    .filter(({ path, source }) => path !== 'src/platform/storage.ts' && !/\.test\.tsx?$/.test(path) && /\b(localStorage|sessionStorage)\b/.test(withoutComments(source)))
    .map(({ path }) => ({ file: path, problem: 'uses web storage directly; use src/platform/storage.ts (gus. keys)' }));
}

/** Deployment workflows never target Mep's address or build the production kind (production needs approval). */
export function checkWorkflows(files: { path: string; source: string }[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, source } of files) {
    if (/stockol\.github\.io/i.test(source)) violations.push({ file: path, problem: "targets Mep's address (stockol.github.io)" });
    if (/actions\/(deploy-pages|upload-pages-artifact)/.test(source)) violations.push({ file: path, problem: 'deploys to GitHub Pages, where Mep lives' });
    if (/VITE_GUS_DEPLOYMENT\s*[:=]\s*['"]?production/.test(source)) violations.push({ file: path, problem: 'builds production (needs explicit approval, S10c)' });
  }
  return violations;
}

// ─── The app's architecture (F1-15; D160, L-3) ───────────────────────────

/** Tauri is called only from src/platform: the rest of the app reaches it through platform's adapters. */
export function checkTauri(files: { path: string; source: string }[]): Violation[] {
  return files
    .filter(({ path, source }) => !path.startsWith('src/platform/') && /from\s+['"]@tauri-apps\/|import\(\s*['"]@tauri-apps\/|__TAURI_INTERNALS__/.test(withoutComments(source)))
    .map(({ path }) => ({ file: path, problem: 'calls Tauri outside src/platform' }));
}

/** Dexie is gone from the app: the storage core holds the notebook (Mep's fixture tools may still load Mep's own code). */
export function checkDexie(files: { path: string; source: string }[]): Violation[] {
  return files
    .filter(({ source }) => /from\s+['"]dexie['"]|import\(\s*['"]dexie['"]|require\(\s*['"]dexie['"]/.test(withoutComments(source)))
    .map(({ path }) => ({ file: path, problem: 'imports Dexie' }));
}

/**
 * No culinary rule in Rust: the storage core and the shell keep data and do
 * mechanical work (L-3). Rust code that names the notebook's culinary
 * vocabulary is a sign a rule has moved there. Table names given by
 * TypeScript (mediaRecords, say) are data, not vocabulary, and comments are ignored.
 */
export const CULINARY_WORDS = ['allergen', 'formulation', 'ingredient', 'recipe', 'dish', 'preparation', 'portion', 'menu', 'technique'];

export function checkRustRules(files: { path: string; source: string }[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, source } of files) {
    const code = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const word of CULINARY_WORDS) {
      if (new RegExp(`\\b${word}`, 'i').test(code)) violations.push({ file: path, problem: `Rust names "${word}": culinary rules belong in TypeScript` });
    }
  }
  return violations;
}
