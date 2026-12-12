/**
 * Architecture and isolation guards (GUS_ARCHITECTURE §2, §10, §15).
 * Each guard is shown to fail on a planted violation before it's applied to
 * the real repository, so a passing guard means something.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkBoundaries, checkDatabases, checkDexie, checkRustRules, checkStorage, checkTauri, checkWorkflows, importsOf, layerOf } from '../../scripts/guards';
import { findNetworkReferences } from '../../scripts/networkCss';
import { namespaceThemeScript } from '../../scripts/themeScript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function filesUnder(dir: string, pattern: RegExp): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = [];
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (pattern.test(name)) out.push({ path: relative(root, full).replace(/\\/g, '/'), source: readFileSync(full, 'utf8') });
    }
  };
  walk(join(root, dir));
  return out;
}

const sources = filesUnder('src', /\.(ts|tsx)$/);

describe('dependency boundaries (§15)', () => {
  it('reads layers and imports', () => {
    expect(layerOf('src/domain/quantity/read.ts')).toBe('domain');
    expect(layerOf('src/App.tsx')).toBe('root');
    expect(importsOf(`import { a } from '../data/x';\nimport type { B } from "./y";\nimport './z.css';\nconst m = await import('../app/w');`)).toEqual(['../data/x', './y', './z.css', '../app/w']);
  });

  it('fails when it should', () => {
    const planted = [
      { path: 'src/domain/a.ts', source: "import { x } from '../data/records';" },
      { path: 'src/ui/b.tsx', source: "import { y } from '../features/settings/SettingsScreen';" },
      { path: 'src/ui/c.tsx', source: "import { z } from '../app/notebook';" },
      { path: 'src/features/today/d.tsx', source: "import { w } from '../library/Library';" },
      { path: 'src/data/e.ts', source: "import { v } from '../platform/locks';" },
      { path: 'src/features/today/f.tsx', source: "import { u } from '../../core/sheet/sheet';" },
    ];
    expect(checkBoundaries(planted).map((v) => v.file)).toEqual([
      'src/domain/a.ts',
      'src/ui/b.tsx',
      'src/ui/c.tsx',
      'src/features/today/d.tsx',
      'src/data/e.ts',
      'src/features/today/f.tsx',
    ]);
  });

  it('holds for the real source', () => {
    expect(checkBoundaries(sources)).toEqual([]);
  });
});

describe('isolation from Mep (§2)', () => {
  it('database guard fails when it should', () => {
    expect(checkDatabases([{ path: 'src/data/x.ts', source: "const db = new Dexie('mep');" }]).map((v) => v.problem)).toHaveLength(2);
    expect(checkDatabases([{ path: 'src/app/y.ts', source: "indexedDB.open('gus')" }])).toHaveLength(1);
  });

  it('no source opens a database outside the schema, or names Mep’s', () => {
    expect(checkDatabases(sources)).toEqual([]);
  });

  it('storage guard fails when it should', () => {
    expect(checkStorage([{ path: 'src/ui/x.tsx', source: "localStorage.setItem('theme', 'dark')" }])).toHaveLength(1);
  });

  it('web storage is only used through the gus. helper', () => {
    expect(checkStorage(sources)).toEqual([]);
  });

  it('LooseLeaf’s theme script stores under gus. keys, and the build fails if it can’t be rewritten', () => {
    const require = createRequire(import.meta.url);
    const themePath = join(dirname(require.resolve('looseleaf-ui/package.json')), 'dist', 'theme.js');
    const script = namespaceThemeScript(readFileSync(themePath, 'utf8'));
    const keys = [...script.matchAll(/const (\w+)_KEY = "([^"]+)"/g)].map((m) => m[2]);
    expect(keys).toEqual(['gus.theme', 'gus.motion', 'gus.sound']);
    expect(() => namespaceThemeScript('const THEME_KEY = "colour";')).toThrow(/changed/);
  });

  it('workflow guard fails when it should', () => {
    const planted = [
      { path: 'a.yml', source: 'url: https://stockol.github.io/gus' },
      { path: 'b.yml', source: 'uses: actions/deploy-pages@v5' },
      { path: 'c.yml', source: 'env:\n  VITE_GUS_DEPLOYMENT: production' },
    ];
    expect(checkWorkflows(planted)).toHaveLength(3);
  });

  it('no workflow deploys to Mep’s address or builds production', () => {
    const workflows = filesUnder('.github/workflows', /\.ya?ml$/);
    expect(checkWorkflows(workflows)).toEqual([]);
  });
});

describe('the app’s architecture (F1-15)', () => {
  const rust = filesUnder('src-tauri/src', /\.rs$/).concat(filesUnder('src-tauri/store/src', /\.rs$/));

  it('the guards fail when they should', () => {
    expect(checkTauri([{ path: 'src/data/x.ts', source: "import { invoke } from '@tauri-apps/api/core';" }, { path: 'src/platform/y.ts', source: "import { invoke } from '@tauri-apps/api/core';" }]).map((v) => v.file)).toEqual(['src/data/x.ts']);
    expect(checkTauri([{ path: 'src/app/z.ts', source: "(window as any).__TAURI_INTERNALS__.invoke('store')" }])).toHaveLength(1);
    expect(checkDexie([{ path: 'src/data/a.ts', source: "import Dexie from 'dexie';" }, { path: 'src/data/b.ts', source: '// was Dexie, from "dexie"' }]).map((v) => v.file)).toEqual(['src/data/a.ts']);
    expect(checkRustRules([{ path: 'src-tauri/src/x.rs', source: 'fn allergens_of(dish: &Value) {}' }, { path: 'src-tauri/src/y.rs', source: '// no recipe here\nfn store() {}' }]).map((v) => v.problem)).toEqual([
      'Rust names "allergen": culinary rules belong in TypeScript',
      'Rust names "dish": culinary rules belong in TypeScript',
    ]);
  });

  it('only src/platform calls Tauri', () => {
    expect(rust.length).toBeGreaterThan(5);
    expect(checkTauri(sources)).toEqual([]);
  });

  it('no Dexie is left in the app', () => {
    expect(checkDexie(sources)).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain('dexie');
  });

  it('no culinary rule is written in Rust', () => {
    expect(checkRustRules(rust)).toEqual([]);
  });
});

describe('safe areas are handled centrally (C1 correction)', () => {
  it('the viewport lets content reach the screen edges, so the insets apply', () => {
    expect(readFileSync(join(root, 'index.html'), 'utf8')).toMatch(/<meta name="viewport"[^>]*viewport-fit=cover/);
  });

  it('no stylesheet reads env(safe-area-inset-*) directly: only LooseLeaf’s --safe-* properties, used by the shell', () => {
    const direct = filesUnder('src/styles', /\.css$/).filter((f) => /env\(\s*safe-area-inset/.test(f.source.replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(direct.map((f) => f.path)).toEqual([]);
    const users = filesUnder('src/styles', /\.css$/).filter((f) => /var\(--safe-(top|right|bottom|left)\)/.test(f.source)).map((f) => f.path);
    expect(users.sort()).toEqual(['src/styles/blocks/page.css', 'src/styles/blocks/shell.css']);
  });
});

describe('no network references in CSS (§10)', () => {
  it('fails when it should, and ignores comments', () => {
    expect(findNetworkReferences("@import url('https://fonts.googleapis.com/css2?family=DM+Sans');")).not.toEqual([]);
    expect(findNetworkReferences("@import 'https://example.com/a.css';")).not.toEqual([]);
    expect(findNetworkReferences('a { background: url(//cdn.example.com/x.png) }')).not.toEqual([]);
    expect(findNetworkReferences("@font-face { src: url('/fonts/a.woff2') }")).toEqual([]);
    expect(findNetworkReferences('/*! licence https://github.com/x */ a { color: red }')).toEqual([]);
  });

  it('Gus’s styles, the compiled tokens and LooseLeaf’s CSS refer to nothing on the network', () => {
    const require = createRequire(import.meta.url);
    const looseleaf = join(dirname(require.resolve('looseleaf-ui/package.json')), 'dist', 'looseleaf.css');
    const css = [...filesUnder('src/styles', /\.css$/), { path: 'looseleaf.css', source: readFileSync(looseleaf, 'utf8') }];
    for (const file of css) expect(findNetworkReferences(file.source), file.path).toEqual([]);
  });

  it('a build contains only app assets: no backups, data files, fixtures or sources', () => {
    const built = filesUnder('dist', /./).map((f) => f.path.replace(/^dist\//, ''));
    const allowed = /\.(js|css|html|svg|png|ico|woff2|txt|webmanifest)$|^_headers$/;
    expect(built.filter((path) => !allowed.test(path))).toEqual([]);
  });

  it('the built CSS, when there is a build, refers to nothing on the network', () => {
    for (const file of filesUnder('dist/assets', /\.css$/)) expect(findNetworkReferences(file.source), file.path).toEqual([]);
  });
});
