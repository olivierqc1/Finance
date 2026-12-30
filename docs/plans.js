// Trois plans prêts à essayer dans le simulateur : diversifier, sous-évalué, les deux. Calcul pur, tests/test_plans.mjs.
// Ajoute l'argent par tranches ; à chaque tranche, prend le titre qui sert le mieux le but. Quatre titres au plus, une seule action par secteur.
const PLANS = (() => {
  const som = a => a.reduce((s, v) => s + v, 0);
  // part de la variation du portefeuille qui vient de chaque titre (somme = 1)
  function partsRisque(S, w) { const m = S.map(l => som(l.map((v, j) => v * w[j]))), v = som(w.map((x, i) => x * m[i])); return w.map((x, i) => x * m[i] / v); }
  // cands : { i, et, fnb, sect, plaf } ; budget = part du total à placer ; poids(achats) -> composition après achats et ventes
  function proposer({ cands, budget, poids, point, rf, act, actMax, q0, tranches = 8, max = 4 }) {
    if (!(budget > 1e-6) || !cands.length) return [];
    const n = act.length, pas = budget / tranches, sh = q => (q.r - rf) / q.s;
    const BUTS = {
      divers: { l: cands.filter(c => c.fnb), f: sh },                                         // des fonds larges seulement
      valeur: { l: cands.filter(c => c.et), f: sh },
      deux: { l: cands.filter(c => c.et || c.fnb), f: sh, un: true } };                          // une tranche sur deux en ★, l'autre en fonds
    const essai = a => { const w = poids(a); return w && som(w.map((v, i) => v * act[i])) <= actMax + 1e-9 ? point(w) : null; };
    const out = [];
    for (const [k, b] of Object.entries(BUTS)) {
      const a = Array(n).fill(0), pris = []; let mis = 0;
      for (let t = 0; t < tranches; t++) { let m = null;
        const manque = !b.un ? () => true : t % 2 ? c => c.fnb : c => c.et;
        for (const c of b.l) { if (!manque(c) || a[c.i] + pas > c.plaf + 1e-9) continue;
          if (!pris.includes(c) && (pris.length >= max || (!c.fnb && pris.some(p => !p.fnb && p.sect === c.sect)))) continue;
          const z = [...a]; z[c.i] += pas; const q = essai(z); if (q && (!m || b.f(q) > m.v)) m = { c, v: b.f(q) }; }
        if (!m) { if (b.un && t < 2) { mis = 0; break; } break; }
        a[m.c.i] += pas; mis += pas; if (!pris.includes(m.c)) pris.push(m.c); }
      if (!mis) continue; const q = essai(a); if (!q || sh(q) <= sh(q0) + 1e-4 || (k === 'divers' && q.s >= q0.s - 1e-4)) continue;   // jamais un plan qui n'améliore rien
      out.push({ k, q, achats: pris.map(c => ({ i: c.i, v: a[c.i] })).sort((x, y) => y.v - x.v) }); }
    // deux plans identiques : un seul
    const cle = p => p.achats.map(x => x.i + ':' + x.v.toFixed(3)).sort().join(); return out.filter((p, i) => !out.slice(i + 1).some(o => cle(o) === cle(p)));
  }
  // Même chose pour chaque titre qu'on peut alléger ; par plan : d'abord moins de risque ET autant de rendement (diversifier : le moins de risque), puis le meilleur Sharpe
  function choisir(sources, base) {
    const { q0, rf } = base, sh = q => (q.r - rf) / q.s, note = p => (p.k === 'divers' ? -10 * p.q.s : (p.q.s < q0.s && p.q.r >= q0.r - 1e-4 ? 100 : 0) + sh(p.q)), par = {};
    for (const s of sources) for (const p of proposer({ ...base, budget: s.budget, poids: s.poids })) if (!par[p.k] || note(p) > note(par[p.k])) par[p.k] = { ...p, src: s.src };
    return ['divers', 'valeur', 'deux'].map(k => par[k]).filter(Boolean);
  }
  return { proposer, choisir, partsRisque };
})();
if (typeof module !== 'undefined') module.exports = PLANS;
