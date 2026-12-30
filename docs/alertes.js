// Ce qui a changé pour TES titres. Fonction pure (testée par tests/test_alertes.mjs), exécutée dans le navigateur :
// les positions ne sont jamais envoyées. Chaque alerte : { niv: 0 important | 1 à surveiller | 2 info, tk, k: clé de texte, p: paramètres, imp }.
const ALERTES = (() => {
  const ecart = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const cible = e => e && e.prix != null && e.analystes != null ? e.prix * (1 + e.analystes / 100) : null;
  const semaine = d => { const x = new Date(d + 'T12:00:00Z'); return Math.floor((x / 864e5 + 3) / 7); };   // lundi → dimanche
  function calculer({ lignes, valo, memoire, resultats, evenements, aujourdhui, facteurs, risque, repere, vol, max = 0.10 }) {
    const A = [], jours = d => Math.round((new Date(d) - new Date(aujourdhui)) / 864e5);
    const etat = (tk, i) => { const v = memoire?.t?.[tk]?.[i]; return v ? Object.fromEntries(memoire.champs.map((c, j) => [c, v[j]])) : null; };
    const D = memoire?.dates || [], der = D.length - 1, av = D.findLastIndex((d, i) => i < der && semaine(d) < semaine(D[der]));
    for (const l of lignes) {
      const v = valo.get(l.t), c = (l.cours || []).filter(x => x != null);
      if (c.length > 60) { const r = c.slice(-105).map((x, i, a) => i ? x / a[i - 1] - 1 : null).slice(1), r1 = r.at(-1), z = r1 / (ecart(r.slice(0, -1)) || 1);
        if (Math.abs(z) >= 2 || Math.abs(r1) >= 0.08) A.push({ niv: r1 < 0 ? 0 : 1, tk: l.t, k: 'cours', p: { r: r1, imp: l.w * r1 }, imp: Math.abs(l.w * r1) }); }
      if (resultats.has(l.t)) { const j = jours(resultats.get(l.t)); if (j >= 0 && j <= 14) A.push({ niv: 1, tk: l.t, k: 'resultats', p: { j, d: resultats.get(l.t) }, imp: l.w }); }
      const e = evenements[l.t]; if (e && jours(e.date) > -365) A.push({ niv: 0, tk: l.t, k: 'evenement', p: { type: e.type, d: e.date }, imp: l.w });
      if (l.action && l.w > max) A.push({ niv: 1, tk: l.t, k: 'poids', p: { w: l.w, m: max }, imp: l.w });
      // Titre détenu que l'app refuserait de proposer (plus cher que son secteur) et qui apporte bien plus de risque que son poids :
      // effet d'en vendre la moitié, réparti sur les autres titres. Seulement si le rapport rendement / risque s'améliore.
      const q = l.moitie, revoir = l.action && q && v && !e && v.decote >= 10 && l.risque >= 1.5 * l.w && q.dsh > 0 && q.s0 - q.s >= 0.002;
      if (revoir) A.push({ niv: 1, tk: l.t, k: 'revoir', p: { d: v.decote, w: l.w, ri: l.risque, ...q, an: v.analystes, n: v.an_n, bas: v.an_bas, haut: v.an_haut, pot: v.pot }, imp: l.risque });
      else if (l.action && v && v.pot != null && v.pot <= -10 && !e) A.push({ niv: 1, tk: l.t, k: 'cher', p: { p: v.pot }, imp: l.w });
      if (av >= 0) { const a = etat(l.t, av), b = etat(l.t, der); if (a && b) {
        const ca = cible(a), cb = cible(b); if (ca && cb && Math.abs(cb / ca - 1) >= 0.05) A.push({ niv: cb < ca ? 0 : 2, tk: l.t, k: 'cible', p: { r: cb / ca - 1 }, imp: l.w });
        if (a.decote != null && b.decote != null && (a.decote <= 0) !== (b.decote <= 0) && Math.abs(a.decote - b.decote) >= 5) A.push({ niv: b.decote > 0 ? 1 : 2, tk: l.t, k: b.decote > 0 ? 'plus_cher' : 'moins_cher', p: { d: b.decote }, imp: l.w });
        const ok = x => x.ctrl == null || x.ctrl_recent == null ? null : Math.min(x.ctrl, x.ctrl_recent) >= 10;
        if (ok(a) != null && ok(b) != null && ok(a) !== ok(b)) A.push({ niv: ok(b) ? 2 : 1, tk: l.t, k: ok(b) ? 'ctrl_oui' : 'ctrl_non', p: {}, imp: l.w }); } }
    }
    // indicateurs : mouvement des 4 dernières semaines × ta sensibilité = effet estimé sur ton portefeuille
    for (const f of facteurs || []) { const imp = f.b * f.r; if (Math.abs(imp) >= 0.005) A.push({ niv: imp <= -0.02 ? 0 : 1, k: 'facteur', p: { f: f.k, r: f.r, b: f.b, imp }, imp: Math.abs(imp) }); }
    if (vol && vol.court > vol.long * 1.3) A.push({ niv: 1, k: 'agite', p: { a: vol.long, z: vol.court }, imp: 0.5 });
    // recalibrage : ton portefeuille a dérivé depuis ton point de repère
    if (repere && risque) { if (Math.abs(risque - repere.s) >= 0.01) A.push({ niv: 1, k: 'risque', p: { a: repere.s, z: risque, d: repere.d }, imp: 1 });
      for (const l of lignes) { const a = repere.w?.[l.t]; if (a != null && Math.abs(l.w - a) >= 0.05) A.push({ niv: 1, tk: l.t, k: 'derive', p: { a, z: l.w, d: repere.d }, imp: Math.abs(l.w - a) }); } }
    return A.sort((a, b) => a.niv - b.niv || (b.imp || 0) - (a.imp || 0));
  }
  return { calculer };
})();
if (typeof module !== 'undefined') module.exports = ALERTES;
