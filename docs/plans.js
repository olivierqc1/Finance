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
  // Sur mesure : nf nouveaux fonds et na nouvelles actions (null = l'app choisit), en baissant les expositions cochées.
  // fnb, secteur, dep (parts actuelles), lo / hi (bornes), neuf (indices achetables), c = argent disponible, change = part maximale du portefeuille remplacée (0 = argent disponible seulement)
  // facs = [{ b: β par titre, b0: |β| actuel }] : but = les réduire de moitié. optParts et point : ceux de ECO.
  // Plusieurs départs (nombre libre) : on garde le meilleur, pour ne pas rester coincé dans un premier choix moyen
  function composer(o) { const F = o.nf != null ? [o.nf] : [null, 0, 2, 4], A = o.na != null ? [o.na] : [null, 0, 2, 4]; let m = null;
    for (const nf of F) for (const na of A) { if (F.length > 1 && A.length > 1 && nf != null && na != null && nf + na !== 4) continue; const r = composer1({ ...o, nf, na, libre: [o.nf == null, o.na == null] }); if (r && (!m || r.note > m.note + 1e-9)) m = r; }
    return m; }
  function composer1({ libre: auto, S, mu, rf, dep, lo, hi, fnb, secteur, neuf, c, change, nf = null, na = null, facs = [], but = 'sharpe', vmax = null, actMax, q0, point, optParts }) {
    const vendre = change > 0, budget = vendre ? change + c : c, tenus = dep.map((v, i) => i).filter(i => dep[i] > 1e-9), sh0 = (q0.r - rf) / q0.s; if (!(budget > 1e-6)) return null;
    const beta = (f, w) => Math.abs(som(w.map((v, i) => v * f.b[i]))) / Math.max(f.b0, 1e-9);
    // concentration : somme des carrés des parts de risque des ACTIONS (un fonds large est déjà diversifié)
    const conc = w => som(partsRisque(S, w).map((p, i) => fnb[i] ? 0 : Math.max(0, p) ** 2));
    const note = q => { const F = facs.map(f => beta(f, q.w)), sh = (q.r - rf) / q.s;
      return (but === 'risque' ? -q.s / q0.s - 20 * Math.max(0, q0.r - 0.005 - q.r) : but === 'rendement' ? q.r / q0.r - 10 * Math.max(0, q.s - q0.s) : (sh - sh0) / Math.max(0.1, Math.abs(sh0)) - (but === 'divers' ? 1.5 * conc(q.w) : 0))
        - (F.length ? 0.4 * som(F.map(x => Math.max(0, x - 0.5))) / F.length + 5 * som(F.map(x => Math.max(0, x - 1))) : 0) - (vmax ? 50 * Math.max(0, q.s - vmax) : 0); };
    const LAM = [...Array(13).keys()].map(i => 0.1 * 1.8 ** i), FORCE = facs.length ? [0, 0.02, 0.08] : [0];
    function resoudre(ids, min, lam = LAM, force = FORCE) {
      const I = [...tenus, ...ids], n = I.length, d = I.map(i => dep[i]), l = I.map((i, k) => k < tenus.length ? lo[i] : min), h = I.map((i, k) => Math.max(l[k], hi[i])), Ss = I.map(i => I.map(j => S[i][j])), m = I.map(i => mu[i]);
      const debut = d.map((v, k) => k < tenus.length ? (vendre ? v : l[k]) : min); let trop = som(debut) - 1;                          // départ : lignes minimales payées par les titres qu'on peut vendre
      if (trop > 1e-9) { const place = debut.map((v, k) => k < tenus.length ? v - l[k] : 0), P = som(place); if (P < trop) return null; debut.forEach((v, k) => { debut[k] = v - trop * place[k] / P; }); }
      let best = null;
      for (const g of force) for (const la of lam) {
        const w = optParts({ S: Ss, mu: m, lo: l, hi: h, dep: d, debut, somme: 1, pas: vendre ? 0.01 : c / 20, lam: la, cout: vendre ? 0.002 : 0, buts: g ? facs.map(f => ({ b: I.map(i => f.b[i]), p: g / Math.max(f.b0, 0.02) })) : [],
          groupes: [{ b: I.map(i => fnb[i] ? 0 : 1), max: Math.max(actMax, som(debut.map((v, k) => fnb[I[k]] ? 0 : v))) }] }); if (!w) continue;
        const achete = som(w.map((v, k) => Math.max(0, v - d[k]))), k0 = achete > budget + 1e-9 ? budget / achete : 1, tot = dep.map(() => 0);   // jamais plus d'achats que permis : retour vers aujourd'hui
        const dn = vendre && k0 < 1 ? d.map(v => v / Math.max(som(d), 1e-9)) : d; I.forEach((i, k) => { tot[i] = k0 < 1 ? dn[k] + k0 * (w[k] - dn[k]) : w[k]; });
        const q = point(tot), v = note(q); if (!best || v > best.v) best = { v, q, la, g }; }
      return best; }
    const type = (i, f) => fnb[i] === f, MAX = { f: nf ?? 4, a: na ?? 4 }, mini = k => vendre ? Math.min(0.03, budget / Math.max(1, k) * 0.6) : budget / Math.max(1, k) * 0.4;
    let ids = neuf.filter(i => MAX[fnb[i] ? 'f' : 'a'] > 0), cur = resoudre(ids, 0); if (!cur) return null;
    const pres = () => [[cur.la / 1.8, cur.la, cur.la * 1.8], [cur.g]];
    // 1. retirer un titre à la fois : le plus petit de ceux qui sont en trop (nombre, même secteur, ligne minuscule)
    for (let t = 0; t < 80; t++) { ids = ids.filter(i => cur.q.w[i] > 1e-6); const pet = l => l.reduce((a, b) => cur.q.w[b] < cur.q.w[a] ? b : a), F = ids.filter(i => fnb[i]), A = ids.filter(i => !fnb[i]), dbl = A.filter(i => A.some(j => j !== i && secteur[j] === secteur[i])), mn = ids.filter(i => cur.q.w[i] < mini(ids.length) - 1e-6);
      const x = F.length > MAX.f ? pet(F) : dbl.length ? pet(dbl) : A.length > MAX.a ? pet(A) : mn.length ? pet(mn) : null; if (x == null) break; ids = ids.filter(i => i !== x); const z = resoudre(ids, 0, ...pres()); if (!z) break; cur = z; }
    // 2. en ajouter pour atteindre le nombre demandé, 3. essayer chaque échange possible
    const libre = (f, sauf) => neuf.filter(i => fnb[i] === f && !ids.includes(i) && (f || !ids.some(j => j !== sauf && !fnb[j] && secteur[j] === secteur[i])));
    const tester = l => resoudre(l, mini(l.length), [cur.la / 2.5, cur.la, cur.la * 2.5]);
    for (const [f, n] of [[true, nf], [false, na]]) while (n != null && ids.filter(i => type(i, f)).length < n) { let m = null; for (const i of libre(f)) { const z = tester([...ids, i]); if (z && (!m || z.v > m.z.v)) m = { i, z }; } if (!m) break; ids.push(m.i); }
    if (ids.length) cur = tester(ids) || cur;
    for (let tour = 0; tour < 3; tour++) { let mieux = false; for (const x of [...ids]) { let m = null; for (const i of libre(fnb[x], x)) { const l = ids.map(j => j === x ? i : j), z = tester(l); if (z && z.v > (m?.z.v ?? cur.v) + 1e-6) m = { l, z }; } if (m) { ids = m.l; cur = m.z; mieux = true; } } if (!mieux) break; }
    cur = resoudre(ids, ids.length ? mini(ids.length) : 0) || cur;
    // le nombre est libre : un titre qui n'apporte rien s'en va
    for (const x of [...ids]) { if (!auto[fnb[x] ? 0 : 1]) continue; const l = ids.filter(i => i !== x), z = resoudre(l, l.length ? mini(l.length) : 0); if (z && z.v >= cur.v - 0.005) { ids = l; cur = z; } }
    // pas de miettes : un mouvement de moins de 1 % sur un titre détenu est annulé, la différence va à la plus grosse nouvelle ligne
    if (vendre && ids.length) { const w = [...cur.q.w], gros = ids.reduce((a, b) => w[b] > w[a] ? b : a), sd = som(dep); for (const i of tenus) { const e = w[i] - dep[i] / sd; if (Math.abs(e) > 1e-9 && Math.abs(e) < 0.01 && c < 1e-9 && w[gros] + e <= hi[gros] + 1e-9 && w[gros] + e > 0) { w[gros] += e; w[i] = dep[i] / sd; } } cur.q = point(w); }
    return { q: cur.q, note: note(cur.q), fonds: ids.filter(i => fnb[i]), actions: ids.filter(i => !fnb[i]), facs: facs.map(f => beta(f, cur.q.w)), conc: conc(cur.q.w) };
  }
  return { proposer, choisir, composer, partsRisque };
})();
if (typeof module !== 'undefined') module.exports = PLANS;
