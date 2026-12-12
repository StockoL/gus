// Recorded builds (F1_PLAN §5.9, D146): every package is built from a fresh
// export of a clean, committed revision, with the pinned tools, and gets a
// record beside it: revision, tools, commands, lock files, sha256 and what
// the package contains. A production package that contains test hooks is
// refused. Every manual or device check names the record of the build it used.
//
//   node scripts/build.mjs windows [production|test|development]
//   node scripts/build.mjs android [production|test|development]
//
// Packages and records go to GUS_BUILDS (default: .builds/ here, ignored by git).
// GUS_TOOLS, if set, is a folder holding the pinned tools (rustup, cargo,
// jdk, android): see docs/gus/BUILDING.md. Without it, the tools on PATH are
// used, and still checked against the pinned versions.

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PINNED = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/toolchain.json'), 'utf8'));
const OUT = path.resolve(process.env.GUS_BUILDS ?? path.join(ROOT, '.builds'));
const TOOLS = process.env.GUS_TOOLS ? path.resolve(process.env.GUS_TOOLS) : null;

const IDENTIFIERS = { production: 'io.github.stockol.notebook', test: 'io.github.stockol.notebook.test', development: 'io.github.stockol.notebook.dev' };
const CONFIGS = { production: [], test: ['--config', 'src-tauri/tauri.test.conf.json', '--features', 'test-hooks'], development: ['--config', 'src-tauri/tauri.dev.conf.json'] };
/** Words compiled only into test builds (src-tauri: feature test-hooks). */
const TEST_HOOK_MARKERS = ['test_choose_next', 'test_hold', 'test_close_window', 'GUS_KILL_AT', 'GUS_DATA_DIR', 'GUS_FAIL_AT'];

const [target, kind = 'production'] = process.argv.slice(2);
if (!['windows', 'android'].includes(target) || !(kind in IDENTIFIERS)) stop('usage: node scripts/build.mjs <windows|android> [production|test|development]');

function stop(message) {
  console.error(`STOPPED: ${message}`);
  process.exit(1);
}

// ── The environment: nothing inherited that could change a build ──────────
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CARGO_TARGET|RUSTFLAGS|TAURI|WRY|GRADLE|ORG_GRADLE|npm_config_(?!cache))/i.test(k)));
const PATH_KEY = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
if (TOOLS) {
  Object.assign(env, { RUSTUP_HOME: path.join(TOOLS, 'rustup'), CARGO_HOME: path.join(TOOLS, 'cargo'), JAVA_HOME: path.join(TOOLS, 'jdk'), ANDROID_HOME: path.join(TOOLS, 'android') });
  env[PATH_KEY] = [path.join(TOOLS, 'cargo', 'bin'), env[PATH_KEY]].join(path.delimiter);
}
env.CI = 'true';

const commands = [];
const exe = (name) => (process.platform === 'win32' && ['npm', 'npx'].includes(name) ? `${name}.cmd` : name);
function run(cmd, args, cwd, more = {}) {
  const shown = [...Object.entries(more).map(([k, v]) => `${k}=${String(v).replaceAll(OUT, '<builds>')}`), path.basename(cmd), ...args].join(' ').replaceAll(OUT, '<builds>');
  commands.push(shown);
  console.log(new Date().toISOString().slice(11, 19), shown);
  execFileSync(cmd, args, { cwd, env: { ...env, ...more }, stdio: 'inherit', shell: /\.(cmd|bat)$/.test(cmd), windowsHide: true });
}
const read = (cmd, args, cwd = ROOT) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8', windowsHide: true, shell: /\.(cmd|bat)$/.test(cmd) }).trim();
const git = (...args) => read('git', args);
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// ── 1. A clean, committed revision ─────────────────────────────────────────
const dirty = git('status', '--porcelain');
if (dirty) stop(`uncommitted changes:\n${dirty}`);
const revision = git('rev-parse', 'HEAD');
const short = revision.slice(0, 7);

// ── 2. The pinned tools ────────────────────────────────────────────────────
const tools = { node: process.version, npm: read(exe('npm'), ['-v']), rust: read('rustc', ['-V']), cargo: read('cargo', ['-V']) };
if (process.platform === 'win32' && TOOLS && fs.existsSync(path.join(TOOLS, 'BuildTools'))) tools.msvc = fs.readdirSync(path.join(TOOLS, 'BuildTools/VC/Tools/MSVC')).sort().join(' ');
for (const [k, want] of Object.entries(PINNED.desktop)) if (tools[k] !== undefined && tools[k] !== want) stop(`${k} is "${tools[k]}", not the pinned "${want}" (scripts/toolchain.json)`);

// ── 3. A fresh export of that revision ─────────────────────────────────────
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const src = path.join(OUT, `src-${short}-${stamp}`);
fs.mkdirSync(src, { recursive: true });
execFileSync('git', ['archive', '-o', `${src}.tar`, revision], { cwd: ROOT, windowsHide: true });
execFileSync(process.platform === 'win32' ? 'C:/Windows/System32/tar.exe' : 'tar', ['-xf', `${src}.tar`, '-C', src], { windowsHide: true });
fs.rmSync(`${src}.tar`);
commands.push(`git archive ${short} (extracted to a new folder)`);

run(exe('npm'), ['ci', '--no-audit', '--no-fund'], src);
const tauri = [path.join(src, 'node_modules/@tauri-apps/cli/tauri.js')];
const buildEnv = { CARGO_TARGET_DIR: path.join(src, 'target'), GUS_REVISION: short };

// ── 4. Build, inspect, record ──────────────────────────────────────────────
function lockFiles() {
  return Object.fromEntries(['package-lock.json', 'src-tauri/Cargo.lock'].map((f) => [f, sha256(path.join(src, f))]));
}

/** What a compiled program contains that matters here: test hooks must be absent from production. */
function inspectBinary(file) {
  const bytes = fs.readFileSync(file);
  const found = TEST_HOOK_MARKERS.filter((m) => bytes.includes(Buffer.from(m)));
  const contains = { testHooks: found.length > 0, testHookMarkersFound: found };
  if (kind === 'production' && found.length) stop(`the production package contains test hooks: ${found.join(', ')}`);
  if (kind === 'test' && found.length !== TEST_HOOK_MARKERS.length) stop(`the test package lacks test hooks: found only ${found.join(', ') || 'none'}`);
  return contains;
}

function record(file, extra) {
  if (git('status', '--porcelain') || git('rev-parse', 'HEAD') !== revision) stop('the source changed during the build');
  const name = path.basename(file);
  const r = {
    file: name,
    target,
    kind,
    identifier: IDENTIFIERS[kind],
    sha256: sha256(file),
    bytes: fs.statSync(file).size,
    revision,
    treeClean: true,
    tools,
    commands: [...commands],
    lockFiles: lockFiles(),
    ...extra,
    at: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(OUT, `${name}.json`), `${JSON.stringify(r, null, 1)}\n`);
  console.log('BUILT', name, r.sha256, short);
}

const builds = {
  windows() {
    run(process.execPath, [...tauri, 'build', ...CONFIGS[kind]], src, buildEnv);
    const program = path.join(src, 'target/release/gus.exe');
    const contains = inspectBinary(program);
    const bundles = path.join(src, 'target/release/bundle/nsis');
    const installer = fs.readdirSync(bundles).find((f) => f.endsWith('-setup.exe'));
    if (!installer) stop('no installer was made');
    const copy = path.join(OUT, installer.replaceAll(' ', '-'));
    fs.copyFileSync(path.join(bundles, installer), copy);
    record(copy, { program: { file: 'gus.exe', sha256: sha256(program), bytes: fs.statSync(program).size }, contains, signing: 'none (unsigned: Windows SmartScreen warns; L-4)' });
  },
  android() {
    stop('the Android build is added with the Android project (docs/gus/BUILDING.md)');
  },
};
builds[target]();
