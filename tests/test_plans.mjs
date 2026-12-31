// Lancer : node tests/test_plans.mjs (titres inventés)
import assert from 'node:assert'; import { createRequire } from 'node:module';
const { proposer, choisir, partsRisque, doses, apports } = createRequire(import.meta.url)('../docs/plans.js');
// 0 = gros titre détenu très agité ; 1-3 = ★ (1 et 2 même secteur) ; 4 = action non ★ ; 5 = fonds calme
const s = [0.6, 0.3, 0.28, 0.25, 0.2, 0.12], mu = [0.12, 0.14, 0.13, 0.12, 0.07, 0.07], S = s.map((a, i) => s.map((b, j) => a * b * (i === j ? 1 : 0.3)));
const point = w => ({ w, r: w.reduce((t, v, i) => t + v * mu[i], 0), s: Math.sqrt(w.reduce((t, v, i) => t + v * w.reduce((u, x, j) => u + x * S[i][j], 0), 0)) });
const poids = a => { const t = a.reduce((x, y) => x + y, 0); return a.map((v, i) => i ? v : 1 - t); }, act = [1, 1, 1, 1, 1, 0];
const cands = [{ i: 1, et: true, sect: 'A', plaf: 0.1 }, { i: 2, et: true, sect: 'A', plaf: 0.1 }, { i: 3, et: true, sect: 'B', plaf: 0.1 }, { i: 4, et: false, sect: 'C', plaf: 0.1 }, { i: 5, fnb: true, plaf: 0.2 }];
const base = { cands, budget: 0.4, poids, point, rf: 0.03, act, actMax: 1, q0: point([1, 0, 0, 0, 0, 0]) }, L = proposer(base), P = Object.fromEntries(L.map(p => [p.k, p]));
assert.deepEqual(L.map(p => p.k), ['divers', 'valeur', 'deux']);
for (const p of L) { const ids = p.achats.map(x => x.i); assert(!(ids.includes(1) && ids.includes(2)), 'une action par secteur'); assert(p.achats.length <= 4 && p.achats.every(x => x.v <= cands.find(c => c.i === x.i).plaf + 1e-9)); assert(p.achats.reduce((t, x) => t + x.v, 0) <= 0.4 + 1e-9); assert(p.q.s < base.q0.s); }
assert(P.valeur.achats.every(x => cands.find(c => c.i === x.i).et), 'seulement des ★'); assert(P.divers.achats.every(x => x.i === 5), 'des fonds');
assert(P.deux.achats.some(x => x.i === 5) && P.deux.achats.some(x => x.i <= 3));
// aucune ★ : seul le plan de diversification reste ; pas de budget : rien
assert.deepEqual(proposer({ ...base, cands: cands.slice(3) }).map(p => p.k), ['divers']); assert.deepEqual(proposer({ ...base, budget: 0 }), []);
// déjà le meilleur portefeuille possible : aucun plan inventé
assert.deepEqual(proposer({ ...base, cands: [cands[3]], q0: { r: 0.2, s: 0.01 } }), []);
assert(Math.abs(partsRisque(S, [0.5, 0.5, 0, 0, 0, 0]).reduce((a, b) => a + b) - 1) < 1e-12);
// deux titres à alléger possibles : garder celui qui donne moins de risque sans perdre de rendement
const d0 = [0.5, 0, 0, 0, 0.5, 0], vend = k => a => { const t = a.reduce((x, y) => x + y, 0); return a.map((v, i) => v + d0[i] - (i === k ? t : 0)); }, q1 = point(d0);
const M = choisir([{ src: 'gros', budget: 0.25, poids: vend(0) }, { src: 'calme', budget: 0.25, poids: vend(4) }], { ...base, q0: q1 }); assert(M.length === 3 && M.find(p => p.k === 'divers').src === 'gros');
// montants des titres cochés : même secteur = une place partagée, titre agité = moins, titre qui répète un autre = repéré
{ const T = (i, sect, x = {}) => ({ i, sect, vol: s[i], plaf: 0.1, ...x }), b = { n: 6, rf: 0.03, q0: point([1, 0, 0, 0, 0, 0]), point, poids, budget: 0.4 };
  const a = doses({ ...b, titres: [T(1, 'A'), T(2, 'A'), T(3, 'B')] }), cap = [0.1 * 0.25 / 0.3, 0.1 * 0.25 / 0.28, 0.1];
  assert(a[0] / cap[0] + a[1] / cap[1] <= 1 + 1e-9 && a.every(v => v >= 0.02 - 1e-9), 'secteur partagé'); assert(a[2] > a[0] + 0.02 && a[2] > a[1] + 0.02, 'montants différents');
  assert(doses({ ...b, titres: [T(1, 'A')] })[0] < 0.1, 'agité = moins'); assert.deepEqual(doses({ ...b, titres: [] }), []);
  const c = doses({ ...b, budget: 0.05, titres: [T(1, 'A'), T(3, 'B')] }); assert(c[0] + c[1] <= 0.05 + 1e-9);
  // jumeau : 2 devient une copie de 1 → n'apporte rien ; un vrai diversifiant apporte
  const S2 = S.map(l => [...l]); for (let j = 0; j < 6; j++) { S2[2][j] = S[1][j]; S2[j][2] = S[j][1]; } S2[2][2] = S2[1][2] = S2[2][1] = S[1][1]; const m2 = [...mu]; m2[2] = mu[1];
  const pt = w => ({ w, r: w.reduce((t, v, i) => t + v * m2[i], 0), s: Math.sqrt(w.reduce((t, v, i) => t + v * w.reduce((u, x, j) => u + x * S2[i][j], 0), 0)) });
  const L2 = apports({ ...b, q0: pt([1, 0, 0, 0, 0, 0]), point: pt, titres: [T(1, 'A'), T(2, 'A')], a: [0.05, 0.05] }); assert(L2.every(x => Math.abs(x.gain) < 1e-9 && x.role === 'rien'), 'jumeaux');
  assert(apports({ ...b, titres: [T(1, 'A'), T(5, null, { fnb: true })], a: [0.05, 0.2] })[1].role === 'div');
  // facteur : un titre qui augmente une exposition reçoit moins
  const B = [[0, 0, 0, 12, 0, 0]], d = doses({ ...b, B, titres: [T(1, 'A'), T(3, 'B')] }); assert(d[1] < a[2] - 0.02, 'facteur'); }
console.log('plans : OK');
