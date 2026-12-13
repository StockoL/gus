// Makes mep-v14-composition-synthetic.zip: the showcase fixture plus preparations with long,
// realistic culinary names, long ingredient notes and substantial methods, and enough of them
// that the Library list scrolls. For the W7a composition sweep ("Example Kitchen" only; no real
// recipe, workplace or person). Rows are written in Mep v14's exact shapes. Deterministic.
//
//   node tests/mep-fixtures/make-composition-fixture.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

type Row = Record<string, unknown>;
const dir = new URL('../../src/data/mepImport/fixtures/', import.meta.url);
const files = unzipSync(new Uint8Array(readFileSync(new URL('mep-v14-showcase-synthetic.zip', dir))));
const data = JSON.parse(strFromU8(files['data.json']!)) as { exportedAt: string; tables: Record<string, Row[]> };
const t = data.tables;
const at = '2026-12-13T02:00:00.000Z';
const kitchenId = String(t.kitchens![0]!.id);
const stamp = (id: string, row: Row): Row => ({ ...row, id, createdAt: at, updatedAt: at });
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function ingredient(name: string, allergens: string[] | null = []): string {
  const found = t.ingredients!.find((i) => i.name === name);
  if (found) return String(found.id);
  const id = `fx-comp-ingredient-${slug(name)}`;
  t.ingredients!.push(stamp(id, { name, aliases: [], kind: 'basic', allergens, density: null, yieldLossPercent: null, unitWeights: {} }));
  return id;
}

type Line = [what: string, quantity: number | null, unit: string | null, prepNote?: string];

function add(name: string, lines: Line[], steps: string[], yieldOf: { amount: number; unit: string } | null = { amount: 10, unit: 'portion' }) {
  const key = slug(name).slice(0, 60);
  const componentId = `fx-comp-component-${key}`;
  const variationId = `fx-comp-variation-${key}`;
  const versionId = `fx-comp-version-${key}`;
  t.components!.push(stamp(componentId, { name, typeId: null, tagIds: [], aliases: [] }));
  t.variations!.push(
    stamp(variationId, {
      componentId,
      source: 'house',
      sourceDetail: null,
      kitchenId,
      workplace: true,
      forkedFromId: null,
      status: 'draft',
      baseYield: yieldOf,
      note: '',
      suggestedToChef: null,
      currentVersionId: versionId,
    }),
  );
  t.versions!.push(stamp(versionId, { variationId, parentId: null, changeNote: '' }));
  lines.forEach(([what, quantity, unit, prepNote], order) =>
    t.lines!.push(stamp(`fx-comp-line-${key}-${order + 1}`, { versionId, ingredientId: ingredient(what), componentId: null, productId: null, quantity, unit, prepNote: prepNote ?? '', order: order + 1 })),
  );
  steps.forEach((text, order) => t.steps!.push(stamp(`fx-comp-step-${key}-${order + 1}`, { versionId, order: order + 1, text, parts: [] })));
}

ingredient('Heritage carrots');
ingredient('Hazelnuts', ['nuts']);
ingredient('Sherry vinegar', ['sulphites']);
ingredient('Brown butter', ['milk']);
ingredient('Duck legs');
ingredient('Red cabbage');
ingredient('Madeira', ['sulphites']);
ingredient('Juniper berries');
ingredient('Star anise');
ingredient('Cider vinegar', ['sulphites']);
ingredient('Bramley apples');
ingredient('Demerara sugar');
ingredient('Celeriac', ['celery']);
ingredient('Whole milk', ['milk']);
ingredient('Sourdough crumb', ['gluten']);
ingredient('Pearl barley', ['gluten']);
ingredient('Wild mushrooms');
ingredient('Aged Parmesan-style hard cheese', ['milk']);
ingredient('Veal stock');
ingredient('Honey');

const LONG_METHOD = [
  'Heat the oven to 160°C with the fan off and put a heavy roasting tray on the middle shelf to warm through while you prepare everything else.',
  'Scrub the carrots under cold running water without peeling them, keeping about two centimetres of the green tops, then dry them thoroughly on a clean cloth.',
  'Toss the carrots with the oil, a good pinch of salt and the thyme, lay them in the hot tray in a single layer with space between them, and roast for 35 to 45 minutes, turning once halfway, until tender to the point of a knife and caramelised at the edges.',
  'Meanwhile toast the hazelnuts on a separate tray for 8 to 10 minutes, rub off as much skin as comes away easily in a cloth, and chop them roughly so that some pieces stay quite large for texture.',
  'Melt the butter in a light-coloured pan over a medium heat and let it foam, swirling, until the milk solids are an even nut-brown and smell of toffee; pour it straight into a cold bowl to stop the cooking.',
  'Whisk the sherry vinegar, honey and mustard into the warm brown butter with a pinch of salt; taste, and adjust with more vinegar if it needs lifting.',
  'Take the carrots out of the oven, rest them for five minutes, then dress them while still warm so that they take on the dressing.',
  'To serve, lay the carrots on a warmed plate, spoon over the dressing, scatter with the hazelnuts and a few picked herb leaves, and finish with flaky salt.',
  'Hold any dressing that is left in a covered container at room temperature for the rest of service; it splits when chilled, so whisk it again before use.',
  'Record the batch on the label with the date and initials; dressed carrots are not kept beyond the end of service.',
];

add(
  'Slow-roasted heritage carrots with brown butter, toasted hazelnut and aged sherry vinegar dressing',
  [
    ['Heritage carrots', 1.2, 'kg', 'scrubbed, tops trimmed to 2 cm, larger ones halved lengthways'],
    ['Olive oil', 40, 'ml'],
    ['Thyme', 6, 'sprig', 'leaves picked'],
    ['Hazelnuts', 80, 'g', 'toasted, skinned and roughly chopped'],
    ['Brown butter', 120, 'g', 'made fresh, still warm'],
    ['Sherry vinegar', 35, 'ml', 'aged at least eight years'],
    ['Honey', 15, 'g'],
    ['Dijon mustard', 10, 'g'],
    ['Salt', null, null],
  ],
  LONG_METHOD,
);

add(
  'Confit duck leg with spiced red cabbage, Bramley apple purée and Madeira jus for the winter set lunch',
  [
    ['Duck legs', 10, 'each', 'salted overnight with juniper and thyme, rinsed and dried'],
    ['Red cabbage', 1, 'each', 'quartered, cored and very finely shredded'],
    ['Juniper berries', 8, 'each', 'lightly crushed'],
    ['Star anise', 2, 'each'],
    ['Cider vinegar', 120, 'ml'],
    ['Demerara sugar', 90, 'g'],
    ['Bramley apples', 600, 'g', 'peeled, cored and chopped'],
    ['Madeira', 250, 'ml'],
    ['Veal stock', 500, 'ml', 'reduced by half'],
  ],
  [
    'Cure the duck legs in the salt, juniper and thyme for twelve hours, then rinse well and pat completely dry.',
    'Submerge the legs in warm duck fat, cover with a cartouche and cook at 120°C for about three hours, until the meat gives easily at the thigh bone.',
    'Cool the legs in the fat; they keep under fat in the walk-in for up to a week when fully covered.',
    'Sweat the cabbage with the spices, vinegar and sugar in a wide covered pan for 90 minutes over a low heat, stirring now and then, until glossy and tender.',
    'Cook the apples with a splash of water until they collapse, then blend until smooth and pass through a fine sieve.',
    'Reduce the Madeira by two thirds, add the jus and reduce again to a coating consistency.',
    'To order, crisp the legs skin-side down in a dry pan, then finish in the oven at 200°C for 12 minutes.',
    'Plate the cabbage, then the leg, a spoonful of the purée beside it, and the jus around.',
  ],
);

add(
  'Celeriac and wild mushroom pearl barley risotto with aged hard cheese and brown butter crumb',
  [
    ['Pearl barley', 500, 'g', 'rinsed until the water runs clear'],
    ['Celeriac', 1, 'each', 'half diced finely, half puréed with the milk'],
    ['Whole milk', 400, 'ml'],
    ['Wild mushrooms', 400, 'g', 'cleaned with a brush, torn into even pieces'],
    ['Aged Parmesan-style hard cheese', 120, 'g', 'finely grated'],
    ['Sourdough crumb', 100, 'g', 'blitzed and toasted in brown butter'],
    ['Shallots', 150, 'g', 'very finely diced'],
    ['White wine', 200, 'ml'],
  ],
  [
    'Simmer the celeriac half in the milk until very soft, blend until smooth and season.',
    'Sweat the shallots and diced celeriac without colour, add the barley and toast for two minutes.',
    'Add the wine and reduce, then cook the barley in hot stock, a ladle at a time, for about 30 minutes, until tender with a slight bite.',
    'Spread on a tray to cool if making ahead; it keeps for two days covered.',
    'To order, warm the barley with a little stock, fold through the purée and the cheese, and season.',
    'Sauté the mushrooms hard in a hot pan, then spoon them over with the crumb.',
  ],
);

// Enough preparations for the list to scroll, with names of the lengths kitchens actually write.
const MORE = [
  'Chicken liver parfait with port jelly and toasted brioche',
  'Smoked haddock and leek chowder with crisp bacon and chives',
  'Pressed ham hock terrine with piccalilli and pea shoots',
  'Twice-baked cheese soufflé with mustard cream sauce',
  'Braised lamb shoulder with rosemary, anchovy and white beans',
  'Sticky toffee pudding with salted caramel and clotted cream',
  'Dark chocolate tart with crème fraîche and blood orange',
  'Vanilla panna cotta with poached rhubarb and ginger crumb',
  'Roast cod with crushed potatoes, mussels and saffron butter',
  'Butternut squash velouté with sage brown butter and seeds',
  'Pork belly with black pudding, apple and cider sauce',
  'Lemon posset with shortbread and macerated berries',
  'Pickled shallot rings',
  'Herb oil',
  'Pastry cream',
  'Sweet shortcrust pastry for tart cases, blind baked',
  'Treacle tart with lemon zest and clotted cream',
  'Mushroom duxelles for the beef Wellington',
  'Vegetable nage',
  'Fish velouté',
  'Garlic and herb focaccia',
  'Crème anglaise',
  'Parsley root purée with brown butter and nutmeg',
  'Venison loin with celeriac, blackberries and juniper sauce',
];
for (const name of MORE)
  add(name, [['Salt', 5, 'g'], ['Olive oil', 30, 'ml'], ['Shallots', 100, 'g', 'finely diced']], ['Prepare the base as written in the house method.', 'Season, label and hold as for the section.'], { amount: 1, unit: 'batch' });

data.exportedAt = at;
writeFileSync(new URL('mep-v14-composition-synthetic.zip', dir), zipSync({ ...files, 'data.json': strToU8(JSON.stringify(data)) }, { mtime: new Date(at) }));
writeFileSync(
  new URL('mep-v14-composition-synthetic.zip.manifest.json', dir),
  `${JSON.stringify({ derivedFrom: 'mep-v14-showcase-synthetic.zip', madeBy: 'tests/mep-fixtures/make-composition-fixture.ts', purpose: 'W7a composition sweep: long culinary names, substantial methods, a list that scrolls', synthetic: true }, null, 2)}\n`,
);
console.log('wrote mep-v14-composition-synthetic.zip');
