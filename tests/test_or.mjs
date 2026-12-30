// Lancer : node tests/test_or.mjs (cours simulés)
import assert from 'node:assert'; import { createRequire } from 'node:module';
const OR = createRequire(import.meta.url)('../docs/or.js');
let g = 7; const u = () => (g = (g * 16807) % 2147483647) / 2147483647, N = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
const n = 520, marche = (s, x = 0) => Array.from({ length: n }, () => x += s * N()), ar = (r, s, x = 0) => Array.from({ length: n }, () => x = r * x + s * N());
const or = marche(0.02), spy = marche(0.02), exp = a => a.map(v => 100 * Math.exp(v)), cad = Array(n).fill(0.7);
const mine = r => { const e = ar(r, 0.03); return or.map((v, t) => 1.5 * v + e[t]); }, tk = ['K.TO', 'ABX.TO', 'AEM.TO', 'NEM'];
const monde = r => ({ dates: or.map((_, i) => `s${i}`), change_usd: { CAD: cad }, cours: { GLD: exp(or), SPY: exp(spy), ...Object.fromEntries(tk.map(t => [t, exp(mine(r))])) } });
// mines tenues à l'or par un élastique : lien trouvé, et les retardataires se rattrapent
const P = monde(0.8); let r = OR.analyser(P, 'K.TO');
assert(r.or.lie && r.groupe.lie, 'cointégration'); assert(r.passe[0].m < 0 && r.passe[0].t < -2, 'retour vers la moyenne'); assert(Math.abs(r.an.beta - 1.5) < 0.4); assert.equal(r.pairs.length, 3);
// cours sans lien : pas de conclusion
const Q = monde(0.8); Q.cours['K.TO'] = exp(marche(0.05)); assert(!OR.analyser(Q, 'K.TO').or.lie, 'marche au hasard');
// une chute propre à la mine se voit dans l'écart et dans l'année
const C = structuredClone(P); C.cours['K.TO'] = C.cours['K.TO'].map((v, i) => i > n - 10 ? v * 0.5 : v); r = OR.analyser(C, 'K.TO'); assert(r.groupe.z < -2 && r.an.t < -1.96, 'chute');
// un trou isolé est bouché, un historique court ou une société de redevances est refusé
const T = structuredClone(P); T.cours['K.TO'][300] = null; T.change_usd.CAD[200] = null; assert.equal(OR.analyser(T, 'K.TO').dates.length, n);
T.cours['K.TO'] = T.cours['K.TO'].map((v, i) => i < 400 ? null : v); assert.equal(OR.analyser(T, 'K.TO'), null);
P.cours['FNV.TO'] = P.cours['K.TO']; assert.equal(OR.analyser(P, 'FNV.TO'), null);
console.log('or : OK');
