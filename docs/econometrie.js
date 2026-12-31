// Onglet Économétrie : statistiques des rendements, modèle de marché (MEDAF) avec erreurs de Newey-West,
// covariance de Ledoit-Wolf et frontière de Markowitz (sans ou avec ventes à découvert).
// Tout est calculé dans le navigateur à partir des cours hebdomadaires de prix.json.
// Les fonctions de calcul (objet ECO) sont pures : testées par tests/test_econometrie.mjs.
const ECO = (() => {
// Même formule que facteur() de valorisation.py : valeur d'un flux de 1, croissance g0 → gt en 10 ans puis Gordon
function facteurDcf(g0, k, gt = 0.025, n = 10) {
  let v = 0, f = 1; for (let i = 1; i <= n; i++) { f *= 1 + g0 + (gt - g0) * (i - 1) / (n - 1); v += f / (1 + k) ** i; }
  return v + f * (1 + gt) / (k - gt) / (1 + k) ** n;
}
// Projection année par année : mêmes hypothèses que facteurDcf(), détaillées pour être vérifiées à la main
function projection(flux, g0, k, gt = 0.025, n = 10) {
  const l = []; let f = flux, va = 0;
  for (let i = 1; i <= n; i++) { const g = g0 + (gt - g0) * (i - 1) / (n - 1); f *= 1 + g; const a = f / (1 + k) ** i; va += a; l.push({ i, g, f, a }); }
  const vt = f * (1 + gt) / (k - gt), vta = vt / (1 + k) ** n; return { l, va, vt, vta, total: va + vta };
}
const moy = a => a.reduce((s, x) => s + x, 0) / a.length;
const ecart = a => { const m = moy(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
function phi(x) {                         // fonction de répartition de la loi normale (Abramowitz-Stegun 7.1.26)
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), e = Math.exp(-x * x / 2);
  const p = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * e;
  return x >= 0 ? (1 + p) / 2 : (1 - p) / 2;
}
const pval = z => 2 * (1 - phi(Math.abs(z)));

// Statistiques descriptives d'une série de rendements hebdomadaires
function stats(r, rf = 0) {
  const n = r.length, m = moy(r), s = ecart(r);
  const m3 = r.reduce((a, x) => a + (x - m) ** 3, 0) / n, m2 = r.reduce((a, x) => a + (x - m) ** 2, 0) / n, m4 = r.reduce((a, x) => a + (x - m) ** 4, 0) / n;
  const asym = m3 / m2 ** 1.5, kurt = m4 / m2 ** 2 - 3, jb = n / 6 * (asym ** 2 + kurt ** 2 / 4);
  let num = 0; for (let i = 1; i < n; i++) num += (r[i] - m) * (r[i - 1] - m);
  const rho1 = num / (m2 * n);
  let v = 1, pic = 1, mdd = 0; for (const x of r) { v *= 1 + x; pic = Math.max(pic, v); mdd = Math.min(mdd, v / pic - 1); }
  const ann = Math.pow(v, 52 / n) - 1, vol = s * Math.sqrt(52);
  return { n, ann, vol, sharpe: vol ? (m * 52 - rf) / vol : null, asym, kurt, jb, p_jb: Math.exp(-jb / 2), rho1, z_rho1: rho1 * Math.sqrt(n), mdd };
}

// MCO y = a + b x, avec écarts-types classiques et de Newey-West (hétéroscédasticité et autocorrélation)
function mco(y, x) {
  const n = y.length, mx = moy(x), my = moy(y);
  let sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
  const b = sxy / sxx, a = my - b * mx, e = y.map((v, i) => v - a - b * x[i]);
  const sse = e.reduce((s, v) => s + v * v, 0), sst = y.reduce((s, v) => s + (v - my) ** 2, 0), s2 = sse / (n - 2);
  const se_b = Math.sqrt(s2 / sxx), se_a = Math.sqrt(s2 * (1 / n + mx * mx / sxx));
  // Newey-West : (X'X)^-1 S (X'X)^-1, noyau de Bartlett, L = plancher(4 (n/100)^(2/9))
  const L = Math.floor(4 * Math.pow(n / 100, 2 / 9)), X = x.map(v => [1, v]);
  const S = [[0, 0], [0, 0]];
  for (let l = 0; l <= L; l++) {
    const w = l ? 1 - l / (L + 1) : 1;
    for (let t = l; t < n; t++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const g = e[t] * e[t - l] * X[t][j] * X[t - l][k]; S[j][k] += l ? w * (g + e[t - l] * e[t] * X[t - l][j] * X[t][k]) : g;
    }
  }
  const sx = x.reduce((s, v) => s + v, 0), sx2 = x.reduce((s, v) => s + v * v, 0), det = n * sx2 - sx * sx;
  const Q = [[sx2 / det, -sx / det], [-sx / det, n / det]];
  const V = mult(mult(Q, S), Q);
  const nw_a = Math.sqrt(V[0][0]), nw_b = Math.sqrt(V[1][1]);
  return { a, b, r2: sst ? 1 - sse / sst : 0, se_a, se_b, nw_a, nw_b, t_a: a / nw_a, t_b: b / nw_b, p_a: pval(a / nw_a), p_b: pval(b / nw_b), L, n,
    vol_spec: Math.sqrt(s2 * 52) };
}

// MCO multiple y = c + Σ b_j x_j (modèle APT à facteurs), t de Newey-West ; cols : liste de séries
function mcoMulti(y, cols) {
  const n = y.length, k = cols.length + 1, X = y.map((_, t) => [1, ...cols.map(c => c[t])]);
  const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)));
  const Q = inverse(XtX); if (!Q) return null;
  const b = mv(Q, Array.from({ length: k }, (_, i) => X.reduce((s, r, t) => s + r[i] * y[t], 0)));
  const e = y.map((v, t) => v - pd(X[t], b)), my = moy(y);
  const sse = e.reduce((s, v) => s + v * v, 0), sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
  const L = Math.floor(4 * Math.pow(n / 100, 2 / 9)), S = Array.from({ length: k }, () => Array(k).fill(0));
  for (let l = 0; l <= L; l++) {
    const w = l ? 1 - l / (L + 1) : 1;
    for (let t = l; t < n; t++) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++)
      S[i][j] += l ? w * e[t] * e[t - l] * (X[t][i] * X[t - l][j] + X[t - l][i] * X[t][j]) : e[t] * e[t] * X[t][i] * X[t][j];
  }
  const V = mult(mult(Q, S), Q), se = V.map((r, i) => Math.sqrt(Math.max(0, r[i])));
  const r2 = sst ? 1 - sse / sst : 0;
  return { b, se, t: b.map((v, i) => v / se[i]), p: b.map((v, i) => pval(v / se[i])), r2, r2aj: 1 - (1 - r2) * (n - 1) / (n - k), n, L, se_e: Math.sqrt(sse / (n - k)) };
}

// ------------------------------------------------------------ matrices
function mult(A, B) { return A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0))); }
const mv = (A, v) => A.map(r => r.reduce((s, x, j) => s + x * v[j], 0));
const pd = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
function inverse(A) {                     // Gauss-Jordan avec pivot partiel ; null si singulière
  const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let i = 0; i < n; i++) if (i !== c) { const f = M[i][c]; if (f) for (let j = 0; j < 2 * n; j++) M[i][j] -= f * M[c][j]; }
  }
  return M.map(r => r.slice(n));
}

// Covariance de l'échantillon et rétrécissement de Ledoit-Wolf (2004) vers une cible scalaire μI
function covariance(X, shrink) {          // X : k séries de même longueur
  const k = X.length, T = X[0].length, m = X.map(moy), Y = X.map((a, i) => a.map(v => v - m[i]));
  const S = Y.map(a => Y.map(b => pd(a, b) / T));
  if (!shrink) return { S: S.map(r => r.map(v => v * T / (T - 1))), delta: 0 };
  // Cible diagonale (variances de chaque titre gardées, covariances rétrécies vers 0 ; Schäfer-Strimmer 2005,
  // intensité optimale à la Ledoit-Wolf). L'ancienne cible μI ramenait toutes les variances vers la moyenne :
  // avec de la crypto dans la liste, une obligation à 5 % de volatilité en affichait plus de 20 %.
  let d2 = 0; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) d2 += S[i][j] ** 2;
  let b2 = 0; for (let t = 0; t < T; t++) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) b2 += (Y[i][t] * Y[j][t] - S[i][j]) ** 2;
  b2 = Math.min(b2 / T / T, d2);
  const delta = d2 ? b2 / d2 : 0;
  return { S: S.map((r, i) => r.map((v, j) => i === j ? v : (1 - delta) * v)), delta };
}

// Projection euclidienne sur le simplexe {w ≥ 0, Σw = 1} (Duchi et al. 2008)
function simplexe(v) {
  const u = [...v].sort((a, b) => b - a); let c = 0, th = 0;
  for (let i = 0; i < u.length; i++) { c += u[i]; const t = (c - 1) / (i + 1); if (u[i] - t > 0) th = t; }
  return v.map(x => Math.max(0, x - th));
}

// min w'Σw − λ μ'w sous contraintes (gradient projeté) : un point de la frontière sans vente à découvert
function optLong(S, mu, lam, w0) {
  const k = mu.length, L = 2 * Math.max(...S.map(r => r.reduce((s, v) => s + Math.abs(v), 0)));
  let w = w0 ? [...w0] : Array(k).fill(1 / k);
  for (let it = 0; it < 4000; it++) {
    const g = mv(S, w).map((v, i) => 2 * v - lam * mu[i]), nw = simplexe(w.map((x, i) => x - g[i] / L));
    const d = nw.reduce((s, x, i) => s + Math.abs(x - w[i]), 0); w = nw; if (d < 1e-10) break;
  }
  return w;
}
const point = (S, mu, w) => ({ w, r: pd(w, mu), s: Math.sqrt(Math.max(0, pd(w, mv(S, w)))) });

// Frontière efficiente : rendements et covariance annualisés ; court = ventes à découvert permises
function frontiere(S, mu, rf, court, npts = 60) {
  const k = mu.length, pts = [];
  if (court) {
    const Si = inverse(S); if (!Si) return null;
    const un = Array(k).fill(1), a = pd(un, mv(Si, un)), b = pd(un, mv(Si, mu)), c = pd(mu, mv(Si, mu)), d = a * c - b * b;
    const wmv = mv(Si, un).map(v => v / a), ex = mu.map(m => m - rf), z = mv(Si, ex), sz = z.reduce((s, v) => s + v, 0);
    const wt = sz > 0 ? z.map(v => v / sz) : null;
    const s1 = mv(Si, un), sm = mv(Si, mu), rmin = b / a, rmax = Math.max(...mu) * 1.3;
    for (let i = 0; i <= 40; i++) {
      const r = rmin + (rmax - rmin) * i / 40, l1 = (c - b * r) / d, l2 = (a * r - b) / d;
      pts.push(point(S, mu, s1.map((v, j) => l1 * v + l2 * sm[j])));
    }
    return { pts, minvar: point(S, mu, wmv), tangent: wt ? point(S, mu, wt) : null };
  }
  const echelle = S.reduce((s, r, i) => s + r[i], 0) / k / (Math.max(...mu.map(Math.abs)) || 1);
  let w = null;
  const minvar = point(S, mu, optLong(S, mu, 0));
  pts.push(minvar);
  for (let i = 0; i < npts; i++) { const lam = echelle * Math.pow(10, -2 + 4 * i / (npts - 1)); w = optLong(S, mu, lam, w); pts.push(point(S, mu, w)); }
  const front = pts.filter((p, i) => !i || p.r > pts[i - 1].r + 1e-6 || i === pts.length - 1);
  const tangent = front.reduce((m, p) => p.s && (p.r - rf) / p.s > (m.r - rf) / m.s ? p : m, front[0]);
  return { pts: front, minvar, tangent };
}

// Cibles sur la frontière pour un portefeuille donné : même risque (plus de rendement) et même rendement (moins de risque)
function cibles(F, S, mu, act) {
  const p = F.pts, mix = (a, b, x) => point(S, mu, a.w.map((v, i) => v + x * (b.w[i] - v)));
  const sur = (cle, val) => {
    if (val <= p[0][cle]) return p[0];
    for (let i = 0; i < p.length - 1; i++) if (val <= p[i + 1][cle]) return mix(p[i], p[i + 1], (val - p[i][cle]) / ((p[i + 1][cle] - p[i][cle]) || 1));
    return p[p.length - 1];
  };
  return { risque: sur('s', act.s), rendement: sur('r', act.r) };
}

// Pistes de diversification : pour chaque candidat, la part x (5 à 50 %) à ajouter au portefeuille qui réduit le plus
// la volatilité sans baisser le rendement espéré de plus de tol. rp et c.r : rendements hebdomadaires alignés.
function diversifier(rp, cands, tol = 0.005) {
  const ann = 52, mp = moy(rp) * ann, mrp = moy(rp), vp = rp.reduce((s, v) => s + (v - mrp) ** 2, 0) / (rp.length - 1) * ann, out = [];
  for (const c of cands) {
    const mc = moy(c.r) * ann, m0 = moy(c.r), n = c.r.length;
    let vc = 0, cv = 0; for (let i = 0; i < n; i++) { vc += (c.r[i] - m0) ** 2; cv += (c.r[i] - m0) * (rp[i] - mrp); }
    vc = vc / (n - 1) * ann; cv = cv / (n - 1) * ann;
    let best = null;
    for (let x = 0.05; x <= 0.5001; x += 0.05) {
      const v = (1 - x) ** 2 * vp + x * x * vc + 2 * x * (1 - x) * cv, r = (1 - x) * mp + x * mc;
      if (r >= mp - tol && (!best || v < best.v)) best = { x: Math.round(x * 100) / 100, v, r };
    }
    const v10 = 0.81 * vp + 0.01 * vc + 0.18 * cv, r10 = 0.9 * mp + 0.1 * mc;
    if (best && r10 >= mp - tol && v10 < vp * 0.995) out.push({ tk: c.tk, x: best.x, volAvant: Math.sqrt(vp), volApres: Math.sqrt(best.v), rAvant: mp, rApres: best.r,
      vol10: Math.sqrt(v10), r10, corr: cv / Math.sqrt(vp * vc) });
  }
  return out.sort((a, b) => a.vol10 - b.vol10);    // classement à 10 % ajoutés : comparable d'un titre à l'autre
}

// Idées combinées valorisation + diversification. Rendements PROSPECTIFS (pas passés) :
//   portefeuille : MEDAF, r_p = rf + β_p × prime ;
//   candidat : r_c = k_e + potentiel DCF / horizon (l'écart de valeur se referme en « horizon » années).
// On ajoute x (10 %) du candidat et on mesure la variation du ratio de Sharpe : diversification (volatilité)
// et rendement attendu sont donc pris en compte ensemble.
function idees(rp, rm, cands, rf, prime = 0.05, x = 0.1, horizon = 5) {
  const ann = 52, var_ = a => { const m = moy(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1); },
    cov_ = (a, b) => { const ma = moy(a), mb = moy(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); };
  const vp = var_(rp) * ann, bp = cov_(rp, rm) / var_(rm), r_p = rf + bp * prime, sh0 = (r_p - rf) / Math.sqrt(vp), out = [];
  for (const c of cands) {
    if (c.pot == null) continue;
    const vc = var_(c.r) * ann, cv = cov_(c.r, rp) * ann, bc = cov_(c.r, rm) / var_(rm);
    const ke = c.ke != null ? c.ke / 100 : rf + Math.max(0, bc) * prime;
    const r_c = ke + Math.max(-50, Math.min(100, c.pot)) / 100 / horizon;
    const v = (1 - x) ** 2 * vp + x * x * vc + 2 * x * (1 - x) * cv, r = (1 - x) * r_p + x * r_c, sh = (r - rf) / Math.sqrt(v);
    out.push({ tk: c.tk, r_c, r_p, r, vol0: Math.sqrt(vp), vol: Math.sqrt(v), corr: cv / Math.sqrt(vp * vc), sh0, sh, dsh: sh - sh0 });
  }
  return out.sort((a, b) => b.dsh - a.dsh);
}

// Attribution d'un mouvement : sur les h dernières semaines, rendement excédentaire cumulé (somme des rendements hebdo)
// = α × h + Σ β_k × Σ F_k (contribution de chaque facteur) + résidu (propre à l'entreprise).
// y et cols : séries complètes (même longueur) ; reg : résultat de mcoMulti(y, cols).
function attribution(y, cols, reg, h) {
  const n = y.length, d = Math.max(0, n - h), som = a => a.slice(d).reduce((s, v) => s + v, 0);
  const total = som(y), alpha = reg.b[0] * (n - d), contrib = cols.map((c, k) => reg.b[k + 1] * som(c));
  return { total, alpha, contrib, residu: total - alpha - contrib.reduce((s, v) => s + v, 0), h: n - d };
}

// Indicateurs de moment d'achat sur des rendements hebdomadaires : RSI 14 semaines, écart à la moyenne 40 semaines
// (≈ 200 séances), rendements 4 et 13 semaines.
function moment(r) {
  const n = r.length, p = [1]; for (const x of r) p.push(p[p.length - 1] * (1 + x));
  const d = r.slice(-14); let g = 0, l = 0; for (const x of d) { if (x > 0) g += x; else l -= x; }
  const rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  const mm40 = p.slice(-40).reduce((s, v) => s + v, 0) / Math.min(40, p.length);
  const cum = h => r.slice(-h).reduce((s, x) => s * (1 + x), 1) - 1;
  return { rsi, vsMM40: p[p.length - 1] / mm40 - 1, m4: cum(4), m13: cum(13) };
}

// ---------- Test hors échantillon (walk-forward) ----------
// Moyenne avec erreur de Newey-West (Bartlett) : t-stat de « la moyenne est-elle ≠ 0 ? »
function moyNW(d) {
  const n = d.length, m = moy(d), e = d.map(v => v - m), L = Math.floor(4 * Math.pow(n / 100, 2 / 9));
  let s = e.reduce((a, v) => a + v * v, 0) / n;
  for (let l = 1; l <= L; l++) { let c = 0; for (let t = l; t < n; t++) c += e[t] * e[t - l]; s += 2 * (1 - l / (L + 1)) * c / n; }
  const se = Math.sqrt(Math.max(s, 0) / n), t = se ? m / se : 0;
  return { m, se, t, p: pval(t) };
}
// Différence de ratios de Sharpe (Jobson-Korkie avec la correction de Memmel 2003), rendements excédentaires a et b
function sharpeTest(a, b) {
  const n = a.length, sa = moy(a) / ecart(a), sb = moy(b) / ecart(b), ma = moy(a), mb = moy(b);
  let c = 0; for (let i = 0; i < n; i++) c += (a[i] - ma) * (b[i] - mb); const rho = c / (n - 1) / (ecart(a) * ecart(b));
  const v = (2 - 2 * rho + 0.5 * (sa * sa + sb * sb - 2 * sa * sb * rho * rho)) / n, z = v > 0 ? (sa - sb) / Math.sqrt(v) : 0;
  return { d: (sa - sb) * Math.sqrt(52), z, p: pval(z) };
}
// Volatilités égales ? Test de Pitman-Morgan sur séries appariées : corrélation entre (a + b) et (a − b)
function volTest(a, b) {
  const n = a.length, s = a.map((v, i) => v + b[i]), d = a.map((v, i) => v - b[i]), ms = moy(s), md = moy(d);
  let c = 0; for (let i = 0; i < n; i++) c += (s[i] - ms) * (d[i] - md);
  const r = c / (n - 1) / (ecart(s) * ecart(d)), tt = r * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
  return { r: ecart(a) / ecart(b), t: tt, p: pval(tt) };
}
// Test de Chow (rupture structurelle du MEDAF au milieu de la période, ou à l'indice `coupe`) : grand échantillon,
// 2 × F ~ χ²(2), p = exp(−χ²/2). Rupture = le comportement du titre a changé (scission, fusion, nouveau métier).
function chow(y, x, coupe) {
  const n = y.length, c = coupe || Math.floor(n / 2);
  const rss = (yy, xx) => { const m = mco(yy, xx); return yy.reduce((s, v, i) => s + (v - m.a - m.b * xx[i]) ** 2, 0); };
  const p0 = rss(y, x), p1 = rss(y.slice(0, c), x.slice(0, c)), p2 = rss(y.slice(c), x.slice(c));
  const F = ((p0 - p1 - p2) / 2) / ((p1 + p2) / (n - 4)), chi = 2 * F;
  return { F, p: Math.exp(-chi / 2), b1: mco(y.slice(0, c), x.slice(0, c)).b, b2: mco(y.slice(c), x.slice(c)).b };
}
// Étude d'événements sur tout l'univers : quand un titre a baissé « plus que son β ne l'explique » sur 13 semaines
// (résidu cumulé en z ≤ seuil, β et écart-type estimés sur les 52 semaines d'avant), que fait-il les 13 suivantes ?
// Échantillons non chevauchants ; moyenne par date puis t de Newey-West entre dates (dépendance croisée).
function signalTest(series, M, seuil = -1.5, h = 13, est = 52) {
  const T = M.length, parDate = new Map(); let nEv = 0;
  for (const r of series) for (let t = est + h; t + h <= T; t += h) {
    const fen = [...Array(est).keys()].map(j => t - h - est + j), av = [...Array(h).keys()].map(j => t - h + j), ap = [...Array(h).keys()].map(j => t + j);
    if ([...fen, ...av, ...ap].some(i => r[i] == null || M[i] == null)) continue;
    const m = mco(fen.map(i => r[i]), fen.map(i => M[i])), sd = Math.sqrt(m.vol_spec ** 2 / 52);
    const z = av.reduce((s, i) => s + r[i] - m.a - m.b * M[i], 0) / (sd * Math.sqrt(h));
    if (z > seuil) continue;
    const fut = ap.reduce((s, i) => s + r[i] - m.b * M[i], 0);
    if (!parDate.has(t)) parDate.set(t, []); parDate.get(t).push(fut); nEv++;
  }
  const moyD = [...parDate.keys()].sort((a, b) => a - b).map(t => moy(parDate.get(t)));
  if (moyD.length < 8) return null;
  return { ...moyNW(moyD), nEv, nDates: moyD.length };
}
// Optimisation sous contraintes d'exposition aux facteurs : min w'Σw − λ μ'w + ρ Σ_k (|B_k·w| − L_k)₊²
// sur {w ≥ 0, Σw = 1, w ≤ cap} (gradient projeté, pénalité croissante). B : K × n (β de chaque actif au facteur k).
function optFacteurs(S, mu, B, L, lam, cap, w0) {
  const n = mu.length; let w = w0 ? [...w0] : Array(n).fill(1 / n);
  const pas0 = 1 / (2 * Math.max(...S.map(r => r.reduce((s, v) => s + Math.abs(v), 0))));
  for (const rho of [10, 100, 1000, 10000]) {
    const Lip = 2 * Math.max(...S.map(r => r.reduce((s, v) => s + Math.abs(v), 0))) + 2 * rho * B.reduce((s, b, k) => s + (L[k] == null ? 0 : b.reduce((a, v) => a + v * v, 0)), 0), pas = 1 / Lip;
    for (let it = 0; it < 400; it++) {
      const g = S.map((r, i) => 2 * r.reduce((s, v, j) => s + v * w[j], 0) - lam * mu[i]);
      B.forEach((b, k) => { if (L[k] == null) return; const e = b.reduce((s, v, i) => s + v * w[i], 0), ex = Math.abs(e) - L[k];
        if (ex > 0) { const c = 2 * rho * ex * Math.sign(e); b.forEach((v, i) => { g[i] += c * v; }); } });
      w = plafonner(simplexe(w.map((v, i) => v - pas * g[i])), cap);
    }
  }
  return w;
}
// Répartition par échanges de tranches : max μ'w − λ w'Σw − Σ_k p_k |b_k·w| − coût × ventes, avec lo ≤ w ≤ hi, Σw = somme et
// des plafonds par groupe. dep : poids avant achats (ses ventes sont comptées). Tranches de `pas` : pas de lignes minuscules.
function optParts({ S, mu, lo, hi, dep, somme = 1, pas, lam, buts = [], groupes = [], cout = 0, debut = null }) {
  const n = mu.length, w = [...(debut || (cout ? dep : lo))], gr = groupes.map(g => pd(g.b, w)), e = 1e-9;
  const place = (j, d) => w[j] + d <= hi[j] + e && groupes.every((g, k) => !g.b[j] || gr[k] + d <= g.max + e);
  let reste = somme - w.reduce((a, b) => a + b, 0);
  while (reste > 1e-7) {                                  // départ admissible : tranches sur les titres qui ont le plus de place
    const d = Math.min(pas, reste); let m = -1; for (let j = 0; j < n; j++) if (place(j, d) && (m < 0 || hi[j] - w[j] > hi[m] - w[m])) m = j;
    if (m < 0) return null; w[m] += d; groupes.forEach((g, k) => { gr[k] += d * g.b[m]; }); reste -= d; }
  const Sw = mv(S, w), bw = buts.map(b => pd(b.b, w)), vente = (i, v) => Math.max(0, dep[i] - v);
  for (let it = 0; it < 600; it++) {
    let best = 1e-9, bi = -1, bj = -1, bd = 0;
    for (let i = 0; i < n; i++) { const d = Math.min(pas, w[i] - lo[i]); if (d < 1e-6) continue;
      for (let j = 0; j < n; j++) { if (j === i || w[j] + d > hi[j] + e || groupes.some((g, k) => gr[k] + d * (g.b[j] - g.b[i]) > g.max + e && g.b[j] > g.b[i])) continue;
        let g = d * (mu[j] - mu[i]) - lam * (2 * d * (Sw[j] - Sw[i]) + d * d * (S[i][i] + S[j][j] - 2 * S[i][j]));
        buts.forEach((b, k) => { g -= b.p * (Math.abs(bw[k] + d * (b.b[j] - b.b[i])) - Math.abs(bw[k])); });
        if (cout) g -= cout * (vente(i, w[i] - d) - vente(i, w[i]) + vente(j, w[j] + d) - vente(j, w[j]));
        if (g > best) { best = g; bi = i; bj = j; bd = d; } } }
    if (bi < 0) break;
    w[bi] -= bd; w[bj] += bd; for (let k = 0; k < n; k++) Sw[k] += bd * (S[k][bj] - S[k][bi]);
    buts.forEach((b, k) => { bw[k] += bd * (b.b[bj] - b.b[bi]); }); groupes.forEach((g, k) => { gr[k] += bd * (g.b[bj] - g.b[bi]); });
  }
  return w;
}
// Finance des achats. dep = parts détenues (somme 1 − c), c = part en argent disponible, achats = parts achetées par titre.
// L'argent disponible paie d'abord ; ce qui manque vient de la vente d'UN titre : celui choisi (source), sinon celui dont la vente
// laisse le meilleur score ; puis du suivant si le premier ne suffit pas. L'argent non utilisé est réparti comme le portefeuille.
function financer({ dep, achats, c, score, source = -1 }) {
  const s = achats.reduce((a, b) => a + b, 0), w = dep.map((v, i) => v + achats[i]), t = dep.reduce((a, b) => a + b, 0);
  if (s <= c + 1e-9) return { w: w.map((v, i) => v + (c - s) * (t > 0 ? dep[i] / t : 0)), ventes: [], reste: Math.max(0, c - s) };
  let d = s - c; const ventes = [], fait = new Set();
  while (d > 1e-9) {
    const l = dep.map((v, i) => i).filter(i => dep[i] > 1e-9 && !(achats[i] > 0) && !fait.has(i)); if (!l.length) return null;
    const suff = l.filter(i => dep[i] >= d - 1e-9), choix = !fait.size && l.includes(source) ? [source] : suff.length ? suff : l;
    const m = choix.reduce((a, i) => { const x = Math.min(d, dep[i]), z = [...w]; z[i] -= x; const q = score(z); return !a || q > a.q ? { i, x, q } : a; }, null);
    w[m.i] -= m.x; d -= m.x; fait.add(m.i); ventes.push({ i: m.i, v: m.x });
  }
  return { w, ventes, reste: 0 };
}
// Plafonne les poids (cap[i]) et redistribue l'excédent sur les actifs non plafonnés, au prorata
function plafonner(w, cap) {
  w = [...w];
  for (let it = 0; it < 20; it++) {
    let exc = 0; const libres = [];
    w.forEach((v, i) => { if (v > cap[i] + 1e-12) { exc += v - cap[i]; w[i] = cap[i]; } else if (v < cap[i] - 1e-12) libres.push(i); });
    if (exc < 1e-12 || !libres.length) break;
    const s = libres.reduce((a, i) => a + w[i], 0);
    libres.forEach(i => { w[i] += s > 0 ? exc * w[i] / s : exc / libres.length; });
  }
  return w;
}
// Walk-forward : toutes les `pas` semaines, on n'utilise QUE les `est` semaines précédentes pour fixer les poids,
// puis on applique ces poids aux semaines suivantes (jamais vues). R : k séries hebdo complètes (null = pas coté),
// regles : { nom: (S, mu, dispo) => poids }, M : marché (pour β), cap : plafonds. Renvoie les rendements réalisés.
function horsEchantillon(R, M, rf, regles, cap, est = 156, pas = 13) {
  const T = M.length, k = R.length, out = Object.fromEntries(Object.keys(regles).map(n => [n, []])), dates = [];
  for (let t0 = est + 1; t0 + 1 < T; t0 += pas) {
    const fen = [...Array(est).keys()].map(j => t0 - est + j), suite = [...Array(Math.min(pas, T - t0)).keys()].map(j => t0 + j);
    if (fen.some(i => M[i] == null)) continue;
    const dispo = [...Array(k).keys()].filter(i => fen.every(t => R[i][t] != null) && suite.every(t => R[i][t] != null));
    if (dispo.length < 2) continue;
    const X = dispo.map(i => fen.map(t => R[i][t])), Mx = fen.map(t => M[t]);
    const S = covariance(X, true).S.map(r => r.map(v => v * 52)), mu = X.map(x => rf + Math.max(0, mco(x, Mx).b) * 0.05);
    for (const [nom, f] of Object.entries(regles)) {
      let w = f(S, mu, dispo); if (!w) continue; w = plafonner(w, dispo.map(i => cap[i]));
      for (const t of suite) out[nom].push(dispo.reduce((s, i, j) => s + w[j] * R[i][t], 0));
    }
    suite.forEach(t => dates.push(t));
  }
  return { out, dates };
}
return { facteurDcf, projection, optParts, financer, optFacteurs, chow, signalTest, volTest, moyNW, sharpeTest, plafonner, horsEchantillon, moy, ecart, phi, pval, stats, mco, mcoMulti, cibles, diversifier, idees, attribution, moment, inverse, covariance, simplexe, optLong, frontiere, point };
})();

if (typeof module !== 'undefined') module.exports = ECO;

// ------------------------------------------------------------ interface
if (typeof document !== 'undefined') (() => {
let COMPTE = null, D3D = null, REC_COUV = [], FICHES = new Set(), GAUCHE_ACT = [], FS_COUR = [], VA_LANCER = null, BT_LANCER = null, GAUCHE = new Set(), CANDS = [], P = null, idx = new Map(), choix = null, VU = new Map(), EVT = {}, IDEES_GRAPHE = [], X_COUR = [], CAL_ECO = new Map();
const CLE = 'radar-eco', opt = (() => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } })();
// « Le marché » : les actions du monde entier (XAW, en CAD) par défaut. Avec le S&P 500, tout ce qui n'est pas américain paraissait mauvais.
const REFS = { MONDE: ['XAW.TO', 'CAD'], SPY: ['SPY', 'USD'], '^STOXX': ['^STOXX', 'EUR'] };
const refChoisie = () => { const r = opt.ref2 || 'MONDE'; return REFS[r] && (P.reperes[REFS[r][0]] || P.cours[REFS[r][0]]) ? r : 'SPY'; };
const nomRef = r => r === 'MONDE' ? t('ref_monde') : r === 'SPY' ? 'S&P 500' : 'Stoxx 600';
const baseDefaut = () => { try { return JSON.parse(localStorage.getItem('radar-portefeuille'))?.base || 'EUR'; } catch (e) { return 'EUR'; } };
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(opt)); } catch (e) {} };
const pc = (v, d = 1) => v == null || isNaN(v) ? '—' : nb(v * 100, d) + ' %';
const etoiles = p => p < 0.01 ? '***' : p < 0.05 ? '**' : p < 0.1 ? '*' : '';

function usdPar(dev, i) {
  if (dev === 'USD') return 1;
  if (dev === 'GBp') { const g = P.change_usd.GBP; return g && g[i] != null ? g[i] / 100 : null; }
  const s = P.change_usd[dev]; return s && s[i] != null ? s[i] : null;
}
const enBase = (serie, dev, base) => serie.map((v, i) => { if (v == null) return null; const a = usdPar(dev, i), b = usdPar(base, i); return a == null || b == null ? null : v * a / b; });
const rend = a => a.map((v, i) => i && v != null && a[i - 1] != null ? v / a[i - 1] - 1 : null);

// Facteurs de l'APT : rendements hebdomadaires en USD (long-short : a − b ; sinon a − rf)
// Facteurs (long-short ou excédentaires) : style, taux, crédit, matières, devises, régions. '$CAD' = taux de change.
const FACTEURS = [['taille', 'IWM', 'SPY'], ['valeur', 'VTV', 'VUG'], ['momentum', 'MTUM', 'SPY'], ['qualite', 'QUAL', 'SPY'], ['basvol', 'USMV', 'SPY'],
  ['taux', 'IEF', null], ['credit', 'HYG', 'IEF'], ['inflation', 'TIP', 'IEF'], ['matieres', 'DBC', null], ['energie', 'XLE', 'SPY'],
  ['dollar', 'UUP', null], ['cad', '$CAD', null], ['intl', 'VEA', 'SPY'], ['emergents', 'VWO', 'SPY']];
function facteurs(ok, rfs) {
  const serie = tk => tk === '$CAD' ? rend(P.dates.map((_, i) => usdPar('CAD', i))) : P.cours[tk] ? rend(P.cours[tk]) : null;
  return FACTEURS.filter(([, a, b]) => serie(a) && (!b || serie(b))).map(([k, a, b]) => {
    const ra = serie(a), rb = b ? serie(b) : null;
    return { k, a, b, v: ok.map(i => ra[i] == null || (rb && rb[i] == null) ? null : ra[i] - (rb ? rb[i] : rfs)) };
  }).filter(f => f.v.every(x => x != null));
}


// Analyse économétrique d'UN titre (tes titres ou une idée ★) : MEDAF + APT, coefficients, t de Newey-West,
// p, significativité, R², tests de normalité et d'autocorrélation, et lecture en clair de ce qui le fait bouger.
// APT d'un titre sans les facteurs construits avec lui-même (HYG dans « crédit » = HYG − IEF, IEF dans « taux »…) :
// sinon la régression est une identité comptable (R² = 100 %, t de plusieurs centaines). Les coefficients retirés valent 0, p = 1.
function aptDe(tk, y, Mx, fs) {
  if (!fs.length) return null;
  const garde = fs.map(f => f.a !== tk && f.b !== tk), reg = ECO.mcoMulti(y, [Mx, ...fs.filter((_, j) => garde[j]).map(f => f.v)]);
  if (!reg || garde.every(Boolean)) return reg;
  const exp = (arr, z) => { const o = [arr[0], arr[1]]; let k = 2; garde.forEach(g => o.push(g ? arr[k++] : z)); return o; };
  return { ...reg, b: exp(reg.b, 0), se: exp(reg.se, 0), t: exp(reg.t, 0), p: exp(reg.p, 1), exclus: fs.filter((_, j) => !garde[j]).map(f => f.k) };
}
const A_ = (k, l) => COURS.aide(k, l);

// Panneau « Test hors échantillon » : les règles de l'app appliquées dans le passé, sans connaître la suite
function testHors(Rfull, Mfull, wa, rf, base) {
  const tks = [...choix, ...IDEES_GRAPHE.map(d => d.tk)], k0 = choix.length;
  // référence : l'indice de marché choisi (S&P 500 ou Stoxx 600), toujours disponible sur 10 ans
  const bench = '__marche__';
  const R = [...Rfull, ...IDEES_GRAPHE.map(d => rend(enBase(P.cours[d.tk], deviseA(d.tk), base))), Mfull];
  const all = [...tks, bench], fnb = all.map(tk => tk === bench || idx.get(tk)?.s === 'FNB');
  const cap = all.map((tk, i) => tk === bench ? 1 : fnb[i] ? 0.30 : 0.10), w0 = all.map((_, i) => i < k0 && wa ? wa[i] : 0);
  // sous-ensemble : optimisation sur les actifs disponibles qui respectent le filtre, poids 0 ailleurs
  const sous = (S, mu, dispo, garde, f) => { const j = dispo.map((i, n) => garde(i) ? n : -1).filter(n => n >= 0); if (j.length < 2) return null;
    const w = f(j.map(a => j.map(b => S[a][b])), j.map(a => mu[a])); if (!w) return null;
    const out = dispo.map(() => 0); j.forEach((n, m) => { out[n] = w[m]; }); return ECO.plafonner(out, dispo.map(i => cap[i])); };
  const regles = {
    actuel: (S, mu, d) => { const w = d.map(i => i === all.length - 1 ? 0 : w0[i]), s = w.reduce((a, b) => a + b, 0); return s > 0 ? w.map(v => v / s) : d.map(i => i < k0 ? 1 : 0).map((v, _, a) => v / a.reduce((x, y) => x + y, 0)); },
    egal: (S, mu, d) => { const w = d.map(i => i < k0 ? 1 : 0), s = w.reduce((a, b) => a + b, 0); return s ? w.map(v => v / s) : null; },
    minvar: (S, mu, d) => sous(S, mu, d, i => i < k0 || (i < tks.length && IDEES_GRAPHE[i - k0]?.div), (s, m) => ECO.frontiere(s, m, rf, false, 12)?.minvar.w),
    tangent: (S, mu, d) => sous(S, mu, d, i => i < tks.length, (s, m) => ECO.frontiere(s, m, rf, false, 12)?.tangent?.w),
    bench: (S, mu, d) => d.includes(all.length - 1) ? d.map(i => i === all.length - 1 ? 1 : 0) : null
  };
  const res = ECO.horsEchantillon(R, Mfull, rf, regles, all.map(() => 1), 156, 13);
  const ref = res.out.actuel, rfs = rf / 52;
  if (!ref || ref.length < 52) return `<p>${t('bt_court')}</p>`;
  const lignes = Object.entries(res.out).filter(([, r]) => r.length === ref.length).map(([nom, r]) => {
    const st = ECO.stats(r, rf), ex = r.map(v => v - rfs), exRef = ref.map(v => v - rfs);
    const sh = nom === 'actuel' ? null : ECO.sharpeTest(ex, exRef), md = nom === 'actuel' ? null : ECO.moyNW(r.map((v, i) => v - ref[i])), vt = nom === 'actuel' ? null : ECO.volTest(r, ref);
    const sig = x => x == null ? '' : x.p < 0.05 ? `<span class="pos">${t('bt_sig')}</span>` : `<span class="mut">${t('bt_nonsig')}</span>`;
    return `<tr><td><b>${t('bt_' + nom)}</b></td><td class="n">${pc(st.ann)}</td><td class="n">${pc(st.vol)}</td><td class="n">${nb(st.sharpe, 2)}</td><td class="n">${pc(st.mdd)}</td>`
      + `<td class="n">${sh ? `${(sh.d > 0 ? '+' : '') + nb(sh.d, 2)}<br><span class="mut">p = ${nb(sh.p, 2)}</span> ${sig(sh)}` : '—'}</td>`
      + `<td class="n">${md ? `${(md.m > 0 ? '+' : '') + pc(md.m * 52)}<br><span class="mut">t = ${nb(md.t, 1)}</span>` : '—'}</td>`
      + `<td class="n">${vt ? `× ${nb(vt.r, 2)}<br><span class="mut">p = ${nb(vt.p, 3)}</span> ${sig(vt)}` : '—'}</td></tr>`; }).join('');
  const d0 = P.dates[res.dates[0]], d1 = P.dates[res.dates.at(-1)];
  return `<p class="mut" style="margin-top:0">${t('bt_periode', { d0, d1, n: ref.length })}</p>
    <div class="scroll"><table class="ptab"><thead><tr><th>${t('bt_regle')}</th><th class="n">${t('e_rend_ann')}</th><th class="n">${t('e_vol')}</th><th class="n">Sharpe</th><th class="n">${t('e_mdd')}</th><th class="n">${t('bt_dsharpe')}</th><th class="n">${t('bt_drend')}</th><th class="n">${t('bt_dvol')}</th></tr></thead><tbody>${lignes}</tbody></table></div>
    <p class="mut">${t('bt_lecture')}</p><p class="alerte">${t('bt_limites')}</p>`;
}

// Panneau « Valider les idées par l'économétrie » : rupture structurelle (Chow), stabilité du β, α APT,
// et test sur tout l'univers du signal « baisse excessive propre au titre » (étude d'événements)
function validation(X, Mx, fs, rfs) {
  const titres = [...IDEES_GRAPHE.filter(d => !d.div).map(d => ({ tk: d.tk, r: d.r, idee: true })),
    ...choix.map((tk, i) => ({ tk, r: X[i] })).filter(d => idx.get(d.tk)?.s !== 'FNB')];
  const actions = CANDS.filter(c => idx.get(c.tk)?.s !== 'FNB' && idx.get(c.tk)?.c === 'Actions').map(c => c.r.map(v => v - rfs));
  const sig = ECO.signalTest(actions, Mx), sigOk = sig && sig.m > 0 && sig.p < 0.05;
  const lignes = titres.map(d => { const y = d.r.map(v => v - rfs), ch = ECO.chow(y, Mx), apt = aptDe(d.tk, y, Mx, fs);
    const m = ECO.mco(y.slice(-65, -13), Mx.slice(-65, -13)), sd = m.vol_spec / Math.sqrt(52);
    const z = y.slice(-13).reduce((s, v, j) => s + v - m.a - m.b * Mx[Mx.length - 13 + j], 0) / (sd * Math.sqrt(13));
    const rupture = ch.p < 0.05, aNeg = apt && apt.b[0] < 0 && apt.p[0] < 0.05, signal = z <= -1.5;
    const verdict = rupture || aNeg ? `<span class="neg">${t('va_prudence')}</span>` : signal && sigOk ? `<span class="pos"><b>${t('va_fort')}</b></span>` : `<span class="pos">${t('va_ok')}</span>`;
    return `<tr><td><b>${esc(d.tk)}${d.idee ? ' ★' : ''}</b></td><td class="n">${nb(ch.b1, 2)} → ${nb(ch.b2, 2)}<br><span class="mut">p = ${nb(ch.p, 3)}</span>${rupture ? ` <span class="neg">${t('va_rupture')}</span>` : ''}</td>`
      + `<td class="n">${apt ? `${pc(apt.b[0] * 52)}<br><span class="mut">t = ${nb(apt.t[0], 1)}</span>` : '—'}</td><td class="n">${nb(z, 1)}${signal ? ` <span class="pos">${t('va_signal')}</span>` : ''}</td><td>${verdict}</td></tr>`; }).join('');
  return `<p class="${sigOk ? 'pos' : 'mut'}" style="margin-top:0"><b>${sig ? t(sigOk ? 'va_sig_ok' : 'va_sig_non', { m: pc(sig.m), t: nb(sig.t, 1), n: sig.nEv, d: sig.nDates }) : t('va_sig_court')}</b></p>
    <div class="scroll"><table class="ptab"><thead><tr><th>${t('c_titre')}</th><th class="n">${COURS.aide('beta', t('va_chow'))}</th><th class="n">${COURS.aide('alpha', t('va_alpha'))}</th><th class="n">${t('va_z')}</th><th>${t('va_verdict')}</th></tr></thead><tbody>${lignes}</tbody></table></div>
    <p class="mut">${t('va_lecture')}</p>`;
}

// Cartes lisibles sur téléphone : nom et explication en pleine largeur, effet chiffré dessous, bouton Essayer
const carte = (tk, lignes, effet) => { const f = idx.get(tk) || {};
  return `<div style="border-top:1px solid var(--line);padding:10px 0"><div><b>${esc(tk)}</b>${pastilleCdr(tk)} <span class="mut">${esc(f.n || '')}</span></div>
    ${lignes.map(l => `<div class="mut" style="font-size:13px">${l}</div>`).join('')}${effet ? `<div style="font-size:14px;margin-top:2px">${effet}</div>` : ''}
    <button class="btn sec" style="min-height:32px;width:auto;display:inline-block;margin-top:6px;padding:4px 14px" data-essai="${esc(tk)}">${t('d_essayer')}</button> ${btnEcarter(tk)}</div>`; };
const carteCouv = (o, x, volP, muP) => carte(o.tk, [t('sf_red_l', { bc: nb(o.bc, 2), c: nb(o.corr, 2) })],
  t('rc_effet10', { f: t('f_' + x.k), b0: nb(x.b, 2), b1: nb(o.b2, 2), v0: pc(volP), v1: pc(o.v2), r0: pc(muP), r1: pc(o.m2) }));

// Panneau « Recommandations » : 1) actions sous-évaluées ★ ; 2) pour chacun de tes titres, des équivalents
// (corrélation ≥ 0,75) moins volatils ; 3) ce qui réduit tes expositions aux facteurs (calculé par sensibilites())
// « Tes deux leviers » : ce qui baisse le plus ton risque, et ce qui monte le plus ton rendement attendu,
// cherché dans tout l'univers achetable (10 % du portefeuille chacun, le reste réduit d'autant)
function leviers(X, wa, M, rf, esp) {
  const rp = X[0].map((_, k) => X.reduce((s, a, j) => s + wa[j] * a[k], 0)), an = Math.sqrt(52), s0 = ECO.ecart(rp) * an, r0 = X.reduce((s, a, i) => s + wa[i] * esp(a, choix[i]), 0);
  const fnb = tk => idx.get(tk)?.s === 'FNB' || idx.get(tk)?.c !== 'Actions';
  const corr = (a, b) => { const ma = ECO.moy(a), mb = ECO.moy(b); let c = 0; for (let i = 0; i < a.length; i++) c += (a[i] - ma) * (b[i] - mb); return c / (a.length - 1) / (ECO.ecart(a) * ECO.ecart(b)); };
  const E = CANDS.filter(c => !EVT[c.tk]).map(c => { const et = !fnb(c.tk) && sousEvalG(VU.get(c.tk));
    return { tk: c.tk, r: c.r, et, fnb: fnb(c.tk), ds: ECO.ecart(rp.map((v, i) => 0.9 * v + 0.1 * c.r[i])) * an - s0, dr: 0.1 * (esp(c.r, c.tk) - r0) }; });
  const varies = l => { const g = []; for (const x of l) if (!g.some(y => corr(x.r, y.r) > 0.9)) { g.push(x); if (g.length === 3) break; } return g; };   // pas trois fois la même chose
  const baisse = varies(E.filter(x => x.ds < -0.002 && (x.fnb || x.et)).sort((a, b) => (b.dr - b.ds * 0.3) - (a.dr - a.ds * 0.3)));   // 1 pt de risque en moins vaut 0,3 pt de rendement
  const monte = varies([...E.filter(x => x.et && x.dr > 0.0005).sort((a, b) => b.dr - a.dr), ...E.filter(x => x.fnb && x.dr > 0.0005).sort((a, b) => b.dr / Math.max(0.001, b.ds) - a.dr / Math.max(0.001, a.ds))]);
  return { baisse, monte };
}
// Modèle parcimonieux : on retire un à un les facteurs non significatifs (p > 0,05), le marché reste toujours.
// Renvoie les indices gardés (dans `facs`) et la régression finale.
function modeleReduit(y, facs) {
  let garde = facs.map((_, j) => j), reg = ECO.mcoMulti(y, garde.map(j => facs[j]));
  for (let it = 0; reg && it < facs.length; it++) {
    let pire = -1, pmax = 0.05;
    garde.forEach((j, n) => { if (j !== 0 && reg.p[n + 1] > pmax) { pmax = reg.p[n + 1]; pire = n; } });
    if (pire < 0) break;
    garde = garde.filter((_, n) => n !== pire); reg = ECO.mcoMulti(y, garde.map(j => facs[j]));
  }
  return { garde, reg };
}
// Panneau « Sensibilités aux facteurs » : expositions de ton portefeuille (β, t, part du risque) et construction
// d'un portefeuille dont les expositions choisies sont limitées
function sensibilites(X, Mx, fs, rfs, rf, wa, esp) {
  const ideesI = IDEES_GRAPHE.filter(d => !choix.includes(d.tk)), tks = [...choix, ...ideesI.map(d => d.tk)], k0 = choix.length;
  const Y = [...X, ...ideesI.map(d => d.r)], facs = [Mx, ...fs.map(f => f.v)], noms = ['marche', ...fs.map(f => f.k)];
  const regs = Y.map((r, i) => aptDe(tks[i], r.map(v => v - rfs), Mx, fs));
  if (regs.some(r => !r)) return `<p>${t('e_apt_bientot')}</p>`;
  const B = noms.map((_, k) => regs.map(r => r.b[k + 1]));            // K × n
  const w0 = tks.map((_, i) => i < k0 ? (wa ? wa[i] : 1 / k0) : 0);
  const rp = Y[0].map((_, t2) => Y.reduce((s, r, i) => s + w0[i] * r[t2], 0)), regP = ECO.mcoMulti(rp.map(v => v - rfs), facs);
  const vp = ECO.ecart(rp) ** 2;
  const part = k => { const f = facs[k], mf = ECO.moy(f), mr = ECO.moy(rp); let c = 0; for (let i = 0; i < f.length; i++) c += (f[i] - mf) * (rp[i] - mr); return regP.b[k + 1] * c / (f.length - 1) / vp; };
  const C = ECO.covariance(Y, opt.lw !== false), S = C.S.map(r => r.map(v => v * 52)), mu = Y.map((r, i) => esp(r, tks[i]));
  const lim = opt.flim || {}, L = noms.map(k => lim[k] == null || lim[k] === '' ? null : +lim[k]);
  const cap = tks.map(tk => idx.get(tk)?.s === 'FNB' ? 0.30 : 0.10);
  let res = null;
  if (L.some(v => v != null)) {
    let meil = null;
    // contrainte supplémentaire : 30 % au plus en actions individuelles (objectif : surtout des FNB larges)
    const Bc = [...B, tks.map(tk => idx.get(tk)?.s === 'FNB' ? 0 : 1)], Lc = [...L, 0.30];
    for (const lam of [0.05, 0.1, 0.2, 0.4, 0.8, 1.6]) { const w = ECO.optFacteurs(S, mu, Bc, Lc, lam, cap, null), q = ECO.point(S, mu, w);
      const okL = Lc.every((l, k) => l == null || Math.abs(Bc[k].reduce((s, v, i) => s + v * w[i], 0)) <= l + 0.02);
      const sh = (q.r - rf) / q.s; if (okL && (!meil || sh > meil.sh)) meil = { w, q, sh }; }
    res = meil;
  }
  const expo = w => noms.map((_, k) => B[k].reduce((s, v, i) => s + v * w[i], 0));
  const e0 = expo(w0), e1 = res ? expo(res.w) : null, q0 = ECO.point(S, mu, w0);
  const sel = k => `<select data-flim="${k}" style="min-height:32px">${[['', t('sf_libre')], ['0.3', '|β| ≤ 0,3'], ['0.15', '|β| ≤ 0,15'], ['0.05', t('sf_neutre')]].map(([v, l]) => `<option value="${v}" ${String(lim[k] ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const lignes = noms.map((k, j) => { const sig = regP.p[j + 1] < 0.05, pr = part(j);
    return `<tr><td><b>${t('f_' + k)}</b><br><span class="mut" style="font-size:12px">${t('sf_d_' + k)}</span></td><td class="n">${nb(regP.b[j + 1], 2)}${sig ? '**' : ''}<br><span class="mut">t = ${nb(regP.t[j + 1], 1)}</span></td>`
      + `<td class="n">${pc(pr, 0)}</td><td>${sel(k)}</td>${res ? `<td class="n"><b>${nb(e1[j], 2)}</b></td>` : ''}</tr>`; }).join('');
  const resid = 1 - noms.reduce((s, _, j) => s + part(j), 0);
  // D'où vient ton risque (résumé) et comment réduire chaque exposition significative : titres de l'univers
  // dont le β au facteur est de signe opposé ; effet d'y mettre 10 %
  const parts = noms.map((k, j) => ({ k, j, p: part(j), b: regP.b[j + 1], t: regP.t[j + 1] })).filter(x => x.p > 0.02).sort((a, b) => b.p - a.p);
  const resume = t('sf_resume', { l: parts.slice(0, 4).map(x => `${t('f_' + x.k)} ${pc(x.p, 0)}`).join(', '), r: pc(Math.max(0, resid), 0) });
  const aReduire = noms.map((k, j) => ({ k, j, b: regP.b[j + 1], t: regP.t[j + 1], p: part(j) })).filter(x => Math.abs(x.t) > 1.96 && x.p > 0.02).sort((a, b) => b.p - a.p).slice(0, 4);
  const volP = ECO.ecart(rp) * Math.sqrt(52), muP = w0.reduce((s, v, i) => s + v * mu[i], 0);
  const candReg = aReduire.length ? CANDS.filter(c => !tks.includes(c.tk)).slice(0, 1200).map(c => ({ c, reg: ECO.mcoMulti(c.r.map(v => v - rfs), facs) })).filter(x => x.reg) : [];
  REC_COUV = [];
  const couv = aReduire.map(x => {
    // marché : on cherche des actifs à β faible (obligations, défensifs) ; autres facteurs : β de signe opposé et significatif
    const opp = candReg.filter(o => x.k === 'marche' ? o.reg.b[1] < 0.3 && o.reg.b[1] < x.b - 0.4 : Math.sign(o.reg.b[x.j + 1]) === -Math.sign(x.b) && Math.abs(o.reg.t[x.j + 1]) > 1.96).map(o => {
      const r = o.c.r, n = r.length, mr = ECO.moy(r), mp = ECO.moy(rp); let cv = 0; for (let i = 0; i < n; i++) cv += (r[i] - mr) * (rp[i] - mp); cv /= n - 1;
      const vr = ECO.ecart(r) ** 2, v2 = Math.sqrt((0.81 * vp + 0.01 * vr + 0.18 * cv) * 52), b2 = 0.9 * x.b + 0.1 * o.reg.b[x.j + 1], m2 = 0.9 * muP + 0.1 * esp(r, o.c.tk);
      return { tk: o.c.tk, bc: o.reg.b[x.j + 1], b2, v2, m2, corr: cv / Math.sqrt(vr * vp) };
    }).filter(o => o.v2 <= volP + 0.002 && o.m2 >= muP - 0.006)      // pas plus de risque total, et au plus 0,6 pt de rendement attendu perdu
      .filter(o => idx.get(o.tk)?.s === 'FNB' || (x.k !== 'marche' && (potCalcul(VU.get(o.tk)) ?? -1) >= 0))   // marché : FNB seulement ; ailleurs, pas d'action jugée surévaluée
      .sort((a, b) => Math.abs(a.b2) - Math.abs(b.b2) || a.v2 - b.v2).slice(0, 3);
    REC_COUV.push({ x, opp, volP, muP });
    return `<div class="sea" style="margin-top:8px"><b>${t('sf_red_t', { f: t('f_' + x.k), b: nb(x.b, 2), p: pc(x.p, 0) })}</b>
      ${opp.length ? opp.map(o => carteCouv(o, x, volP, muP)).join('') : `<p class="mut">${t('sf_red_rien')}</p>`}</div>`;
  }).join('');
  const poids = res ? tks.map((tk, i) => [tk, res.w[i], w0[i]]).filter(x => x[1] >= 0.01 || x[2] >= 0.01).sort((a, b) => b[1] - a[1]) : [];
  // Ton équation : modèle réduit aux facteurs significatifs, intervalles de confiance à 95 % (± 1,96 × erreur de Newey-West)
  const MR = modeleReduit(rp.map(v => v - rfs), facs), rg = MR.reg, total = wa ? wa.total : 0, devB = opt.base || baseDefaut();
  const terme = (j, n) => { const b = rg.b[n + 1], e = 1.96 * rg.se[n + 1]; return `<span style="white-space:nowrap">${b < 0 ? '−' : '+'} ${nb(Math.abs(b), 2)} <span class="mut">(± ${nb(e, 2)})</span> × ${t('f_' + noms[j])}</span>`; };
  const equation = `<div class="sea" style="font-size:15px;line-height:1.9"><b>${t('sf_eq_r')}</b> = ${pc(rg.b[0] * 52)} <span class="mut">(± ${pc(1.96 * rg.se[0] * 52)})</span> ${MR.garde.map(terme).join(' ')} <span style="white-space:nowrap">+ ε</span></div>
    <p class="mut" style="margin:4px 0">${t('sf_eq_d', { r2: nb(rg.r2aj * 100, 0), e: pc(rg.se_e * Math.sqrt(52)), n: rg.n, k: MR.garde.length, K: noms.length })}</p>`;
  // Scénarios : impact = Σ β × choc, intervalle à 95 % = incertitude des β (Σ choc² × se²) + part propre sur un mois (σ_ε × √4)
  const SCEN = [['krach', [[0, -0.20]]], ['usd', [['dollar', 0.05]]], ['cad', [['cad', 0.05]]], ['emerg', [['emergents', -0.10]]], ['taux', [['taux', -0.05]]]];
  const scen = SCEN.map(([k, chocs]) => { let m = 0, v = 0, ok = true;
    chocs.forEach(([f, c]) => { const j = f === 0 ? 0 : noms.indexOf(f), n = MR.garde.indexOf(j); if (j < 0) { ok = false; return; } if (n >= 0) { m += rg.b[n + 1] * c; v += (c * rg.se[n + 1]) ** 2; } });
    if (!ok) return '';
    const e = 1.96 * Math.sqrt(v + 4 * rg.se_e ** 2);
    return `<tr><td>${t('sf_sc_' + k)}</td><td class="n"><b class="${m < 0 ? 'neg' : 'pos'}">${m > 0 ? '+' : ''}${pc(m)}</b><br><span class="mut">${pc(m - e)} … ${pc(m + e)}</span></td>${total ? `<td class="n">${m > 0 ? '+' : '−'}${nb(Math.abs(m * total), 0)} ${devB}</td>` : ''}</tr>`; }).join('');
  // β marché simple (MEDAF), comme celui des candidats — pas le coefficient « marché » de l'APT (regP.b[1])
  // β marché visé : mélange de ton portefeuille avec UN titre de l'univers, w = (β actuel − β visé) / (β actuel − β du titre)
  const bP = ECO.mco(rp.map(v => v - rfs), Mx).b, bVise = opt.bcible == null || opt.bcible === '' ? null : +opt.bcible;
  let blocB = '';
  if (bVise != null && Math.abs(bVise - bP) > 0.02) {
    const baisse = bVise < bP, shP = (muP - rf) / volP;
    const pistes = CANDS.filter(c => !tks.includes(c.tk)).slice(0, 1200).map(c => { const m = ECO.mco(c.r.map(v => v - rfs), Mx); if (!m) return null;
      const bc = m.b ?? m.beta; if (bc == null || (baisse ? bc > bVise - 0.1 : bc < bVise + 0.1)) return null;
      const w = (bP - bVise) / (bP - bc); if (!(w > 0 && w <= (baisse ? 0.6 : 0.5))) return null;
      const rm = rp.map((v, i) => (1 - w) * v + w * c.r[i]), vol = ECO.ecart(rm) * Math.sqrt(52), mu1 = (1 - w) * muP + w * esp(c.r, c.tk);
      return { tk: c.tk, bc, w, vol, mu1, sh: (mu1 - rf) / vol }; }).filter(Boolean)
      .filter(o => idx.get(o.tk)?.s === 'FNB' || o.w <= 0.10)   // une action seule : 10 % au plus
      .sort((a, b) => b.sh - a.sh).slice(0, 4);
    blocB = pistes.length ? pistes.map(o => `<div style="border-top:1px solid var(--line);padding:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(o.tk)}</b><span><b>${pc(o.w, 0)}</b>${total ? ` · ${nb(o.w * total, 0)} ${devB}` : ''}</span></div>
      <div class="mut" style="font-size:13px">${esc(idx.get(o.tk)?.n || '')} · β ${nb(o.bc, 2)} · ${t('bc_effet', { v0: pc(volP), v1: pc(o.vol), r0: pc(muP), r1: pc(o.mu1) })}</div>
      <button class="btn sec" style="min-height:30px;width:auto;display:inline-block;margin-top:4px;padding:4px 14px" data-essai="${esc(o.tk)}">${t('d_essayer')}</button></div>`).join('')
      : `<p class="mut">${t('bc_aucun')}</p>`;
  }
  const choixB = `<select data-bcible style="min-height:32px">${['', '0', '0.2', '0.4', '0.6', '0.8', '1', '1.2', '1.4'].map(v => `<option value="${v}" ${String(opt.bcible ?? '') === v ? 'selected' : ''}>${v === '' ? t('bc_aucunchoix') : nb(+v, 1)}</option>`).join('')}</select>`;
  return `<p style="margin-top:0"><b>${resume}</b></p>
    <div style="margin:10px 0;padding:12px;border:1px solid var(--line);border-radius:10px"><h3 style="margin:0 0 4px">${t('bc_titre')}</h3>
      <p class="mut" style="font-size:13px;margin:0 0 6px">${t('bc_expl', { b: nb(bP, 2) })}</p><label>${t('bc_vise')} ${choixB}</label>${blocB}</div>
    <h3 style="margin:10px 0 4px">${t('sf_eq_titre')}</h3>${equation}
    <h3 style="margin:12px 0 4px">${t('sf_sc_titre')}</h3><p class="mut" style="margin:0 0 4px">${t('sf_sc_d')}</p>
    <div class="scroll"><table class="cmp"><thead><tr><th>${t('sf_sc_choc')}</th><th class="n">${t('sf_sc_impact')}</th>${total ? `<th class="n">${t('sf_sc_montant')}</th>` : ''}</tr></thead><tbody>${scen}</tbody></table></div>
    ${aReduire.length ? `<h3 style="margin:10px 0 0">${t('sf_red_titre')}</h3><p class="mut" style="margin:2px 0">${t('sf_red_d')}</p>${couv}` : `<p>${t('sf_red_aucune')}</p>`}
    <h3 style="margin:14px 0 4px">${t('sf_detail')}</h3>
    <p class="mut" style="margin-top:0">${t('sf_intro', { k: fs.length, r2: nb(regP.r2aj * 100, 0), res: pc(resid, 0) })}</p>
    <div class="scroll"><table class="ptab"><thead><tr><th>${t('sf_facteur')}</th><th class="n">${t('sf_beta')}</th><th class="n">${t('sf_part')}</th><th>${t('sf_limite')}</th>${res ? `<th class="n">${t('sf_apres')}</th>` : ''}</tr></thead><tbody>${lignes}</tbody></table></div>
    <p class="mut">${t('sf_lecture')}</p>
    ${res ? `<h3 style="margin:12px 0 4px">${t('sf_resultat')}</h3>
      <p>${t('pr_avant')} ${pc(q0.r)} <span class="mut">· ${pc(q0.s)} · Sharpe ${nb((q0.r - rf) / q0.s, 2)}</span><br>${t('pr_apres')} <b>${pc(res.q.r)} · ${pc(res.q.s)} · Sharpe ${nb(res.sh, 2)}</b></p>
      <div class="scroll"><table class="cmp"><thead><tr><th></th><th>${t('e_actuel')}</th><th>${t('j_cible')}</th></tr></thead><tbody>
      ${poids.map(([tk, c, a]) => `<tr><td><b>${esc(tk)}</b></td><td class="n">${pc(a, 0)}</td><td class="n"><b>${pc(c, 0)}</b></td></tr>`).join('')}</tbody></table></div>`
      : L.some(v => v != null) ? `<p class="alerte">${t('sf_impossible')}</p>` : `<p>${t('sf_choisir')}</p>`}`;
}

// Méthodes derrière un potentiel (mêmes règles que methodes() de verdict.py) : DCF (banques et assureurs : bénéfices versables, banque.py), comparables,
// dividendes, analystes ; au-delà de +150 %, le chiffre vient presque toujours d'une année exceptionnelle.
const MODELES = [['fcfe', 'mt_dcf'], ['comp', 'mt_comp'], ['ddm', 'mt_div'], ['analystes', 'mt_ana']];
const voixL = v => MODELES.filter(([k]) => v[k] != null && v[k] <= 150 && !(k === 'fcfe' && EVT[v.t]) && !(k === 'ddm' && EVT[v.t]));
const voix = v => voixL(v).length;
// Potentiel central = médiane des méthodes
const potRobuste = v => { if (!v) return null; const l = voixL(v).map(([k]) => v[k]).sort((a, b) => a - b), n = l.length;
  return n ? (n % 2 ? l[(n - 1) / 2] : (l[n / 2 - 1] + l[n / 2]) / 2) : null; };
// Potentiel PRUDENT = la plus basse des méthodes et du contrôle indépendant (moyenne de ses deux scénarios)
const potPrudent = v => { if (!v) return null; const l = voixL(v).map(([k]) => v[k]), c = v.ctrl;
  if (!EVT[v.t] && c) l.push((c.pot + (c.pot_recent ?? c.pot)) / 2);
  return l.length ? Math.min(...l) : null; };
// Potentiel utilisé dans TOUS les rendements attendus : un potentiel positif est ramené au potentiel prudent (0 au moins) ;
// un potentiel négatif est gardé tel quel.
const potCalcul = v => { const p = potRobuste(v); if (p == null || p <= 0) return p; if (v.choc || sansValeur(v) || voix(v) < 2) return 0;   // une seule méthode (souvent les analystes) : pas de bonus de rendement
  return Math.max(0, Math.min(p, potPrudent(v))); };
// Titre refusé par Olivier (bouton « Écarter ») : retiré de toutes les idées et de tous les calculs
if (!opt.ecartes) opt.ecartes = ['CRM'];   // refusé par Olivier (22 déc. 2026) ; « remettre » le fait revenir
const ecarte = tk => (opt.ecartes || []).includes(tk);
// Où acheter : Olivier évite New York (frais de change). Par défaut : titres cotés au Canada, et actions américaines
// seulement si un CDR en CAD existe. Réglable par compte dans « Mes règles » (accueil).
// Comptes enregistrés (Wealthsimple) : jamais de bourses européennes.
const aCanada = tk => /\.(TO|V|NE|CN)$/.test(tk), aNewYork = tk => !/\.[A-Z]+$/.test(tk), cdr = tk => aNewYork(tk) ? CDR_CAD[tk] : null;
// Mes règles, par compte (panneau de l'accueil) : bourses permises, part maximale d'une action
// « Tous les comptes » : l'Europe n'est permise que s'il a vraiment un compte non enregistré
const regles = () => { const c = opt.compte || 'tous', enr = ['celiapp', 'celi', 'reer'].includes(c) || (c === 'tous' && !window.lignesCompte('nonreg').length && !window.liquidites('nonreg').length); return { ca: true, ny: !!opt.us, eu: !enr, usd: true, max: 0.10, impot: 40, ...((opt.regles || {})[c] || {}) }; };
// Option ESG (regles().esg) : E et S = activités exclues (esg.py), G = note de gouvernance ISS (9 ou 10 sur 10 = refus). Yahoo ne donne plus de
// notes environnement ni social. Fonds : seulement ceux qui excluent les énergies fossiles, et les obligations d'État. esg_<code>: false = exclusion levée.
const ESG_X = ['fossile', 'tabac', 'armes', 'jeux', 'alcool', 'gouv'], ESG_G = 9, ESG_FNB = new Set(['XCSR.TO', 'XUSR.TO', 'XDSR.TO', 'XSHG.TO', 'ZTM.NE', 'ZTL.NE', 'IEF', 'TLT', 'TIP']);
const esgRate = (tk, r = regles()) => { const f = idx.get(tk), v = VU.get(tk), non = k => r['esg_' + k] !== false; if (!f) return 'inc'; if (!estAct(f)) return ESG_FNB.has(tk) ? null : 'fonds';
  if (!v?.esg || v.esg[0] === 'inc') return 'inc'; if (v.esg[0] && non(v.esg[0])) return v.esg[0]; return non('gouv') && v.esg[1] >= ESG_G ? 'gouv' : null; };
const esgTxt = (tk, v = VU.get(tk)) => !v?.esg ? '' : `<p style="margin:6px 0;font-size:14px"><b>ESG</b> : ${t(v.esg[0] ? 'esg_a_' + v.esg[0] : 'esg_a_ok')} · ${v.esg[1] ? t('esg_g', { n: v.esg[1] }) : t('esg_g0')}. ${esgRate(tk) ? `<b class="neg">${t('esg_ko')}</b>` : `<b class="pos">${t('esg_ok')}</b>`}</p>`;
// Réglage affiché en haut du simulateur, avec les titres détenus qui ne passent pas
function esgHtml() { const r = regles(), cles = window.SIMU ? SIM.U.filter(u => u.tenu).map(u => [u.tk, esgRate(u.tk, r)]).filter(x => x[1]) : [];
  return `<div style="margin:0 0 8px;padding:8px 12px;border:1px solid var(--line);border-radius:12px"><label class="chk" style="display:flex;min-height:36px;margin:0"><input type="checkbox" data-esg="esg" ${r.esg ? 'checked' : ''}> <b>${t('esg_opt')}</b></label>${r.esg ? `<p class="mut" style="font-size:13px;margin:0 0 6px">${t('esg_txt')}</p>
    <details><summary style="cursor:pointer;min-height:36px">${t('esg_choix')}</summary>${ESG_X.map(k => `<label class="chk" style="display:flex;min-height:36px"><input type="checkbox" data-esg="esg_${k}" ${r['esg_' + k] !== false ? 'checked' : ''}> ${t('esg_x_' + k)}</label>`).join('')}</details>
    ${cles.length ? `<p style="font-size:13px;margin:4px 0 0">${t('esg_tenus', { l: cles.map(([k, c]) => `<b>${esc(k)}</b> (${t('esg_r_' + c)})`).join(', ') })}</p>` : ''}` : ''}</div>`; }
const esgNon = tk => !!regles().esg && !!esgRate(tk);   // titre détenu qui ne passe pas : jamais renforcé
const achetable = tk => { const r = regles(); return (aCanada(tk) ? r.ca : aNewYork(tk) ? r.ny || (r.ca && !!cdr(tk)) : r.eu) && !(r.esg && esgRate(tk, r)); };
// Un CDR est couvert contre le change : pour un investisseur, il se comporte comme un titre en CAD qui fait le rendement
// local de l'action. Sinon on lui prête à tort une exposition au dollar US. (Titre détenu : seulement s'il l'a marqué « CDR » dans le portefeuille.)
const deviseA = tk => cdr(tk) && (l => l ? l.cdr : !regles().ny)(mesLignes().find(x => x.t === tk)) ? 'CAD' : idx.get(tk).d;
// Détenu en USD (ni CDR, ni coté au Canada) : sa vente donne des dollars américains
const enUSD = tk => aNewYork(tk) && !mesLignes().find(x => x.t === tk)?.cdr;
const usdDe = (v, base) => { const s = P.change_usd[base]?.findLast(x => x != null); return base === 'USD' ? v : s ? v * s : null; };   // montant en devise de référence -> USD
// ventes, achats : [{ tk, v }] dans la devise de référence. Rend la répartition CAD / USD (DEVISES.plan)
function change(ventes, achats, compte = opt.compte || 'tous') { const l = window.liquidites(compte), base = SIM.base, enB = c => { const a = P.change_usd[c.d]?.findLast(x => x != null) ?? (c.d === 'USD' ? 1 : null), b = usdDe(1, base); return a && b ? c.m * a / b : 0; };
  return DEVISES.plan({ ventes: ventes.map(x => ({ ...x, usd: enUSD(x.tk) })), achats: achats.map(x => ({ ...x, us: aNewYork(x.tk) ? x.tk : DEVISES.US[x.tk] || null, cad: aCanada(x.tk) || !!cdr(x.tk) })),
    cad: l.filter(c => c.d !== 'USD').reduce((s, c) => s + enB(c), 0), usd: l.filter(c => c.d === 'USD').reduce((s, c) => s + enB(c), 0), compteUSD: regles().usd }); }
const nomNY = tk => aNewYork(tk) ? tk : DEVISES.US[tk];
function changeHtml(ventes, achats, T, compte = opt.compte || 'tous') { const base = SIM.base, C = change(ventes, achats, compte), r = regles(), m = v => nb(v, v < 10 ? 2 : 0) + ' ' + base, u = v => { const x = usdDe(v, base); return x == null ? m(v) : nb(x, 0) + ' USD'; };
  if (!ventes.some(x => enUSD(x.tk)) && !C.us.size && C.frais < 0.005) return '';
  const vu = ventes.filter(x => enUSD(x.tk)), ny = achats.filter(a => C.us.has(a.tk)), ca = achats.filter(a => !C.us.has(a.tk)), nomUS = a => { const k = aNewYork(a.tk) ? a.tk : DEVISES.US[a.tk]; return `<b>${esc(k)}</b>${k !== a.tk && k !== a.tk.replace(/\.(TO|NE|V|CN)$/, '') ? ' ' + t('fx_aulieu', { t: esc(a.tk) }) : ''} ${u(a.v)}`; };
  return `<div class="fx-bloc" style="margin:12px 0;padding:12px;border:1px solid var(--line);border-radius:12px"><h3 style="margin:0 0 6px;font-size:16px">${t('fx_titre')}</h3>
    <label class="chk" style="display:flex;min-height:36px"><input type="checkbox" data-esg="usd" ${r.usd ? 'checked' : ''}> ${t('fx_compte')}</label>
    ${vu.length ? `<p style="margin:4px 0">${t('fx_vente', { l: vu.map(x => `<b>${esc(x.tk)}</b>`).join(', '), u: u(vu.reduce((s, x) => s + x.v, 0)) })}</p>` : ''}
    ${ny.length ? `<p style="margin:4px 0">${t('fx_ny', { l: ny.map(nomUS).join(', ') })}</p>` : ''}${ca.length ? `<p style="margin:4px 0">${t('fx_cad', { l: ca.map(a => `<b>${esc(a.tk)}</b> ${m(a.v)}`).join(', ') })}</p>` : ''}
    <p style="margin:4px 0"><b>${C.frais < 0.005 ? t('fx_zero') : t(C.sens === 'usd' ? 'fx_frais_u' : 'fx_frais_c', { v: C.sens === 'cad' ? u(C.converti) : m(C.converti), f: m(C.frais) })}</b>${C.toutCad > C.frais + 0.005 ? ' ' + t('fx_gain', { f: m(C.toutCad) }) : ''}${C.frais / T >= 0.0005 ? ' ' + t('fx_rend', { p: pc(C.frais / T, 2), a: nb(C.frais / T / 5 * 100, 2) }) : ''}</p>
    <p class="mut" style="font-size:13px;margin:4px 0 0">${ny.some(a => aNewYork(a.tk) && cdr(a.tk)) ? t('fx_couvert') + ' ' : ''}${t(r.usd ? 'fx_note' : 'fx_note_sans')}${compte === 'tous' ? ' ' + t('fx_tous') : ''}</p></div>`; }
const pastilleCdr = tk => mesLignes().some(x => x.t === tk) && enUSD(tk) ? ` <span class="pill">${t('fx_tenu')}</span>` : cdr(tk) ? ` <span class="pill">${t('cdr_pill', { c: cdr(tk) })}</span>` : '';
const sg0 = x => (x > 0 ? '+' : '') + nb(x, 0) + ' %';
const btnEcarter = tk => `<button class="lien" data-ecarter="${esc(tk)}" style="font-size:13px;color:var(--mut)">${t('ec_btn')}</button>`;
// ★ : les conditions sont vérifiées par verdict.py (une seule règle pour le site, l'archive et Telegram). Liste vide = ★.
const manques = v => !v || EVT[v.t] || !v.rates ? ['evt'] : v.rates;
const sousEvalG = v => !!v && manques(v).length === 0;
// Règle d'Olivier : ne jamais proposer une action plus chère que son secteur, ni jugée sur une seule méthode, ni surévaluée,
// ni en pleine scission ou fusion. Appliquée à TOUTES les listes (idées, couvertures, équivalents, β visé, gauche de la frontière).
const estAct = f => f.s !== 'FNB' && f.c === 'Actions';
// Ni DCF ni dividende pour l'évaluer (Baytex) : seulement des multiples et l'avis des analystes, trop peu pour la proposer
const sansValeur = v => !!v.rates?.includes('sans_dcf') && v.ddm == null;
const proposable = f => { if (!estAct(f) || !VU.size) return true; const v = VU.get(f.t);
  return !!v && !v.choc && !EVT[f.t] && !v.rates?.some(x => ['evt', 'pe', 'douteux'].includes(x))   /* choc, fusion, données douteuses : jamais proposé, même en ○ */ && !sansValeur(v) && v.decote != null && v.decote <= 0 && voix(v) >= 2 && potRobuste(v) >= 0; };
// Qui sont les analystes : note moyenne (1 = achat fort, 5 = vente), nombre, fourchette des cibles, cabinets
const noteTxt = n => t('nt_' + (n <= 1.5 ? 1 : n <= 2.5 ? 2 : n <= 3.5 ? 3 : n <= 4.5 ? 4 : 5));
const quiAnalystes = (v, court) => { if (!v || v.an_n == null) return ''; const f = x => x == null ? '—' : (x > 0 ? '+' : '') + nb(x, 0) + ' %';
  return `<div class="mut" style="font-size:13px">${v.note != null ? t('an_note', { x: noteTxt(v.note), n: nb(v.note, 1) }) + ' · ' : ''}${t('an_detail', { n: v.an_n, m: f(v.analystes), b: f(v.an_bas), h: f(v.an_haut) })}${v.an_n < 5 ? ' ' + t('an_peu') : ''}${!court && v.cabinets?.length ? '<br>' + t('an_cab') + ' ' + v.cabinets.map(([n, p]) => `${esc(n)} ${f(p)}`).join(' · ') : ''}</div>`; };
// Lien avec le secteur : si le titre ne suit pas ses comparables, comparer ses multiples prouve peu de choses
const secteurTxt = v => v.corr_s == null ? '' : t('cs_txt', { s: esc(tg(v.comparables || v.secteur)), c: nb(v.corr_s, 2), b: nb(v.beta_s, 2), n: v.n_pairs, l: t(v.corr_s >= 0.6 ? 'cs_fort' : v.corr_s >= 0.35 ? 'cs_moyen' : 'cs_faible') });
// Commentaire : points pour et contre écrits par verdict.py ; INSTABLES = avertissement économétrique (β instable ou α passé négatif)
let INSTABLES = new Set();
const avisTxt = ([c, x], signe) => t('vd_' + signe + '_' + c, { x: x == null ? '' : c === 'corr' ? nb(x, 2) : nb(x, 0) });
// (la corrélation a sa propre ligne : secteurTxt)
const avisL = v => ({ pour: (v.avis?.pour || []).filter(a => a[0] !== 'corr').map(a => avisTxt(a, 'p')), contre: [...(v.avis?.contre || []).filter(a => a[0] !== 'corr').map(a => avisTxt(a, 'c')), ...(INSTABLES.has(v.t) ? [t('vd_c_econo')] : [])] });
const commentaire = v => { const a = avisL(v); return `<div style="font-size:14px;margin-top:4px">${a.pour.length ? `<b class="pos">+</b> ${a.pour.slice(0, 2).join(' ')}` : ''}${a.contre.length ? `<br><b class="neg">−</b> ${a.contre.slice(0, 2).join(' ')}` : ''}</div>`; };
const btnJournal = (tk, m, base, v) => `<button class="lien" data-journal="${esc(tk)}|${Math.round(m)}|${base}|${v}" style="font-size:13px;margin-top:4px">${t(v === 'vente' ? 'jo_fait_v' : 'jo_fait')}</button>`;
const lienModele = tk => `<a href="#modele/${encodeURIComponent(tk)}" style="display:inline-block;padding:6px 0;font-size:14px;font-weight:600">${t('gr_lien')} →</a>`;
// Pourquoi elle est peu chère : baisse, pire séance, cause probable d'après les titres d'articles, prochains résultats (actus.py)
let ACT = {};
const actuTxt = tk => { const a = ACT[tk]; if (!a) return ''; const l = [];
  if (a.chute != null) l.push(t(a.cause && a.cause !== 'inconnue' ? 'ax_seance' : 'ax_seance_inc', { s: nb(Math.abs(a.sommet), 0), x: nb(a.chute, 0), d: fd(a.jour), c: t('ax_c_' + a.cause) }) + (a.art ? ` <a href="${esc(/^https:/.test(a.art.lien) ? a.art.lien : '#')}" target="_blank" rel="noopener">${esc(a.art.titre)}</a>${a.art.source ? ' (' + esc(a.art.source) + ')' : ''}` : ''));
  else l.push(t(a.sommet <= -10 ? 'ax_lente' : 'ax_haut', { s: nb(Math.abs(a.sommet), 0) }));
  if (a.res) l.push(t('ax_res', { d: fd(a.res), j: Math.max(0, Math.round((Date.parse(a.res) - Date.now()) / 864e5)) }));
  return `<div style="font-size:14px;margin-top:4px">${l.join('<br>')}</div>`; };
// Indicateurs propres à l'industrie (industrie.py) : valeur, médiane des pairs, part des pairs battus
const INDUS_X = ['pcfo', 'vcfo', 'dette_ebitda', 've_ebitda'];
const indusHtml = (v, tab) => { const x = v.indus; if (!x || !x.l.length) return ''; const f = (k, y) => INDUS_X.includes(k) ? nb(y, 1) + '×' : nb(y, 0) + (k === 'regle40' ? '' : ' %'), m = x.mult;
  return `<h3 style="margin:16px 0 4px">${t('in_titre', { f: t('in_f_' + x.f) })}</h3><p class="mut" style="font-size:13px;margin:0 0 4px">${t('in_txt', { n: x.n })}</p>`
    + tab([t('in_ind'), t('in_val'), t('in_med'), t('in_rang')], x.l.map(([k, a, b, r]) => [`${t('in_' + k)}<br><span class="mut" style="font-size:12px">${t('in_d_' + k)}</span>`, f(k, a), f(k, b), `<b class="${r >= 60 ? 'pos' : r <= 35 ? 'neg' : ''}">${r} %</b>`]))
    + (m ? `<p style="font-size:14px;margin:6px 0 0">${t('in_m_' + m[0], { a: nb(m[1], 1), b: nb(m[2], 1) })}</p>` : '')
    + (v.mat ? `<p style="font-size:14px;margin:6px 0 0">${t('in_mat_' + v.mat[0], { x: sg0(v.mat[1] * 10) })}</p>` : ''); };
// Résumé d'une action : commentaire, actualité, analystes, secteur
const resumeAction = v => !v || v.fcfe === undefined ? '' : commentaire(v) + actuTxt(v.t) + quiAnalystes(v, true) + (v.corr_s != null ? `<div class="mut" style="font-size:13px">${secteurTxt(v)}</div>` : '') + `<div>${lienModele(v.t)}</div>`;
// Contrôle : « oui » = moyenne des deux scénarios ≥ 10 % et aucun sous −10 % (même règle que verdict.py)
function niveauCtrl(c) { const r = c.pot_recent ?? c.pot, m = (c.pot + r) / 2; return m >= 10 && Math.min(c.pot, r) >= -10 ? 'oui' : Math.max(c.pot, r) >= 10 ? 'mitige' : 'non'; }
const CT_S = { oui: ['✓', 'pos'], mitige: ['≈', 'mut'], non: ['✗', 'neg'] };
const btnCalcul = v => v ? `<button class="lien" data-calc="${esc(v.t)}" style="font-size:13px">${t('cd_lien')}</button> · ` : '';
const ctrlTxt = v => !v || v.fcfe == null ? '' : `<div class="mut" style="font-size:13px">${v.ctrl ? `<span class="${CT_S[niveauCtrl(v.ctrl)][1]}">${CT_S[niveauCtrl(v.ctrl)][0]} ${t('ct_court', { p: sg0(v.ctrl.pot), r: sg0(v.ctrl.pot_recent ?? v.ctrl.pot), s: t('ct_src_' + v.ctrl.src) })}</span>` : t('ct_absent')}</div>`;
// DCF d'une banque ou d'un assureur, pas à pas (calculé par banque.py)
function banqueHtml(v, H, tab, A) {
  const q = v.bq, c = v.ctrl, k = v.bq0, n1 = x => nb(x, 1) + ' %', md = x => nb(x / 1e9, 2) + ' ' + t('cd_md') + ' ' + esc(k.dev), tot = q.va + q.vt;
  return `<details class="aide" style="margin-top:14px"><summary>${t('cd_pas')}</summary><p style="margin:8px 0 0">${t('bq_idee')}</p>`
    + H('1. ' + t('bq_h1')) + tab([t('ct_ex'), t('bq_ni'), t('bq_fp')], [...(c.ttm ? [{ ...c.ttm, l: t('ct_12m') }] : []), ...c.ans].map(a => [a.l || a.a.slice(0, 4), nb(a.ni / 1e9, 2), nb(a.fp / 1e9, 2)])) + `<p style="margin:4px 0 0">${t('bq_roe', { a: n1(q.roe3), b: n1(q.roer), m: n1(q.roe) })} ${A(c.url, t('ct_lien_Yahoo'))}</p>`
    + H('2. ' + t('cd_ke')) + `<p style="margin:0">${t('bq_ke', { ke: n1(q.ke), rf: nb(k.rf, 2), p: nb(k.prime, 1) })}</p>`
    + H('3. ' + t('cd_proj')) + `<p style="margin:0 0 4px">${t('bq_proj', { l: n1(q.roe_long), gt: n1(k.gt) })}</p>` + tab([t('cd_an'), 'ROE', t('bq_ni'), t('bq_vers'), t('cd_va')], q.l.map((r, i) => [i + 1, n1(r[1]), nb(r[2], 2), nb(r[3], 2), nb(r[4], 2)]))
    + H('4. ' + t('cd_res')) + `<p style="margin:0">${t('bq_res', { a: md(q.va), vt: md(q.vt), tot: md(tot), cap: md(q.cap), pot: sg0(v.fcfe) })}</p><ul style="margin:6px 0 0;padding-inline-start:1.2em"><li>${t('bq_s3', { p: sg0(c.pot) })}</li><li>${t('bq_sr', { p: sg0(c.pot_recent) })}</li><li>${t('bq_sb', { p: sg0(q.bas) })}</li></ul><p class="alerte">${t('bq_note')}</p></details>`;
}
// Page d'un titre, section « Évaluation » : verdict, méthodes, indicateurs de son industrie, actualité, DCF pas à pas, chaque chiffre avec sa source, puis le contrôle indépendant
function calculHtml(tk) {
  const v = VU.get(tk); if (!v) return '';
  const k = v.calc, c = v.ctrl;
  const A = (u, x) => `<a href="${u}" target="_blank" rel="noopener">${x}</a>`, y = 'https://finance.yahoo.com/quote/' + encodeURIComponent(tk) + '/';
  const tete = `<div class="panel" id="e-calc" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('cd_titre')}</h2>${esgTxt(tk)}`;
  const H = x => `<h3 style="margin:16px 0 4px">${x}</h3>`;
  const tab = (th, tr) => `<div class="scroll"><table class="ptab"><thead><tr>${th.map((x, i) => `<th${i ? ' class="n"' : ''}>${x}</th>`).join('')}</tr></thead><tbody>${tr.map(r => `<tr>${r.map((x, i) => `<td${i ? ' class="n"' : ''}>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // en tête : verdict, les cinq estimations côte à côte, commentaire, analystes, secteur
  const av = avisL(v), rt = v.rates || [], uL = (cl, x) => x.map(y => `<li><b class="${cl}">${cl === 'pos' ? '+' : '−'}</b> ${y}</li>`).join(''), use = voixL(v).map(([q]) => q);
  const haut = (v.rates ? `<p style="margin:10px 0 4px;font-size:16px"><b class="${rt.length ? '' : 'pos'}">${rt.length ? t('vd_non', { n: rt.length }) : t('vd_oui')}</b></p>${rt.length ? `<ul style="margin:0;padding-inline-start:1.2em">${rt.map(x => `<li>${t('pq_' + x)}</li>`).join('')}</ul>` : ''}` : '')
    + tab([t('vm_methode'), t('vm_pot')], [...MODELES.map(([q, c2]) => [t(c2) + (v[q] != null && !use.includes(q) ? ` <span class="mut">(${t('vm_ecarte')})</span>` : '')+ (v[q] == null || (q === 'fcfe' && v.fin) ? `<br><span class="mut" style="font-size:12px">${t('vm_' + (q === 'fcfe' && v.fin ? (v[q] == null ? 'banque_non' : 'banque') : q))}</span>` : ''), v[q] == null ? '—' : sg0(v[q])]),
      [`<b>${t('vm_centre')}</b>`, `<b>${potRobuste(v) == null ? '—' : sg0(potRobuste(v))}</b>`], ...(c ? [[t('ct_titre'), sg0((c.pot + (c.pot_recent ?? c.pot)) / 2)]] : [])])
    + `<p class="mut" style="font-size:13px;margin:4px 0">${t(v.indus?.mult ? 'vm_comp_metier' : 'vm_comp_txt', { s: esc(tg(v.comparables || v.secteur)), pe: v.pe ? nb(v.pe, 1) : '—', ps: v.pe_sect ? nb(v.pe_sect, 1) : '—', d: v.decote == null ? '—' : sg0(v.decote) })}</p>`
    + (av.pour.length + av.contre.length ? `<ul style="margin:8px 0;padding:0;list-style:none">${uL('pos', av.pour)}${uL('neg', av.contre)}</ul>` : '')
    + actuTxt(v.t) + quiAnalystes(v) + (v.corr_s != null ? `<p style="font-size:14px;margin:6px 0 0">${secteurTxt(v)}</p>` : '') + indusHtml(v, tab);
  if (v.fin && v.bq && c) return tete + haut + banqueHtml(v, H, tab, A) + '</div>';
  if (!k) return tete + haut + `<p class="mut">${t(v.fin ? 'cd_banque' : 'cd_bientot')}</p></div>`;
  const dcfApp = v.fcfe_haut ?? v.fcfe;   // le pas à pas montre le calcul d'origine ; le tableau du haut, la version normalisée sur le cycle
  const md = x => nb(x / 1e9, 2) + ' ' + t('cd_md') + ' ' + esc(k.dev), net = k.fcf - (k.sbc || 0), adj = Math.max(0.8, 0.67 * k.beta + 0.33), brut = k.rf + adj * k.prime;
  const p = ECO.projection(net, v.g0 / 100, v.ke / 100, k.gt / 100);
  return tete + haut + `<details class="aide" style="margin-top:14px"><summary>${t('cd_pas')}</summary>` + H('1. ' + t('cd_flux'))
    + `<p style="margin:0">${t(v.base === 'historique' ? 'cd_flux_hist' : 'cd_flux_prev', { f: md(k.fcf) })} ${k.sbc != null ? t('cd_sbc', { s: md(k.sbc), n: md(net) }) : t('cd_sbc_non')} ${A(y + 'cash-flow/', t('src_cf'))}</p>`
    + H('2. ' + t('cd_ke')) + `<p style="margin:0">${t('cd_ke_txt', { rf: nb(k.rf, 2), b: nb(k.beta, 2), a: nb(adj, 2), p: nb(k.prime, 1), ke: nb(v.ke, 1) })}${brut < 7 || brut > 14 ? ' ' + t('cd_ke_borne') : ''}</p>
      <p class="mut" style="margin:4px 0 0">${t('cd_ke_src')} ${k.dev === 'CAD' ? A('https://www.banqueducanada.ca/taux/taux-dinteret/obligations-canadiennes/', t('cd_s_rf_ca')) : k.dev === 'EUR' ? A('https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_area_yield_curves/html/index.en.html', t('cd_s_rf_eu')) : A('https://finance.yahoo.com/quote/%5ETNX/', t('cd_s_rf'))} · ${A(y + 'key-statistics/', t('cd_s_b'))} · ${A('https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/implpr.html', t('cd_s_p'))}</p>`
    + H('3. ' + t('cd_proj')) + `<p style="margin:0 0 4px">${t('cd_proj_txt', { g: nb(v.g0, 1), gt: nb(k.gt, 1) })}</p>`
    + (net > 0 ? tab([t('cd_an'), t('cd_g'), t('cd_f'), t('cd_va')], p.l.map(r => [r.i, nb(r.g * 100, 1) + ' %', nb(r.f / 1e9, 2), nb(r.a / 1e9, 2)]))
      + H('4. ' + t('cd_res')) + `<p style="margin:0">${t('cd_res_txt', { a: md(p.va), vt: md(p.vta), q: nb(p.vta / p.total * 100, 0), tot: md(p.total), cap: md(k.cap), pot: sg0(dcfApp) })}</p>` : `<p>${t('cd_negatif')}</p>`)
    + H('5. ' + t('ct_titre')) + (c ? `<p style="margin:0 0 4px"><b class="${CT_S[niveauCtrl(c)][1]}">${CT_S[niveauCtrl(c)][0]} ${t('ct_' + niveauCtrl(c), { p: sg0(c.pot), r: sg0(c.pot_recent ?? c.pot), a: sg0(dcfApp) })}</b> ${A(c.url, t('ct_lien_' + c.src))}</p>`
      + tab([t('ct_ex'), t('ct_cfo'), t('ct_capex'), t('ct_sbc'), t('ct_libre')], [...(c.ttm ? [{ ...c.ttm, l: t('ct_12m') }] : []), ...c.ans].map(a => [a.l || a.a.slice(0, 4), nb(a.cfo / 1e9, 2), '−' + nb(a.capex / 1e9, 2), '−' + nb(a.sbc / 1e9, 2), `<b>${nb((a.cfo - a.capex - a.sbc) / 1e9, 2)}</b>`]))
      + tab(['', t('ct_app'), t('ct_ctrl')], [[t('ct_l_flux'), md(net), md(c.flux_recent ?? c.flux)], [t('ct_l_moy'), '—', md(c.flux)], ['β', nb(k.beta, 2), c.beta == null ? '—' : nb(c.beta, 2)], ['Ke', nb(v.ke, 1) + ' %', nb(c.ke, 1) + ' %'], [t('cd_g'), nb(v.g0, 1) + ' %', nb(c.g, 1) + ' %'], [`<b>${t('ct_l_pot')}</b>`, `<b>${sg0(dcfApp)}</b>`, `<b>${sg0(c.pot_recent ?? c.pot)}</b>`], [t('ct_l_potm'), '—', sg0(c.pot)]])
      + (c.alertes.length ? `<ul style="margin:6px 0 0;padding-inline-start:1.2em">${c.alertes.map(x => `<li>${t('ct_a_' + x)}</li>`).join('')}</ul>` : `<p class="pos" style="margin:6px 0 0">${t('ct_a_rien')}</p>`) : `<p class="mut" style="margin:0">${t(v.base === 'evenement' ? 'ct_evt' : 'ct_absent')}</p>`)
    + `<p class="alerte">${t('cd_note')}</p></details></div>`;
}
const methodes = v => voixL(v).map(([, c]) => t(c)).join(' + ');
// Avertissement économétrique (pas un refus) : rupture structurelle (Chow) ou α MEDAF négatif significatif.
// Une action sous-évaluée a presque toujours baissé : en faire un refus écartait justement les bonnes candidates.
const valide = (r, M) => { try { if (ECO.chow(r, M).p < 0.05) return false; const m = ECO.mco(r, M); return !(m.a < 0 && m.p_a < 0.05); } catch (e) { return true; } };
function pistes(X, w, ok, base, total, M, rf) {
  const rp = ok.map((_, k) => X.reduce((s, a, j) => s + w[j] * a[k], 0)), cands = [];
  for (const f of P.titres) {
    if (choix.includes(f.t) || !P.cours[f.t] || /-USD$/.test(f.t) || ecarte(f.t) || !achetable(f.t) || !proposable(f)) continue;   // pas de crypto directe
    const r = rend(enBase(P.cours[f.t], deviseA(f.t), base)), v = ok.map(i => r[i]);
    if (v.every(x => x != null && isFinite(x))) cands.push({ tk: f.t, r: v });
  }
  const estAction = tk => { const f = idx.get(tk); return f.s !== 'FNB' && f.c === 'Actions'; };
  const toutes = ECO.idees(rp, M, cands.filter(c => estAction(c.tk) && VU.get(c.tk)).map(c => ({ ...c, pot: potCalcul(VU.get(c.tk)), ke: VU.get(c.tk).ke })), rf);
  const serie = new Map(cands.map(c => [c.tk, c.r])); CANDS = cands;
  const parS = {}, I = toutes.filter(d => sousEvalG(VU.get(d.tk)) && (parS[idx.get(d.tk).s] = (parS[idx.get(d.tk).s] || 0) + 1) <= 2);      // seulement les ★, 2 par secteur au plus
  INSTABLES = new Set(cands.filter(c => estAction(c.tk) && VU.get(c.tk) && !valide(c.r, M)).map(c => c.tk));
  // Presque ★ : un seul test raté, affiché avec la raison
  const evalues = P.titres.filter(f => estAct(f) && VU.get(f.t) && !choix.includes(f.t) && !ecarte(f.t) && achetable(f.t));
  const presque = evalues.map(f => { const v = VU.get(f.t), m = manques(v); return { tk: f.t, v, m }; })
    .filter(x => x.m.length === 1 && !['cher', 'evt', 'choc', 'douteux', 'voix', 'pe', 'sans_dcf'].includes(x.m[0]) && potRobuste(x.v) >= 10).sort((a, b) => potPrudent(b.v) - potPrudent(a.v)).slice(0, 5);
  COMPTE = { n: evalues.length, k: evalues.filter(f => sousEvalG(VU.get(f.t))).length }; PRESQUE = presque;
  const L = ECO.diversifier(rp, cands), estFnb = tk => { const f = idx.get(tk); return f.s === 'FNB' || f.c !== 'Actions'; };
  // Courbe rouge : idées ★ sous-évaluées (rendement) + 3 meilleurs FNB diversifiants ◆ (risque, partie gauche du graphe ;
  // or exclu : longues périodes sans rendement)
  const etoiles = I.slice(0, 8).map(d => ({ tk: d.tk, r: serie.get(d.tk) }));
  const divs = L.filter(d => estFnb(d.tk) && !/GLD|IAU|CGL|PHYS|SGOL|GOLD|SLV|XGD/i.test(d.tk) && !etoiles.some(x => x.tk === d.tk))
    .slice(0, 3).map(d => ({ tk: d.tk, r: serie.get(d.tk), div: true }));
  IDEES_GRAPHE = [...etoiles, ...divs];
  const sousEval = sousEvalG;
  const valTxt = tk => { const v = VU.get(tk); if (!v) return '';
    return `<br><span class="${sousEval(v) ? 'pos' : 'mut'}">${sousEval(v) ? '★ ' + t('v_sousev') + ' · ' : ''}${t('v_ligne', { pe: v.pe ? nb(v.pe, 0) + '×' : '—', ps: v.pe_sect ? nb(v.pe_sect, 0) + '×' : '—', d: v.decote == null ? '—' : (v.decote > 0 ? '+' : '') + nb(v.decote, 0) + ' %', p: potRobuste(v) == null ? '—' : (potRobuste(v) > 0 ? '+' : '') + nb(potRobuste(v), 0) + ' %', a: v.analystes == null ? '—' : (v.analystes > 0 ? '+' : '') + nb(v.analystes, 0) + ' %' })}</span>`; };
  const ligne = d => { const f = idx.get(d.tk), cad = /\.(TO|V|NE|CN)$/.test(d.tk);
    return `<div style="border-top:1px solid var(--line);padding:10px 0"><div><b>${esc(d.tk)}</b>${cad ? ' <span class="pill">CAD</span>' : ''} <span class="mut">${esc(f.n || '')}</span><br>`
      + `<span class="mut">${t('d_ligne', { c: nb(d.corr, 2), v1: pc(d.volAvant), v10: pc(d.vol10), r1: pc(d.rAvant), r10: pc(d.r10), x: nb(d.x * 100, 0), v2: pc(d.volApres), r2: pc(d.rApres) })}${total ? ' · 10 % ≈ ' + nb(0.1 * total, 0) + ' ' + base : ''}</span>${valTxt(d.tk)}</div>`
      + `<button class="btn sec" style="min-height:32px;width:auto;display:inline-block;margin-top:6px;padding:4px 14px" data-essai="${esc(d.tk)}">${t('d_essayer')}</button> ${btnEcarter(d.tk)}</div>`; };
  const bloc = (titre, l) => `<div><h3 style="font:600 16px Outfit,Inter,sans-serif;margin:0 0 4px">${titre}</h3>${l.length ? l.slice(0, 6).map(ligne).join('') : `<p class="mut">${t('d_rien')}</p>`}</div>`;
  const ligneI = d => { const f = idx.get(d.tk), v = VU.get(d.tk) || {}, p = potRobuste(v);
    const corrNiv = d.corr < 0.2 ? 'faible' : d.corr < 0.5 ? 'moyenne' : 'forte';
    const cher = v.decote != null && v.decote <= 0, potOk = p != null && p >= 10, risqueBaisse = d.vol < d.vol0 - 0.002;
    const etoile = sousEvalG(v);   // potentiel seul ≠ ★ : il faut aussi passer multiples, DCF inversé et validation
    const verdict = potOk && !etoile ? t('i2_v_pasetoile')
      : t(potOk && risqueBaisse ? 'i2_v_deux' : potOk ? 'i2_v_prix' : risqueBaisse ? 'i2_v_risque' : 'i2_v_aucun');
    const sg = x => (x > 0 ? '+' : '') + nb(x, 0) + ' %';
    const L = (lib, txt) => `<div style="margin-top:4px"><b>${lib} :</b> ${txt}</div>`;
    return `<div style="border-top:1px solid var(--line);padding:10px 0"><div><b style="font-size:17px">${esc(d.tk)}${sousEvalG(v) ? ' <span style="color:var(--rouge)">★</span>' : ''}</b> <span class="mut">${esc(f.n || '')} · ${esc(tg(f.s || ''))}</span>`
      + L(t('i2_prix'), t('i2_prix_txt', { pe: v.pe ? nb(v.pe, 0) + '×' : '—', ps: v.pe_sect ? nb(v.pe_sect, 0) + '×' : '—', d: v.decote == null ? '—' : Math.abs(Math.round(v.decote)) + ' % ' + t(cher ? 'i2_moins' : 'i2_plus'), m: methodes(v), pp: potPrudent(v) == null ? '—' : sg(potPrudent(v)), p: p == null ? '—' : sg(p), a: v.analystes == null ? '—' : sg(v.analystes) }))
      + resumeAction(v) + ctrlTxt(v)
      + L(t('i2_lien'), t('i2_lien_txt', { c: nb(d.corr, 2), n: t('i2_c_' + corrNiv) }))
      + L(t('i2_effet'), t('i2_effet_txt', { r0: pc(d.r_p), r: pc(d.r), v0: pc(d.vol0), v: pc(d.vol), s0: nb(d.sh0, 2), s: nb(d.sh, 2) }))
      + (EVT[d.tk] ? `<p class="alerte" style="margin:6px 0 0">${t('evt_alerte', { ty: t('evt_' + EVT[d.tk].type), d: EVT[d.tk].date })}</p>` : '')
      + `<div style="margin-top:6px" class="${potOk && risqueBaisse ? 'pos' : ''}"><b>→ ${verdict}</b></div></div>`
      + `<button class="btn sec" style="min-height:32px;width:auto;display:inline-block;margin-top:6px;padding:4px 14px" data-essai="${esc(d.tk)}">${t('d_essayer')}</button> ${btnCalcul(v)}${btnEcarter(d.tk)}</div>`; };
  const blocI = VU.size ? `<div style="margin-bottom:16px"><h3 style="font:600 16px Outfit,Inter,sans-serif;margin:0 0 4px">${COURS.aide('idees', t('i_titre'))}</h3><p class="mut" style="margin:0 0 6px">${t('i_intro', { rp: toutes.length ? pc(toutes[0].r_p) : '—', v: toutes.length ? pc(toutes[0].vol0) : '—' })}</p>${I.length ? I.map(ligneI).join('') : `<p class="mut">${t('i_aucune', { n: evalues.length })}</p>`}
    ${presque.length ? `<h3 style="font:600 15px Outfit,Inter,sans-serif;margin:16px 0 2px">${t('pq_titre')}</h3><p class="mut" style="margin:0 0 4px">${t('pq_intro')}</p>${presque.map(x => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(x.tk)}</b>${pastilleCdr(x.tk)} <span class="mut">${esc(idx.get(x.tk)?.n || '')}</span><div style="font-size:14px">${t('pq_' + x.m[0])}</div><div class="mut" style="font-size:13px">${t('pq_val', { p: sg0(potRobuste(x.v)), pp: sg0(potPrudent(x.v)), pe: x.v.pe ? nb(x.v.pe, 0) + '×' : '—', ps: x.v.pe_sect ? nb(x.v.pe_sect, 0) + '×' : '—' })}</div><div class="mut" style="font-size:13px">${voixL(x.v).map(([k, c]) => `${t(c)} ${sg0(x.v[k])}`).join(' · ')}</div>${resumeAction(x.v)}${ctrlTxt(x.v)}${btnCalcul(x.v)}${btnEcarter(x.tk)}</div>`).join('')}` : ''}</div>` : `<p class="mut">${t('i_bientot')}</p>`;
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${COURS.aide('correl', t('d_titre'))}</h2></div>${blocI}<p class="mut" style="margin-top:0">${t('d_intro')}</p>
    <label class="chk" style="margin-bottom:8px"><input type="checkbox" id="e-sousval" ${opt.sousval ? 'checked' : ''}> <span>${t('v_filtre')}</span> ${COURS.aide('sousval', '?')}</label>
    <div class="two">${bloc(t('d_fnb'), L.filter(d => estFnb(d.tk)))}${bloc(t('d_actions'), L.filter(d => !estFnb(d.tk) && (!opt.sousval || sousEval(VU.get(d.tk)))))}</div><p class="mut">${t('d_note')}</p></div>`;
}

// « Bon moment pour acheter ? » : combine valorisation, excès de baisse propre au titre (résidu du modèle APT,
// en écarts-types), RSI, rebond amorcé ou non, tendance 40 semaines et résultats proches.
function momentHtml(res, idees, fs, Mx, rfs) {
  if (!fs.length) return '';
  const h = 13, cols = [Mx, ...fs.map(f => f.v)];
  const lignes = [...idees.map(d => ({ tk: d.tk, r: d.r, idee: true })), ...res.map(r => ({ tk: r.tk, r: X_COUR[choix.indexOf(r.tk)], reg: r.apt, y: r.y }))]
    .filter((l, i, a) => a.findIndex(x => x.tk === l.tk) === i);
  const out = lignes.map(l => {
    const y = l.y || l.r.map(v => v - rfs), reg = l.reg || aptDe(l.tk, y, Mx, fs); if (!reg) return null;
    const A = ECO.attribution(y, cols, reg, h), z = (A.residu + A.alpha) / (reg.se_e * Math.sqrt(A.h)), m = ECO.moment(l.r), v = VU.get(l.tk);
    const raisons = []; let sc = 0;
    if (sousEvalG(v)) { sc++; raisons.push(['+', t('m_val', { p: nb(potRobuste(v), 0) })]); }
    if (z <= -1.5) { sc++; raisons.push(['+', t('m_exces', { x: nb(-(A.residu + A.alpha) * 100, 0), z: nb(z, 1) })]); }
    else if (z >= 1.5) { sc--; raisons.push(['−', t('m_monte', { x: nb((A.residu + A.alpha) * 100, 0), z: nb(z, 1) })]); }
    if (m.rsi < 35) { sc++; raisons.push(['+', t('m_rsi_bas', { r: nb(m.rsi, 0) })]); } else if (m.rsi > 70) { sc--; raisons.push(['−', t('m_rsi_haut', { r: nb(m.rsi, 0) })]); }
    if (m.m13 < 0 && m.m4 > 0) { sc++; raisons.push(['+', t('m_rebond', { a: pc(m.m4), b: pc(m.m13) })]); }
    else if (m.m4 < -0.05) { sc--; raisons.push(['−', t('m_couteau', { a: pc(m.m4) })]); }
    raisons.push(['·', t(m.vsMM40 >= 0 ? 'm_tend_ok' : 'm_tend_ko', { x: pc(Math.abs(m.vsMM40)) })]);
    const dres = CAL_ECO.get(l.tk); if (dres) { const j = Math.round((new Date(dres) - new Date()) / 864e5); if (j >= 0 && j <= 21) raisons.push(['!', t('m_resultats', { j, d: dres })]); }
    const f = idx.get(l.tk), fnb = f && (f.s === 'FNB' || f.c !== 'Actions');
    return { tk: l.tk, idee: l.idee, sc, raisons, fnb };
  }).filter(Boolean).sort((a, b) => b.sc - a.sc).slice(0, 8);
  const coul = { '+': 'var(--up)', '−': 'var(--rouge)', '·': 'var(--mut)', '!': 'var(--or)' };
  const verdict = sc => sc >= 3 ? ['pos', t('m_v_bon')] : sc === 2 ? ['', t('m_v_surv')] : ['mut', t('m_v_att')];
  return `<div class="panel" id="e-moment" style="margin-bottom:20px"><div class="ph"><h2>${t('m_titre')}</h2></div>
    <p class="mut" style="margin-top:0">${t('m_intro')}</p>
    ${out.map(o => { const [c, v] = o.fnb ? ['', t('m_v_fnb')] : verdict(o.sc); return `<div class="sea"><h3>${esc(o.tk)}${''} · <span class="${c}">${v}</span></h3>`
      + o.raisons.map(([s2, txt]) => `<div style="font-size:14px;margin-top:3px"><b style="color:${coul[s2]};display:inline-block;width:1.2em">${s2}</b>${txt}</div>`).join('') + '</div>'; }).join('')}
    <p class="mut">${t('m_note')}</p></div>`;
}

function attributionHtml(res, idees, fs, Mx, rfs) {
  if (!fs.length) return '';
  const h = +(opt.horizon || 13), cols = [Mx, ...fs.map(f => f.v)], noms = ['marche', ...fs.map(f => f.k)];
  const lignes = [...res.filter(r => r.apt).map(r => ({ tk: r.tk, y: null, reg: r.apt, i: choix.indexOf(r.tk) })),
    ...idees.map(d => { const y = d.r.map(v => v - rfs), reg = aptDe(d.tk, y, Mx, fs); return reg ? { tk: d.tk, y, reg, idee: true } : null; }).filter(Boolean)];
  const pts = v => (v > 0 ? '+' : '') + nb(v * 100, 1);
  const bloc = l => {
    const serie = l.y || res.find(r => r.tk === l.tk).y;
    const A = ECO.attribution(serie, cols, l.reg, h);
    const fac = noms.map((k, j) => ({ k, v: A.contrib[j], p: l.reg.p[j + 1] })).filter(f => Math.abs(f.v) >= 0.005).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const exp = A.residu + A.alpha, partSpec = Math.abs(exp) / (Math.abs(exp) + fac.reduce((s, f) => s + Math.abs(f.v), 0) + 1e-9);
    const barre = (lib, v, sig) => `<div style="display:grid;grid-template-columns:9.5em 1fr 4.5em;gap:8px;align-items:center;font-size:14px"><span>${lib}${sig ? '' : ' <span class="mut">(n.s.)</span>'}</span><span style="height:10px;background:var(--line);border-radius:5px;position:relative"><span style="position:absolute;top:0;bottom:0;${v >= 0 ? 'left:50%' : 'right:50%'};width:${Math.min(50, Math.abs(v) * 250)}%;background:${v >= 0 ? 'var(--up)' : 'var(--rouge)'};border-radius:5px"></span></span><span class="n">${pts(v)}</span></div>`;
    return `<div class="sea"><h3>${esc(l.tk)}${''} · ${t('a_total', { v: pts(A.total), h: A.h })}</h3>`
      + fac.map(f => barre(t('f_' + f.k), f.v, f.p < 0.1)).join('') + barre(t('a_spec'), exp, true)
      + `<p class="mut" style="margin:6px 0 0">${t(partSpec > 0.5 ? 'a_lire_spec' : 'a_lire_fact', { s: nb(partSpec * 100, 0), f: (fac.find(f => f.p < 0.1) || fac[0]) ? t('f_' + (fac.find(f => f.p < 0.1) || fac[0]).k) : '—' })}</p></div>`;
  };
  return `<div class="panel" id="e-attrib" style="margin-bottom:20px"><div class="ph"><h2>${t('a_titre')}</h2></div>
    <p class="mut" style="margin-top:0">${t('a_intro')}</p>
    <div class="seg" id="e-horizon" style="margin-bottom:10px">${[4, 13, 26, 52].map(x => `<button data-h="${x}" aria-pressed="${x === h}">${t('a_h' + x)}</button>`).join('')}</div>
    ${lignes.map(bloc).join('')}</div>`;
}

function rejoindre(F, S, mu, wa, actuel, rf) {
  if (!actuel) return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('j_titre')}</h2></div><p>${t('j_sans_port')}</p></div>`;
  const C = ECO.cibles(F, S, mu, actuel), base = opt.base || baseDefaut();
  const opts = { risque: ['j_risque', C.risque], rendement: ['j_rendement', C.rendement], minvar: ['e_minvar', F.minvar] }, k = opts[opt.cible] ? opt.cible : 'risque', [lib, p] = opts[k];
  const ligne = (tk, i) => { const f = idx.get(tk), c = enBase(P.cours[tk], f.d, base), px = c.filter(z => z != null).at(-1), d = (p.w[i] - wa[i]) * wa.total, n = px ? d / px : 0;
    const faire = Math.abs(d) < wa.total * 0.005 ? '<span class="mut">=</span>' : `<span class="${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : '−'}${nb(Math.abs(d), 0)} ${base}</span>${Math.abs(n) >= 0.5 ? `<br><span class="mut">${d > 0 ? t('j_acheter') : t('j_vendre')} ≈ ${nb(Math.abs(n), Math.abs(n) < 10 ? 1 : 0)}</span>` : ''}`;
    return `<tr><td><b>${esc(tk)}</b></td><td class="n">${pc(wa[i], 0)}</td><td class="n"><b>${pc(p.w[i], 0)}</b><br>${faire}</td></tr>`; };
  const resume = q => `${pc(q.r)}<br><span class="mut">${pc(q.s)} · ${nb((q.r - rf) / q.s, 2)}</span>`;
  const gain = C.risque.r - actuel.r, baisse = actuel.s - C.rendement.s;
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('j_titre')}</h2></div>
    <p style="margin-top:0">${gain < 0.002 && baisse < 0.002 ? t('j_deja') : t('j_ecart', { g: pc(gain), b: pc(baisse) })}</p>
    ${actuel.s > Math.max(...F.pts.map(q => q.s)) + 0.005 ? `<p class="alerte">${t('j_hors', { a: pc(actuel.s), m: pc(Math.max(...F.pts.map(q => q.s))) })}</p>` : ''}
    <div class="seg" id="e-cible" style="margin-bottom:10px">${Object.entries(opts).map(([c, [l]]) => `<button data-c="${c}" aria-pressed="${c === k}">${t(l)}</button>`).join('')}</div>
    <table class="cmp"><thead><tr><th></th><th>${t('e_actuel')}</th><th>${t('j_cible')}</th></tr></thead><tbody>
    ${choix.map(ligne).join('')}
    <tr><td><b>${t('j_resume')}</b></td><td class="n">${resume(actuel)}</td><td class="n"><b>${resume(p)}</b></td></tr></tbody></table>
    <p class="mut">${t('j_note', { tot: nb(wa.total, 0) + ' ' + base })}</p>
    <p class="alerte">${t('j_cpt_' + (opt.compte || 'tous'))}</p>
    <details style="padding:6px 0"><summary style="cursor:pointer;font-weight:600">${t('j_etapes_t')}</summary><div style="margin-top:8px;font-size:15px">${t('j_etapes')}</div></details></div>`;
}

const mesLignes = () => { try { return window.lignesCompte ? window.lignesCompte(opt.compte || 'tous') : []; } catch (e) { return []; } };

function titresDepart() {
  if (opt.t && opt.t.length) return opt.t.filter(t => P.cours[t]);
  const l = mesLignes().map(x => x.t).filter(t => P.cours[t]); if (l.length >= 2) return l;
  return ['VFV.TO', 'IWDA.AS', 'SAN.MC', 'ITX.MC', 'ASML.AS', 'INTU'].filter(t => P.cours[t]);
}

function puces() {
  $('#e-puces').innerHTML = choix.map(tk => `<button class="lien" data-x="${esc(tk)}">${esc(tk)} ✕</button>`).join('');
}

function graphe(F, actifs, actuel, rf, F2, rouges, poids, propose) {
  const W = Math.max(300, $('#e-graphe').clientWidth || 640), H = Math.round(Math.min(460, Math.max(300, W * (W < 600 ? 0.85 : 0.55)))), pl = 46, pr = 44, pt = 12, pb = 34;
  // Zoom par défaut sur la frontière (les titres très volatils — crypto, petites capitalisations — écrasaient la courbe
  // dans le coin) ; « vue complète » montre tout
  // cadre centré sur la zone utile : variance minimale, tangent et ton portefeuille (la fin de la frontière, vers le
  // titre le plus risqué, est coupée)
  const complet = !!opt.complet, coeur = [F.minvar, F.tangent, actuel, propose].filter(Boolean);
  const xMax = complet ? Infinity : Math.max(...coeur.map(p => p.s)) * 1.5;
  const vis = p => p.s <= xMax, horsCadre = [...actifs, ...(rouges || [])].filter(p => !vis(p)).map(p => p.tk);
  const pTk = new Map(actifs.map((a, i) => [a.tk, poids ? poids[i] : null]));
  const bord = actifs.filter(p => !vis(p) && pTk.get(p.tk) >= 0.03);   // tes grosses positions hors cadre
  actifs = actifs.filter(vis); const rougesV = (rouges || []).filter(vis);
  const tous = [...coeur, ...F.pts.filter(vis), ...actifs, ...(F2 ? F2.pts.filter(vis) : []), ...rougesV], xs = tous.map(p => p.s), ys = tous.map(p => p.r);
  const x0 = 0, x1 = Math.max(...xs) * 1.08, y0 = Math.min(0, rf, ...ys) - 0.02, y1 = Math.max(...ys) + 0.03;
  const X = v => pl + (v - x0) / (x1 - x0) * (W - pl - pr), Y = v => pt + (y1 - v) / (y1 - y0) * (H - pt - pb);
  const gx = [0, .25, .5, .75, 1].map(f => x0 + f * (x1 - x0)), gy = [0, .25, .5, .75, 1].map(f => y0 + f * (y1 - y0));
  const grille = gx.map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="${pt}" y2="${H - pb}" stroke="var(--line)"/><text x="${X(v)}" y="${H - pb + 16}" text-anchor="middle">${nb(v * 100, 0)} %</text>`).join('')
    + gy.map(v => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${nb(v * 100, 0)} %</text>`).join('');
  const courbe = F.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.s).toFixed(1)},${Y(p.r).toFixed(1)}`).join('');
  const T = F.tangent, lmc = T && T.s ? `<line x1="${X(0)}" y1="${Y(rf)}" x2="${X(x1)}" y2="${Y(rf + (T.r - rf) / T.s * x1)}" stroke="var(--mut)" stroke-dasharray="4 4"/>` : '';
  // trop de titres : étiquettes seulement pour les positions qui pèsent au moins 5 % (ou les 8 plus gros rendements)
  const etiq = actifs.length <= 12 ? null : new Set(poids ? actifs.filter(a => pTk.get(a.tk) >= 0.05).map(a => a.tk) : [...actifs].sort((a, b) => b.r - a.r).slice(0, 8).map(a => a.tk));
  // étiquettes grises seulement là où elles ne chevauchent rien (les points restent tous dessinés)
  const boites = [...coeur.map(p => [X(p.s), Y(p.r) - 14, 90, 18]), ...rougesV.map(p => [X(p.s) - 90, Y(p.r) - 18, 180, 36])];
  const libre = (x, y, w) => !boites.some(([bx, by, bw, bh]) => x < bx + bw && x + w > bx && y < by + bh && y + 14 > by);
  const pts = actifs.map(p => { const x = X(p.s) + 5, y = Y(p.r) - 17, w = p.tk.length * 7;
    const ok = (!etiq || etiq.has(p.tk)) && x + w < W && libre(x, y, w); if (ok) boites.push([x, y, w, 14]);
    return `<circle data-pt="${esc(p.tk)}|${p.s}|${p.r}" cx="${X(p.s)}" cy="${Y(p.r)}" r="3.5" fill="var(--mut)"/><circle data-pt="${esc(p.tk)}|${p.s}|${p.r}" cx="${X(p.s)}" cy="${Y(p.r)}" r="12" fill="transparent"/>${ok ? `<text x="${x}" y="${y + 12}">${esc(p.tk)}</text>` : ''}`; }).join('');
  const courbe2 = F2 ? `<path clip-path="url(#e-clip)" d="${F2.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.s).toFixed(1)},${Y(p.r).toFixed(1)}`).join('')}" fill="none" stroke="var(--rouge)" stroke-width="2.5" stroke-dasharray="7 4"/>` : '';
  // étiquettes rouges décalées pour ne pas se chevaucher
  // étiquettes rouges collées à leur point : 4 positions essayées (droite-haut, droite-bas, gauche-haut, gauche-bas)
  const boitesR = coeur.map(p => [X(p.s) - 8, Y(p.r) - 14, 100, 20]);
  const repT = [];   // une étiquette par groupe de points proches (« Moi · Tangent · Var. min. »)
  const pointB = Math.max(...F.pts.map(q => q.s)) - Math.min(...F.pts.map(q => q.s)) < 0.015;   // frontière bleue réduite à un point
  (pointB ? [[actuel || T, actuel ? t('e_moi_front') : t('e_tangent_c')]] : actuel ? [[actuel, t('e_actuel_c')]] : [[T, t('e_tangent_c')], [F.minvar, t('e_minvar_c')]]).forEach(([p, l]) => { if (!p) return;
    const g = repT.find(q => Math.abs(X(q.p.s) - X(p.s)) < 45 && Math.abs(Y(q.p.r) - Y(p.r)) < 16); if (g) g.l.push(l); else repT.push({ p, l: [l] }); });
  const etiqM = repT.map(q => { const txt = q.l.join(' · '), x = X(q.p.s), dep = x + 9 + txt.length * 6.8 > W;   // trop à droite : texte à gauche du point
    const bx = dep ? x - 9 - txt.length * 6.8 : x + 9; boitesR.push([bx, Y(q.p.r) + 5, txt.length * 6.8, 16]);
    return `<text x="${dep ? x - 9 : x + 9}" y="${Y(q.p.r) + 18}" text-anchor="${dep ? 'end' : 'start'}" style="font-weight:600;fill:var(--ink)">${txt}</text>`; }).join('');
  const ptsR = rougesV.map(p => { const c = p.div ? 'var(--up)' : 'var(--rouge)', txt = p.tk, w = txt.length * 7.5, cx = X(p.s), cy = Y(p.r);
    const pos = [[cx + 7, cy - 18], [cx + 7, cy + 4], [cx - 7 - w, cy - 18], [cx - 7 - w, cy + 4], [cx - w / 2, cy - 28], [cx - w / 2, cy + 14]]
      .find(([x, y]) => x > pl && x + w < W && !boitesR.some(([bx, by, bw, bh]) => x < bx + bw && x + w > bx && y < by + bh && y + 14 > by));
    if (pos) boitesR.push([pos[0], pos[1], w, 14]);
    const forme = p.div ? `<rect x="${cx - 5}" y="${cy - 5}" width="10" height="10" fill="${c}" transform="rotate(45 ${cx} ${cy})"/>`
      : `<path d="M${cx},${cy - 7}L${cx + 2},${cy - 2}L${cx + 7},${cy - 2}L${cx + 3},${cy + 1.5}L${cx + 4.5},${cy + 7}L${cx},${cy + 3.5}L${cx - 4.5},${cy + 7}L${cx - 3},${cy + 1.5}L${cx - 7},${cy - 2}L${cx - 2},${cy - 2}Z" fill="${c}"/>`;
    return `${forme}<circle data-pt="${esc(p.tk)}|${p.s}|${p.r}" cx="${cx}" cy="${cy}" r="12" fill="transparent"/>${pos ? `<text x="${pos[0]}" y="${pos[1] + 12}" style="fill:${c};font-weight:600">${esc(txt)}</text>` : ''}`; }).join('');
  const fleches = bord.map((p, j) => { const y = Math.min(H - pb - 6, Math.max(pt + 8, Y(p.r))) + j * 0, x = W - pr - 2;
    return `<path data-pt="${esc(p.tk)}|${p.s}|${p.r}" d="M${x - 10},${y - 6}L${x},${y}L${x - 10},${y + 6}Z" fill="var(--ink)"/><text x="${x - 13}" y="${y + 4}" text-anchor="end" style="font-weight:600;fill:var(--ink)">${esc(p.tk)} (${nb(p.s * 100, 0)} %)</text>`; }).join('');
  const marque = (p, c) => p ? `<circle cx="${X(p.s)}" cy="${Y(p.r)}" r="6.5" fill="${c}" stroke="var(--bg)" stroke-width="2"/>` : '';
  const pt1 = v => (v >= 0 ? '+' : '−') + nb(Math.abs(v) * 100, 1) + ' pt';
  const bref = `<div class="chl" style="background:var(--card2,rgba(0,0,0,.03));border-radius:10px;padding:10px 12px;margin-bottom:8px;line-height:1.5">
    <b>${t('e_bref_t')}</b><br>${t('e_bref_regle')}<br>
    ${actuel ? `● <b>${t('e_actuel_c')}</b> : ${t('e_bref_moi', { s: pc(actuel.s), r: pc(actuel.r) })}<br>` : ''}
    <span style="color:var(--sky);font-weight:700">━</span> ${t('e_bref_bleu')}<br>
    ${F2 ? `<span style="color:var(--rouge);font-weight:700">╍</span> ${t('e_bref_rouge')}<br>` : ''}
    ${propose && actuel ? `<span style="color:var(--rouge)">●</span> <b>${t('e_propose_c')}</b> : ${t('e_bref_prop', { s: pc(propose.s), r: pc(propose.r), ds: pt1(propose.s - actuel.s), dr: pt1(propose.r - actuel.r) })}` : ''}</div>`;
  const legende = `<p class="chl mut" style="font-size:13px">${t('e_legende')}</p>`;
  $('#e-graphe').innerHTML = bref + `<svg viewBox="0 0 ${W} ${H}" role="img" style="display:block;width:100%;height:auto;font:12px Inter,sans-serif;fill:var(--mut)"><defs><marker id="e-fl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--rouge)"/></marker><clipPath id="e-clip"><rect x="${pl}" y="${pt}" width="${W - pl - pr}" height="${H - pt - pb}"/></clipPath></defs>${grille}${lmc}<path clip-path="url(#e-clip)" d="${courbe}" fill="none" stroke="var(--sky)" stroke-width="3"/>${courbe2}${pts}${fleches}${ptsR}${pointB && actuel ? '' : marque(F.minvar, 'var(--up)') + marque(T, 'var(--or)')}${marque(actuel, 'var(--ink)')}${etiqM}${propose ? `${actuel ? `<line x1="${X(actuel.s)}" y1="${Y(actuel.r)}" x2="${X(propose.s)}" y2="${Y(propose.r)}" stroke="var(--rouge)" stroke-width="2" marker-end="url(#e-fl)"/>` : ''}<circle cx="${X(propose.s)}" cy="${Y(propose.r)}" r="7" fill="var(--rouge)" stroke="var(--bg)" stroke-width="2"/><text x="${X(propose.s) - 9}" y="${Y(propose.r) - 10}" text-anchor="end" style="font-weight:700;fill:var(--rouge)">${t('e_propose_c')}</text>` : ''}</svg>`
    + (Math.max(...F.pts.map(q => q.s)) - Math.min(...F.pts.map(q => q.s)) < 0.015 ? `<p class="chl alerte">${t('e_point')}</p>` : '')
    + legende + `<p id="e-pt" class="chl" style="font-weight:600;min-height:1.4em">${t('e_toucher')}</p>`
    + `<label class="chk" style="margin-top:6px"><input type="checkbox" id="e-complet" ${complet ? 'checked' : ''}> ${t('e_complet')}</label>`
    + (horsCadre.length ? `<p class="chl mut">${t('e_hors_cadre', { n: horsCadre.length, x: nb(xMax * 100, 0), l: esc(horsCadre.slice(0, 12).join(', ')) })}</p>` : '')
    + `<p class="chl">${t('e_axes')}</p>`
    + (rouges && rouges.length ? (() => { const g = rouges.filter(r => GAUCHE.has(r.tk));
        const autres = GAUCHE_ACT.filter(a => !a.et);
        return `<p class="chl" style="font-weight:600">${g.length ? t('e_gauche', { l: g.map(r => `${esc(r.tk)} ${r.div ? '◆' : '★'} (${pc(r.s)} · ${pc(r.r)})`).join(', ') }) : t('e_gauche_rien')}</p>`
          + `<p class="chl mut">${autres.length ? t('e_gauche_act', { l: autres.map(a => `${esc(a.tk)} (${pc(a.s)} · ${pc(a.m)})`).join(', ') }) : t('e_gauche_act_rien')}</p>`; })() : '')
    + (F2 ? `<p class="chl" style="color:var(--rouge)">${t('e_rouge', { l: rouges.filter(r => !r.div).map(r => r.tk + ' ★').join(', ') || '—', d: rouges.filter(r => r.div).map(r => r.tk + ' ◆').join(', ') || '—', g: pc(F2.gain) })}</p>` : '');
}

function poidsActuels(tk) {
  try { const l = mesLignes();
    const val = tk.map(x => { const p = l.find(y => y.t === x), f = idx.get(x); if (!p || !f) return 0; const c = enBase(P.cours[x], f.d, opt.base || baseDefaut()); const v = c.filter(z => z != null).at(-1); return v ? v * p.q : 0; });
    // titres ajoutés à l'analyse sans être détenus : poids 0 (ton portefeuille reste affiché)
    const s = val.reduce((a, b) => a + b, 0); if (!s) return null;
    const w = val.map(v => v / s); w.total = s; w.q = tk.map(x => l.find(y => y.t === x)?.q || 0); return w; } catch (e) { return null; }
}

function rendu() {
  if (!P) { $('#e-res').innerHTML = `<div class="empty">${t('chargement')}</div>`; return; }
  if (!choix) choix = titresDepart();
  { const ex = window.tickersExclus ? window.tickersExclus() : new Set();      // crypto et positions hors analyse
    const ch = choix.filter(tk => !ex.has(tk)); if (ch.length !== choix.length) { choix = ch; opt.t = ch; sauver(); } }
  // Suit le portefeuille : un titre acheté depuis la dernière visite entre dans l'analyse, un titre vendu en sort.
  // (un titre détenu que tu retires avec ✕ n'est pas remis : on compare à la dernière liste vue pour ce compte)
  { const cpt = opt.compte || 'tous', det = [...new Set(mesLignes().map(x => x.t))].filter(tk => P.cours[tk]), vus = (opt.detenus || {})[cpt] || [];
    const plus = det.filter(tk => !vus.includes(tk) && !choix.includes(tk)), moins = vus.filter(tk => !det.includes(tk));
    if (det.length && (plus.length || moins.length || det.length !== vus.length)) {
      choix = [...choix.filter(tk => !moins.includes(tk)), ...plus]; opt.t = choix; opt.detenus = { ...(opt.detenus || {}), [cpt]: det }; sauver(); } }
  puces(); $('#e-compte').value = opt.compte || 'tous'; $('#e-base').value = opt.base || baseDefaut(); $('#e-rf').value = opt.rf ?? 3; $('#e-ans').value = opt.ans || 5; $('#e-ref').value = refChoisie();
  $('#e-court').checked = !!opt.court; $('#e-lw').checked = opt.lw !== false; 
  if (choix.length < 2) { $('#e-res').innerHTML = `<div class="empty">${t('e_min2')}</div>`; SIM = null; document.dispatchEvent(new Event('simu')); return; }
  const base = opt.base || baseDefaut(), rf = (opt.rf === undefined || opt.rf === '' ? 3 : +opt.rf) / 100, nSem = Math.round((+opt.ans || 5) * 52), refTk = refChoisie();
  const R = choix.map(tk => rend(enBase(P.cours[tk], deviseA(tk), base)));
  const Rm = rend(enBase(P.reperes[REFS[refTk][0]] || P.cours[REFS[refTk][0]] || [], REFS[refTk][1], base));
  const T = P.dates.length, debut = Math.max(1, T - nSem);
  const ok = [...Array(T).keys()].filter(i => i >= debut && R.every(r => r[i] != null) && Rm[i] != null);
  if (ok.length < 52) { $('#e-res').innerHTML = `<div class="empty">${t('e_court', { n: ok.length })}</div>`; SIM = null; document.dispatchEvent(new Event('simu')); return; }
  const X = R.map(r => ok.map(i => r[i])), M = ok.map(i => Rm[i]), rfs = rf / 52; X_COUR = X;
  const wa = poidsActuels(choix);
  pistes(X, wa || choix.map(() => 1 / choix.length), ok, base, wa ? wa.total : 0, M, rf);   // remplit IDEES_GRAPHE
  // Rendement espéré : « prospectif » (par défaut) = MEDAF r_f + β × 5 % (+ potentiel de valeur / 5 ans pour les actions valorisées),
  // ou « historique » = moyenne de la période choisie. Même définition pour la courbe bleue et la rouge.
  const prosp = (opt.mode || 'prospectif') === 'prospectif';
  const esp = (serie, tk) => { if (!prosp) return ECO.moy(serie) * 52;
    const b = ECO.mco(serie, M).b, v = VU.get(tk), p = potCalcul(v);
    return rf + Math.max(0, b) * 0.05 + (p == null ? 0 : Math.max(-50, Math.min(100, p)) / 100 / 5); };
  // Titres À GAUCHE de ta frontière bleue (moins de risque que tes meilleures combinaisons pour le même rendement
  // attendu) : on les cherche dans tout l'univers, puis on garde en priorité les sous-évalués ★ et les FNB ◆
  { const C0 = ECO.covariance(X, opt.lw !== false), S0 = C0.S.map(r => r.map(v => v * 52)), F0 = ECO.frontiere(S0, X.map((a, i) => esp(a, choix[i])), rf, !!opt.court, 40);
    if (F0) {
      const pts = F0.pts.filter(q => q.r >= F0.minvar.r - 1e-9).sort((a, b) => a.r - b.r);
      const sF = r => { if (r <= pts[0].r) return pts[0].s; for (let i = 0; i < pts.length - 1; i++) if (r <= pts[i + 1].r) { const a = pts[i], b = pts[i + 1]; return a.s + (b.s - a.s) * (r - a.r) / ((b.r - a.r) || 1); } return -Infinity; };
      const ev = CANDS.map(c => { const s = ECO.ecart(c.r) * Math.sqrt(52), m = esp(c.r, c.tk); return { ...c, s, m, ecart: sF(m) - s }; }).filter(c => c.ecart > 0.005 && isFinite(c.s) && c.s > 0);
      const fnb = tk => idx.get(tk)?.s === 'FNB', orRe = /GLD|IAU|CGL|PHYS|SGOL|GOLD|SLV|XGD/i;
      const etG = ev.filter(c => !fnb(c.tk) && sousEvalG(VU.get(c.tk))).sort((a, b) => b.ecart - a.ecart).slice(0, 5);
      GAUCHE_ACT = ev.filter(c => !fnb(c.tk)).sort((a, b) => b.ecart - a.ecart).slice(0, 10).map(c => ({ tk: c.tk, s: c.s, m: c.m, et: sousEvalG(VU.get(c.tk)) }));
      const divG = ev.filter(c => fnb(c.tk) && !orRe.test(c.tk)).sort((a, b) => (b.m - rf) / b.s - (a.m - rf) / a.s).slice(0, 3);
      GAUCHE = new Set([...etG, ...divG].map(c => c.tk));
      const anciens = IDEES_GRAPHE.filter(d => !GAUCHE.has(d.tk));
      const et = [...etG.map(c => ({ tk: c.tk, r: c.r, gauche: true })), ...anciens.filter(d => !d.div)].slice(0, 5);
      const dv = [...divG.map(c => ({ tk: c.tk, r: c.r, div: true, gauche: true })), ...anciens.filter(d => d.div)].slice(0, 3);
      IDEES_GRAPHE = [...et, ...dv];
    } }
  const rougeOn = opt.rouge !== false && IDEES_GRAPHE.length > 0;
  BT_LANCER = () => testHors(R, Rm, wa, rf, base);
  VA_LANCER = () => validation(X, M.map(v => v - rf / 52), FS_COUR, rf / 52);
  const Xall = rougeOn ? [...X, ...IDEES_GRAPHE.map(d => d.r)] : X;
  const C = ECO.covariance(Xall, opt.lw !== false), Sall = C.S.map(r => r.map(v => v * 52)), k0 = X.length;
  const S = Sall.slice(0, k0).map(r => r.slice(0, k0));                 // même covariance pour les deux courbes
  const muAll = Xall.map((a, i) => esp(a, i < k0 ? choix[i] : IDEES_GRAPHE[i - k0].tk)), mu = muAll.slice(0, k0);
  const F = ECO.frontiere(S, mu, rf, !!opt.court);
  const actifs = choix.map((tk, i) => ({ tk, r: mu[i], s: Math.sqrt(S[i][i]) }));
  const actuel = wa ? ECO.point(S, mu, wa) : null;
  const L = ECO.mco(X[0], M).L, fs = facteurs(ok, rfs), Mx = M.map(v => v - rfs); FS_COUR = fs;
  const res = choix.map((tk, i) => { const y = X[i].map(v => v - rfs), st = ECO.stats(X[i], rf), m = ECO.mco(y, Mx);
    return { tk, y, st, m, apt: aptDe(tk, y, Mx, fs) }; });
  const r0 = res[0], sd = a => Math.sqrt(S[a][a]), volm = ECO.ecart(M) * Math.sqrt(52), fmtW = w => choix.map((tk, i) => [tk, w[i]]).filter(x => x[1] >= 0.01).sort((a, b) => b[1] - a[1]).map(([tk, v]) => tk + ' ' + nb(v * 100, 0) + ' %').join(', ');
  const iMin = actifs.reduce((m, a, i) => a.s < actifs[m].s ? i : m, 0);
  const ctx = { tk: r0.tk, tk2: choix[1], k: choix.length, n: ok.length, L, rf, geo: r0.st.ann, ari: ECO.moy(X[0]) * 52, aric: Math.pow(1 + ECO.moy(X[0]), 52) - 1, vol: r0.st.vol, sdw: r0.st.vol / Math.sqrt(52), sh: (ECO.moy(X[0]) * 52 - rf) / r0.st.vol,
    shm: (ECO.moy(M) * 52 - rf) / volm, volm, mdd: r0.st.mdd, asym: r0.st.asym, kurt: r0.st.kurt, jb: r0.st.jb, pjb: r0.st.p_jb, rho: r0.st.rho1, z: r0.st.z_rho1,
    a: r0.m.a, b: r0.m.b, ta: r0.m.t_a, pa: r0.m.p_a, tb: r0.m.t_b, seb: r0.m.nw_b, r2: r0.m.r2, spec: r0.m.vol_spec, sys: Math.abs(r0.m.b) * volm,
    r2apt: r0.apt ? r0.apt.r2aj : null, kf: fs.length + 1,
    aptSig: r0.apt ? fs.map((f, j) => [f.k, r0.apt.b[j + 2], r0.apt.p[j + 2]]).filter(x => x[2] < 0.05).map(([k, b, p]) => `${t('f_' + k)} β = ${nb(b, 2)} (p = ${nb(p, 2)})`).join(', ') : '',
    corr: S[0][1] / (sd(0) * sd(1)), v50: Math.sqrt(0.25 * S[0][0] + 0.25 * S[1][1] + 0.5 * S[0][1]), vavg: (sd(0) + sd(1)) / 2,
    delta: C.delta, tkMin: choix[iMin], volMin: actifs[iMin].s,
    vmin: F?.minvar.s, vmax: F ? Math.max(...F.pts.map(p => p.s)) : null, wmin: F ? fmtW(F.minvar.w) : '', wtan: F?.tangent ? fmtW(F.tangent.w) : '', rtan: F?.tangent?.r, stan: F?.tangent?.s };
  { const w0 = wa || choix.map(() => 1 / choix.length), rpp = ok.map((_, k) => X.reduce((s2, a2, j) => s2 + w0[j] * a2[k], 0));
    ctx.vol0p = ECO.ecart(rpp) * Math.sqrt(52); ctx.bp = ECO.mco(rpp, M).b; }
  const A = COURS.aide;
  const port = [[COURS.aide('tangent', t('e_minvar')), F?.minvar], [COURS.aide('tangent', t('e_tangent')), F?.tangent], ...(actuel ? [[t('e_actuel'), actuel]] : [])].filter(x => x[1]);
  const tabPoids = `<table class="cmp"><thead><tr><th></th>${port.map(([l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>`
    + choix.map((tk, i) => `<tr><td>${esc(tk)}</td>${port.map(([, p]) => `<td>${pc(p.w[i], 0)}</td>`).join('')}</tr>`).join('')
    + `<tr><td><b>${t('e_rend_att')}</b></td>${port.map(([, p]) => `<td><b>${pc(p.r)}</b></td>`).join('')}</tr>`
    + `<tr><td><b>${t('e_vol')}</b></td>${port.map(([, p]) => `<td><b>${pc(p.s)}</b></td>`).join('')}</tr>`
    + `<tr><td><b>Sharpe</b></td>${port.map(([, p]) => `<td><b>${nb((p.r - rf) / p.s, 2)}</b></td>`).join('')}</tr></tbody></table>`;
  const htmlSf = sensibilites(X, Mx, fs, rfs, rf, wa, esp);
  const nav = [['e-sim', 'nav_sim'], ['e-sf', 'nav_sf'], ['e-front', 'nav_front'], ['e-tests', 'nav_tests']];
  $('#e-res').innerHTML = `
    <div class="seg" id="e-nav" style="margin-bottom:12px;flex-wrap:wrap"><button id="e-expert" aria-pressed="${!!opt.expert}">${t(opt.expert ? 'e_simple' : 'e_expert')}</button>${nav.filter(([id]) => opt.expert || SIMPLES.includes(id)).map(([id, k]) => `<button data-aller="${id}">${t(k)}</button>`).join('')}</div>
    <div class="panel" id="e-sim" style="margin-bottom:20px"><div class="ph"><h2>${t('sm_titre')}</h2></div><p class="mut" style="margin-top:0">${t('sm_intro')}</p><div id="e-sim-c"></div></div>
    <div class="panel" id="e-front" style="margin-bottom:20px"><div class="ph"><h2>${A('markowitz', t('e_frontiere'))}</h2></div>
      <p class="mut" style="margin-top:0">${t('e_frontiere_d', { n: ok.length, d: ok.length ? P.dates[ok[0]] : '' })}${opt.lw !== false ? ' ' + t('e_lw_d', { d: nb(C.delta * 100, 0) }) : ''}</p>
      <div class="seg" id="e-mode" style="margin-bottom:6px">${['prospectif', 'historique'].map(m => `<button data-m="${m}" aria-pressed="${(opt.mode || 'prospectif') === m}">${t('e_mode_' + m)}</button>`).join('')}</div>
      <p class="mut" style="margin:0 0 8px">${t('e_mode_d_' + (opt.mode || 'prospectif'))} ${COURS.aide('idees', '?')}</p>
      <label class="chk" style="margin-bottom:6px"><input type="checkbox" id="e-rouge" ${opt.rouge !== false ? 'checked' : ''}> <span style="color:var(--rouge)">${t('e_rouge_lbl')}</span> ${COURS.aide('deplacement', '?')}</label>
      ${(opt.ecartes || []).length ? `<p class="mut" style="font-size:13px">${t('ec_liste')} ${opt.ecartes.map(tk => `<b>${esc(tk)}</b> <button class="lien" data-remettre="${esc(tk)}" style="font-size:13px">${t('ec_remettre')}</button>`).join(' · ')}</p>` : ''}<div id="e-graphe"></div><div id="e-prop"></div>${F ? `<div class="scroll" style="margin-top:12px">${tabPoids}</div>` : `<div class="empty">${t('e_singuliere')}</div>`}
      <p class="mut">${t('e_attention')}</p></div>
    <div class="panel" id="e-sf" style="margin-bottom:20px"><div class="ph"><h2>${t('sf_titre')}</h2></div>${htmlSf}</div>
    <div class="panel" id="e-tests" style="margin-bottom:20px"><div class="ph"><h2>${t('ts_titre')}</h2></div>
      <h3 style="margin:0 0 4px">${t('bt_titre')}</h3><p style="margin-top:0">${t('bt_intro')}</p><div id="e-bt-res"><button class="btn" id="e-bt-go">${t('bt_lancer')}</button></div>
      <h3 style="margin:20px 0 4px">${t('va_titre')}</h3><p style="margin-top:0">${t('va_intro')}</p><div id="e-va-res"><button class="btn" id="e-va-go">${t('bt_lancer')}</button></div></div>
    ${COURS.html(ctx)}`;
  let F2 = null, rouges = [];
  if (F && rougeOn) {
    F2 = ECO.frontiere(Sall, muAll, rf, !!opt.court, 40);
    if (F2) { rouges = IDEES_GRAPHE.map((d, j) => ({ tk: d.tk, div: d.div, r: muAll[k0 + j], s: Math.sqrt(Sall[k0 + j][k0 + j]) }));
      // gain au niveau de risque de ton portefeuille (sinon du tangent) : rendement de la frontière rouge − bleue, interpolé
      const ref = actuel || F.tangent || F.minvar;
      F2.gain = Math.max(0, ECO.cibles(F2, Sall, muAll, ref).risque.r - ECO.cibles(F, S, mu, ref).risque.r); }
  }
  if (F) graphe(F, actifs, actuel, rf, F2, rouges, wa);
  if (F2) { $('#e-prop').innerHTML = rapprocher(Sall, muAll, wa, rf, { b: Xall.map(r => ECO.mco(r.map(v => v - rfs), Mx).b), s: volm, nom: nomRef(refTk) }); if (opt.vue3d) setTimeout(dessiner3D, 0); }
  LV = wa ? leviers(X, wa, M, rf, esp) : { baisse: [], monte: [] };
  simPrep(X, wa, M, fs, rf, rfs, esp, ok, base); SIM_AV = null; simRendu();
  modeSimple(); document.dispatchEvent(new Event('simu'));
}

// Affichage simple (par défaut) : simulateur et sensibilités. « Expert » ajoute la frontière, les tests et les rappels de cours.
// Tout ce qui concerne UN titre (évaluation, régression, moment, mouvements) est sur sa page, #modele/TICKER.
const SIMPLES = ['e-sim', 'e-sf'];
function modeSimple() { const x = !!opt.expert; $('#v-eco').classList.toggle('expert', x);
  [...$('#e-res').children].forEach(n => { n.hidden = !x && n.id !== 'e-nav' && !SIMPLES.includes(n.id); }); }

// Vue 3D : x = volatilité, y = rendement attendu, z = β marché (MEDAF).
// Rotation au doigt ou à la souris (touch-action:none sur le canvas), bouton pour revenir de face.
let ROT3D = { a: -0.6, b: 0.35 }, PTS3D = [];
function dessiner3D() {
  const cv = document.getElementById('e-3d'); if (!cv || !D3D) return;
  const tmp = document.createElement('span'); cv.parentNode.appendChild(tmp);   // light-dark() : couleur résolue par le navigateur
  const col = n => { tmp.style.color = `var(${n})`; return getComputedStyle(tmp).color || '#888'; };
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pts = [...D3D.pts.filter(p => p.type !== 'moi' || p.w > 0.005), D3D.moi];
  const ext = k => { const v = pts.map(p => p[k]); const lo = Math.min(...v), hi = Math.max(...v); return [lo, hi > lo ? hi : lo + 1e-6]; };
  const [s0, s1] = ext('s'), [r0, r1] = ext('r'), [b0, b1] = ext('b');
  const nrm = p => [((p.s - s0) / (s1 - s0)) * 2 - 1, ((p.r - r0) / (r1 - r0)) * 2 - 1, ((p.b - b0) / (b1 - b0)) * 2 - 1];
  const { a, b } = ROT3D, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), k = Math.min(W, H) * 0.24;
  const proj = ([x, y, z]) => { const x1 = x * ca + z * sa, z1 = -x * sa + z * ca, y1 = y * cb - z1 * sb, z2 = y * sb + z1 * cb, f = 5 / (5 + z2);
    return [W / 2 + x1 * k * f, H / 2 - y1 * k * f, z2, f]; };
  g.clearRect(0, 0, W, H); g.font = '11px system-ui'; g.lineWidth = 1;
  // cube et axes
  const c = [-1, 1], cub = []; c.forEach(x => c.forEach(y => c.forEach(z => cub.push([x, y, z]))));
  g.strokeStyle = col('--line'); cub.forEach((p, i) => cub.forEach((q, j) => { if (j > i && p.filter((v, n) => v !== q[n]).length === 1) { const A = proj(p), B = proj(q); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); } }));
  const etiq = (p, txt, cl) => { const P = proj(p); g.fillStyle = cl; g.fillText(txt, P[0], P[1]); };
  if (b0 < 0 && b1 > 0) {   // ligne β = 0 au sol : devant = titres qui montent quand le marché baisse
    const z0 = ((0 - b0) / (b1 - b0)) * 2 - 1, A = proj([-1, -1, z0]), B = proj([1, -1, z0]);
    g.strokeStyle = col('--sky'); g.setLineDash([5, 4]); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); g.setLineDash([]);
    g.fillStyle = col('--sky'); g.fillText('β = 0', B[0] + 4, B[1]); }
  // trois axes partant du même coin, avec leurs valeurs aux extrémités
  [[[1, -1, -1], col('--or'), `${t('v3_x')} ${pc(s0, 0)} → ${pc(s1, 0)}`], [[-1, 1, -1], col('--up'), `${t('v3_y')} ${pc(r0, 0)} → ${pc(r1, 0)}`], [[-1, -1, 1], col('--sky'), `${t('v3_z')} ${nb(b0, 1)} → ${nb(b1, 1)}`]].forEach(([fin, cl, txt]) => {
    const A = proj([-1, -1, -1]), B = proj(fin); g.strokeStyle = cl; g.lineWidth = 3; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); g.lineWidth = 1;
    g.fillStyle = cl; g.font = 'bold 11px system-ui'; g.fillText(txt, Math.min(W - 150, Math.max(4, B[0] + 4)), Math.max(12, Math.min(H - 4, B[1] - 4))); });
  // points, du plus loin au plus proche ; tige vers le « sol » pour lire la hauteur
  const L = pts.map(p => ({ p, n: nrm(p) })).map(o => ({ ...o, P: proj(o.n) })).sort((x, y) => y.P[2] - x.P[2]);
  PTS3D = L.map(o => ({ p: o.p, x: o.P[0], y: o.P[1] })); window.__pts3d = PTS3D;   // pour les tests
  L.forEach(({ p, n, P }) => { const S = proj([n[0], -1, n[2]]); g.strokeStyle = col('--line'); g.setLineDash([2, 3]); g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(P[0], P[1]); g.stroke(); g.setLineDash([]);
    const cl = p.moi ? col('--ink') : p.type === 'etoile' ? col('--rouge') : p.type === 'div' ? col('--up') : col('--mut'), r = (p.moi ? 7 : 5) * P[3];
    g.fillStyle = cl; g.beginPath(); g.arc(P[0], P[1], r, 0, 7); g.fill();
    if (p.b < 0) { g.strokeStyle = col('--sky'); g.lineWidth = 3; g.beginPath(); g.arc(P[0], P[1], r + 3, 0, 7); g.stroke(); g.lineWidth = 1; }   // β < 0 : va à l'inverse du marché
    if (p.moi || p.type !== 'moi' || p.w >= 0.1) { g.font = (p.moi ? 'bold ' : '') + '11px system-ui'; g.fillText(p.tk + (p.type === 'etoile' ? ' ★' : p.type === 'div' ? ' ◆' : ''), P[0] + r + 2, P[1] + 4); } });
  tmp.remove();
}
// Zoom autour de toi : une flèche par idée = où 10 % de cette idée déplacent ton portefeuille.
// En haut à gauche (vert) = moins de risque ET plus de rendement ; en bas à droite (rouge) = pire.
function grapheFleches(L) {
  if (!L.length) return '';
  const W = 340, H = 270, m = 34, cx = W / 2, cy = H / 2;
  const ex = Math.max(...L.map(o => Math.abs(o.ds)), 0.002) * 1.35, ey = Math.max(...L.map(o => Math.abs(o.dr)), 0.002) * 1.35;
  const X = v => cx + v / ex * (W / 2 - m), Y = v => cy - v / ey * (H / 2 - m);
  const pris = [];
  const fl = L.map(o => { const x = X(o.ds), y = Y(o.dr), c = o.d.div ? 'var(--up)' : 'var(--rouge)';
    let ly = y + (o.dr >= 0 ? -8 : 16); while (pris.some(p => Math.abs(p.x - x) < 70 && Math.abs(p.y - ly) < 14)) ly += o.dr >= 0 ? -14 : 14;
    pris.push({ x, y: ly }); const ancre = x > W - 70 ? 'end' : x < 70 ? 'start' : 'middle';
    const rb = o.pot != null ? 5 + Math.min(14, Math.max(0, o.pot) / 5) : 6, cb = o.beta == null ? 'var(--mut)' : o.beta < 0 ? 'var(--sky)' : o.beta < 0.3 ? 'var(--up)' : o.beta < 0.8 ? 'var(--or)' : 'var(--rouge)';
    return `<line class="pf-anim" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${c}" stroke-width="2.5" marker-end="url(#pf-${o.d.div ? 'v' : 'r'})"/>
      <circle cx="${x}" cy="${y}" r="${rb}" fill="${c}" fill-opacity=".15" stroke="${cb}" stroke-width="2.5"/>
      <text x="${x}" y="${ly}" text-anchor="${ancre}" style="font-size:12px;font-weight:700;fill:${c}">${esc(o.d.tk)} ${o.d.div ? '◆' : '★'}${o.pot != null ? ` +${nb(o.pot, 0)} %` : ''}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:460px;display:block;margin:6px auto" role="img" aria-label="${t('rp_titre')}">
    <defs>${['r', 'v'].map(k => `<marker id="pf-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--${k === 'r' ? 'rouge' : 'up'})"/></marker>`).join('')}</defs>
    <rect x="${m}" y="${m}" width="${cx - m}" height="${cy - m}" fill="var(--up)" opacity=".09"/>
    <rect x="${cx}" y="${cy}" width="${W / 2 - m}" height="${H / 2 - m}" fill="var(--rouge)" opacity=".07"/>
    <line x1="${m}" y1="${cy}" x2="${W - m}" y2="${cy}" stroke="var(--line)"/><line x1="${cx}" y1="${m}" x2="${cx}" y2="${H - m}" stroke="var(--line)"/>
    <text x="${m + 4}" y="${m + 14}" style="font-size:11px;fill:var(--up);font-weight:700">${t('pf_mieux')}</text>
    <text x="${W - m - 4}" y="${H - m - 6}" text-anchor="end" style="font-size:11px;fill:var(--rouge);font-weight:700">${t('pf_pire')}</text>
    <text x="${m}" y="${H - 8}" style="font-size:11px;fill:var(--mut)">← ${t('pf_moinsrisque')}</text><text x="${W - m}" y="${H - 8}" text-anchor="end" style="font-size:11px;fill:var(--mut)">${t('pf_plusrisque')} →</text>
    <text x="${cx + 4}" y="${m - 6}" style="font-size:11px;fill:var(--mut)">↑ ${t('pf_plusrend')}</text>
    ${fl}<circle cx="${cx}" cy="${cy}" r="6" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><text x="${cx - 8}" y="${cy + 18}" text-anchor="end" style="font-size:12px;font-weight:700;fill:var(--ink)">${t('e_actuel_c')}</text></svg>
    <p class="mut" style="font-size:12px;margin:0 0 6px;text-align:center"><span style="color:var(--rouge);font-weight:700">★</span> ${t('pf_etoile')} · <span style="color:var(--up);font-weight:700">◆</span> ${t('pf_losange')}<br>${t('pf_bulle')}</p>
    <style>.pf-anim{stroke-dasharray:400;stroke-dashoffset:400;animation:pfTrace 1.1s ease-out forwards}@keyframes pfTrace{to{stroke-dashoffset:0}}</style>`;
}
// marche = { b: β marché (MEDAF) de chaque titre puis de chaque idée, s: volatilité du marché, nom: indice }
function rapprocher(Sall, muAll, wa, rf, marche) {
  const k0 = choix.length, tks = [...choix, ...IDEES_GRAPHE.map(d => d.tk)];
  // un titre à la fois : effet de 10 % ajoutés (le reste réduit d'autant) — ce qui te pousse vers la courbe rouge
  let rapproche = '';
  if (wa && IDEES_GRAPHE.length) {
    const w0 = [...wa, ...IDEES_GRAPHE.map(() => 0)], q0 = ECO.point(Sall, muAll, w0), sh0 = (q0.r - rf) / q0.s;
    const L = IDEES_GRAPHE.map((d, j) => { const w = w0.map(v => v * 0.9); w[k0 + j] += 0.1; const q = ECO.point(Sall, muAll, w);
            return { d, q, ds: q.s - q0.s, dr: q.r - q0.r, dsh: (q.r - rf) / q.s - sh0, beta: marche.b[k0 + j], pot: d.div ? null : potCalcul(VU.get(d.tk)) }; }).sort((x, y) => y.dsh - x.dsh);
    D3D = { moi: { tk: t('e_actuel_c'), s: q0.s, r: q0.r, b: w0.reduce((a, v, i) => a + v * marche.b[i], 0), moi: true }, marche, pts: tks.map((tk, i) => ({ tk, s: Math.sqrt(Sall[i][i]), r: muAll[i],
      b: marche.b[i], type: i < k0 ? 'moi' : IDEES_GRAPHE[i - k0].div ? 'div' : 'etoile', w: w0[i] })) };
    const fl = o => o.ds < -0.0005 && o.dr > 0.0005 ? '↖' : o.ds < -0.0005 ? '←' : o.dr > 0.0005 ? '↑' : '·';
    const pt = v => (v >= 0 ? '+' : '−') + nb(Math.abs(v) * 100, 1) + ' pt';
    rapproche = `<div style="margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:10px">
      <h3 style="margin:0 0 4px">${t('rp_titre')}</h3><p class="mut" style="font-size:13px;margin:0 0 6px">${t('rp_expl')}</p>
      <div class="seg" id="e-vue3d" style="margin:4px 0">${['2d', '3d'].map(v => `<button data-v3="${v}" aria-pressed="${(opt.vue3d ? '3d' : '2d') === v}">${t('v3_' + v)}</button>`).join('')}</div>
      ${opt.vue3d ? `<canvas id="e-3d" style="width:100%;max-width:460px;aspect-ratio:1/1;display:block;margin:6px auto;touch-action:none;border:1px solid var(--line);border-radius:10px"></canvas>
        <div style="text-align:center"><button class="btn sec" id="e-3d-reset" style="width:auto;display:inline-block;min-height:30px;padding:4px 14px">${t('v3_reset')}</button></div>
        <p id="e-3d-pt" class="chl" style="text-align:center;font-size:14px;min-height:1.4em">${t('v3_toucher')}</p>
        <p class="mut" style="font-size:12px;text-align:center">${t('v3_aide')}</p>` : grapheFleches(L)}
      ${L.map(o => `<div style="border-top:1px solid var(--line);padding:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${fl(o)} ${o.d.div ? `<span style="color:var(--up)">${esc(o.d.tk)} ◆</span>` : `<span style="color:var(--rouge)">${esc(o.d.tk)} ★</span>`}</b><span>${t('rp_effet', { s0: pc(q0.s), s1: pc(o.q.s), r0: pc(q0.r), r1: pc(o.q.r), s: pt(o.ds), r: pt(o.dr) })}</span></div>
        <div class="mut" style="font-size:13px">${esc(idx.get(o.d.tk)?.n || '')}${pastilleCdr(o.d.tk)} · ${t(o.dsh > 0.002 ? 'rp_oui' : o.dsh > -0.002 ? 'rp_neutre' : 'rp_non')} <button class="lien" data-voir="${esc(o.d.tk)}" style="font-size:13px">${t('py_analyse')}</button> ${btnEcarter(o.d.tk)}</div></div>`).join('')}
      <p class="mut" style="font-size:13px;margin:6px 0 0">${t('rp_fleches')}</p></div>`;
  }
  return rapproche;
}

// ------------------------------------------------------------ simulateur
// Le point « Moi » = la composition actuelle. Chaque option cochée reçoit une part ; le reste de l'argent est réparti comme
// aujourd'hui : w = (1 − Σm) w0 + m. Tant que Σm ≤ liquidités, il n'y a donc rien à vendre.
// Plans : Canada ou CDR seulement (l'argent d'une vente reste chez le même courtier), jamais l'or
const PLAN_LARGE = ['XEQT.TO', 'XEF.TO', 'XEC.TO', 'ZLB.TO', 'ZLU.TO', 'ZAG.TO', 'XBB.TO', 'XSB.TO'], PLAN_FNB = [...PLAN_LARGE, 'XCSR.TO', 'XUSR.TO', 'XDSR.TO', 'XSHG.TO', 'XIC.TO', 'VDY.TO', 'XUS.TO', 'VA.TO', 'XMU.TO', 'VGG.TO', 'XQLT.TO', 'XVLU.TO', 'XMTM.TO', 'XCS.TO', 'XHY.TO', 'ZTM.NE', 'ZTL.NE'], planOk = tk => !/^(CGL|KILO|MNT|SVR|XGD|ZGD|ZJG|HEP|PHYS|TGLD|ZGLD)\b/.test(tk) && (aCanada(tk) || !!cdr(tk)) && achetable(tk) && !EVT[tk] && VU.get(tk)?.mat?.[0] !== 'GLD';
let SIM = null, SIM_AV = null, PRESQUE = [], LV = { baisse: [], monte: [] };
const simEtat = () => { const c = opt.compte || 'tous'; if (!opt.sim || opt.sim.c !== c) opt.sim = { c, m: {}, but: 'sharpe', auto: true, autres: [], ordre: [] }; return opt.sim; };
function simPrep(X, wa, M, fs, rf, rfs, esp, ok, base) {
  SIM = null; if (!wa) return;
  const E = simEtat(), fnb = tk => idx.get(tk)?.s === 'FNB' || idx.get(tk)?.c !== 'Actions';
  const der = dev => { for (let i = P.dates.length - 1; i >= 0; i--) { const v = usdPar(dev, i); if (v != null) return v; } return null; };
  const cash = (window.liquidites ? window.liquidites(opt.compte || 'tous') : []).reduce((s, c) => { const a = der(c.d), b = der(base); return s + (a && b ? c.m * a / b : 0); }, 0);
  const serie = tk => { if (!P.cours[tk]) return null; const r = rend(enBase(P.cours[tk], deviseA(tk), base)), v = ok.map(i => r[i]); return v.every(x => x != null && isFinite(x)) ? v : null; };
  const dates = ok.map(i => P.dates[i]);
  const O = [], met = (g, tk, x = {}) => { if (!tk || ecarte(tk) || choix.some((c, i) => c === tk && wa[i] > 0)) return; const o = O.find(y => y.tk === tk); if (o) { if (x.k) o.ks.push(x.k); if (x.et) o.et = true; return; } O.push({ g, tk, ks: x.k ? [x.k] : [], ...x }); };
  REC_COUV.forEach(({ x, opp }) => { const o = opp.find(y => !O.some(z => z.tk === y.tk)) || opp[0]; if (o) met('risque', o.tk, { k: x.k }); });
  LV.baisse.slice(0, 2).forEach(x => met('risque', x.tk, { k: 'total' }));
  IDEES_GRAPHE.filter(d => !d.div).forEach(d => met('action', d.tk, { et: true }));
  PRESQUE.slice(0, 5).forEach(p => met('action', p.tk, { raison: p.m[0] }));
  LV.monte.filter(x => x.fnb).slice(0, 2).forEach(x => met('rend', x.tk));
  // Autres actions ○ : règles de base (CANDS est déjà filtré par proposable() et achetable()) + potentiel central ≥ 10 %, analystes positifs
  // et DCF confirmé par le contrôle, mais un test raté ou plus (affichés). Classées par l'effet de 10 % sur le Sharpe, 2 par secteur au plus
  const r0s = X[0].map((_, k) => X.reduce((s, a, j) => s + wa[j] * a[k], 0)), an = Math.sqrt(52), m0 = X.reduce((s, a, i) => s + wa[i] * esp(a, choix[i]), 0), sh = (m, r) => (m - rf) / (ECO.ecart(r) * an), sh0 = sh(m0, r0s);
  const classer = l => l.map(c => ({ tk: c.tk, m: manques(VU.get(c.tk)), d: sh(0.9 * m0 + 0.1 * esp(c.r, c.tk), r0s.map((v, i) => 0.9 * v + 0.1 * c.r[i])) - sh0 })).sort((a, b) => b.d - a.d);
  classer(CANDS.filter(c => !fnb(c.tk) && sousEvalG(VU.get(c.tk)))).filter(x => x.d > 0).slice(0, 8).forEach(x => met('action', x.tk, { et: true }));
  const utiles = classer(CANDS.filter(c => { const v = VU.get(c.tk); return !fnb(c.tk) && v && !sousEvalG(v) && !O.some(o => o.tk === c.tk) && potRobuste(v) >= 10 && !(v.analystes < 0) && v.ctrl && niveauCtrl(v.ctrl) === 'oui'; })), sect = {};
  for (const x of utiles) { const k = idx.get(x.tk).s; if ((sect[k] = (sect[k] || 0) + 1) > 2) continue; met('utile', x.tk, { rates: x.m }); if (O.filter(o => o.g === 'utile').length === 8) break; }
  [...choix.filter((_, i) => !(wa[i] > 0)), ...E.autres].forEach(tk => met('autre', tk));
  // Réserve des plans prêts (g: 'plan', invisible tant qu'elle n'est pas choisie) : fonds larges du Canada et ★ cotées au Canada ou en CDR
  { PLAN_FNB.forEach(tk => met('plan', tk)); REC_COUV.forEach(({ opp }) => opp.forEach(y => { if (planOk(y.tk) && (fnb(y.tk) || sousEvalG(VU.get(y.tk)))) met('plan', y.tk, fnb(y.tk) ? {} : { et: true }); })); const vus = {};
    classer(CANDS.filter(c => planOk(c.tk) && !fnb(c.tk) && sousEvalG(VU.get(c.tk)))).filter(x => x.d > 0).forEach(x => { const k = idx.get(x.tk).s; if ((vus[k] = (vus[k] || 0) + 1) <= 2) met('plan', x.tk, { et: true }); }); }
  const auto = new Set([...IDEES_GRAPHE.map(d => d.tk), ...O.filter(o => o.g === 'risque' || o.g === 'rend').map(o => o.tk)]);
  const U = []; choix.forEach((tk, i) => { if (wa[i] > 0) U.push({ tk, r: X[i], a: wa[i], tenu: true }); });
  [...new Set([...O.map(o => o.tk), ...auto])].forEach(tk => { if (U.some(u => u.tk === tk)) return; const r = serie(tk); if (r) U.push({ tk, r, a: 0, tenu: false }); });
  const facs = [M.map(v => v - rfs), ...fs.map(f => f.v)], noms = ['marche', ...fs.map(f => f.k)];
  U.forEach(u => { u.fnb = fnb(u.tk); u.mu = esp(u.r, u.tk); u.auto = auto.has(u.tk); u.vol = ECO.ecart(u.r) * an; u.bm = ECO.mco(u.r, M).b; u.reg = ECO.mcoMulti(u.r.map(v => v - rfs), facs); });
  const S = ECO.covariance(U.map(u => u.r), false).S.map(r => r.map(v => v * 52));
  const cles = [...new Set(['marche', ...REC_COUV.map(c => c.x.k)])], B = cles.map(k => U.map(u => k === 'marche' ? u.bm : u.reg ? u.reg.b[noms.indexOf(k) + 1] : 0));
  const T0 = wa.total, w0 = U.map(u => u.a);
  SIM = { U, S, mu: U.map(u => u.mu), B, cles, w0, T0, cash, T1: T0 + cash, rf, base, noms, BT: noms.map((k, j) => U.map(u => u.reg ? u.reg.b[j + 1] : 0)), O: O.filter(o => U.some(u => u.tk === o.tk)), marche: { s: ECO.ecart(M) * an, r: esp(M, null) }, fac: cles.map(k => k === 'marche' ? M : fs.find(f => f.k === k).v), serie, dates, M, fs, rfs };
  // effet de chaque option seule, à la même dose que sur le graphique
  SIM.O0 = SIM.O; simEffets();
}
// Mode : avec l'argent disponible seulement (par défaut), ou en vendant aussi. E.choixV = choix d'Olivier ; sans argent, il faut vendre.
// Effet de chaque option et doses recalculés à chaque changement de mode.
function simEffets() {
  const E = simEtat(), { U, S, w0, rf, cash } = SIM; E.vendre = cash > 0 ? E.choixV === true : true; SIM.O = SIM.O0;
  SIM.dose = Math.min(0.10, E.vendre ? 0.10 : cash / SIM.T1); const q0 = ECO.point(S, SIM.mu, w0);
  SIM.O.forEach(o => { const i = U.findIndex(u => u.tk === o.tk), f = simFin({ [o.tk]: o.dose = Math.min(SIM.dose, simPlaf(U[i])) }), q = ECO.point(S, SIM.mu, f.w); o.q = q;
    // achat jugé seul : même vente, mais l'argent resterait en liquide (risque 0, taux sans risque)
    o.seul = null; if (f.ventes.length) { const l = ECO.point(S, SIM.mu, f.w.map((v, j) => j === i ? v - o.dose : v)); o.seul = { s: q.s - l.s, r: q.r - l.r - rf * o.dose }; } o.ds = q.s - q0.s; o.dr = q.r - q0.r; o.dsh = (q.r - rf) / q.s - (q0.r - rf) / q0.s; });
  // plus de risque sans amélioration du Sharpe : jamais proposé (sauf titre ajouté par Olivier lui-même)
  SIM.O = SIM.O.filter(o => o.g === 'autre' || !(o.ds > 0 && o.dsh <= 0));
  Object.keys(E.m).forEach(tk => { if (!SIM.O.some(o => o.tk === tk)) delete E.m[tk]; }); E.ordre = E.ordre.filter(tk => E.m[tk] > 0);
  const rang = { risque: 0, action: 1, utile: 2, rend: 3, autre: 4, plan: 5 }; SIM.O.sort((a, b) => rang[a.g] - rang[b.g] || b.dsh - a.dsh);
  Object.keys(E.m).forEach(tk => { if (!SIM.O.some(o => o.tk === tk)) delete E.m[tk]; }); E.ordre = (E.ordre || []).filter(tk => E.m[tk] > 0);
  if (E.dv !== 2) simDoser();   // anciens montants égaux gardés dans le téléphone
  const so = E.ordre.reduce((s, tk) => s + E.m[tk], 0), mx = simPart(); if (so > mx + 1e-9) E.ordre.forEach(tk => { E.m[tk] *= mx / so; });   // jamais plus que l'argent disponible
}
const simBeta = (k, w) => ECO.point(SIM.S, SIM.B[k], w).r;
const simPlaf = u => u.fnb ? 0.20 : regles().max;
function simFin(m, source) { const { U, S, mu, w0, T0, T1, cash, rf } = SIM, src = source ?? simEtat().source;
  return ECO.financer({ dep: w0.map(v => v * T0 / T1), achats: U.map(u => m[u.tk] || 0), c: cash / T1, source: src ? U.findIndex(u => u.tk === src && u.tenu) : -1, score: w => { const q = ECO.point(S, mu, w); return (q.r - rf) / q.s; } })
    || { w: w0, ventes: [], reste: 0 }; }
const simPoids = (m, source) => simFin(m, source).w;
function simPart() { return simEtat().vendre ? 0.40 : SIM.cash / SIM.T1; }                 // part maximale du total pour les options
function simBascule(tk) { const E = simEtat(); E.res = null;
  if (E.m[tk]) { delete E.m[tk]; E.ordre = E.ordre.filter(x => x !== tk); } else { E.ordre = [...(E.ordre || []), tk]; E.m[tk] = 1; }
  simDoser(); }
// Montants calculés pour les titres cochés (PLANS.doses) ; un curseur bougé à la main garde le montant choisi jusqu'au prochain titre coché
const simBase = () => { const { U, S, mu, w0, rf, BT } = SIM; return { n: U.length, rf, B: BT, q0: ECO.point(S, mu, w0), point: w => ECO.point(S, mu, w), poids: a => simPoids(Object.fromEntries(a.map((v, i) => [U[i].tk, v]).filter(x => x[1] > 0))) }; };
const simTitre = tk => { const i = SIM.U.findIndex(u => u.tk === tk), u = SIM.U[i]; return { i, fnb: !!u.fnb, sect: idx.get(tk)?.s, vol: u.vol, plaf: simPlaf(u) }; };
function simDoser() { const E = simEtat(); E.dv = 2; if (!E.ordre.length) return; const a = PLANS.doses({ ...simBase(), titres: E.ordre.map(simTitre), budget: simPart() }); E.ordre.forEach((tk, k) => { E.m[tk] = a[k]; }); }
// Ce que chaque titre coché ajoute vraiment, et un meilleur remplaçant pour celui qui n'ajoute presque rien
function simApports() { const E = simEtat(), { U, O } = SIM; if (E.ordre.length < 2) return [];
  const b = simBase(), titres = E.ordre.map(simTitre), a = E.ordre.map(tk => E.m[tk]), L = PLANS.apports({ ...b, titres, a }), note = PLANS.noteDe(b), cor = (x, y) => SIM.S[x][y] / Math.sqrt(SIM.S[x][x] * SIM.S[y][y]);
  const out = E.ordre.map((tk, k) => { const j = titres.map((c, l) => l).filter(l => l !== k).reduce((m, l) => cor(titres[k].i, titres[l].i) > cor(titres[k].i, titres[m].i) ? l : m, k ? 0 : 1); return { tk, k, ...L[k], pair: E.ordre[j], cor: cor(titres[k].i, titres[j].i) }; });
  const vides = out.filter(x => x.role === 'rien'); if (!vides.length) return out; const pire = vides.reduce((m, x) => x.gain < m.gain ? x : m);
  const pris = new Set(titres.filter((c, l) => l !== pire.k && !c.fnb).map(c => c.sect)), z = Array(U.length).fill(0); titres.forEach((c, l) => { if (l !== pire.k) z[c.i] = a[l]; }); const v0 = note(pire.plein); let m = null;
  O.forEach(o => { if (E.m[o.tk] || o.g === 'autre' || !planOk(o.tk)) return; const c = simTitre(o.tk); if (!c.fnb && (!o.et || pris.has(c.sect))) return; const w = [...z]; w[c.i] = Math.min(a[pire.k], PLANS.plafond(c)); const q = b.point(b.poids(w)), v = note(q); if (q.s <= pire.plein.s + 5e-4 && q.r >= pire.plein.r - 5e-4 && v > (m ? m.v : v0 + 0.01)) m = { tk: o.tk, v, q, d: w[c.i] }; });
  pire.par = m; return out; }
// Facteurs du portefeuille avant et après : ceux qui montent et deviennent significatifs, ceux qui baissent
function simFacteurs(w, liq) { const { U, w0, M, fs, rfs, noms } = SIM, reg = p => ECO.mcoMulti(M.map((_, k) => U.reduce((s, u, i) => s + p[i] * u.r[k], 0) - rfs), [M.map(v => v - rfs), ...fs.map(f => f.v)]), a = reg(w0), z = reg(w), v = reg(liq); if (!a || !z || !v) return { plus: [], moins: [] };
  const l = noms.map((k, j) => ({ k, a: a.b[j + 1], z: z.b[j + 1], v: v.b[j + 1] - a.b[j + 1], h: z.b[j + 1] - v.b[j + 1], ta: Math.abs(a.t[j + 1]), tz: Math.abs(z.t[j + 1]) }));
  return { plus: l.filter(x => x.tz > 1.96 && Math.abs(x.z) > Math.abs(x.a) + 0.05), moins: l.filter(x => x.ta > 1.96 && Math.abs(x.z) < Math.abs(x.a) - 0.05).sort((x, y) => Math.abs(y.a) - Math.abs(y.z) - Math.abs(x.a) + Math.abs(x.z)) }; }
// Optimisation : portefeuilles atteignables pour plusieurs niveaux de prudence λ, puis choix selon le but
function simOptimiser(sur) {
  const E = { ...simEtat(), ...sur }, { U, S, mu, B, cles, w0, T0, T1, rf, O } = SIM, c = SIM.cash / T1, vendre = !!E.vendre;
  const coche = new Set(E.ordre), permis = u => u.tenu || coche.has(u.tk) || (E.auto !== false && u.auto && achetable(u.tk)) || (E.actions && O.some(o => o.tk === u.tk && (o.g === 'utile' || o.g === 'action')));
  const lo = w0.map(v => (vendre ? 0.5 : 1) * v * T0 / T1)   /* jamais vendre plus de la moitié d'un titre d'un coup */, dep = w0.map(v => v * T0 / T1);
  // jamais renforcer une action déjà détenue qui n'est pas ★ ; FNB détenus sans plafond
  const hi = U.map((u, i) => !permis(u) ? lo[i] : u.tenu ? (esgNon(u.tk) ? dep[i] : u.fnb ? 1 : sousEvalG(VU.get(u.tk)) ? Math.max(dep[i], regles().max) : dep[i]) : simPlaf(u));
  const act = U.map(u => u.fnb ? 0 : 1), neuf = U.map(u => u.tenu ? 0 : 1), act0 = dep.reduce((s, v, i) => s + v * act[i], 0);
  const groupes = [{ b: act, max: Math.max(0.30, act0) }, { b: neuf, max: 0.40 }];
  // les risques cochés deviennent un but : réduire |β| au facteur
  const buts = [...new Set(SIM.O.filter(o => coche.has(o.tk)).flatMap(o => o.ks))].filter(k => cles.includes(k)).map(k => { const j = cles.indexOf(k), b0 = Math.abs(simBeta(j, w0)); return { b: B[j], b0, p: b0 > 0.02 ? 0.01 / b0 : 0 }; });
  const pts = [...Array(40).keys()].map(i => 0.05 * 1.21 ** i).map(lam => ECO.optParts({ S, mu, lo, hi, dep, somme: 1, pas: vendre ? 0.02 : c / 10, lam, buts, groupes, cout: vendre ? 0.002 : 0 })).filter(Boolean).map(w => ECO.point(S, mu, w));
  if (!pts.length) return null;
  // mélanges entre points voisins de la courbe (les contraintes sont convexes) ; sans vente, pas de ligne sous 10 % de l'argent
  const lgOk = w => vendre ? w.every((v, i) => U[i].tenu || v < 1e-6 || v >= 0.02 - 1e-6) : w.every((v, i) => v - dep[i] < 1e-6 || v - dep[i] > c / 10 - 1e-6);
  for (let i = pts.length - 1; i > 0; i--) if (Math.abs(pts[i].s - pts[i - 1].s) > 1e-5) for (let a = 0.1; a < 0.95; a += 0.1) { const w = pts[i].w.map((v, j) => a * v + (1 - a) * pts[i - 1].w[j]); if (lgOk(w)) pts.push(ECO.point(S, mu, w)); }
  const q0 = ECO.point(S, mu, w0), sh = q => (q.r - rf) / q.s, max = (l, f) => l.reduce((a, b) => f(b) > f(a) ? b : a);
  const vmax = { prudent: 0.10, equilibre: 0.16 }[(opt.objectifs || {})[E.sansObjectif ? '' : opt.compte || 'tous']]; let L = pts, hors = false;
  if (vmax) { const l = pts.filter(q => q.s <= vmax + 1e-4); if (l.length) L = l; else { L = [max(pts, q => -q.s)]; hors = true; } }
  // un risque coché ne doit jamais augmenter
  buts.forEach(b => { const f = q => Math.abs(b.b.reduce((s, v, i) => s + v * q.w[i], 0)), l = L.filter(q => f(q) <= b.b0 - 1e-6); L = l.length ? l : [max(L, q => -f(q))]; });
  let p; if (E.but === 'risque') { const l = L.filter(q => q.r >= q0.r - 0.005); p = max(l.length ? l : L, q => -q.s); }
  else if (E.but === 'rendement') { const l = L.filter(q => q.s <= q0.s + 0.0005); p = l.length ? max(l, q => q.r) : max(L, q => -q.s); }
  else p = max(L, sh);
  return { p, pts, hors, vmax };
}
// Trois plans prêts (docs/plans.js) : toucher un plan coche ses titres, tout le reste de l'écran suit
function simPlans() {
  const E = simEtat(), { U, S, mu, w0, T0, T1, rf, O, cash } = SIM, act = U.map(u => u.fnb ? 0 : 1), dep = w0.map(v => v * T0 / T1), et = tk => sousEvalG(VU.get(tk));
  // à vendre : un titre détenu non ★, la moitié au plus
  const poids = src => a => simPoids(Object.fromEntries(a.map((v, i) => [U[i].tk, v]).filter(x => x[1] > 0)), src), src = !E.vendre ? [{ src: '', budget: cash / T1, poids: poids('') }]
    : U.map((u, i) => ({ u, i })).filter(({ u, i }) => u.tenu && dep[i] > 0.02 && !(!u.fnb && et(u.tk))).map(({ u, i }) => ({ src: u.tk, budget: Math.min(0.40, cash / T1 + dep[i] / 2), poids: poids(u.tk) }));
  const cands = U.map((u, i) => ({ i, u })).filter(({ u }) => !u.tenu && O.some(o => o.tk === u.tk && o.g !== 'autre') && (u.fnb ? PLAN_LARGE.includes(u.tk) || (regles().esg && ESG_FNB.has(u.tk)) || O.some(o => o.tk === u.tk && o.g !== 'plan') : et(u.tk)) && planOk(u.tk)).map(({ i, u }) => ({ i, et: !u.fnb, fnb: u.fnb, sect: idx.get(u.tk)?.s, plaf: simPlaf(u) }));
  return PLANS.choisir(src, { cands, point: w => ECO.point(S, mu, w), rf, act, actMax: Math.max(0.30, dep.reduce((s, v, i) => s + v * act[i], 0)), q0: ECO.point(S, mu, w0) });
}
// Optimiseur sur mesure : x fonds + y actions, facteurs à baisser (docs/plans.js, composer). Réglages : E.nf, E.na (null = l'app choisit), E.fac, E.maxv
const facsChoisis = () => { const E = simEtat(); return (E.fac || REC_COUV.map(c => c.x.k)).filter(k => SIM.cles.includes(k)); };
function simComposer() {
  const E = simEtat(), { U, S, mu, B, cles, w0, T0, T1, rf, O, cash } = SIM, q0 = ECO.point(S, mu, w0), dep = w0.map(v => v * T0 / T1), et = tk => sousEvalG(VU.get(tk)), coche = new Set(E.ordre), ks = facsChoisis(), mv = E.maxv || 0.4;
  const cle = JSON.stringify([E.nf, E.na, ks, mv, E.but, E.actions, E.vendre, E.ordre, (opt.objectifs || {})[opt.compte || 'tous'], regles().max]); if (SIM.CO?.cle === cle) return SIM.CO;
  const vmax = { prudent: 0.10, equilibre: 0.16 }[(opt.objectifs || {})[opt.compte || 'tous']], tout = mv > 0.5;
  const neuf = U.map((u, i) => i).filter(i => { const u = U[i]; return !u.tenu && (coche.has(u.tk) || (planOk(u.tk) && O.some(o => o.tk === u.tk && o.g !== 'autre') && (u.fnb || et(u.tk) || (E.actions && O.some(o => o.tk === u.tk && ['utile', 'action'].includes(o.g)))))); });
  const r = PLANS.composer({ S, mu, rf, dep, lo: dep.map((v, i) => !E.vendre ? v : tout ? 0 : v / 2), hi: U.map((u, i) => !u.tenu ? simPlaf(u) : esgNon(u.tk) ? dep[i] : u.fnb ? 1 : et(u.tk) ? Math.max(dep[i], regles().max) : dep[i]), fnb: U.map(u => !!u.fnb), secteur: U.map(u => idx.get(u.tk)?.s), neuf, c: cash / T1, change: E.vendre ? mv : 0, nf: E.nf ?? null, na: E.na ?? null,
    facs: ks.map(k => { const j = cles.indexOf(k); return { b: B[j], b0: Math.abs(simBeta(j, w0)) }; }).filter(f => f.b0 > 0.02), but: E.but, vmax, actMax: Math.max(0.30, dep.reduce((s, v, i) => s + (U[i].fnb ? 0 : v), 0), Math.min(0.6, (E.na || 0) * regles().max)), q0, point: w => ECO.point(S, mu, w), optParts: ECO.optParts });
  return SIM.CO = { cle, p: r?.q || q0, r, vmax, hors: !!vmax && r?.q.s > vmax + 1e-4 };
}
function composerHtml() {
  const E = simEtat(), { cles, w0 } = SIM, ks = facsChoisis(), effacer = E.res || E.ordre.length ? `<button class="btn sec" id="e-sim-r" style="width:auto;flex:0 0 auto">${t('sm_effacer')}</button>` : '', seg = (k, l, v) => `<div class="seg" style="margin:0 0 8px">${l.map(([x, n]) => `<button data-co="${k}:${x}" aria-pressed="${v === x}" style="min-width:44px">${n}</button>`).join('')}</div>`, tit = x => `<b style="display:block;margin:8px 0 4px;font-size:14px">${x}</b>`, nbs = v => [['auto', t('co_auto')], ...[0, 1, 2, 3, 4, 5].map(n => [String(n), n])];
  return `<div id="e-co" style="margin:8px 0 12px;padding:12px;border:2px solid var(--or);border-radius:12px"><h3 style="margin:0 0 2px;font-size:16px">${t('co_titre')}</h3><p class="mut" style="font-size:13px;margin:0 0 8px">${t('co_simple')}</p><div style="display:flex;gap:8px"><button class="btn" id="e-co-auto" style="width:auto;flex:1 1 auto">${t('co_bouton')}</button>${effacer}</div>
    <details id="e-co-d" ${E.cod ? 'open' : ''} style="margin-top:8px"><summary style="cursor:pointer;min-height:40px;font-weight:600">${t('co_moi')}</summary><p class="mut" style="font-size:13px;margin:0">${t('co_intro')}</p>
    ${tit(t('co_nf'))}${seg('nf', nbs(), E.nf == null ? 'auto' : String(E.nf))}${tit(t('co_na'))}${seg('na', nbs(), E.na == null ? 'auto' : String(E.na))}
    ${tit(t('co_fac'))}<div class="seg" style="margin:0 0 4px">${cles.map((k, j) => `<button data-co="fac:${k}" aria-pressed="${ks.includes(k)}">${ks.includes(k) ? '✓ ' : ''}${t('f_' + k)} ${nb(simBeta(j, w0), 2)}</button>`).join('')}</div><p class="mut" style="font-size:12px;margin:0">${t('co_fac_d')}</p>
    ${tit(t('co_but'))}<div class="seg" style="margin:0 0 8px">${['divers', 'sharpe', 'risque', 'rendement'].map(b => `<button data-but="${b}" aria-pressed="${E.but === b}">${t('sm_b_' + b)}</button>`).join('')}</div>
    ${E.vendre ? tit(t('co_max')) + seg('maxv', [['0.2', '20 %'], ['0.4', '40 %'], ['0.8', '80 %']], String(E.maxv || 0.4)) + `<p class="mut" style="font-size:12px;margin:-4px 0 0">${t((E.maxv || 0.4) > 0.5 ? 'co_max_t' : 'co_max_d')}</p>` : ''}
    <details style="margin-top:6px"><summary style="cursor:pointer;min-height:36px">${t('co_plus')}</summary><label class="chk" style="display:flex;margin:4px 0"><input type="checkbox" id="e-sim-b" ${E.actions ? 'checked' : ''}> ${t('sm_actions')}</label>
      <label class="chk" style="display:block;margin:6px 0">${t('ob_label', { c: t('cpt_' + (opt.compte || 'tous')) })} <select id="e-objectif">${['', 'prudent', 'equilibre', 'croissance'].map(o => `<option value="${o}" ${((opt.objectifs || {})[opt.compte || 'tous'] || '') === o ? 'selected' : ''}>${t('ob_' + (o || 'aucun'))}</option>`).join('')}</select></label><p class="mut" style="font-size:13px;margin:4px 0 0">${t('sm_garde', { m: pc(regles().max, 0) })}</p></details>
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" id="e-sim-o" style="width:auto;flex:1 1 auto">${t('sm_optimiser')}</button></div></details></div>`;
}
function plansHtml(q0, arg) {
  const E = simEtat(), { U, S, T1 } = SIM, L = SIM.PL = simPlans(), gros = w => { const p = PLANS.partsRisque(S, w), i = p.indexOf(Math.max(...p)); return [U[i].tk.replace(/\.(TO|NE|V)$/, ''), p[i]]; }, g0 = gros(q0.w);
  const pris = p => !E.res && E.ordre.length === p.achats.length && p.achats.every(x => Math.abs((E.m[U[x.i].tk] || 0) - x.v) < 1e-6);
  return `<details id="e-pn" ${E.pn ? 'open' : ''} style="margin:0 0 8px"><summary style="cursor:pointer;min-height:40px;font-weight:700">${t('pn_titre')}</summary>${L.length ? `<div style="display:grid;gap:8px;margin-bottom:10px">${L.map((p, j) => { const g = gros(p.q.w), on = pris(p);
    return `<button class="btn sec" data-plan="${j}" aria-pressed="${on}" style="width:100%;text-align:left;font-weight:400;line-height:1.4;padding:10px 12px;${on ? 'border:2px solid var(--or)' : ''}"><b style="display:block;font-size:15px">${on ? '✓ ' : ''}${t('pn_' + p.k)}</b><span style="display:block;font-size:14px">${p.achats.map(x => `${esc(U[x.i].tk.replace(/\.(TO|NE|V)$/, ''))}${U[x.i].fnb ? '' : ' ★'} ${arg(x.v * T1)}`).join(' · ')}</span>${p.src ? `<span style="display:block;font-size:14px">${t('pn_vendre', { m: arg((p.achats.reduce((s, x) => s + x.v, 0) - SIM.cash / T1) * T1), t: esc(p.src.replace(/\.(TO|NE|V)$/, '')) })}</span>` : ''}<span style="display:block;font-size:13px">${t('sm_l_risque')} ${pc(q0.s)} → <b>${pc(p.q.s)}</b> · ${t('sm_rend_c')} ${pc(q0.r)} → <b>${pc(p.q.r)}</b></span><span class="mut" style="display:block;font-size:13px">${t('pn_gros', { a: esc(g0[0]), p: pc(g0[1], 0), b: esc(g[0]), q: pc(g[1], 0) })}</span></button>`; }).join('')}</div>${L.some(p => p.src) ? `<p class="mut" style="font-size:13px;margin:0 0 8px">${t('pn_impot')}</p>` : ''}${L.some(p => p.k !== 'divers') ? '' : `<p class="mut" style="font-size:13px">${t('pn_sans')}</p>`}` : `<p class="mut">${t('pn_rien')}</p>`}</details>`;
}
function simGraphe(q0, etapes, fin, pts, nomFin) {
  const W = 360, H = 290, g = 46, d = 14, h = 16, b = 38, res = simEtat().res, achete = o => { const i = SIM.U.findIndex(u => u.tk === o.tk); return fin.w[i] - SIM.w0[i] * SIM.T0 / SIM.T1 > 0.004; },
    opts = SIM.O.filter(o => res ? fin?.w && achete(o) : o.g !== 'plan' || simEtat().m[o.tk]), tous = [q0, ...etapes, fin, ...opts.map(o => o.q)].filter(Boolean);
  const bornes = (k, e) => { let a = Math.min(...tous.map(q => q[k])), z = Math.max(...tous.map(q => q[k])); const m = Math.max(e, z - a) * 0.22; a -= m; z += m; if (z - a < e) { const c = (a + z) / 2; a = c - e / 2; z = c + e / 2; } return [a, z]; };
  const [x0, x1] = bornes('s', 0.012), [y0, y1] = bornes('r', 0.006), X = v => g + (v - x0) / (x1 - x0) * (W - g - d), Y = v => H - b - (v - y0) / (y1 - y0) * (H - b - h);
  const cx = X(q0.s), cy = Y(q0.r), courbe = [...pts].sort((a, z) => a.s - z.s).filter((q, i, l) => !l.slice(0, i).some(o => o.r >= q.r - 1e-7));
  // la courbe porte son nom, là où elle a la place dans le cadre
  const vis = courbe.map(q => [X(q.s), Y(q.r)]).filter(([x, y]) => x >= g && x <= W - d && y >= h + 24 && y <= H - b), lgv = vis.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - vis[i][0], q[1] - vis[i][1]), 0);
  const nomCourbe = lgv < 150 ? '' : `<path id="sm-chemin" d="M${vis.map(q => q.join(',')).join('L')}" fill="none"/><text dy="-6" style="font-size:11px;font-weight:700;fill:var(--sky)"><textPath href="#sm-chemin" startOffset="4%">${t('sm_markowitz')}</textPath></text>`;
  const gr = (a, z, f) => [0.12, 0.5, 0.88].map(k => f(a + (z - a) * k)).join('');
  const bouge = fin && (Math.abs(fin.s - q0.s) > 1e-6 || Math.abs(fin.r - q0.r) > 1e-6), fx = fin ? X(fin.s) : cx, fy = fin ? Y(fin.r) : cy;
  const av = SIM_AV && !matchMedia('(prefers-reduced-motion: reduce)').matches ? { x: X(SIM_AV.s), y: Y(SIM_AV.r) } : null;
  const anim = (a, v0, v1) => av ? `<animate attributeName="${a}" from="${v0}" to="${v1}" dur=".6s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".3 0 .2 1"/>` : '';
  const chemin = [q0, ...etapes, ...(bouge ? [fin] : [])].map(q => `${X(q.s)},${Y(q.r)}`).join(' '), bas = Math.abs(fy - cy) < 24 && Math.abs(fx - cx) < 90;
  SIM_AV = fin || q0;
  const lf = nomFin.length * 7.4, libre = ([x, y]) => [...opts.map(o => [X(o.q.s), Y(o.q.r)]), [cx, cy]].filter(([a, b]) => Math.abs(a - x) < lf / 2 + 7 && Math.abs(b - y + 4) < 13).length + (Math.abs(cx - x) < (lf + 40) / 2 && Math.abs(cy - y + 4) < 14 ? 1 : 0);
  const [lx, ly] = [[fx, fy - 15], [fx, fy + 25], [fx - lf / 2 - 14, fy + 4], [fx + lf / 2 + 14, fy + 4], [fx, fy - 30], [fx, fy + 40]].filter(([x, y]) => x - lf / 2 > g + 2 && x + lf / 2 < W - d - 2 && y > h + 28 && y < H - b - 4).sort((a, z) => libre(a) - libre(z))[0] || [Math.max(g + lf / 2 + 2, Math.min(W - d - lf / 2 - 2, fx)), fy > cy ? Math.min(H - b - 6, fy + 25) : Math.max(h + 12, fy - 15)];
  // un point par option : ● action, ◆ FNB ; vert = meilleur Sharpe. Étiquette seulement s'il y a la place
  const pris = [[cx, cy, 14], [cx + (cx > W * 0.75 ? -26 : 26), cy + (bas && fy <= cy ? 18 : bas ? -9 : 4) - 4, 34], [fx, fy, 20], ...(bouge ? [[lx, ly - 4, lf]] : []), ...opts.map(o => [X(o.q.s), Y(o.q.r), 11])], ls = v => SIM.rf + (q0.r - SIM.rf) / q0.s * v;
  const points = [...opts].sort((a, b) => b.dsh - a.dsh).map(o => { const x = X(o.q.s), y = Y(o.q.r), u = SIM.U.find(k => k.tk === o.tk), on = res || !!simEtat().m[o.tk], c = o.dsh > 0.0005 ? 'var(--up)' : 'var(--mut)', nom = o.tk.replace(/\.(TO|NE|V)$/, '').replace(/-[AB]$/, ''), lg = nom.length * 6.5;
    let e = ''; for (const [dx, dy, an] of [[8, 4, 'start'], [-8, 4, 'end'], [0, -9, 'middle'], [0, 17, 'middle']]) { const ex = x + dx + (an === 'start' ? lg / 2 : an === 'end' ? -lg / 2 : 0), ey = y + dy - 4;
      if (ex - lg / 2 < g + 2 || ex + lg / 2 > W - d - 2 || ey < h + 22 || ey > H - b - 6 || pris.some(([px, py, pl]) => Math.abs(px - ex) < (pl + lg) / 2 + 1 && Math.abs(py - ey) < 11)) continue;
      pris.push([ex, ey, lg]); e = `<text x="${x + dx}" y="${y + dy}" text-anchor="${an}" style="font-size:11px;font-weight:600;fill:${c}">${esc(nom)}</text>`; break; }
    return `<g data-sim="${esc(o.tk)}" role="button" aria-label="${esc(o.tk)}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="13" fill="transparent"/>${u.fnb ? `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})" fill="${on ? 'var(--or)' : 'var(--bg)'}" stroke="${c}" stroke-width="2"/>` : `${o.et || on ? `<circle cx="${x}" cy="${y}" r="5" fill="${on ? 'var(--or)' : c}" stroke="var(--bg)" stroke-width="1"/>` : `<circle cx="${x}" cy="${y}" r="4" fill="var(--bg)" stroke="${c}" stroke-width="1.6"/>`}`}${e}</g>`; }).join('');
  return `<svg id="sm-svg" viewBox="0 0 ${W} ${H}" style="width:100%;max-width:560px;display:block;margin:0 auto" role="img" aria-label="${t('sm_titre')}">
    <clipPath id="sm-clip"><rect x="${g}" y="${h}" width="${W - g - d}" height="${H - b - h}"/></clipPath>
    <g clip-path="url(#sm-clip)"><rect x="${g}" y="${h}" width="${cx - g}" height="${cy - h}" fill="var(--up)" opacity=".12"/><rect x="${cx}" y="${cy}" width="${W - d - cx}" height="${H - b - cy}" fill="var(--rouge)" opacity=".08"/></g>
    <rect x="${g}" y="${h}" width="${W - g - d}" height="${H - b - h}" fill="none" stroke="var(--line)"/>
    <text x="${g + 6}" y="${h + 15}" style="font-size:12px;font-weight:700;fill:var(--up)">${t('pf_mieux')}</text><text x="${W - d - 6}" y="${H - b - 7}" text-anchor="end" style="font-size:12px;font-weight:700;fill:var(--rouge)">${t('pf_pire')}</text>
    ${gr(x0, x1, v => `<text x="${X(v)}" y="${H - b + 15}" text-anchor="middle" style="font-size:11px;fill:var(--mut)">${pc(v)}</text>`)}${gr(y0, y1, v => `<text x="${g - 5}" y="${Y(v) + 4}" text-anchor="end" style="font-size:11px;fill:var(--mut)">${pc(v)}</text>`)}
    <text x="${(W + g) / 2}" y="${H - 5}" text-anchor="middle" style="font-size:12px;fill:var(--mut)">${t('sm_axe_x')}</text><text x="${g}" y="11" style="font-size:12px;fill:var(--mut)">↑ ${t('sm_axe_y')}</text>
    ${courbe.length > 1 ? `<polyline points="${courbe.map(q => `${X(q.s)},${Y(q.r)}`).join(' ')}" fill="none" stroke="var(--sky)" stroke-width="3" stroke-linejoin="round" opacity=".8" clip-path="url(#sm-clip)"/>${nomCourbe}` : ''}
    <line x1="${X(x0)}" y1="${Y(ls(x0))}" x2="${X(x1)}" y2="${Y(ls(x1))}" stroke="var(--mut)" stroke-width="1.5" stroke-dasharray="2 4" clip-path="url(#sm-clip)"/>
    ${points}
    ${bouge ? `<polyline points="${chemin}" fill="none" stroke="var(--or)" stroke-width="2" stroke-dasharray="4 4"/>` : ''}
    ${etapes.slice(0, -1).map(q => `<circle cx="${X(q.s)}" cy="${Y(q.r)}" r="3.5" fill="var(--or)"/>`).join('')}
    <circle cx="${cx}" cy="${cy}" r="7" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><text x="${cx + (cx > W * 0.75 ? -11 : 11)}" y="${cy + (bas && fy <= cy ? 18 : bas ? -9 : 4)}" text-anchor="${cx > W * 0.75 ? 'end' : 'start'}" style="font-size:13px;font-weight:700;fill:var(--ink)">${t('e_actuel_c')}</text>
    ${bouge ? `<circle cx="${fx}" cy="${fy}" r="9" fill="var(--or)" stroke="var(--bg)" stroke-width="2">${av ? anim('cx', av.x, fx) + anim('cy', av.y, fy) : ''}</circle><text x="${lx}" y="${ly}" text-anchor="middle" style="font-size:13px;font-weight:700;fill:var(--or)">${nomFin}</text>` : ''}</svg>`;
}
// Réduction du graphique pour la barre qui reste en haut de l'écran : d'où tu pars (noir), où tu arrives (orange)
function simMini(q0, fin) { const W = 84, H = 48, p = 9, e = (k, m) => { const a = Math.min(q0[k], fin[k]), z = Math.max(q0[k], fin[k]), x = Math.max(m, z - a), c = (a + z) / 2; return [c - x / 2, x]; }, [x0, dx] = e('s', 0.02), [y0, dy] = e('r', 0.006), X = v => p + (v - x0) / dx * (W - 2 * p), Y = v => H - p - (v - y0) / dy * (H - 2 * p), a = X(q0.s), b = Y(q0.r), c = X(fin.s), d = Y(fin.r);
  return `<svg viewBox="0 0 ${W} ${H}" width="66" height="38" aria-hidden="true" style="flex:0 0 66px;border:1px solid var(--line);border-radius:6px"><rect width="${a}" height="${b}" fill="var(--up)" opacity=".14"/><rect x="${a}" y="${b}" width="${W - a}" height="${H - b}" fill="var(--rouge)" opacity=".1"/><line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="var(--or)" stroke-width="2" stroke-dasharray="3 3"/><circle cx="${a}" cy="${b}" r="4.5" fill="var(--ink)"/><circle cx="${c}" cy="${d}" r="5.5" fill="var(--or)"/></svg>`; }
function simRendu() {
  const z = $('#e-sim-c'); if (!z) return;
  if (!SIM) { z.innerHTML = `<p class="mut">${t('sm_vide')}</p>`; return; }
  const E = simEtat(), { U, S, mu, B, w0, T0, T1, cash, rf, base, O, cles } = SIM, q0 = ECO.point(S, mu, w0), nom = tk => idx.get(tk)?.n || '';
  const opti = simOptimiser(), pts = opti?.pts || [];
  // étapes : une option après l'autre, dans l'ordre où elles ont été cochées
  let etapes = [], fin; const m = {};
  const co = E.res ? simComposer() : null, ks = facsChoisis();
  if (co) { fin = co.p; } else { for (const tk of E.ordre) { m[tk] = E.m[tk]; etapes.push(ECO.point(S, mu, simPoids(m))); } fin = etapes.at(-1) || q0; }
  const F0 = !E.res && E.ordre.length ? simFin(m) : null, actif = E.res || E.ordre.length > 0, w = fin.w, som = E.ordre.reduce((s, tk) => s + E.m[tk], 0), arg = v => nb(Math.abs(v), 0) + ' ' + base;
  const cours = tk => enBase(P.cours[tk], idx.get(tk).d, base).filter(x => x != null).at(-1), tenuUSD = tk => enUSD(tk) && U.some(u => u.tenu && u.tk === tk), parts = (tk, v) => cours(tk) && (!cdr(tk) || tenuUSD(tk)) ? ` <span class="mut">· ${tenuUSD(tk) && usdDe(v, base) != null ? nb(usdDe(v, base), 0) + ' USD · ' : ''}${t('pl_parts', { n: nb(v / cours(tk), cours(tk) > 200 ? 3 : 1) })}</span>` : '';
  // l'action proposée se touche : son nom dans la phrase et un bouton juste sous le graphique
  const court = tk => tk.replace(/\.(TO|NE|V)$/, ''), voir = tk => `<a href="#modele/${encodeURIComponent(tk)}"><b>${esc(tk)}</b></a>`;
  const vus = E.res ? U.map((u, i) => ({ tk: u.tk, v: w[i] * T1 - w0[i] * T0 })).filter(x => x.v > Math.max(1, T1 * 0.002)).sort((a, b) => b.v - a.v).slice(0, 3).map(x => x.tk) : E.ordre.slice(-3);
  const evals = vus.filter(tk => !U.find(u => u.tk === tk)?.fnb), boutons = evals.length ? `<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:6px">${evals.map(tk => `<button class="btn sec" data-voir="${esc(tk)}" style="width:auto;min-height:44px;padding:4px 12px;font-size:14px">${t(evals.length > 1 ? 'sm_voir_c' : 'sm_voir', { t: evals.length === 1 && nom(tk) ? esc(nom(tk).slice(0, 26)) : esc(court(tk)) })} →</button>`).join('')}</div>` : '';
  const ptS = v => (v >= 0 ? '+' : '−') + nb(Math.abs(v) * 100, 1);
  const puce = o => { const on = !!E.m[o.tk]; return `<button data-sim="${esc(o.tk)}" aria-pressed="${on}" style="text-align:left;border-radius:12px;padding:8px 12px;line-height:1.3"><span style="display:block">${on ? '✓ ' : '+ '}${o.ks.length ? o.ks.map(k => k === 'total' ? t('sm_total') : t('f_' + k)).join(' + ') + ' : ' : ''}${esc(o.tk)}${o.et ? ' ★' : o.raison ? ' ≈' : ''}</span><span class="mut" style="display:block;font-size:12px;font-weight:400">${esc(nom(o.tk).slice(0, 34))}</span><span style="display:block;font-size:12px;font-weight:600">${t('sm_dose', { p: pc(on ? E.m[o.tk] : o.dose, 0), m: arg((on ? E.m[o.tk] : o.dose) * T1) })}</span><span style="display:block;font-size:12px;font-weight:600">${o.seul ? t('sm_seul', { s: ptS(o.seul.s), r: ptS(o.seul.r) }) + `</span><span class="mut" style="display:block;font-size:12px;font-weight:400">${t('sm_avec_vente', { s: ptS(o.ds), r: ptS(o.dr) })}` : t('sm_effet', { s: ptS(o.ds), r: ptS(o.dr) })}</span></button>`; };
  const groupe = (g, titre, vide, sous = '') => { const l = O.filter(o => o.g === g); return l.length || vide ? `<h3 style="margin:14px 0 6px;font-size:15px">${titre}</h3>${sous}<div class="seg">${l.map(puce).join('') || `<span class="mut">${vide}</span>`}</div>` : ''; };
  const ligne = (n, a, z2, bon, f) => `<tr><td>${n}</td><td class="n">${f(a)}</td><td class="n"><b class="${Math.abs(z2 - a) < 5e-4 || f(a) === f(z2) ? '' : bon(z2 - a) ? 'pos' : 'neg'}">${f(z2)}</b></td></tr>`;
  const sh0 = (q0.r - rf) / q0.s, sh1 = (fin.r - rf) / fin.s, moins = d => d < 0, plus = d => d > 0;
  const fact = cles.map((k, j) => [k, simBeta(j, w0), simBeta(j, w)]);
  const tab = `<table class="cmp" style="margin-top:8px"><thead><tr><th></th><th>${t('sm_avant')}</th><th>${t(E.res ? 'sm_opt' : 'sm_apres')}</th></tr></thead><tbody>${ligne(t('sm_l_risque'), q0.s, fin.s, moins, pc)}${ligne(t('sm_l_rend'), q0.r, fin.r, plus, pc)}${ligne('Sharpe', sh0, sh1, plus, v => nb(v, 2))}
    ${fact.map(([k, a, z2]) => { const f = v => nb(v, 2); return k === 'marche' ? ligne('β ' + t('sm_marche'), a, z2, d => Math.abs(z2) < Math.abs(a), f) : ligne(t('sm_sens', { f: t('f_' + k) }), a, z2, d => Math.abs(z2) < Math.abs(a), f); }).join('')}
    ${ligne(t('sm_l_krach'), -0.2 * fact[0][1], -0.2 * fact[0][2], plus, v => pc(v))}</tbody></table>`;
  const verdict = !actif ? '' : Math.abs(fin.s - q0.s) < 0.002 && Math.abs(fin.r - q0.r) < 0.001 ? t('sm_v_pareil') : fin.s < q0.s - 0.002 && Math.abs(fin.r - q0.r) < 0.001 ? t('sm_v_risque') : fin.s <= q0.s + 1e-4 && fin.r >= q0.r - 1e-4 ? t('sm_v_mieux') : sh1 > sh0 + 0.003 ? t('sm_v_ratio') : fin.s < q0.s && fin.r < q0.r ? t('sm_v_prudent') : sh1 > sh0 - 0.003 ? t('sm_v_echange') : t('sm_v_pire');
  let ordres = '';
  let NY = new Set(); const pilNY = (tk, v) => NY.has(tk) ? ` <span class="pill">${t('fx_pill', { t: esc(nomNY(tk)), u: usdDe(v, base) == null ? '' : nb(usdDe(v, base), 0) })}</span>` : pastilleCdr(tk);
  if (E.res) { const d = U.map((u, i) => ({ u, v: w[i] * T1 - w0[i] * T0, a: w0[i] * T0 / T1, z: w[i] })).filter(x => Math.abs(x.v) > Math.max(1, T1 * 0.002)).sort((a, b) => b.v - a.v), non = E.ordre.filter(tk => { const i = U.findIndex(u => u.tk === tk); return w[i] < 1e-6; });
    NY = change(d.filter(x => x.v < 0).map(x => ({ tk: x.u.tk, v: -x.v })), d.filter(x => x.v > 0).map(x => ({ tk: x.u.tk, v: x.v }))).us;
    const ach = d.reduce((s, x) => s + Math.max(0, x.v), 0), ven = d.reduce((s, x) => s - Math.min(0, x.v), 0);
    ordres = `<h3 style="margin:14px 0 4px;font-size:15px">${t('sm_faire')}</h3><p style="margin:0 0 8px">${t(ven > 1 ? 'sm_bilan_v' : 'sm_bilan', { a: arg(ach), v: arg(ven), c: arg(cash) })}</p>${changeHtml(d.filter(x => x.v < 0).map(x => ({ tk: x.u.tk, v: -x.v })), d.filter(x => x.v > 0).map(x => ({ tk: x.u.tk, v: x.v })), T1)}${d.map(({ u, v, a, z }) => { const o = O.find(x => x.tk === u.tk); return `<div style="border-top:1px solid var(--line);padding:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${t(v > 0 ? 'sm_acheter' : 'sm_vendre')} ${esc(u.tk)}${o?.et ? ' ★' : o?.raison ? ' ≈' : ''}</b><span><b class="${v > 0 ? 'pos' : 'neg'}">${arg(v)}</b>${v > 0 && NY.has(u.tk) ? '' : parts(u.tk, Math.abs(v))}</span></div><div style="font-size:14px"><b>${t('sm_part', { a: pc(a), z: pc(z) })}</b></div><div class="mut" style="font-size:13px">${esc(nom(u.tk))}${v > 0 ? pilNY(u.tk, v) : pastilleCdr(u.tk)}${u.tenu && v > 0 ? ' · ' + t('pl_deja') : ''}${o?.raison ? ' · ' + t('pq_' + o.raison) : ''}</div>${(l => l.length ? `<div style="font-size:13px">${t(v > 0 ? 'co_aide' : 'co_aide_v', { l: l.map(k => t('f_' + k)).join(', ') })}</div>` : '')(ks.filter(k => { const j = cles.indexOf(k), b0 = simBeta(j, w0), bu = B[j][U.indexOf(u)]; return Math.abs(b0) > 0.02 && (v > 0 ? bu / b0 < 0.6 : bu / b0 > 1.2); }).slice(0, 4))}${u.fnb ? `<div>${lienModele(u.tk)}</div>` : resumeAction(VU.get(u.tk))}${btnJournal(u.tk, Math.abs(v), base, v > 0 ? 'achat' : 'vente')}</div>`; }).join('') || `<p class="mut">${t('sm_rien')}</p>`}
      ${(l => l.length ? `<p class="mut" style="border-top:1px solid var(--line);padding-top:8px;margin:0">${t('sm_inchange', { l: l.join(', ') })}</p>` : '')(U.map((u, i) => ({ u, z: w[i], v: w[i] * T1 - w0[i] * T0 })).filter(x => x.z > 0.001 && !d.some(y => y.u === x.u)).sort((x, y) => y.z - x.z).map(x => `${esc(x.u.tk)} ${pc(x.z)}`))}
      ${non.length ? `<p class="mut">${t('sm_non', { l: non.map(esc).join(', ') })}</p>` : ''}${co.hors ? `<p class="alerte">${t('ob_hors', { v: pc(co.vmax, 0), s: pc(fin.s) })}</p>` : ''}`; }
  else if (E.ordre.length) { const reste = cash - som * T1;
    ordres = `<h3 style="margin:14px 0 4px;font-size:15px">${t('sm_doses')}</h3>${E.ordre.map(tk => { const o = O.find(x => x.tk === tk), u = U.find(x => x.tk === tk), mx = Math.min(simPlaf(u), simPart()), v = E.m[tk] * T1;
      return `<div style="border-top:1px solid var(--line);padding:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(tk)}${o.et ? ' ★' : o.raison ? ' ≈' : ''}</b><span><b>${arg(v)}</b> <span class="mut">(${pc(E.m[tk])})</span>${parts(tk, v)}</span></div>
        <input type="range" data-dose="${esc(tk)}" min="0" max="${mx}" step="${mx / 20}" value="${E.m[tk]}" aria-label="${esc(tk)}" style="width:100%;min-height:36px;accent-color:var(--or)">${o.raison ? `<div class="mut" style="font-size:13px">≈ ${t('pq_' + o.raison)}</div>` : ''}${u.fnb ? `<div>${lienModele(tk)}</div>` : resumeAction(VU.get(tk))}${btnJournal(tk, v, base, 'achat')}${o.rates?.length ? `<div class="mut" style="font-size:13px">○ ${t('sm_rates', { n: o.rates.length })} ${o.rates.map(k => t('pq_' + k)).join(' ').replace(/(Ce qui bloque|Lo que bloquea) ?: /g, '')}</div>` : ''}</div>`; }).join('')}
      <p class="mut" style="font-size:13px;margin:4px 0">${reste > 1 ? t('sm_reste', { m: arg(reste) }) : cash > 0 ? t('sm_tout') : ''}</p>
      ${F0.ventes.length ? `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${t('sm_a_vendre')}</b>${F0.ventes.map(({ i, v }) => `<div style="display:flex;justify-content:space-between;gap:8px"><span>${t('sm_vendre')} <b>${esc(U[i].tk)}</b></span><span><b class="neg">${arg(v * T1)}</b>${parts(U[i].tk, v * T1)}</span></div><div style="font-size:14px">${t('sm_part', { a: pc(w0[i] * T0 / T1), z: pc(F0.w[i]) })}</div>`).join('')}
        <label class="chk" style="display:block;margin-top:6px">${t('sm_source')} <select id="e-sim-src"><option value="">${t('sm_source_auto')}</option>${U.filter(u => u.tenu && !E.m[u.tk]).map(u => `<option ${u.tk === E.source ? 'selected' : ''}>${esc(u.tk)}</option>`).join('')}</select></label></div>` : ''}`; }
  // « Est-ce que ça diversifie vraiment ? » : la vente seule, l'apport de chaque titre, les facteurs
  let analyse = '';
  if (F0) { const liq = w0.map(v => v * T0 / T1); F0.ventes.forEach(({ i, v }) => { liq[i] -= v; }); const l0 = ECO.point(S, mu, liq), ls = l0.s, lr = l0.r + rf * Math.max(0, 1 - liq.reduce((s, v) => s + v, 0)), vt = F0.ventes.map(x => esc(court(U[x.i].tk))).join(', '), A = simApports(), Fx = simFacteurs(w, liq), sg2 = x => (x > 0.004 ? '+' : x < -0.004 ? '−' : '') + nb(Math.abs(x), 2), lf = [...Fx.plus.map(x => ({ ...x, m: 1 })), ...Fx.moins.slice(0, 5)], ref = U.findIndex(u => u.tk === 'XEQT.TO'),
      zr = ref >= 0 && !E.m['XEQT.TO'] ? ECO.point(S, mu, w.map((v, i) => v - (E.m[U[i].tk] || 0) + (i === ref ? som : 0))) : null, dz = zr ? (fin.r - rf) / fin.s - (zr.r - rf) / zr.s : 0, dir = (a, b) => `${pc(a)} → <b>${pc(b)}</b>`;
    analyse = `<div id="e-sim-an" style="margin:12px 0;padding:12px;border:1px solid var(--line);border-radius:12px"><h3 style="margin:0 0 6px;font-size:16px">${t('an2_titre')}</h3>
      ${F0.ventes.length ? `<p style="margin:0 0 8px">${t('an2_vente', { v: vt, r: dir(q0.s, ls) })} ${t(fin.s > ls + 0.002 ? 'an2_achat_p' : fin.s < ls - 0.002 ? 'an2_achat_m' : 'an2_achat_0', { r: dir(ls, fin.s), m: dir(lr, fin.r) })}</p>` : ''}
      ${zr ? `<p style="margin:0 0 8px"><b>${t('an2_seuls')}</b> ${t('an2_ref', { a: pc(zr.s), b: pc(zr.r), c: pc(fin.s), d: pc(fin.r) })} <b>${t(dz > 0.01 ? 'an2_ref_p' : dz < -0.01 ? 'an2_ref_m' : 'an2_ref_0')}</b></p>` : ''}
      ${A.map(x => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(court(x.tk))}</b> : ${t('an2_' + x.role)} <span class="mut" style="font-size:13px">${t('an2_sans', { a: pc(x.sans.s), b: pc(x.plein.s), c: pc(x.sans.r), d: pc(x.plein.r) })}${x.cor >= 0.5 ? ' ' + t('an2_cor', { t: esc(court(x.pair)), c: nb(x.cor, 2) }) : ''}</span>${x.par ? `<br><button class="btn sec" data-remp="${esc(x.tk)}|${esc(x.par.tk)}|${x.par.d}" style="width:auto;min-height:44px;padding:4px 12px;margin-top:6px;font-size:14px">${t('an2_remp', { a: esc(court(x.tk)), b: esc(court(x.par.tk)) })}</button> <span class="mut" style="font-size:13px">${t('an2_remp_d', { r: `${pc(fin.s)} → ${pc(x.par.q.s)}`, m: `${pc(fin.r)} → ${pc(x.par.q.r)}` })}</span>` : ''}</div>`).join('')}
      ${lf.length ? `<style>#an-fac th,#an-fac td{padding:6px 3px;white-space:nowrap}</style><h4 style="margin:12px 0 4px;font-size:14px">${t('an2_fac')}</h4><div class="scroll"><table class="cmp" style="font-size:12.5px" id="an-fac"><thead><tr><th></th><th>${t('an2_c_av')}</th>${F0.ventes.length ? `<th>${t('an2_c_vente')}</th>` : ''}<th>${t('an2_c_achat')}</th></tr></thead><tbody>${lf.map(x => `<tr><td>${x.m ? '⚠ ' : ''}${t('f_' + x.k)}</td><td class="n">${nb(x.a, 2)} → <b class="${x.m ? 'neg' : 'pos'}">${nb(x.z, 2)}</b></td>${F0.ventes.length ? `<td class="n">${sg2(x.v)}</td>` : ''}<td class="n">${sg2(F0.ventes.length ? x.h : x.z - x.a)}</td></tr>`).join('')}</tbody></table></div>
        ${F0.ventes.length ? `<p style="font-size:13px;margin:4px 0 0">${(l => l.length ? t('an2_f_achat', { l: l.map(x => t('f_' + x.k)).join(', ') }) : t('an2_f_vente'))(lf.filter(x => !x.m && Math.sign(x.h) === Math.sign(x.z - x.a) && Math.abs(x.h) >= 0.3 * Math.abs(x.z - x.a)))}</p>` : ''}` : ''}<p style="margin:8px 0 0">${Fx.plus.length ? `<b>⚠ ${t('an2_plus')}</b>` : t('an2_plus0')}</p>
      <p class="mut" style="font-size:13px;margin:8px 0 0">${t('an2_doses', { m: pc(regles().max, 0) })}</p></div>`; }
  z.innerHTML = `<p style="margin:0 0 8px"><b>${cash > 0 ? t('sm_cash', { m: arg(cash) }) : t('sm_sans_cash')}</b><br><span class="mut" style="font-size:13px">${t('sm_marche_sh', { a: nb((q0.r - rf) / q0.s, 2), m: nb((SIM.marche.r - rf) / SIM.marche.s, 2) })}<br>${t('sm_decomp', { r: pc(q0.r), f: pc(rf), p: pc(q0.r - rf) })}</span></p>
    ${cash > 0 ? `<div class="seg" style="margin:0 0 4px"><button data-vente="0" aria-pressed="${!E.vendre}">${t('sm_mode_cash', { m: arg(cash) })}</button><button data-vente="1" aria-pressed="${E.vendre}">${t('sm_mode_vente')}</button></div><p class="mut" style="font-size:13px;margin:0 0 6px">${t(E.vendre ? 'sm_mode_vente_d' : 'sm_mode_cash_d')}</p>` : ''}
    ${esgHtml()}${composerHtml()}${plansHtml(q0, arg)}
    <div id="e-sim-graphe" style="scroll-margin-top:8px">${simGraphe(q0, etapes, fin, pts, E.res ? t('sm_opt') : E.ordre.length === 1 ? t('sm_avec', { t: esc(court(E.ordre[0])) }) : t('sm_simu'))}</div>
    ${actif ? `<div id="e-sim-fixe" style="position:sticky;top:0;z-index:3;background:var(--bg);padding:6px 0;border-bottom:1px solid var(--line);display:flex;gap:8px;align-items:center;font-size:13px;line-height:1.4">${simMini(q0, fin)}<span style="flex:1 1 0;min-width:0;white-space:nowrap">${t('sm_l_risque_c')} ${nb(q0.s * 100, 1)} → <b>${pc(fin.s)}</b><br>${t('sm_rend_c')} ${nb(q0.r * 100, 1)} → <b>${pc(fin.r)}</b></span><button class="btn sec" id="e-sim-haut" aria-label="${t('sm_haut')}" style="flex:0 0 40px;width:40px;min-height:44px;padding:0">↑</button></div>` : ''}
    <div id="e-sim-txt"><p style="margin:8px 0 0;font-size:14px">${actif ? `${E.ordre.length && !E.res ? `${t('sm_achat', { l: E.ordre.map(tk => `${arg(E.m[tk] * T1)} ${t('sm_de')} ${voir(tk)}`).join(' + ') })}${F0?.ventes.length ? ' ' + t('sm_et_vente', { l: F0.ventes.map(x => `${arg(x.v * T1)} ${t('sm_de')} ${voir(U[x.i].tk)}`).join(' + ') }) : ''}<br>` : ''}${E.res ? (ks.length ? `<b>${ks.map(k => { const j = cles.indexOf(k); return `${t('f_' + k)} ${nb(simBeta(j, w0), 2)} → ${nb(simBeta(j, w), 2)}`; }).join(' · ')}</b><br>` : '') + (() => { const g = z => { const p = PLANS.partsRisque(S, z), i = p.indexOf(Math.max(...p)); return [court(U[i].tk), p[i]]; }, [a1, p1] = g(w0), [b1, q1] = g(w); return t('co_gros', { a: esc(a1), p: pc(p1, 0), b: esc(b1), q: pc(q1, 0) }) + '<br>'; })() + (co.r && co.r.facs.some(x => x > 0.55) ? `<span class="mut">${t(E.vendre && (E.maxv || 0.4) < 0.8 ? 'co_loin' : 'co_loin2')}</span><br>` : '') + t('sm_optdef_' + E.but) + (E.but === 'sharpe' && sh1 - sh0 < 0.02 ? `. <b>${t('sm_minime')}</b>` : '') : verdict}` : `<b>${t('sm_debut')}</b>`}</p>${boutons}</div>
    <p class="mut" style="font-size:12px;text-align:center;margin:8px 0 0"><span style="color:var(--sky);font-weight:700">━</span> ${t('sm_courbe')} · ┄ ${t('sm_meme')}<br>● ${t('sm_pt_act')} · ○ ${t('sm_pt_non')} · ◆ ${t('sm_pt_fnb')} · ${t('sm_pt', { d: pc(SIM.dose, 0) })}</p>
    ${E.res ? `<div id="e-sim-res">${ordres}${tab}</div>` : analyse + (F0 ? changeHtml(F0.ventes.map(x => ({ tk: U[x.i].tk, v: x.v * T1 })), E.ordre.map(tk => ({ tk, v: E.m[tk] * T1 })), T1) : '')}
    ${groupe('risque', '← ' + t('sm_g_risque'), t('sm_aucun_risque'))}
    ${groupe('action', '★ ' + t('sm_g_action'), t('sm_aucune_action'), O.some(o => o.et) ? '' : `<p class="mut" style="font-size:13px;margin:0 0 6px">${t('sm_presque')}</p>`)}
    ${(l => l.length ? `<details style="margin-top:8px"><summary style="cursor:pointer;min-height:36px"><b>${t('sm_pourquoi', { n: l.length })}</b></summary>${l.map(o => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(o.tk)}${o.et ? ' ★' : ' ≈'}</b> <span class="mut">${esc(nom(o.tk))}</span>${resumeAction(VU.get(o.tk))}${btnEcarter(o.tk)}</div>`).join('')}</details>` : '')(O.filter(o => o.g === 'action'))}
    ${groupe('utile', '○ ' + t('sm_g_utile'), t('sm_aucune_utile'), `<p class="mut" style="font-size:13px;margin:0 0 6px">${t('sm_utile_txt')}</p>`)}
    ${groupe('rend', '↑ ' + t('sm_g_rend'), '')}
    ${groupe('autre', '+ ' + t('sm_g_autre'), ' ')}
    <form id="e-sim-f" style="display:flex;gap:8px;margin-top:8px"><input type="text" id="e-sim-t" list="e-liste" placeholder="${t('sm_ajout')}" autocomplete="off" style="flex:1 1 auto;width:auto;min-width:0;font:inherit;min-height:44px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:inherit"><button class="btn sec" type="submit" aria-label="${t('sm_ajout')}" style="flex:0 0 52px;padding:0">+</button></form><div id="e-sim-msg" class="mut"></div>
    ${E.res ? '' : ordres}
    ${actif && !E.res ? tab : ''}
    <p class="alerte">${t('sm_note')}</p>`;
}

const visible = () => !$('#v-eco').hidden || !$('#v-accueil').hidden || !$('#v-modele').hidden;
// plusieurs fichiers de données arrivent l'un après l'autre : un seul calcul
let MINUT = 0, APRES = null; const demander = () => { clearTimeout(MINUT); MINUT = setTimeout(() => { if (P && VU.size && visible()) { rendu(); if (APRES) { APRES(); APRES = null; } } }, 30); };
document.addEventListener('vue', e => { if (e.detail === 'eco' || e.detail === 'accueil' || (e.detail === 'modele' && !SIM)) demander(); });
document.addEventListener('langue', () => { if (visible()) demander(); });
let LARG = innerWidth; addEventListener('resize', () => { if (innerWidth !== LARG) { LARG = innerWidth; if (!$('#v-eco').hidden) demander(); } });   // la barre du téléphone change la hauteur, pas la largeur
$('#e-res').addEventListener('click', e => { if (e.target.id === 'e-expert') { opt.expert = !opt.expert; sauver(); rendu(); } });
// Ce que l'accueil lit : mêmes chiffres que le simulateur
window.SIMU = {
  lire() { if (!SIM) return null; const { U, S, mu, w0, T0, T1, cash, rf, base, O, cles, fac } = SIM, q0 = ECO.point(S, mu, w0), Sw = S.map(r => r.reduce((a, v, j) => a + v * w0[j], 0));
    const lignes = U.map((u, i) => ({ t: u.tk, w: u.a, risque: w0[i] * Sw[i] / (q0.s * q0.s), cours: P.cours[u.tk], action: !u.fnb, tenu: u.tenu, vol: Math.sqrt(S[i][i]), b: u.bm, })).filter(l => l.tenu);
    const rp = U[0].r.map((_, k) => U.reduce((a, u, i) => a + w0[i] * u.r[k], 0)), an = Math.sqrt(52), comptes = ['celiapp', 'celi', 'reer', 'nonreg'].filter(c => window.lignesCompte(c).length);
    const pts = simOptimiser({ vendre: true, ordre: [], auto: true, actions: false, but: 'sharpe', sansObjectif: true })?.pts || [], a = pts.filter(q => q.s <= q0.s + 5e-4), b = pts.filter(q => q.r >= q0.r - 5e-5);
    return { compte: opt.compte || 'tous', signature: window.lignesCompte(opt.compte || 'tous').map(l => l.t + ':' + l.q).sort().join(' '), comptes, base, T0, cash, rf, q0, lignes, beta: simBeta(0, w0), r2: ECO.mco(rp, SIM.M).r2, facteurs: cles.map((k, j) => ({ k, b: simBeta(j, w0), r: fac[j].slice(-4).reduce((x, v) => x * (1 + v), 1) - 1 })),
      vol: { court: ECO.ecart(rp.slice(-13)) * an, long: ECO.ecart(rp) * an }, front: { dr: Math.max(0, ...a.map(q => q.r - q0.r)), ds: Math.max(0, ...b.map(q => q0.s - q.s)) },
      options: O.filter(o => o.g !== 'plan').map(o => ({ ...o, nom: idx.get(o.tk)?.n, action: !U.find(u => u.tk === o.tk).fnb, resume: U.find(u => u.tk === o.tk).fnb ? '' : resumeAction(VU.get(o.tk)), m: o.dose * T1 })), valo: VU, resultats: CAL_ECO, evenements: EVT }; },
  // Ventes proposées sur l'accueil : positions par compte (prix de revient compris) + calcul pur dans docs/ventes.js
  garder(tk, oui) { opt.gardes = (opt.gardes || []).filter(x => x !== tk); if (oui) opt.gardes.push(tk); sauver(); document.dispatchEvent(new Event('simu')); },
  ventes() { if (!SIM) return null; const { U, S, mu, w0, T0, rf } = SIM, c0 = opt.compte || 'tous', q0 = ECO.point(S, mu, w0), Sw = S.map(r => r.reduce((a, v, j) => a + v * w0[j], 0));
    const brutes = ['celiapp', 'celi', 'reer', 'nonreg'].filter(c => c0 === 'tous' || c === c0).flatMap(c => window.PORTEF.lignes(c).filter(l => !window.estExclu(l)).map(l => ({ ...l, c }))), qt = {}; brutes.forEach(l => { qt[l.t] = (qt[l.t] || 0) + l.q; });
    const lots = brutes.filter(l => U.some(u => u.tenu && u.tk === l.t)).map(l => { const i = U.findIndex(u => u.tk === l.t), px = P.cours[l.t].filter(x => x != null).at(-1); return { t: l.t, c: l.c, v: w0[i] * T0 * l.q / qt[l.t], g: l.pr > 0 ? 1 - l.pr / px : null }; });
    // Rachat : FNB cotés au Canada, et actions ★ du Canada ou en CDR (comptes canadiens). Jamais l'or, ni un FNB déjà trop lourd en risque
    const cad = tk => /\.(TO|NE|V|CN)$/.test(tk), or = /^(CGL|KILO|MNT|SVR|XGD|ZGD|ZJG|HEP|PHYS|TGLD|ZGLD)\b/, dest = new Set(SIM.O.filter(o => o.g !== 'autre' && o.g !== 'plan').map(o => o.tk));
    const titres = U.map((u, i) => { const v = VU.get(u.tk) || {}; return { t: u.tk, w: w0[i], fnb: u.fnb, tenu: u.tenu, risque: w0[i] * Sw[i] / (q0.s * q0.s), et: !u.fnb && sousEvalG(VU.get(u.tk)), evt: !!EVT[u.tk], decote: v.decote, pot: v.pot, analystes: v.analystes, an_n: v.an_n,
      plaf: u.tenu && u.fnb ? 1 : simPlaf(u), dest: (cad(u.tk) || (!u.fnb && !!cdr(u.tk))) && !or.test(u.tk) && v.mat?.[0] !== 'GLD' && (u.fnb || (sousEvalG(VU.get(u.tk)) && !EVT[u.tk])) && !(regles().esg && esgRate(u.tk)) && (u.tenu && !u.fnb || (u.tenu ? w0[i] * Sw[i] / (q0.s * q0.s) < 1.5 * w0[i] : dest.has(u.tk))) }; });
    const plan = VENTES.plan({ titres, lots, T: T0, rf, max: regles().max, taux: regles().impot / 100, gardes: opt.gardes || [], S, mu, point: w => ECO.point(S, mu, w) }); let front = null;
    if (plan) { // distance à la frontière (risque en trop, à rendement égal), et frontière de ses seuls titres actuels : les nouveaux titres la poussent-ils vers la gauche ?
      const pts = simOptimiser({ vendre: true, ordre: [], auto: true, actions: false, but: 'sharpe', sansObjectif: true })?.pts || [], loin = q => { const l = pts.filter(p => p.r >= q.r - 5e-5).map(p => p.s); return l.length ? Math.max(0, q.s - Math.min(...l)) : 0; };
      const h = U.map((_, i) => i).filter(i => U[i].tenu), F = h.length > 1 ? ECO.frontiere(h.map(i => h.map(j => S[i][j])), h.map(i => mu[i]), rf, false, 40) : null, l = F ? F.pts.filter(p => p.r >= plan.q.r - 1e-5).map(p => p.s) : [];
      const av = SIM_AV; SIM_AV = null; const svg = simGraphe(q0, [], plan.q, pts, t('ve_apres')).replaceAll('sm-', 've-').replace(/data-pt="[^"]*"/g, ''); SIM_AV = av;
      front = { a: loin(q0), z: loin(plan.q), gauche: !l.length || plan.q.s < Math.min(...l) - 0.001, svg }; }
    return { plan, front, taux: regles().impot, gardes: opt.gardes || [] }; },
  prix: () => P,
  change: (v, a, c) => SIM ? changeHtml(v, a, SIM.T1, c) : '',
  capUSD: tk => { const v = VU.get(tk), k = v?.calc, c = P?.change_usd?.[k?.dev]?.findLast(x => x); return !k?.cap ? null : { cap: k.dev === 'USD' ? k.cap / 1e6 : c ? k.cap * c / 1e6 : null, ke: v.ke / 100 }; },
  devise: tk => idx?.get(tk) ? deviseA(tk) : null,
  valeur: tk => { const v = VU.get(tk); return v ? { pot: potRobuste(v), et: sousEvalG(v) } : null; },
  // Sections de la page d'un titre : évaluation, puis moment et mouvements récents
  evaluation: tk => idx?.get(tk) ? calculHtml(tk) : '',
  recent: (tk, h) => { if (!SIM) return ''; const r = SIM.U.find(u => u.tk === tk)?.r || SIM.serie(tk); if (!r) return ''; if (h) { opt.horizon = h; sauver(); }
    const Mx = SIM.M.map(v => v - SIM.rfs), l = [{ tk, r }]; return momentHtml([], l, SIM.fs, Mx, SIM.rfs) + attributionHtml([], l, SIM.fs, Mx, SIM.rfs); },
  // Données d'une régression pour la page « Modèle » (docs/modele.js) : rendements hebdomadaires au-dessus du taux sans risque
  modele(tk) { if (!SIM) return null; const { U, w0, M, fs, rfs, serie, dates } = SIM, port = tk === 'portefeuille', r = port ? M.map((_, k) => U.reduce((a, u, i) => a + w0[i] * u.r[k], 0)) : U.find(u => u.tk === tk)?.r || serie(tk);
    if (!r) return null; const f = fs.filter(x => x.a !== tk && x.b !== tk);
    return { tk, nom: idx.get(tk)?.n, dates, y: r.map(v => v - rfs), cols: [M.map(v => v - rfs), ...f.map(x => x.v)], noms: ['marche', ...f.map(x => x.k)], exclus: fs.filter(x => !f.includes(x)).map(x => x.k), ref: nomRef(refChoisie()),
      liste: [...new Set(['portefeuille', ...U.filter(u => u.tenu).map(u => u.tk), ...U.filter(u => !u.tenu).map(u => u.tk), ...(port ? [] : [tk])])] }; },
  regles: () => ({ ...regles(), objectif: (opt.objectifs || {})[opt.compte || 'tous'] || '', rf: opt.rf ?? 3 }),
  definir(k, v) { const c = opt.compte || 'tous';
    if (k === 'rf') opt.rf = v; else if (k === 'objectif') { opt.objectifs = { ...(opt.objectifs || {}), [c]: v }; if (!v) delete opt.objectifs[c]; }
    else opt.regles = { ...(opt.regles || {}), [c]: { ...((opt.regles || {})[c] || {}), [k]: v } };
    sauver(); demander(); },
  ouvrir(tk, optimise) { const E = simEtat(); if (SIM) { if (tk) { E.m = {}; E.ordre = []; simBascule(tk); } E.res = !!optimise; sauver(); }
    APRES = () => document.getElementById('e-sim')?.scrollIntoView({ block: 'start' }); demander(); } };
// Simulateur : seul son panneau est redessiné (réponse immédiate)
const simMaj = f => { f(simEtat()); sauver(); simRendu(); };
$('#e-res').addEventListener('click', e => { const q = s => e.target.closest(s); let b;
  if (q('#e-sim-haut')) { document.getElementById('e-sim-graphe').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (b = q('[data-remp]')) { const [x, y, d] = b.dataset.remp.split('|'); simMaj(E => { delete E.m[x]; E.ordre = E.ordre.map(k => k === x ? y : k); E.m[y] = +d; }); return; }   // même montant : le résultat est celui annoncé
  if (b = q('[data-plan]')) { simMaj(E => { const p = SIM.PL?.[+b.dataset.plan]; if (!p) return; E.res = null; E.source = p.src; E.ordre = p.achats.map(x => SIM.U[x.i].tk); E.m = Object.fromEntries(p.achats.map(x => [SIM.U[x.i].tk, x.v])); }); document.getElementById('sm-svg')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  else if (b = q('[data-sim]')) simMaj(() => simBascule(b.dataset.sim));
  else if (b = q('[data-vente]')) simMaj(E => { E.choixV = b.dataset.vente === '1'; const l = E.ordre, r = E.res; E.m = {}; E.ordre = []; simEffets(); l.filter(tk => SIM.O.some(o => o.tk === tk)).forEach(simBascule); E.res = r; document.dispatchEvent(new Event('simu')); });
  else if (b = q('[data-co]')) simMaj(E => { const [k, v] = b.dataset.co.split(':'); if (k === 'fac') { const l = facsChoisis(); E.fac = l.includes(v) ? l.filter(x => x !== v) : [...l, v]; } else E[k] = v === 'auto' ? null : +v; E.res = null; });
  else if (b = q('#e-co-d > summary')) { simEtat().cod = !b.parentElement.open; sauver(); }
  else if (b = q('#e-pn > summary')) { simEtat().pn = !b.parentElement.open; sauver(); }
  else if (b = q('[data-but]')) simMaj(E => { E.but = b.dataset.but; E.res = null; });
  else if (q('#e-sim-r')) simMaj(E => { E.m = {}; E.ordre = []; E.res = null; E.source = ''; });
  else if (b = q('#e-sim-o, #e-co-auto')) { if (b.id === 'e-co-auto') Object.assign(simEtat(), { nf: null, na: null, fac: null, but: 'divers', maxv: 0.8, actions: false, m: {}, ordre: [] }); b.textContent = t('co_calcul'); b.disabled = true; setTimeout(() => { simMaj(E => { E.res = true; }); document.getElementById('e-sim-graphe')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 40); } });
document.addEventListener('change', e => { const k = e.target.dataset?.esg; if (k) window.SIMU.definir(k, e.target.checked); });   // cases ESG et compte USD, dans le simulateur comme sur l'accueil
$('#e-res').addEventListener('change', e => { const x = e.target;
  if (x.dataset.esg) return;
  if (x.dataset.dose) simMaj(E => { const tk = x.dataset.dose, v = +x.value; if (!(v > 0)) { delete E.m[tk]; E.ordre = E.ordre.filter(y => y !== tk); return; }
    E.m[tk] = v; const autres = E.ordre.filter(y => y !== tk), so = autres.reduce((s, y) => s + E.m[y], 0), place = Math.max(0, simPart() - v);
    if (so > place) { autres.forEach(y => { E.m[y] *= place / so; }); E.ordre = E.ordre.filter(y => { if (E.m[y] > 1e-6) return true; delete E.m[y]; return false; }); } });
  else if (x.id === 'e-sim-src') simMaj(E => { E.source = x.value; });
  else if (x.id === 'e-sim-b') simMaj(E => { E.actions = x.checked; }); });
$('#e-res').addEventListener('submit', e => { if (e.target.id !== 'e-sim-f') return; e.preventDefault(); const tk = $('#e-sim-t').value.split(' — ')[0].trim().toUpperCase(); if (!tk) return;
  const E = simEtat(); if (!P.cours[tk]) { $('#e-sim-msg').innerHTML = esc(t('inconnu')) + ' ' + t('ajout_extra', { t: esc(tk), lien: window.lienAjout ? window.lienAjout(tk) : '#' }); return; }
  if (!SIM?.O.some(o => o.tk === tk)) { if (!E.autres.includes(tk)) E.autres.push(tk); sauver(); rendu(); }
  if (!SIM?.O.some(o => o.tk === tk)) { E.autres = E.autres.filter(x => x !== tk); sauver(); $('#e-sim-msg').textContent = t('sm_impossible', { t: tk }); return; }
  if (!E.m[tk]) simMaj(() => simBascule(tk)); });
$('#e-form').addEventListener('submit', e => { e.preventDefault(); const tk = $('#e-t').value.split(' — ')[0].trim().toUpperCase();
  if (!P?.cours[tk]) { $('#e-msg').innerHTML = esc(t('inconnu')) + ' ' + t('ajout_extra', { t: esc(tk), lien: window.lienAjout ? window.lienAjout(tk) : '#' }); return; }
  if (!choix.includes(tk)) choix.push(tk); opt.t = choix; sauver(); $('#e-t').value = ''; $('#e-msg').textContent = ''; rendu(); });
$('#e-res').addEventListener('click', e => { const c = e.target.closest('[data-pt]'); if (!c) return; const [tk, s, r] = c.dataset.pt.split('|'), f = idx.get(tk);
  $('#e-pt').innerHTML = `${esc(tk)} <span class="mut">${esc(f?.n || '')}</span> · ${t('e_vol')} ${pc(+s)} · ${t('e_rend_att')} ${pc(+r)}`; });
$('#e-res').addEventListener('click', e => { if (!e.target.closest('#e-va-go')) return; $('#e-va-res').innerHTML = `<p class="mut">${t('bt_calcul')}</p>`;
  setTimeout(() => { try { $('#e-va-res').innerHTML = VA_LANCER ? VA_LANCER() : ''; } catch (err) { $('#e-va-res').innerHTML = `<p class="neg">${esc(String(err))}</p>`; } }, 30); });
$('#e-res').addEventListener('click', e => { if (!e.target.closest('#e-bt-go')) return; $('#e-bt-res').innerHTML = `<p class="mut">${t('bt_calcul')}</p>`;
  setTimeout(() => { try { $('#e-bt-res').innerHTML = BT_LANCER ? BT_LANCER() : ''; } catch (err) { $('#e-bt-res').innerHTML = `<p class="neg">${esc(String(err))}</p>`; } }, 30); });
$('#e-res').addEventListener('change', e => { if (e.target.id !== 'e-objectif') return; const c = opt.compte || 'tous'; opt.objectifs = { ...(opt.objectifs || {}), [c]: e.target.value }; if (!e.target.value) delete opt.objectifs[c]; delete opt.garde; sauver(); rendu(); setTimeout(() => document.getElementById('e-prop')?.scrollIntoView({ block: 'start' }), 50); });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('#e-garde [data-g2]'); if (!b) return; opt.garde = b.dataset.g2; sauver(); rendu(); setTimeout(() => document.getElementById('e-prop')?.scrollIntoView({ block: 'start' }), 50); });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('#e-prop-mode [data-p]'); if (!b) return; opt.prop = b.dataset.p; sauver(); rendu(); setTimeout(() => document.getElementById('e-prop')?.scrollIntoView({ block: 'start' }), 50); });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('#e-mode [data-m]'); if (!b) return; opt.mode = b.dataset.m; sauver(); rendu(); });
$('#e-res').addEventListener('change', e => { const k = e.target.dataset?.flim; if (!k) return; opt.flim = { ...(opt.flim || {}), [k]: e.target.value }; if (!e.target.value) delete opt.flim[k]; sauver(); rendu(); setTimeout(() => document.getElementById('e-sf')?.scrollIntoView({ block: 'start' }), 50); });
document.addEventListener('click', e => { const b = e.target.closest('[data-calc],[data-voir]'); if (b) location.hash = '#modele/' + encodeURIComponent(b.dataset.calc || b.dataset.voir); });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('[data-aller]'); if (!b) return; document.getElementById(b.dataset.aller)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('#e-vue3d [data-v3]'); if (b) { opt.vue3d = b.dataset.v3 === '3d'; sauver(); rendu(); setTimeout(() => document.getElementById('e-vue3d')?.scrollIntoView({ block: 'center' }), 50); return; }
  if (e.target.id === 'e-3d-reset') { ROT3D = { a: 0, b: 0 }; dessiner3D(); } });
{ let glisse = null;   // rotation de la vue 3D au doigt ou à la souris
  $('#e-res').addEventListener('pointerdown', e => { if (e.target.id !== 'e-3d') return; glisse = { x: e.clientX, y: e.clientY, a: ROT3D.a, b: ROT3D.b }; e.target.setPointerCapture(e.pointerId); });
  $('#e-res').addEventListener('pointermove', e => { if (!glisse || e.target.id !== 'e-3d') return; ROT3D = { a: glisse.a + (e.clientX - glisse.x) / 90, b: Math.max(-1.4, Math.min(1.4, glisse.b + (e.clientY - glisse.y) / 90)) }; dessiner3D(); });
  $('#e-res').addEventListener('pointerup', e => {
    if (glisse && e.target.id === 'e-3d' && Math.hypot(e.clientX - glisse.x, e.clientY - glisse.y) < 6) {   // simple toucher : infos du point le plus proche
      const r = e.target.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const o = PTS3D.reduce((m, q) => { const d = Math.hypot(q.x - x, q.y - y); return d < m.d ? { d, q } : m; }, { d: 40, q: null }).q, el = document.getElementById('e-3d-pt');
      if (o && el) { const p = o.p, rho = p.s > 0 ? p.b * D3D.marche.s / p.s : null;   // corrélation avec le marché = β × σ marché ÷ σ titre
        el.innerHTML = t('v3_info', { m: esc(D3D.marche.nom), tk: esc(p.tk), s: pc(p.s), r: pc(p.r), b: nb(p.b, 2), c: rho == null ? '—' : nb(rho, 2) }); } }
    glisse = null; }); }
$('#e-res').addEventListener('change', e => { if (e.target.matches('[data-bcible]')) { opt.bcible = e.target.value; sauver(); rendu(); setTimeout(() => document.querySelector('[data-bcible]')?.scrollIntoView({ block: 'center' }), 50); return; }
  if (e.target.id === 'e-complet') { opt.complet = e.target.checked; sauver(); rendu(); } });
$('#e-res').addEventListener('change', e => { if (e.target.id === 'e-rouge') { opt.rouge = e.target.checked; sauver(); rendu(); } });
$('#e-res').addEventListener('change', e => { if (e.target.id === 'e-sousval') { opt.sousval = e.target.checked; sauver(); rendu(); } });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('[data-ecarter],[data-remettre]'); if (!b) return;
  const tk = b.dataset.ecarter || b.dataset.remettre, l = (opt.ecartes || []).filter(x => x !== tk);
  opt.ecartes = b.dataset.ecarter ? [...l, tk] : l;
  if (b.dataset.ecarter && !mesLignes().some(x => x.t === tk)) { choix = choix.filter(x => x !== tk); opt.t = choix; }   // un titre détenu reste dans le portefeuille
  sauver(); const y = scrollY; rendu(); setTimeout(() => scrollTo(0, y), 0); });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('[data-essai]'); if (!b) return; if (!choix.includes(b.dataset.essai)) choix.push(b.dataset.essai); opt.t = choix; sauver(); rendu(); scrollTo({ top: 0, behavior: 'smooth' }); });
$('#e-res').addEventListener('click', e => { const g = e.target.closest('[data-g]'); if (!g) return; e.preventDefault();
  const d = document.getElementById('g-' + g.dataset.g); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
$('#e-res').addEventListener('click', e => { const b = e.target.closest('#e-cible [data-c]'); if (!b) return; opt.cible = b.dataset.c; sauver(); rendu(); });
$('#e-puces').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; choix = choix.filter(x => x !== b.dataset.x); opt.t = choix; sauver(); rendu(); });
$('#e-port').addEventListener('click', () => { opt.t = null; choix = null; const l = mesLignes(); if (l.length) opt.t = l.map(x => x.t); sauver(); rendu(); });
$('#e-compte').addEventListener('change', () => { opt.compte = $('#e-compte').value; const l = mesLignes().map(x => x.t).filter(t => P?.cours[t]); if (l.length >= 2) { choix = l; opt.t = l; } sauver(); rendu(); });
[['#e-base', 'base'], ['#e-ans', 'ans'], ['#e-ref', 'ref2'], ['#e-rf', 'rf']].forEach(([s, k]) => $(s).addEventListener('change', () => { opt[k] = $(s).value; sauver(); rendu(); }));
[['#e-court', 'court'], ['#e-lw', 'lw']].forEach(([s, k]) => $(s).addEventListener('change', () => { opt[k] = $(s).checked; sauver(); rendu(); }));

chargerJSON('fiches/index.json').then(l => { FICHES = new Set(Array.isArray(l) ? l : []); }).catch(() => {});
// scissions annoncées que la détection par titres d'articles peut rater (à retirer une fois l'opération faite et digérée)
const EVT_MANUELS = { KHC: { type: 'scission', date: '2025-09-02' }, KDP: { type: 'scission', date: '2025-08-25' } };
EVT = { ...EVT_MANUELS };
chargerJSON('actus.json').then(a => { ACT = a?.t || {}; demander(); }).catch(() => {});
chargerJSON('evenements.json').then(e => { EVT = { ...EVT_MANUELS, ...(e || {}) }; demander(); }).catch(() => {});
chargerJSON('calendrier.json').then(c => { CAL_ECO = new Map((c?.resultats || []).map(x => [x.ticker, x.date])); }).catch(() => {});
chargerJSON('valeur_univers.json').then(v => { VU = new Map((v?.titres || []).map(x => [x.t, x])); demander(); }).catch(() => {});
chargerJSON('prix.json').then(d => { P = d; idx = new Map(d.titres.map(f => [f.t, f]));
  $('#e-liste').innerHTML = d.titres.map(f => `<option value="${esc(f.t)} — ${esc(f.n || '')}"></option>`).join('');
  demander(); }).catch(() => {});
})();
