// Lancer : node tests/test_telegram.mjs (titres inventés)
import assert from 'node:assert';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../docs/telegram.js');
const l = T.liste([{ t: 'ZZZ.TO', q: 12, w: 0.5 }, { t: 'AAA' }, { t: 'ZZZ.TO', q: 3 }]);
assert.deepEqual(l, ['AAA', 'ZZZ.TO']);
assert.equal(T.texte(l), 'titres AAA ZZZ.TO');                       // jamais de quantité ni de montant
assert.ok(T.lien(l).startsWith('tg://resolve?domain=') && T.lien(l).endsWith('titres%20AAA%20ZZZ.TO'));
assert.equal(T.ecart(l, 'AAA ZZZ.TO'), null);
assert.equal(T.ecart([], null), null);
assert.equal(T.ecart(l, null).nouveau, true);
assert.deepEqual(T.ecart(l, 'AAA BBB'), { nouveau: false, plus: ['ZZZ.TO'], moins: ['BBB'] });
console.log('telegram : ok');
