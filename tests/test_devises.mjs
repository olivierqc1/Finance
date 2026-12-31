// Lancer : node tests/test_devises.mjs (montants inventés)
import assert from 'node:assert'; import { createRequire } from 'node:module';
const { plan, taux } = createRequire(import.meta.url)('../docs/devises.js');
const pr = (a, b) => assert(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`), A = (tk, v, us, cad = true) => ({ tk, v, us, cad }), V = (tk, v, usd) => ({ tk, v, usd });
// 400 vendus en USD ; TMUS et ZTM ont une version de New York, XEQT non
{ const p = plan({ ventes: [V('H', 400, true)], achats: [A('TMUS', 100, 'TMUS'), A('ZTM', 200, 'IEF'), A('XEQT', 100, null)] });
  assert.deepEqual([...p.us].sort(), ['TMUS', 'ZTM']); pr(p.converti, 100); assert.equal(p.sens, 'cad'); pr(p.frais, 1.5); pr(p.toutCad, 6); }
// sans compte USD : toute la vente est convertie
{ const p = plan({ ventes: [V('H', 400, true)], achats: [A('TMUS', 400, 'TMUS')], compteUSD: false }); assert.equal(p.us.size, 0); pr(p.frais, 6); }
// vente en CAD : rien à convertir, on reste en CAD
{ const p = plan({ ventes: [V('X', 300, false)], achats: [A('TMUS', 300, 'TMUS')] }); assert.equal(p.us.size, 0); pr(p.frais, 0); }
// titre sans version CAD payé avec des CAD ; dollars déjà en compte utilisés d'abord
pr(plan({ ventes: [], achats: [A('Z', 100, 'Z', false)], cad: 100 }).frais, 1.5); pr(plan({ ventes: [], achats: [A('Z', 100, 'Z', false)], usd: 100 }).frais, 0);
// ne pas acheter plus en USD que les dollars disponibles si ça coûte une conversion
{ const p = plan({ ventes: [V('H', 100, true), V('C', 300, false)], achats: [A('a', 100, 'a'), A('b', 300, 'b')] }); assert.deepEqual([...p.us], ['a']); pr(p.frais, 0); }
pr(taux(9999), 0.015); pr(taux(10000), 0.01);
console.log('devises : OK');
