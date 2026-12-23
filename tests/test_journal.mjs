import { createRequire } from 'module'; import assert from 'assert';
const J = createRequire(import.meta.url)('../docs/journal.js');
const dates = [...Array(61).keys()].map(i => new Date(Date.UTC(2025, 0, 6 + 7 * i)).toISOString().slice(0, 10));
const lin = (a, b) => dates.map((_, i) => a + (b - a) * i / 60);
const P = { dates, cours: { 'XEQT.TO': lin(100, 110), 'A.TO': lin(50, 60), US: lin(100, 100) }, change_usd: { CAD: lin(0.8, 0.64), EUR: lin(1, 1) } };
const dev = t => t === 'US' ? 'USD' : 'CAD', pres = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);
let r = J.calculer([{ id: 1, d: dates[0], t: 'A.TO', sens: 'achat', m: 1000 }, { id: 2, d: dates[0], t: 'US', sens: 'achat', m: 1000 }, { id: 3, d: dates[0], t: 'A.TO', sens: 'vente', m: 1000 }], P, dev);
const e = i => r.l.find(x => x.id === i);
pres(e(1).ecart, 0.2 - 0.1); pres(e(1).gain, 100);
pres(e(2).r, 0.25);                                              // cours stable, mais le CAD perd 20 % : +25 % en CAD
pres(e(3).ecart, -0.1);                                          // vendu, et le titre a battu XEQT : mauvaise vente
pres(r.bilan.gain, 100 + 150 - 100); assert(r.bilan.battu === 2 && !r.bilan.assez);
pres(J.calculer([{ id: 1, d: dates[0], t: 'US', sens: 'achat', m: 1 }], P, () => 'CAD').l[0].r, 0);        // CDR couvert : pas d'effet de change
r = J.calculer([{ id: 1, d: dates[60], t: 'A.TO', sens: 'achat', m: 10 }, { id: 2, d: '2020-01-01', t: 'A.TO', sens: 'achat', m: 10 }, { id: 3, d: dates[3], t: 'ZZ', sens: 'achat', m: 10 }], P, dev);
assert(e(1).etat === 'tot' && e(2).etat === 'absent' && e(3).etat === 'absent' && r.bilan === null);
assert(J.calculer([...Array(10).keys()].map(i => ({ id: i, d: dates[0], t: 'A.TO', sens: 'achat', m: 1 })), P, dev).bilan.assez);
assert(J.fusion([{ id: 1, n: 'a' }], [{ id: 1, n: 'b' }, { id: 2 }]).length === 2);
assert(J.propre([{ t: 'A', d: 'hier', m: 1 }, null, { t: 'A', d: '2026-01-01', m: -1 }, { id: 5, t: 'A', d: '2026-01-01', m: 2, sens: 'x' }]).length === 1);
console.log('journal : OK');
