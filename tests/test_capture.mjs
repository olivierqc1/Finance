import { createRequire } from 'module'; import assert from 'assert';
const C = createRequire(import.meta.url)('../docs/capture.js'), D = createRequire(import.meta.url)('../docs/direct.js');
const pres = (a, b, e = 1e-6) => assert(Math.abs(a - b) < e, `${a} au lieu de ${b}`);
pres(C.nombre('1 234,56'), 1234.56); pres(C.nombre('1,234.56'), 1234.56); pres(C.nombre('0,5'), 0.5); pres(C.nombre('40'), 40);
// texte inventé, avec le bruit habituel de la lecture d'image (logo lu comme des lettres, $ lu S)
const a = C.lire(`< CELIAPP v {0}
Avoirs Depuis le début J=
cal AAA 1 100,00 CAD
10,5 actions + 100,00 S$ (+ 10,00 %)
“A UUU 200,00 USD
2 actions —50,00 $ (-20,00 %)
i LONG 4 500,00 CAD
1500,25 -4 500,00 S$ (-50,00 %)
actions
x`), b = C.lire(`Montant disponible

123,45 Scavd®
* 9,1 actions -6,62 S$
| AAA 1 100,00 CAD
10,5 actions + 100,00 S (+ 10,00 %)
ZZZ 80,00 CAD
4 actions + 0,31S (+ 0,39 %)`);
assert.equal(a.compte, 'celiapp'); assert(a.debut); assert.deepEqual(a.titres.map(x => [x.tk, x.v, x.dev, x.q, x.g]), [['AAA', 1100, 'CAD', 10.5, 0.1], ['UUU', 200, 'USD', 2, -0.2], ['LONG', 4500, 'CAD', 1500.25, -0.5]]);
const f = C.fusion([a, b]); assert.equal(f.titres.length, 4); pres(f.cash, 123.45); assert.equal(f.compte, 'celiapp');
const en = C.lire('FHSA\nAAA 1,100.00 CAD\n1,010.5 shares + 100.00 $ (+ 10.00 %)'); assert.equal(en.compte, 'celiapp'); pres(en.titres[0].v, 1100); pres(en.titres[0].q, 1010.5);
const prix = { 'AAA.TO': 104, 'AAA.V': 1, UUU: 101, CCC: 300, 'CCC.TO': 3, 'NEO.NE': 20 }, X = { px: t => prix[t] ?? null, devise: () => '', cdr: t => t === 'CCC' };
let r = C.resoudre(f.titres[0], X); assert(r.t === 'AAA.TO' && !r.douteux); pres(r.pr, 1000 / 10.5);
r = C.resoudre(f.titres[1], X); assert(r.t === 'UUU' && !r.absent && !r.douteux); pres(r.pr, 125);
r = C.resoudre({ tk: 'CCC', v: 250, dev: 'CAD', q: 15, g: 0, gm: 0 }, X); assert(r.cdr && r.t === 'CCC' && r.valeur === 250);          // pas confondu avec CCC.TO
assert.equal(C.resoudre({ tk: 'NEO', v: 40, dev: 'CAD', q: 2 }, X).t, 'NEO.NE');
assert(C.resoudre({ tk: 'QQQQ', v: 40, dev: 'CAD', q: 2 }, X).absent);
assert(C.resoudre({ tk: 'AAA', v: 1100, dev: 'CAD', q: 105 }, X).douteux, 'virgule perdue dans la quantité');
assert(C.resoudre({ tk: 'CCC', v: 25000, dev: 'CAD', q: 15, g: 0.1, gm: 22.73 }, X).douteux, 'virgule perdue dans la valeur');
// cours de la journée
const P = () => ({ maj: '2026-01-07 02:00 UTC', dates: ['2025-12-29', '2026-01-05'], cours: { A: [10, 11], B: [5, null], S: [100, 100] }, reperes: { SPY: [1, 1] }, change_usd: { CAD: [0.7, 0.7] } });
let p = D.poser(P(), { maj: '2026-01-07 15:00 UTC', cours: { A: 12, S: 25, B: 5.5 }, change: { CAD: 0.72 } });
assert.deepEqual([p.cours.A, p.cours.B, p.cours.S, p.change_usd.CAD], [[10, 12], [5, 5.5], [100, 100], [0.7, 0.72]]); assert.equal(p.dates.length, 2);
p = D.poser(P(), { maj: '2026-01-12 15:00 UTC', cours: { A: 12 }, change: {} }); assert.equal(p.dates[2], '2026-01-12'); assert.deepEqual(p.cours.A, [10, 11, 12]); assert.deepEqual(p.cours.S, [100, 100, 100]); assert.equal(p.change_usd.CAD.length, 3);
assert.equal(D.poser(P(), { maj: '2026-01-06 15:00 UTC', cours: { A: 12 } }).cours.A[1], 11, 'plus vieux que le relevé'); assert.equal(D.poser(P(), null).cours.A[1], 11);
console.log('capture et cours de la journée : OK');
