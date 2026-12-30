// Lancer : node tests/test_composer.mjs (univers inventés ; comparé à l'énumération complète)
import assert from 'node:assert'; import { createRequire } from 'node:module';
const rq = createRequire(import.meta.url), ECO = rq('../docs/econometrie.js'), { composer } = rq('../docs/plans.js');
let g = 11; const u = () => (g = (g * 16807) % 2147483647) / 2147483647, som = a => a.reduce((s, v) => s + v, 0);
let pire = 0;
for (let essai = 0; essai < 7; essai++) {
  // 0, 1 = détenus (0 très agité) ; 2-7 = fonds ; 8-13 = actions, trois secteurs. Risque = marché + style + propre
  const n = 14, fnb = [...Array(n).keys()].map(i => i === 1 || (i >= 2 && i < 8)), bm = fnb.map((f, i) => i === 0 ? 2 : f ? 0.2 + u() : 0.6 + u()), bs = fnb.map((f, i) => i === 0 ? 1 : (u() - 0.5) * 1.5), pr = fnb.map((f, i) => i === 0 ? 0.5 : f ? 0.05 : 0.15 + 0.2 * u());
  const S = bm.map((a, i) => bm.map((b, j) => 0.0225 * a * b + 0.0064 * bs[i] * bs[j] + (i === j ? pr[i] ** 2 : 0))), mu = bm.map((b, i) => 0.03 + 0.05 * b + (fnb[i] || i === 0 ? 0 : 0.03 * u())), dep = fnb.map((_, i) => i === 0 ? 0.6 : i === 1 ? 0.4 : 0);
  const point = w => ECO.point(S, mu, w), base = { S, mu, rf: 0.03, dep, lo: dep.map(v => v / 2), hi: fnb.map((f, i) => i === 1 ? 1 : i === 0 ? 0.6 : f ? 0.2 : 0.1), fnb, secteur: fnb.map((_, i) => 's' + i % 3), c: 0, change: 0.4, actMax: 0.6, q0: point(dep), point, optParts: ECO.optParts,
    facs: [{ b: bm, b0: som(bm.map((v, i) => v * dep[i])) }, { b: bs, b0: Math.abs(som(bs.map((v, i) => v * dep[i]))) }] };
  const neuf = [...Array(12).keys()].map(i => i + 2), r = composer({ ...base, neuf, nf: 2, na: 2 });
  assert.equal(r.fonds.length, 2); assert.equal(r.actions.length, 2); assert.notEqual(r.actions[0] % 3, r.actions[1] % 3, 'une action par secteur');
  assert(Math.abs(som(r.q.w) - 1) < 1e-6); r.q.w.forEach((v, i) => assert(v >= base.lo[i] - 1e-6 && v <= base.hi[i] + 1e-6, `bornes ${i} ${v}`)); assert(som(r.q.w.map((v, i) => Math.max(0, v - dep[i]))) <= 0.4 + 1e-6, 'part changée');
  r.facs.forEach(f => assert(f <= 1.001, 'un risque coché n’augmente pas'));
  // énumération : toutes les paires de fonds × paires d'actions
  let m = -1e9; for (let a = 2; a < 8; a++) for (let b = a + 1; b < 8; b++) for (let c = 8; c < 14; c++) for (let d = c + 1; d < 14; d++) { if (c % 3 === d % 3) continue; const z = composer({ ...base, neuf: [a, b, c, d], nf: 2, na: 2 }); if (z) m = Math.max(m, z.note); }
  pire = Math.max(pire, m - r.note);
  const dv = composer({ ...base, neuf, but: 'divers', change: 0.8, lo: dep.map(() => 0) }), sm = composer({ ...base, neuf, change: 0.8, lo: dep.map(() => 0) }); assert(dv.conc <= sm.conc + 0.01, 'plus diversifié'); assert(dv.conc < 0.2);
  const libre = composer({ ...base, neuf }); assert(libre.fonds.length <= 4 && libre.actions.length <= 4); assert(libre.note >= -1e-6, 'jamais pire qu’aujourd’hui');
  assert.equal(composer({ ...base, neuf, nf: 0, na: 0 }).fonds.length, 0);
  // argent disponible seulement : rien n'est vendu
  const cash = composer({ ...base, neuf, nf: 1, na: 1, dep: dep.map(v => v * 0.8), lo: dep.map(v => v * 0.8), c: 0.2, change: 0 }); assert(cash.q.w.every((v, i) => v >= dep[i] * 0.8 - 1e-6)); assert(Math.abs(som(cash.q.w) - 1) < 1e-6);
}
assert(pire < 0.05, `écart à la meilleure combinaison : ${pire}`);
console.log('composer : OK (écart maximal à l’énumération', pire.toFixed(3) + ')');
