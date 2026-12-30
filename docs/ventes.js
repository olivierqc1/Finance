// Quoi vendre ou alléger, dans quel compte, et où remettre l'argent. Calcul pur (tests/test_ventes.mjs), dans le navigateur.
// Une vente n'est proposée que si le titre a un défaut (raisons) ET si la vente améliore le rapport rendement / risque.
// Impôt canadien : seules les ventes du compte non enregistré comptent ; un gain y est compensé par la vente d'un titre perdant.
const VENTES = (() => {
  const somme = a => a.reduce((x, y) => x + y, 0), ABRI = ['celi', 'reer', 'celiapp'];
  function raisons(x, max) { const r = [];
    if (!x.fnb) { if (x.evt) r.push('evt'); else if (x.decote != null && x.decote >= 10) r.push('cher'); else if (x.pot != null && x.pot <= -10) r.push('surev'); if (x.w > max + 1e-9) r.push('max'); }
    if (x.risque >= 1.5 * x.w && x.w < 0.99) r.push('risque');
    return r; }
  // Remet l'argent des ventes dans deux titres au plus (« dest » : FNB cotés au Canada), par tranches, au meilleur Sharpe
  function replacer(titres, w0, vendu, score) {
    const V = somme(vendu), w = w0.map((v, i) => v - vendu[i]), n = 20, pas = V / n, choisis = new Set();
    for (let k = 0; k < n; k++) { let m = null;
      titres.forEach((x, i) => { if (!x.dest || vendu[i] > 0 || w[i] + pas > x.plaf + 1e-9 || (choisis.size >= 2 && !choisis.has(i))) return; const z = [...w]; z[i] += pas; const q = score(z, V - (k + 1) * pas); if (!m || q > m.q) m = { i, q }; });
      if (!m) return null; w[m.i] += pas; choisis.add(m.i); }
    return w; }
  function plan({ titres, lots, T, rf, max, gardes = [], point }) {
    const w0 = titres.map(x => x.w), q0 = point(w0), sh = q => (q.r - rf) / q.s, sh0 = sh(q0);
    const score = w => { const s = somme(w); return sh(point(w.map(v => v / s))); };
    const essai = l => { const vendu = titres.map((_, i) => l.find(y => y.i === i)?.v || 0), w = replacer(titres, w0, vendu, score); if (!w) return null; const q = point(w); return { w, q, dsh: sh(q) - sh0 }; };
    const libre = x => x.tenu && !x.et && !gardes.includes(x.t) && x.w > 0;
    // 1. candidats : chacun doit améliorer le Sharpe à lui seul, sans augmenter le risque
    let L = titres.map((x, i) => ({ i, x, raisons: raisons(x, max), v: !x.fnb && x.w < 0.02 ? x.w : x.w / 2 })).filter(y => libre(y.x) && y.raisons.length)
      .map(y => ({ ...y, e: essai([y]) })).filter(y => y.e && y.e.dsh > 0 && y.e.q.s <= q0.s + 1e-9).sort((a, b) => b.e.dsh - a.e.dsh).slice(0, 4);
    if (!L.length) return null;
    // 2. comptes : d'abord les pertes du compte non enregistré, puis les comptes à l'abri de l'impôt, puis les gains imposables
    const reste = new Map(lots.map(l => [l, l.v])), rang = l => l.c === 'nonreg' ? (l.g != null && l.g < 0 ? 0 : 5) : 1 + ABRI.indexOf(l.c);
    const prendre = (tk, m, filtre = () => true) => { const o = []; for (const l of lots.filter(l => l.t === tk && filtre(l)).sort((a, b) => rang(a) - rang(b))) { const v = Math.min(m, reste.get(l)); if (v > 1e-6) { reste.set(l, reste.get(l) - v); m -= v; o.push({ c: l.c, v, g: l.g, gain: l.g == null ? 0 : v * l.g }); } } return o; };
    const ventes = L.map(y => ({ i: y.i, v: y.v, raisons: y.raisons, lots: prendre(y.x.t, y.v * T) }));
    const net = () => somme(ventes.flatMap(y => y.lots).filter(l => l.c === 'nonreg').map(l => l.gain));
    // 3. gain imposable : vendre juste assez de titres perdants (−5 % ou pire) du compte non enregistré
    for (const l of lots.filter(l => l.c === 'nonreg' && l.g != null && l.g <= -0.05 && reste.get(l) > 1e-6).sort((a, b) => a.g - b.g)) {
      const n = net(); if (n <= 1) break; const i = titres.findIndex(x => x.t === l.t); if (!libre(titres[i])) continue;
      const p = prendre(l.t, Math.min(reste.get(l), n / -l.g), y => y === l), y = ventes.find(y => y.i === i), v = somme(p.map(z => z.v)) / T;
      if (y) { y.v += v; const m = y.lots.find(z => z.c === 'nonreg' && z.g === l.g); if (m) { m.v += p[0].v; m.gain += p[0].gain; } else y.lots.push(...p); if (!y.raisons.includes('compense')) y.raisons.push('compense'); }
      else ventes.push({ i, v, raisons: ['compense'], lots: p }); }
    // 4. effet de l'ensemble, puis achats dans chaque compte au prorata de ce qui y est vendu
    const e = essai(ventes); if (!e || e.dsh <= 0 || e.q.s > q0.s + 1e-9) return null;
    const V = somme(ventes.map(y => y.v)), mix = titres.map((x, i) => ({ t: x.t, p: ventes.some(y => y.i === i) ? 0 : (e.w[i] - w0[i]) / V })).filter(x => x.p > 1e-6).sort((a, b) => b.p - a.p), parCompte = {};
    ventes.forEach(y => y.lots.forEach(l => { parCompte[l.c] = (parCompte[l.c] || 0) + l.v; }));
    return { q0, q: e.q, dsh: e.dsh, ventes: ventes.map(({ i, ...y }) => ({ ...titres[i], ...y })), achats: Object.fromEntries(Object.entries(parCompte).map(([c, m]) => [c, mix.map(x => ({ t: x.t, v: x.p * m }))])),
      fisc: { net: net(), inconnus: ventes.filter(y => y.lots.some(l => l.c === 'nonreg' && l.g == null)).map(y => titres[y.i].t) } }; }
  // Dernier jour de bourse dont la vente est réglée (T+1) avant la fin de l'année ; affiché en décembre seulement
  function limite(d) { if (d.getMonth() !== 11) return null; const an = d.getFullYear(), ouvre = x => { while ([0, 6].includes(x.getDay())) x.setDate(x.getDate() - 1); return x; };
    const j = ouvre(new Date(an, 11, 31, 12)); j.setDate(j.getDate() - 1); ouvre(j); const passe = d.getDate() > j.getDate();
    return { jour: `${an}-12-${String(j.getDate()).padStart(2, '0')}`, passe, an: passe ? an + 1 : an }; }
  return { plan, limite, raisons };
})();
if (typeof module !== 'undefined') module.exports = VENTES;
