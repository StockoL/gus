#!/usr/bin/env node
/**
 * Generates a large SYNTHETIC Mep v14 export for measuring the import
 * (F2_PLAN W2.8): no real names, no real recipes, every value made up here.
 * Deterministic: the same arguments always give the same file.
 *
 *   node scripts/mep-fixture-large.mjs <out.zip> [--structured] [--media <count> <MB each>]
 *
 * --structured  the structured-data fixture: 5,000 preparations (components),
 *               15,000 revisions (versions), 60,000 lines, 2,000 dishes,
 *               200 menus and 50,000 rows Gus keeps as legacy
 * --media N M   N photos of M MB each, incompressible (e.g. 100 10 = 1 GB)
 *
 * Without --structured the data is a small kitchen around the media. Written
 * as a stream (data.json deflated, media stored), so making a 1 GB fixture
 * doesn't need 1 GB of memory. The output belongs outside the repository.
 */
import { createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate';

const args = process.argv.slice(2);
const out = args[0];
if (!out || out.startsWith('--')) {
  console.error('usage: node scripts/mep-fixture-large.mjs <out.zip> [--structured] [--media <count> <MB each>]');
  process.exit(2);
}
const structured = args.includes('--structured');
const mediaAt = args.indexOf('--media');
const mediaCount = mediaAt >= 0 ? Number(args[mediaAt + 1]) : 0;
const mediaMb = mediaAt >= 0 ? Number(args[mediaAt + 2]) : 0;

// ─── Deterministic ids, times and choices ─────────────────────────────────
const prefixes = {};
/** A UUID-shaped id, unique per table and index. */
const id = (table, i) => {
  const p = (prefixes[table] ??= createHash('sha256').update(table).digest('hex').slice(0, 8));
  return `${p}-0000-4000-8000-${i.toString(16).padStart(12, '0')}`;
};
const at = (i) => new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString();
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (n) => Math.floor(rand() * n);
const words = ['amber', 'basil', 'cedar', 'dune', 'ember', 'fennel', 'grove', 'harbour', 'iris', 'juniper', 'kelp', 'lumen', 'meadow', 'nutmeg', 'orchard', 'pepper', 'quince', 'river', 'sorrel', 'thyme'];
const name = (i, kind) => `${words[i % 20]} ${words[Math.floor(i / 20) % 20]} ${kind} ${i}`;

// ─── Sizes ────────────────────────────────────────────────────────────────
const N = structured
  ? { ingredients: 3000, components: 5000, variationsPer: [1, 2], versions: 15000, linesPerVersion: 4, stepsPerVersion: 2, dishes: 2000, linesPerDish: 3, menus: 200, dishesPerMenu: 10, notes: 25000, timings: 15000, sheets: 400, sheetItems: 9600 }
  : { ingredients: 20, components: 10, variationsPer: [1, 1], versions: 10, linesPerVersion: 3, stepsPerVersion: 1, dishes: 4, linesPerDish: 2, menus: 1, dishesPerMenu: 4, notes: 10, timings: 0, sheets: 1, sheetItems: 4 };

const tables = {};
const add = (table, row) => (tables[table] ??= []).push(row);
const stamp = (table, i) => ({ id: id(table, i), createdAt: at(i), updatedAt: at(i) });

// Kitchens, sections, services.
const kitchens = [0, 1].map((i) => ({ name: `Synthetic Kitchen ${i + 1}`, archived: false, sheetName: "Today's sheet", builtIn: false, usualSectionId: null, ...stamp('kitchens', i) }));
kitchens.forEach((k) => add('kitchens', k));
const sections = [];
kitchens.forEach((k, ki) => ['Larder', 'Sauce', 'Pastry'].forEach((s, si) => sections.push({ kitchenId: k.id, name: s, order: si, hidden: false, mergedIntoId: null, ...stamp('sections', ki * 3 + si) })));
sections.forEach((s) => add('sections', s));
kitchens.forEach((k, ki) => add('services', { kitchenId: k.id, name: 'Dinner', order: 0, hidden: false, mergedIntoId: null, iWorkThis: true, windows: [], ...stamp('services', ki) }));

// Ingredients: allergens recorded as none for most, not recorded for some.
for (let i = 0; i < N.ingredients; i++) add('ingredients', { name: name(i, 'leaf'), aliases: [], kind: 'basic', allergens: i % 10 === 0 ? null : [], density: null, yieldLossPercent: null, unitWeights: {}, ...stamp('ingredients', i) });

// Components → variations → versions (a chain) → lines and steps.
let variationN = 0;
let versionN = 0;
let lineN = 0;
let stepN = 0;
const versionsPerVariation = Math.max(1, Math.round(N.versions / (N.components * ((N.variationsPer[0] + N.variationsPer[1]) / 2))));
for (let c = 0; c < N.components && versionN < N.versions; c++) {
  const component = { name: name(c, 'base'), typeId: null, tagIds: [], aliases: [], ...stamp('components', c) };
  add('components', component);
  const nVariations = c % 2 === 0 ? N.variationsPer[0] : N.variationsPer[1];
  let first = null;
  for (let v = 0; v < nVariations && versionN < N.versions; v++) {
    const kitchen = kitchens[(c + v) % 2];
    const variation = { componentId: component.id, source: v === 0 ? 'house' : 'mine', sourceDetail: null, kitchenId: v === 0 ? kitchen.id : null, workplace: v === 0, forkedFromId: first, status: c % 3 === 0 ? 'draft' : 'ready', baseYield: null, note: '', suggestedToChef: null, currentVersionId: null, ...stamp('variations', variationN++) };
    first ??= variation.id;
    // A fork of a workplace recipe stays workplace (Mep v14's rule).
    if (variation.forkedFromId) variation.workplace = true;
    let parent = null;
    for (let r = 0; r < versionsPerVariation && versionN < N.versions; r++) {
      const version = { variationId: variation.id, parentId: parent, changeNote: r === 0 ? 'First written' : `Change ${r}`, ...stamp('versions', versionN++) };
      add('versions', version);
      parent = version.id;
      for (let l = 0; l < N.linesPerVersion; l++) {
        // Now and then another preparation, always an earlier one (no cycles).
        const sub = l === 0 && c > 10 && c % 7 === 0;
        add('lines', { versionId: version.id, ingredientId: sub ? null : id('ingredients', pick(N.ingredients)), componentId: sub ? id('components', pick(c)) : null, productId: null, quantity: 50 + pick(500), unit: 'g', prepNote: '', order: l, ...stamp('lines', lineN++) });
      }
      for (let s = 0; s < N.stepsPerVersion; s++) add('steps', { versionId: version.id, order: s + 1, text: `Step ${s + 1}: combine and rest, ${5 + pick(20)} min`, parts: [], ...stamp('steps', stepN++) });
    }
    variation.currentVersionId = parent;
    add('variations', variation);
  }
}

// Dishes and their lines; menus with dishes and section assignments.
let dishLineN = 0;
const dishLines = [];
for (let d = 0; d < N.dishes; d++) {
  const dish = { name: name(d, 'plate'), kitchenId: kitchens[d % 2].id, workplace: true, description: '', platingPhotoId: null, platingSpec: '', tagIds: [], ...stamp('dishes', d) };
  add('dishes', dish);
  const lines = [];
  for (let l = 0; l < N.linesPerDish; l++) {
    const line = { dishId: dish.id, componentId: id('components', (d * N.linesPerDish + l) % N.components), ingredientId: null, productId: null, quantityPerPortion: null, prepNote: '', inPrep: null, order: l + 1, ...stamp('dishComponents', dishLineN++) };
    add('dishComponents', line);
    lines.push(line);
  }
  dishLines.push(lines);
}
let menuDishN = 0;
let assignmentN = 0;
for (let m = 0; m < N.menus; m++) {
  const kitchen = kitchens[m % 2];
  const menu = { kitchenId: kitchen.id, workplace: true, name: `Menu ${m + 1}`, typeId: null, status: m % 4 === 0 ? 'on-now' : 'draft', starts: null, ends: null, copiedFromId: null, days: [3, 4, 5, 6, 7], serviceIds: [], ...stamp('menus', m) };
  add('menus', menu);
  for (let i = 0; i < N.dishesPerMenu; i++) {
    const d = (m * N.dishesPerMenu + i) % N.dishes;
    const menuDish = { menuId: menu.id, dishId: id('dishes', d), courseId: null, order: i, price: 1000 + pick(2000), targetGpPercent: null, ...stamp('menuDishes', menuDishN++) };
    add('menuDishes', menuDish);
    const line = dishLines[d][0];
    add('menuSectionAssignments', { menuDishId: menuDish.id, dishLineId: line.id, componentId: line.componentId, ingredientId: null, sectionId: sections[(m % 2) * 3 + (i % 3)].id, ...stamp('menuSectionAssignments', assignmentN++) });
  }
}

// What Gus keeps as legacy until its slice: notes, timings, sheets and their items.
for (let i = 0; i < N.notes; i++) add('notes', { kind: 'kitchen', body: `Synthetic note ${i}: check the ${words[i % 20]} before service`, mediaIds: [], kitchenId: kitchens[i % 2].id, sectionId: null, links: [{ kind: 'kitchen', id: kitchens[i % 2].id }], journal: null, workplace: i % 3 === 0 ? null : i % 3 === 1, ...stamp('notes', i) });
for (let i = 0; i < N.timings; i++) add('timings', { componentId: id('components', i % N.components), stepKey: `k${i % 50}`, minutes: 5 + (i % 40), at: at(i), ...stamp('timings', i) });
for (let i = 0; i < N.sheets; i++) add('sheets', { kitchenId: kitchens[i % 2].id, sectionIds: [], date: at(i * 1440).slice(0, 10), covers: null, writtenAt: null, photoId: null, ...stamp('sheets', i) });
for (let i = 0; i < N.sheetItems; i++) add('sheetItems', { sheetId: id('sheets', i % N.sheets), componentId: null, sectionItemId: null, text: `Prep item ${i}`, quantity: null, topUpTo: null, serviceId: null, done: i % 2 === 0, order: i, source: 'manual', ...stamp('sheetItems', i) });

// Media: rows now, bytes streamed below.
const media = [];
for (let i = 0; i < mediaCount; i++) {
  const row = { ...stamp('media', i), type: 'image/jpeg', workplace: i % 2 === 0, file: `media/${id('media', i)}.jpg` };
  media.push(row);
  add('media', row);
}
add('settings', { key: 'units', value: 'metric' });

// ─── Write the zip, streamed ──────────────────────────────────────────────
const file = createWriteStream(out);
let failed = null;
const zip = new Zip((error, chunk, final) => {
  if (error) failed = error;
  if (chunk) file.write(chunk);
  if (final) file.end();
});
const data = new ZipDeflate('data.json', { level: 6 });
zip.add(data);
// data.json written a table at a time, so the text is never whole here either.
data.push(strToU8(`{"format":"mep-export","formatVersion":1,"schemaVersion":14,"exportedAt":"2026-12-01T00:00:00.000Z","appVersion":"0.0.0","tables":{`));
const names = Object.keys(tables).sort();
names.forEach((t, ti) => {
  data.push(strToU8(`${ti ? ',' : ''}${JSON.stringify(t)}:[`));
  const rows = tables[t];
  for (let i = 0; i < rows.length; i += 1000) data.push(strToU8((i ? ',' : '') + rows.slice(i, i + 1000).map((r) => JSON.stringify(r)).join(',')));
  data.push(strToU8(']'));
});
data.push(strToU8('}}'), true);

/** Waits until the file has taken what it was given, so a 1 GB fixture never sits in memory. */
const drained = () => (file.writableLength > 64 << 20 ? new Promise((r) => file.once('drain', r)) : Promise.resolve());
const chunk = 1 << 20;
for (const row of media) {
  const entry = new ZipPassThrough(row.file);
  zip.add(entry);
  const bytes = mediaMb << 20;
  for (let sent = 0; sent < bytes; sent += chunk) {
    // Incompressible and different in every file: a hash chain of the file's id.
    const piece = Buffer.alloc(Math.min(chunk, bytes - sent));
    let block = createHash('sha256').update(`${row.id}:${sent}`).digest();
    for (let o = 0; o < piece.length; o += 32) {
      block.copy(piece, o);
      block = createHash('sha256').update(block).digest();
    }
    entry.push(piece, sent + piece.length >= bytes);
    await drained();
  }
}
zip.end();
await new Promise((resolve) => file.on('finish', resolve));
if (failed) throw failed;
const counts = Object.fromEntries(names.map((t) => [t, tables[t].length]));
console.log(JSON.stringify({ out, structured, media: { count: mediaCount, mbEach: mediaMb }, counts }, null, 2));
