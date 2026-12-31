// Lancer : node tests/test_ventes.mjs (titres inventés)
import assert from 'node:assert'; import { createRequire } from 'node:module';
const V = createRequire(import.meta.url)('../docs/ventes.js'), so = a => a.reduce((x, y) => x + y, 0);
// FNB calme, action chère et très volatile, petite action perdante, obligations
const vol = [0.14, 0.70, 0.60, 0.06], mu = [0.08, 0.09, 0.05, 0.04], cor = [[1, .5, .4, .1], [.5, 1, .3, 0], [.4, .3, 1, 0], [.1, 0, 0, 1]];
const point = w => ({ w, r: so(w.map((v, i) => v * mu[i])), s: Math.sqrt(so(w.map((a, i) => so(w.map((b, j) => a * b * vol[i] * vol[j] * cor[i][j]))))) });
const W = [0.88, 0.09, 0.03, 0], q = point(W), ri = i => W[i] * so(W.map((b, j) => b * vol[i] * vol[j] * cor[i][j])) / q.s ** 2;
const titres = [{ t: 'FNB', fnb: true, tenu: true, dest: true, plaf: 1 }, { t: 'CHER', tenu: true, decote: 80, plaf: 0.1 }, { t: 'PERTE', tenu: true, decote: -5, plaf: 0.1 }, { t: 'OBL', fnb: true, dest: true, plaf: 0.2 }].map((x, i) => ({ ...x, w: W[i], risque: ri(i) }));
const go = (lots, sur = {}) => V.plan({ titres, T: 10000, rf: 0.03, max: 0.1, point, S: cor.map((l, i) => l.map((c, j) => c * vol[i] * vol[j])), mu, taux: 0.4, lots: [{ t: 'FNB', c: 'celi', v: 8800, g: 0.1 }, ...lots], ...sur }), n = (p, t) => p.ventes.find(x => x.t === t);
let p = go([{ t: 'CHER', c: 'celi', v: 450, g: 0.5 }, { t: 'CHER', c: 'nonreg', v: 450, g: 0.5 }, { t: 'PERTE', c: 'celi', v: 300, g: -0.4 }], { gardes: ['PERTE'] });
assert.deepEqual(n(p, 'CHER').lots.map(l => [l.c, Math.round(l.v)]), [['celi', 450]], 'compte à l’abri vendu en premier'); assert.equal(p.fisc.net, 0);
assert(p.q.s < p.q0.s && p.dsh > 0 && Math.abs(so(p.q.w) - 1) < 1e-9); assert(!n(p, 'PERTE'), 'titre gardé');
assert(Math.abs(so(p.achats.celi.map(a => a.v)) - 450) < 1e-6 && p.achats.celi.length <= 3 && Object.keys(p.achats).length === 1, 'racheté dans le même compte');
// tout en non enregistré : le perdant compense le gain (450 × 0,5 = 225 de gain)
titres[2].risque = 0.03;   // sans autre défaut que d'être à perte
p = go([{ t: 'CHER', c: 'nonreg', v: 900, g: 0.5 }, { t: 'PERTE', c: 'nonreg', v: 300, g: -0.9 }]);
assert.deepEqual(n(p, 'PERTE').raisons, ['compense']); assert(Math.abs(n(p, 'PERTE').lots[0].v - 250) < 1e-6, 'juste assez'); assert(Math.abs(p.fisc.net) < 1e-6);
p = go([{ t: 'CHER', c: 'nonreg', v: 900, g: 0.5 }, { t: 'PERTE', c: 'nonreg', v: 300, g: -0.4 }]); assert(Math.abs(p.fisc.net - 105) < 1e-6, 'perte insuffisante : le gain restant est dit');
p = go([{ t: 'CHER', c: 'nonreg', v: 900, g: 0.5 }, { t: 'PERTE', c: 'celi', v: 300, g: -0.9 }]); assert(!n(p, 'PERTE') && Math.abs(p.fisc.net - 225) < 1e-6, 'une perte dans un CELI ne compense rien');
p = go([{ t: 'CHER', c: 'nonreg', v: 900, g: null }]); assert.deepEqual(p.fisc.inconnus, ['CHER']);
assert(!p.achats.nonreg.some(a => a.t === 'CHER'));
assert.equal(go([{ t: 'CHER', c: 'celi', v: 900, g: 0 }], { gardes: ['CHER', 'PERTE'] }), null);
const L = (...a) => V.limite(new Date(...a, 12)); assert.deepEqual(L(2026, 11, 30), { jour: '2026-12-30', passe: false, an: 2026 }); assert.deepEqual(L(2026, 11, 31), { jour: '2026-12-30', passe: true, an: 2027 });
assert.equal(L(2027, 11, 5).jour, '2027-12-30'); assert.equal(L(2028, 11, 5).jour, '2028-12-28'); assert.equal(L(2026, 5, 1), null);
// objectif : moins de risque ET autant de rendement quand un bon titre existe
{ const v2 = [...vol, 0.16], m2 = [...mu, 0.13], c2 = [...cor.map((l, i) => [...l, i === 3 ? 0 : 0.3]), [.3, .3, .3, 0, 1]], P = w => ({ w, r: so(w.map((v, i) => v * m2[i])), s: Math.sqrt(so(w.map((a, i) => so(w.map((b, j) => a * b * v2[i] * v2[j] * c2[i][j]))))) });
  const T2 = [...titres, { t: 'STAR', et: true, dest: true, plaf: 0.1, w: 0, risque: 0 }], base = { titres: T2, T: 10000, rf: 0.03, max: 0.1, point: P, S: c2.map((l, i) => l.map((c, j) => c * v2[i] * v2[j])), mu: m2, taux: 0.4 };
  const a = V.plan({ ...base, lots: [{ t: 'FNB', c: 'celi', v: 8800, g: 0 }, { t: 'CHER', c: 'celi', v: 900, g: 0.5 }] }), b = V.plan({ ...base, lots: [{ t: 'FNB', c: 'celi', v: 8800, g: 0 }, { t: 'CHER', c: 'nonreg', v: 900, g: 0.5 }] });
  assert(a.q.s < a.q0.s && a.q.r >= a.q0.r - 1e-6, 'moins de risque, pas moins de rendement'); assert(a.achats.celi.some(x => x.t === 'STAR')); assert(a.q.w.every((x, i) => i === 0 || x <= T2[i].plaf + 1e-9 || x <= T2[i].w));
  assert.equal(a.fisc.impot, 0); assert(Math.abs(b.fisc.impot - 225 * 0.2) < 1e-6, 'moitié du gain au taux marginal'); assert(b.q.r < P(b.q.w).r, 'impôt retiré du rendement'); }
// titre à 70 % : l'argent ne rentre pas dans deux actions plafonnées à 10 % ; la vente doit rester proposée
{ const vo = [0.7, 0.14, 0.25, 0.25, 0.25, 0.25, 0.25], m2 = [0.09, 0.08, 0.13, 0.13, 0.12, 0.12, 0.12], S2 = vo.map((a, i) => vo.map((b, j) => a * b * (i === j ? 1 : 0.2))), pt = w => ({ w, r: so(w.map((v, i) => v * m2[i])), s: Math.sqrt(so(w.map((a, i) => so(w.map((b, j) => a * b * S2[i][j]))))) });
  const T2 = vo.map((_, i) => ({ t: 'T' + i, w: [0.7, 0.3][i] || 0, fnb: i === 1, tenu: i < 2, risque: [0.95, 0.05][i] || 0, et: i > 1, decote: i ? -10 : 80, plaf: i === 1 ? 0.3 : 0.1, dest: i > 0 }));
  const x = V.plan({ titres: T2, lots: [{ t: 'T0', c: 'celi', v: 700, g: null }, { t: 'T1', c: 'celi', v: 300, g: null }], T: 1000, rf: 0.03, max: 0.1, point: pt, S: S2, mu: m2 });
  assert(x && x.ventes[0].t === 'T0' && x.q.s < x.q0.s && Math.abs(so(x.achats.celi.map(a => a.v)) - 350) < 1, 'gros titre'); }
console.log('ventes : OK');
