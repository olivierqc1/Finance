// Lancer : node tests/test_reserves.mjs
import assert from 'node:assert'; import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('../docs/reserves.js'), pres = (a, b, e = 1e-6) => assert(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
// à la main : 10 ans de production, marge 1 000 $, impôt 30 %, 5 % réel
const d = { p: 1, c: 2000, g: 3000, res: 10 / 0.9, rsc: 0, net: 100 }; let v = 100; for (let t = 0; t < 10; t++) v += 700 / 1.05 ** (t + 0.5);
pres(R.valeur(d, 3000, 0.05, false), v); pres(R.valeur(d, 3000, 0.05, true), v);
// les redevances baissent avec l'or : 5 % de 100 $
pres((R.valeur(d, 3000, 0.05) - R.valeur(d, 2900, 0.05)) / (v - 100), 0.095);
for (const tk of Object.keys(R.DONNEES)) { const a = R.analyser(tk, 3570, 30000, 0.097), cap = 30000;
  pres(R.valeur(a.d, a.implHaut, a.taux, false), cap, 1e-4); pres(R.valeur(a.d, a.implBas, a.taux, true), cap, 1e-4);
  assert(a.table.every((x, i, l) => !i || (x.bas > l[i - 1].bas && x.haut > l[i - 1].haut)), 'croît avec l’or'); assert(a.d.src.length); }
assert.equal(R.analyser('FNV.TO', 3570, 1, 0.09), null); assert(Math.abs(R.once(324.24, '2026-12-29') - 3570) < 25);
console.log('réserves : OK');
