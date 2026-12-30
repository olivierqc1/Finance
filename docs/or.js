// « Face à l'or » : une mine d'or est-elle chère ou non par rapport à l'or et aux autres producteurs ? Calcul pur, tests/test_or.mjs.
// Valeur RELATIVE seulement : ne donne jamais d'étoile et n'entre dans aucun rendement attendu. Tout est en dollars américains.
const OR = (() => {
  const M = typeof MODELE !== 'undefined' ? MODELE : require('./modele.js');
  // producteurs seulement : les sociétés de redevances (Franco-Nevada, Wheaton) n'exploitent pas de mines
  const MINES = ['K.TO', 'ABX.TO', 'AEM.TO', 'NEM', 'AGI.TO', 'LUG.TO', 'EQX.TO', 'IMG.TO', 'BTO.TO', 'EDV.TO', 'ELD.TO', 'DPM.TO', 'CG.TO', 'OGC.TO', 'TXG.TO', 'WDO.TO', 'KNT.TO', 'SSRM.TO', 'OLA.TO', 'ARIS.TO'];
  const som = a => a.reduce((s, v) => s + v, 0), moy = a => som(a) / a.length, ec = a => { const m = moy(a); return Math.sqrt(som(a.map(v => (v - m) ** 2)) / (a.length - 1)); };
  const CRIT = { 2: [-3.90, -3.34, -3.04], 3: [-4.29, -3.74, -3.45] };   // Engle-Granger avec constante, 1 / 5 / 10 % (MacKinnon, grand échantillon)
  // trous de 3 semaines au plus bouchés par le dernier cours
  const bouche = a => { let d = null, n = 0; return a.map(v => { if (v != null) { d = v; n = 0; return v; } return ++n <= 3 ? d : null; }); };
  function series(P) { const cad = bouche(P.change_usd?.CAD || []), log = (tk, usd) => bouche(P.cours[tk] || []).map((v, i) => { const x = v == null ? null : usd ? v * cad[i] : v; return x > 0 ? Math.log(x) : null; });
    return { mines: Object.fromEntries(MINES.filter(t => P.cours[t]).map(t => [t, log(t, t.endsWith('.TO'))])), or: log('GLD'), marche: log('SPY') }; }
  const plein = (a, i, j) => { for (let k = i; k < j; k++) if (a[k] == null) return false; return a.length >= j; };
  const diff = a => a.slice(1).map((v, i) => v - a[i]);
  const moyenne = (l, i, j) => Array.from({ length: j - i }, (_, k) => moy(l.map(a => a[i + k])));
  // Dickey-Fuller augmenté sur les résidus (déjà centrés), p retards, sans constante
  function adf(e, p = 4) { const d = diff(e), y = d.slice(p), X = y.map((_, t) => [e[t + p], ...Array.from({ length: p }, (_, k) => d[t + p - 1 - k])]), k = p + 1;
    const A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => som(X.map(r => r[i] * r[j])))), I = M.inverse(A), b = I.map(r => som(r.map((v, j) => v * som(X.map((x, t) => x[j] * y[t]))))), u = y.map((v, t) => v - som(X[t].map((x, j) => x * b[j])));
    return b[0] / Math.sqrt(som(u.map(v => v * v)) / (y.length - k) * I[0][0]); }
  // moyenne et t de Newey-West
  function tNW(a, L) { const n = a.length, m = moy(a), e = a.map(v => v - m); let s = som(e.map(v => v * v)); for (let l = 1; l <= L; l++) { let c = 0; for (let t = l; t < n; t++) c += e[t] * e[t - l]; s += 2 * (1 - l / (L + 1)) * c; } return { m, t: m / Math.sqrt(s / (n * n)) }; }
  // Le rabais d'hier a-t-il prédit la suite ? Toutes les 4 semaines, écart de chaque mine (fenêtre de 156 sem.) contre son avance sur les autres h semaines plus tard
  function passe(S, h, f = 156) { const tk = Object.keys(S.mines), n = S.or.length, l = []; let nb = 0;
    for (let t = f + 4; t < n - h; t += 4) { const i = t - f, ok = tk.filter(g => plein(S.mines[g], i, t + h + 1)), x = [], y = []; if (ok.length < 3 || !plein(S.or, i, t + 1)) continue;
      for (const g of ok) { const au = ok.filter(o => o !== g).map(o => S.mines[o]), r = M.mco(S.mines[g].slice(i, t + 1), [S.or.slice(i, t + 1), moyenne(au, i, t + 1)], false); if (!r) continue;
        x.push(r.e.at(-1) / ec(r.e)); y.push(S.mines[g][t + h] - S.mines[g][t] - moy(au.map(a => a[t + h] - a[t]))); }
      const mx = moy(x), my = moy(y), v = som(x.map(a => (a - mx) ** 2)); if (x.length >= 3 && v > 0) { l.push(som(x.map((a, k) => (a - mx) * (y[k] - my))) / v); nb = Math.max(nb, x.length); } }
    return l.length < 30 ? null : { h, n: l.length, mines: nb, ...tNW(l, Math.max(1, Math.floor(1.5 * h / 4))) }; }
  function analyser(P, tk) { if (!MINES.includes(tk) || !P?.cours?.[tk] || !P.cours.GLD || !P.cours.SPY) return null;
    const S = series(P), n = S.or.length, y = S.mines[tk]; let d = 0; while (d < n && !plein(y, d, n)) d++;   // début de l'historique complet
    d = Math.max(d, n - 524); if (n - d < 208 || !plein(S.or, d, n) || !plein(S.marche, d, n)) return null;
    // 1. la dernière année : ce que l'or et le marché expliquent (coefficients estimés sur les 3 années d'avant)
    const a = Math.max(d, n - 209), z = n - 52, D = s => diff(s.slice(a, n)), k = z - a - 1, ry = D(y), ro = D(S.or), rm = D(S.marche), r = M.mco(ry.slice(0, k), [ro.slice(0, k), rm.slice(0, k)]);
    const att = som(ro.slice(k)) * r.b[1] + som(rm.slice(k)) * r.b[2], reel = som(ry.slice(k)), an = { beta: r.b[1], reel: Math.exp(reel) - 1, or: Math.exp(som(ro.slice(k))) - 1, attendu: Math.exp(att) - 1, t: (reel - att) / (r.ser * Math.sqrt(52)) };
    // 2. niveau de prix : contre l'or seul, puis contre l'or et la moyenne des autres producteurs
    const niveau = X => { const m = M.mco(y.slice(d, n), X, false), s = ec(m.e), t = adf(m.e), c = CRIT[X.length + 1]; return { ecart: Math.exp(m.e.at(-1)) - 1, z: m.e.at(-1) / s, t, crit: c[1], lie: t < c[1], e: m.e }; };
    const pairs = Object.keys(S.mines).filter(g => g !== tk && plein(S.mines[g], d, n)), o = S.or.slice(d, n);
    return { tk, dates: P.dates.slice(d, n), pairs, an, or: niveau([o]), groupe: pairs.length >= 2 ? niveau([o, moyenne(pairs.map(g => S.mines[g]), d, n)]) : null, passe: [13, 26].map(h => passe(S, h)).filter(Boolean) }; }
  return { MINES, analyser, adf };
})();
if (typeof module !== 'undefined') module.exports = OR;
