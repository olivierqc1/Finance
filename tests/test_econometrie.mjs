// Tests des calculs de l'onglet Économétrie (node tests/test_econometrie.mjs)
import { createRequire } from 'module';
import assert from 'assert';
const ECO = createRequire(import.meta.url)('../docs/econometrie.js');
let g = 1; const alea = () => { g = (g * 16807) % 2147483647; return g / 2147483647; };
const norm = () => Math.sqrt(-2 * Math.log(alea())) * Math.cos(2 * Math.PI * alea());
const proche = (a, b, tol, m) => assert(Math.abs(a - b) < tol, `${m} : ${a} vs ${b}`);

// MCO : retrouve a et b connus
const x = Array.from({ length: 400 }, () => 0.02 * norm()), y = x.map(v => 0.001 + 1.3 * v + 0.01 * norm());
const m = ECO.mco(y, x);
proche(m.b, 1.3, 0.08, 'bêta'); proche(m.a, 0.001, 0.0015, 'alpha'); assert(m.r2 > 0.7 && m.nw_b > 0 && m.L >= 4);

// Statistiques : la normale passe Jarque-Bera, rendement annualisé cohérent
const s = ECO.stats(Array.from({ length: 500 }, () => 0.002 + 0.02 * norm()));
assert(s.p_jb > 0.01, 'JB'); proche(s.vol, 0.02 * Math.sqrt(52), 0.02, 'vol');
proche(ECO.phi(1.96), 0.975, 1e-3, 'phi');

// Inverse et simplexe
const A = [[4, 1], [1, 3]], Ai = ECO.inverse(A);
proche(Ai[0][0], 3 / 11, 1e-12, 'inverse'); assert(ECO.inverse([[1, 2], [2, 4]]) === null);
const w = ECO.simplexe([0.5, 0.9, -0.2]); proche(w.reduce((a, b) => a + b), 1, 1e-12, 'simplexe'); assert(w.every(v => v >= 0));

// Frontière : variance minimale long-only = solution analytique quand elle est positive
const S = [[0.04, 0.006, 0.002], [0.006, 0.09, 0.01], [0.002, 0.01, 0.0625]], mu = [0.06, 0.1, 0.08];
const Fl = ECO.frontiere(S, mu, 0.02, false), Fc = ECO.frontiere(S, mu, 0.02, true);
Fc.minvar.w.forEach((v, i) => proche(Fl.minvar.w[i], v, 1e-4, 'minvar'));
proche(Fc.tangent.w.reduce((a, b) => a + b), 1, 1e-12, 'tangente');
assert(Fl.tangent.s > 0 && (Fl.tangent.r - 0.02) / Fl.tangent.s <= (Fc.tangent.r - 0.02) / Fc.tangent.s + 1e-6, 'Sharpe long-only ≤ sans contrainte');
for (let i = 1; i < Fl.pts.length; i++) assert(Fl.pts[i].r >= Fl.pts[i - 1].r - 1e-9);

// Ledoit-Wolf : delta entre 0 et 1, matrice symétrique
const X = [0, 1, 2].map(() => Array.from({ length: 60 }, () => 0.02 * norm()));
const C = ECO.covariance(X, true); assert(C.delta >= 0 && C.delta <= 1); proche(C.S[0][1], C.S[1][0], 1e-15, 'symétrie');
console.log('test_econometrie : OK');

// APT : régression multiple retrouve des expositions connues
{
  const f1 = Array.from({ length: 300 }, () => 0.02 * norm()), f2 = Array.from({ length: 300 }, () => 0.01 * norm());
  const y = f1.map((v, i) => 0.0005 + 0.9 * v - 0.6 * f2[i] + 0.005 * norm());
  const r = ECO.mcoMulti(y, [f1, f2]);
  proche(r.b[1], 0.9, 0.05, 'APT b1'); proche(r.b[2], -0.6, 0.1, 'APT b2'); assert(r.p[1] < 0.01 && r.r2aj <= r.r2);
  const m1 = ECO.mco(y, f1), r1 = ECO.mcoMulti(y, [f1]);
  proche(r1.b[1], m1.b, 1e-10, 'cohérence MCO simple'); proche(r1.se[1], m1.nw_b, 1e-10, 'cohérence Newey-West');
  console.log('test APT : OK');
}

// Cibles : même risque → rendement ≥ actuel ; même rendement → risque ≤ actuel
{
  const S = [[0.04, 0.006, 0.002], [0.006, 0.09, 0.01], [0.002, 0.01, 0.0625]], mu = [0.06, 0.1, 0.08];
  const F = ECO.frontiere(S, mu, 0.02, false), act = ECO.point(S, mu, [0.1, 0.2, 0.7]), C = ECO.cibles(F, S, mu, act);
  assert(C.risque.r >= act.r - 1e-9 && Math.abs(C.risque.s - act.s) < 0.003, 'même risque');
  assert(C.rendement.s <= act.s + 1e-9 && Math.abs(C.rendement.r - act.r) < 0.002, 'même rendement');
  console.log('test cibles : OK');
}

// Diversification : un actif peu corrélé réduit la volatilité, un clone non
{
  const rp = Array.from({ length: 150 }, () => 0.002 + 0.04 * norm());
  const peu = Array.from({ length: 150 }, () => 0.002 + 0.01 * norm()), clone = rp.map(v => v * 1.01);
  const L = ECO.diversifier(rp, [{ tk: 'PEU', r: peu }, { tk: 'CLONE', r: clone }], 0.01);
  assert(L.length === 1 && L[0].tk === 'PEU' && L[0].volApres < L[0].volAvant && L[0].x > 0, 'diversifier');
  console.log('test diversifier : OK');
}

// Idées : à potentiel égal, le moins corrélé gagne ; à corrélation égale, le plus sous-évalué gagne
{
  const rm = Array.from({ length: 150 }, () => 0.002 + 0.02 * norm()), rp = rm.map(v => v * 1.2 + 0.01 * norm());
  const indep = Array.from({ length: 150 }, () => 0.002 + 0.02 * norm()), lie = rm.map(v => v + 0.005 * norm());
  const I = ECO.idees(rp, rm, [{ tk: 'LIE', r: lie, pot: 30, ke: 8 }, { tk: 'INDEP', r: indep, pot: 30, ke: 8 }, { tk: 'CHER', r: indep, pot: -40, ke: 8 }], 0.03);
  assert(I[0].tk === 'INDEP' && I.findIndex(d => d.tk === 'CHER') > I.findIndex(d => d.tk === 'INDEP'), 'idees');
  console.log('test idees : OK');
}

// Attribution : la somme des parts = le mouvement total, et un facteur connu est retrouvé
{
  const f1 = Array.from({ length: 120 }, () => 0.02 * norm()), y = f1.map(v => 1.5 * v + 0.004 * norm());
  const reg = ECO.mcoMulti(y, [f1]), A = ECO.attribution(y, [f1], reg, 13);
  proche(A.alpha + A.contrib[0] + A.residu, A.total, 1e-12, 'attribution somme');
  assert(Math.abs(A.contrib[0]) > Math.abs(A.residu), 'facteur dominant');
  console.log('test attribution : OK');
}

// Moment : RSI bas après une série de baisses, rebond détecté
{
  const r = [...Array(30).fill(0.005), ...Array(12).fill(-0.03), 0.02, 0.02, 0.01, 0.01];
  const m = ECO.moment(r);
  assert(m.rsi < 50 && m.m4 > 0 && m.m13 < 0 && m.vsMM40 < 0, 'moment');
  console.log('test moment : OK');
}

// ---------- hors échantillon ----------
{
  const T = 400, n = () => norm();
  const M = Array.from({ length: T }, () => 0.002 + 0.02 * n());
  const A = M.map(m => 0.001 + 1.2 * m + 0.03 * n()), B = M.map(m => 0.0005 + 0.3 * m + 0.005 * n()), C = M.map(() => null);
  const res = ECO.horsEchantillon([A, B, C], M, 0.02, {
    egal: (S, mu, d) => d.map(() => 1 / d.length),
    minvar: (S, mu) => ECO.frontiere(S, mu, 0.02, false, 10).minvar.w }, [1, 1, 1], 104, 13);
  assert(res.out.egal.length > 200 && res.out.egal.length === res.out.minvar.length, 'longueurs');
  // la variance minimale réalisée hors échantillon doit être plus faible que 50/50 (B est bien moins risqué)
  assert(ECO.ecart(res.out.minvar) < ECO.ecart(res.out.egal), 'minvar hors échantillon');
  const pl = ECO.plafonner([0.7, 0.2, 0.1], [0.3, 1, 1]); proche(pl[0], 0.3, 1e-9, 'plafond'); proche(pl.reduce((a, b) => a + b), 1, 1e-9, 'somme');
  const st = ECO.sharpeTest(A.map(v => v - 0.0004), A.map(v => v - 0.0004)); proche(st.z, 0, 1e-9, 'sharpe égal');
  const nw = ECO.moyNW(Array.from({ length: 300 }, () => 0.01 + 0.001 * n())); assert(nw.p < 0.001, 'moyenne NW');
  console.log('test hors échantillon : OK');
}

// ---------- Chow + étude d'événements ----------
{
  const n = 300, x = Array.from({ length: n }, () => 0.02 * norm());
  const y = x.map((v, i) => (i < 150 ? 0.5 : 1.8) * v + 0.01 * norm()), y0 = x.map(v => 1.0 * v + 0.01 * norm());
  assert(ECO.chow(y, x).p < 0.01, 'rupture détectée'); assert(ECO.chow(y0, x).p > 0.01, 'pas de rupture');
  // titres avec retour à la moyenne marqué : le signal doit donner un rendement futur positif et significatif
  const M = Array.from({ length: 520 }, () => 0.002 + 0.02 * norm());
  const S = Array.from({ length: 40 }, () => { let choc = 0; return M.map((m, t) => { const e = 0.03 * norm(); const v = m + e - 0.08 * choc; choc = 0.92 * choc + e; return v; }); });
  const st = ECO.signalTest(S, M); assert(st && st.m > 0 && st.t > 1.5, 'signal retour à la moyenne ' + JSON.stringify(st));
  console.log('test chow / signal : OK');
}

// ---------- optimisation sous contraintes de facteurs ----------
{
  const S = [[0.04, 0.01, 0.0], [0.01, 0.03, 0.0], [0.0, 0.0, 0.02]], mu = [0.10, 0.08, 0.05];
  const B = [[1.5, 0.2, -0.1]];                       // exposition au facteur : forte pour l'actif 0
  const libre = ECO.optFacteurs(S, mu, B, [null], 1, [1, 1, 1]), lim = ECO.optFacteurs(S, mu, B, [0.3], 1, [1, 1, 1]);
  const ex = w => B[0].reduce((s, v, i) => s + v * w[i], 0);
  assert(ex(libre) > 0.35, 'sans limite, exposition élevée ' + ex(libre)); assert(Math.abs(ex(lim)) <= 0.32, 'limite respectée ' + ex(lim));
  proche(lim.reduce((a, b) => a + b), 1, 1e-6, 'somme 1'); assert(lim.every(v => v >= -1e-9));
  console.log('test optimisation facteurs : OK');
}

{ // facteurDcf = facteur() de valorisation.py
  const proche = (a, b, e) => { if (Math.abs(a - b) > e) throw new Error(`${a} ≠ ${b}`); };
  proche(ECO.facteurDcf(0.134, 0.109), 18.75046610039798, 1e-6);
  console.log('test DCF prudent : OK');
}

// Projection détaillée du DCF : même total que la formule condensée
{ const p = ECO.projection(100, 0.12, 0.099); proche(p.total, 100 * ECO.facteurDcf(0.12, 0.099), 1e-6, 'projection DCF'); assert.equal(p.l.length, 10); proche(p.l[9].g, 0.025, 1e-9, 'croissance finale'); }
console.log('projection DCF : OK');

// Simulateur : répartition par tranches. Bornes, plafonds, somme, et proche de l'optimum analytique
{ const S = [[0.04, 0.01, 0], [0.01, 0.02, 0], [0, 0, 0.01]], mu = [0.08, 0.06, 0.04], w0 = [0.8, 0, 0], o = { S, mu, lo: w0, hi: [1, 0.1, 0.2], dep: w0, pas: 0.02 };
  const w = ECO.optParts({ ...o, lam: 50 }); proche(w.reduce((a, b) => a + b), 1, 1e-9, 'somme'); assert(w.every((v, i) => v >= w0[i] - 1e-9 && v <= o.hi[i] + 1e-9)); proche(w[2], 0.2, 1e-9, 'prudent : obligations au plafond');
  proche(ECO.optParts({ ...o, lam: 0.001 })[0], 1, 1e-9, 'audacieux : tout dans le plus rentable');
  const l = ECO.optParts({ S, mu, lo: [0, 0, 0], hi: [1, 1, 1], dep: [1, 0, 0], pas: 0.005, lam: 1e4 }), a = ECO.optLong(S, mu, 0); proche(ECO.point(S, mu, l).s, ECO.point(S, mu, a).s, 1e-4, 'variance minimale');
  assert.equal(ECO.optParts({ ...o, hi: [0.8, 0.1, 0.05], lam: 1 }), null);
  assert(ECO.optParts({ ...o, hi: [1, 1, 1], lam: 0.1, buts: [{ b: [1, 1, 0], p: 1 }] })[2] > 0.19, 'but : réduire un facteur');
  const g = ECO.optParts({ ...o, hi: [1, 1, 1], lam: 50, groupes: [{ b: [0, 0, 1], max: 0.1 }] }); assert(g[2] <= 0.1 + 1e-9);
  console.log('simulateur : OK'); }

{ // financer : l'argent disponible d'abord, puis une vente ; jamais plus que ce qu'on a
  const score = w => -w[0], so = w => w.reduce((a, b) => a + b, 0), dep = [0.5, 0.42, 0], c = 0.08;
  let f = ECO.financer({ dep, achats: [0, 0, 0.08], c, score }); assert(!f.ventes.length && f.reste < 1e-9); proche(f.w[0], 0.5, 1e-9, 'rien vendu'); proche(so(f.w), 1, 1e-9, 'somme');
  f = ECO.financer({ dep, achats: [0, 0, 0.04], c, score }); proche(f.reste, 0.04, 1e-9, 'reste'); proche(so(f.w), 1, 1e-9, 'somme');
  f = ECO.financer({ dep, achats: [0, 0, 0.10], c, score }); assert(f.ventes.length === 1 && f.ventes[0].i === 0); proche(f.ventes[0].v, 0.02, 1e-9, 'vente'); proche(so(f.w), 1, 1e-9, 'somme');
  f = ECO.financer({ dep, achats: [0, 0, 0.10], c, score, source: 1 }); assert(f.ventes[0].i === 1, 'titre choisi');
  f = ECO.financer({ dep: [0.05, 0.05, 0], achats: [0, 0, 0.98], c: 0.9, score }); assert(f.ventes.length === 2, 'deux ventes si une ne suffit pas'); assert(f.w.every(v => v > -1e-9));
  assert.equal(ECO.financer({ dep: [0.1, 0, 0], achats: [0, 0, 2], c: 0.9, score }), null);
}
console.log('financement : OK');
