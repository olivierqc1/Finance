// Lancer : node tests/test_plans.mjs (titres inventés)
import assert from 'node:assert'; import { createRequire } from 'node:module';
const { proposer, choisir, partsRisque } = createRequire(import.meta.url)('../docs/plans.js');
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
console.log('plans : OK');
