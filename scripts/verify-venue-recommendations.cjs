const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const moduleExports = {};
const file = path.join(__dirname, '../supabase/functions/recommend-venues/matching.ts');
vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: moduleExports });
const { localIntent, mergeIntent, rankVenues } = moduleExports;

const cafe = (overrides = {}) => ({
  id: 'id', name: 'Kafe', category: 'Kafe', location: 'Kötekli, Muğla',
  description: null, price_level: null, has_wifi: null, is_outdoor: null, managed: false,
  rating: null, review_count: 0, menu: [], ...overrides,
});

const rank = (text, venues, ai) => Array.from(rankVenues(venues, ai ? mergeIntent(text, ai) : localIntent(text), text));
const budget = 'Kötekli’de en fazla 150 TL’ye kahve içmek istiyorum.';
const eligible = cafe({ id: 'good', name: 'Mavi Masa', menu: [{ name: 'Ekstra Shot Espresso', category: null, price: 15 }, { name: 'Latte', category: null, price: 125 }] });
const expensive = cafe({ id: 'high', name: 'Beyaz Masa', menu: [{ name: 'Ekstra Shot Espresso', category: null, price: 15 }, { name: 'Latte', category: null, price: 175 }] });
const wrongArea = cafe({ ...eligible, id: 'far', name: 'Uzak Masa', location: 'Bodrum, Muğla' });
const duplicate = cafe({ ...eligible, id: 'dup', menu: [] });
const budgetResults = rank(budget, [eligible, expensive, wrongArea, duplicate]);
assert.deepEqual(budgetResults.map(item => item.id), ['good']);
assert.match(budgetResults[0].reason, /Latte · 125 TL/);
assert.equal(budgetResults[0].partial, false);
assert.doesNotMatch(budgetResults[0].reason, /Ekstra|15 TL/);
assert.equal(rank('Ankara’da kafe arıyorum.', [eligible]).length, 0);
assert.equal(localIntent('Kahve için bütçem 150').maxPrice, 150);
assert.equal(localIntent('Kahveye 150 lirayı geçmesin').maxPrice, 150);

const vibe = 'Sakin ama renkli bir yere gitmek istiyorum.';
const vibeFallback = rank(vibe, [eligible]);
assert.equal(vibeFallback[0].partial, true);
assert.deepEqual(Array.from(vibeFallback[0].unconfirmed), ['sakin ortam', 'renkli ortam']);
assert.match(vibeFallback[0].reason, /Katalogda kayıtlı kafe/);
const colorful = cafe({ id: 'color', name: 'Renkli Köşe', description: 'Renkli dekoru olan kafe.' });
assert.deepEqual(rank(vibe, [eligible, colorful]).map(item => item.id), ['color', 'good']);
assert.deepEqual(Array.from(rank(vibe, [colorful])[0].unconfirmed), ['sakin ortam']);
const loud = cafe({ id: 'loud', name: 'Sesli Kafe', description: 'Gürültülü ve renkli bir ortam.' });
assert.equal(rank(vibe, [loud]).length, 0);
assert.equal(rank(vibe + ' 100 TL bütçem var.', [duplicate]).length, 0);
const quiet = cafe({ ...eligible, description: 'Sakin ve renkli dekorlu bir ortam.' });
assert.equal(rank(vibe, [quiet])[0].partial, false);

const wifi = 'Kötekli’de Wi-Fi olan bir kafe.';
const unverified = rank(wifi, [eligible]);
assert.equal(unverified[0].partial, true);
assert.ok(unverified[0].unconfirmed.includes('Wi‑Fi'));
assert.equal(rank(wifi, [cafe({ ...eligible, has_wifi: false })]).length, 0);
assert.equal(rank(wifi, [cafe({ ...eligible, has_wifi: true }), duplicate]).length, 1);
assert.equal(rank('Mavi Masa', [eligible, expensive])[0].id, 'good');
assert.equal(mergeIntent(wifi, { area: 'Bodrum', venueName: 'Uydurma' }).venueName, null);
assert.equal(rank('Kötekli’de kafe', [cafe({ id: 'test', name: 'MEKSO Test Cafe' })]).length, 0);
console.log('PASS: verified mood, honest unknowns, exact budget, area, test venue exclusion and duplicate suppression');
