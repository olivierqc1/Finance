// Page « Modèle » (#modele/TICKER ou #modele/portefeuille) : sortie de régression complète, à la manière de Gretl.
// MODELE = calculs purs, vérifiés contre statsmodels (tests/test_modele.mjs) ; l'affichage lit window.SIMU.modele(tk).
const MODELE = (() => {
const som = a => a.reduce((s, v) => s + v, 0), moy = a => som(a) / a.length;
function inverse(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) { let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < 1e-14) return null; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; A[c] = A[c].map(v => v / d);
    for (let i = 0; i < n; i++) if (i !== c) { const f = A[i][c]; if (f) A[i] = A[i].map((v, j) => v - f * A[c][j]); } }
  return A.map(r => r.slice(n));
}
// Lois : gamma et bêta incomplètes régularisées (Numerical Recipes), d'où χ², F et Student
function lgam(x) { let y = x, s = 1.000000000190015; const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5); for (const c of [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
function gamQ(a, x) {
  if (x <= 0) return 1; const f = Math.exp(-x + a * Math.log(x) - lgam(a));
  if (x < a + 1) { let s = 1 / a, d = s; for (let n = a + 1; n < a + 1000; n++) { d *= x / n; s += d; if (d < s * 1e-14) break; } return 1 - s * f; }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d; for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; d = 1 / (Math.abs(d) < 1e-300 ? 1e-300 : d); c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-14) break; }
  return f * h;
}
function betaI(a, b, x) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const f = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x)); if (x > (a + 1) / (a + b + 2)) return 1 - betaI(b, a, 1 - x);
  const z = v => Math.abs(v) < 1e-300 ? 1e-300 : v; let c = 1, d = 1 / z(1 - (a + b) * x / (a + 1)), h = d;
  for (let m = 1; m < 500; m++) { let q = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)); d = 1 / z(1 + q * d); c = z(1 + q / c); h *= d * c; q = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1)); d = 1 / z(1 + q * d); c = z(1 + q / c); const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-14) break; }
  return f * h / a;
}
const pChi2 = (x, k) => gamQ(k / 2, x / 2), pF = (F, a, b) => F <= 0 ? 1 : betaI(b / 2, a / 2, b / (b + a * F)), pT = (t, k) => betaI(k / 2, 0.5, k / (k + t * t));
// MCO : y sur une constante et les colonnes `cols` ; hac = écarts-types de Newey-West (noyau de Bartlett, L retards), sinon classiques
function mco(y, cols, hac = true) {
  const n = y.length, k = cols.length + 1, X = y.map((_, t) => [1, ...cols.map(c => c[t])]), J = [...Array(k).keys()];
  const Q = inverse(J.map(i => J.map(j => som(X.map(r => r[i] * r[j]))))); if (!Q || n <= k) return null;
  const Xy = J.map(i => som(X.map((r, t) => r[i] * y[t]))), b = Q.map(r => som(r.map((v, j) => v * Xy[j])));
  const aj = X.map(r => som(r.map((v, j) => v * b[j]))), e = y.map((v, t) => v - aj[t]), my = moy(y), sse = som(e.map(v => v * v)), sst = som(y.map(v => (v - my) ** 2)), s2 = sse / (n - k);
  const L = Math.floor(4 * Math.pow(n / 100, 2 / 9)); let V;
  if (hac) { const S = J.map(() => J.map(() => 0));
    for (let l = 0; l <= L; l++) { const w = 1 - l / (L + 1); for (let t = l; t < n; t++) for (const i of J) for (const j of J) S[i][j] += (l ? w : 1) * e[t] * e[t - l] * (l ? X[t][i] * X[t - l][j] + X[t - l][i] * X[t][j] : X[t][i] * X[t][j]); }
    const QS = Q.map(r => J.map(j => som(r.map((v, i) => v * S[i][j])))); V = QS.map(r => J.map(j => som(r.map((v, i) => v * Q[i][j])))); }
  else V = Q.map(r => r.map(v => v * s2));
  const se = J.map(i => Math.sqrt(Math.max(0, V[i][i]))), t = b.map((v, i) => v / se[i]), q = k - 1, r2 = 1 - sse / sst;
  const Vi = q ? inverse(V.slice(1).map(r => r.slice(1))) : null, F = Vi ? som(Vi.map((r, i) => som(r.map((v, j) => v * b[i + 1] * b[j + 1])))) / q : null;   // test de Wald : tous les coefficients nuls
  const ll = -n / 2 * (1 + Math.log(2 * Math.PI) + Math.log(sse / n));
  const num = som(e.slice(1).map((v, i) => v * e[i])), rho = num / som(e.slice(0, -1).map(v => v * v)), dw = som(e.slice(1).map((v, i) => (v - e[i]) ** 2)) / sse;
  return { n, k, L, b, se, t, p: t.map(v => pT(v, n - k)), aj, e, sse, sst, ser: Math.sqrt(s2), my, sy: Math.sqrt(sst / (n - 1)), r2, r2aj: 1 - (1 - r2) * (n - 1) / (n - k), F, pF: F == null ? null : pF(F, q, n - k),
    ll, aic: -2 * ll + 2 * k, bic: -2 * ll + k * Math.log(n), hqc: -2 * ll + 2 * k * Math.log(Math.log(n)), rho, dw };
}
// Tests de spécification (sur la régression classique) ; h0 est toujours l'hypothèse « tout va bien »
function tests(y, cols) {
  const m = mco(y, cols, false), { e, n, k, sse } = m, out = [];
  const m2 = sse / n, as = som(e.map(v => v ** 3)) / n / m2 ** 1.5, ku = som(e.map(v => v ** 4)) / n / m2 ** 2, jb = n / 6 * (as ** 2 + (ku - 3) ** 2 / 4);
  out.push({ c: 'jb', s: 'χ²(2)', v: jb, p: pChi2(jb, 2) });
  const bp = mco(e.map(v => v * v), cols, false); out.push({ c: 'bp', s: `χ²(${k - 1})`, v: n * bp.r2, p: pChi2(n * bp.r2, k - 1) });                         // Breusch-Pagan, version de Koenker
  const ret = q => [...Array(q).keys()].map(l => e.map((_, t) => t > l ? e[t - l - 1] : 0)), bg = mco(e, [...cols, ...ret(4)], false); out.push({ c: 'bg', s: 'χ²(4)', v: n * bg.r2, p: pChi2(n * bg.r2, 4) });
  const e2 = e.map(v => v * v), ar = mco(e2.slice(4), [1, 2, 3, 4].map(l => e2.slice(4 - l, n - l)), false); out.push({ c: 'arch', s: 'χ²(4)', v: (n - 4) * ar.r2, p: pChi2((n - 4) * ar.r2, 4) });
  const sa = Math.sqrt(som(m.aj.map(v => v * v)) / n), z = m.aj.map(v => v / sa), rs = mco(y, [...cols, z.map(v => v ** 2), z.map(v => v ** 3)], false);     // RESET : carré et cube des valeurs ajustées
  if (rs) { const F = ((sse - rs.sse) / 2) / (rs.sse / (n - k - 2)); out.push({ c: 'reset', s: `F(2, ${n - k - 2})`, v: F, p: pF(F, 2, n - k - 2) }); }
  const h = Math.floor(n / 2), a1 = mco(y.slice(0, h), cols.map(c => c.slice(0, h)), false), a2 = mco(y.slice(h), cols.map(c => c.slice(h)), false);
  if (a1 && a2) { const F = ((sse - a1.sse - a2.sse) / k) / ((a1.sse + a2.sse) / (n - 2 * k)); out.push({ c: 'chow', s: `F(${k}, ${n - 2 * k})`, v: F, p: pF(F, k, n - 2 * k), coupe: h }); }
  return out;
}
// Facteur d'inflation de la variance : > 10 = facteurs trop semblables pour être séparés
const vif = cols => cols.length < 2 ? [] : cols.map((c, j) => 1 / (1 - mco(c, cols.filter((_, i) => i !== j), false).r2));
const glissant = (y, x, f = 52) => y.map((_, t) => t < f - 1 ? null : (() => { const a = y.slice(t - f + 1, t + 1), b = x.slice(t - f + 1, t + 1), ma = moy(a), mb = moy(b); return som(a.map((v, i) => (v - ma) * (b[i] - mb))) / som(b.map(v => (v - mb) ** 2)); })());
const nomVar = tk => tk.replace(/[^A-Za-z0-9]/g, '_').replace(/^([^A-Za-z])/, 'r_$1');
const csv = d => [['date', nomVar(d.tk), ...d.noms].join(','), ...d.y.map((v, t) => [d.dates[t], v, ...d.cols.map(c => c[t])].join(','))].join('\n');
const script = (d, x, L) => `# Gretl : place ce fichier à côté de ${nomVar(d.tk)}.csv, puis exécute-le\nopen "${nomVar(d.tk)}.csv"\nsetobs 1 1 --time-series\nlist X = ${x.join(' ')}\nset hac_kernel bartlett\nset hac_lag ${L}\nols ${nomVar(d.tk)} 0 X --robust\nols ${nomVar(d.tk)} 0 X\nmodtest --normality\nmodtest --breusch-pagan --robust\nmodtest 4 --autocorr\nmodtest 4 --arch\nreset\nchow ${Math.floor(d.y.length / 2) + 1}\n${x.length > 1 ? 'vif\n' : ''}`;
return { inverse, mco, tests, vif, glissant, csv, script, nomVar, pChi2, pF, pT };
})();
if (typeof module !== 'undefined') module.exports = MODELE;

if (typeof document !== 'undefined') (() => {
let TK = null, APT = true, HAC = true;
const z = () => $('#modele'), et = p => p < 0.01 ? '***' : p < 0.05 ? '**' : p < 0.1 ? '*' : '', pc1 = v => nb(v * 100, 1) + ' %';
const g = x => { if (x == null || !isFinite(x)) return '—'; const a = Math.abs(x), s = a !== 0 && a < 1e-4 ? x.toExponential(2) : a >= 1000 ? x.toFixed(1) : x.toPrecision(5).replace(/^(-?\d+\.\d{0,6}).*$/, '$1'); return s.replace('.', ',').replace('-', '−'); };
const pv = p => p < 1e-4 ? '<0,0001' : p.toFixed(4).replace('.', ',');
const pe = p => p < 1e-4 ? 'p < 0,0001' : 'p = ' + pv(p), D = (s, n) => String(s).padStart(n), G = (s, n) => String(s).padEnd(n);
// 47 caractères de large au plus : tient sur un téléphone sans défiler
function sortie(d, m, noms) {
  const vg = x => x.toFixed(2).replace('.', ',').replace('-', '−'), l = [t('gr_modele', { d0: d.dates[0], d1: d.dates.at(-1) }), `T = ${m.n} · ${HAC ? t('gr_hac', { L: m.L }) : t('gr_classique')}`, `${t('gr_dep')} ${d.tk === 'portefeuille' ? t('gr_port') : d.tk} − r_f`, '',
    G('', 10) + D('coef.', 10) + D(t('gr_et'), 10) + D('t', 6) + D('p', 8), '─'.repeat(47),
    ...['const', ...noms].map((n, i) => G(n, 10) + D(g(m.b[i]), 10) + D(g(m.se[i]), 10) + D(vg(m.t[i]), 6) + D(pv(m.p[i]), 8) + et(m.p[i])), ''];
  [[t('gr_my'), g(m.my)], [t('gr_sy'), g(m.sy)], [t('gr_sse'), g(m.sse)], [t('gr_ser'), g(m.ser)], ['R²', g(m.r2)], [t('gr_r2aj'), g(m.r2aj)], [`F(${m.k - 1}, ${m.n - m.k})`, g(m.F)], ['p (F)', pv(m.pF)], ['Log-L', g(m.ll)], ['Akaike', g(m.aic)], ['Schwarz', g(m.bic)], ['Hannan-Quinn', g(m.hqc)], ['rho', g(m.rho)], ['Durbin-Watson', g(m.dw)]].forEach(([a, b]) => l.push(G(a, 26) + D(b, 12)));
  return l.join('\n');
}
// Rappels (docs/rappels.js) remplis avec les chiffres du modèle affiché
function rappels(d, m, noms) {
  const a = MODELE.mco(d.y, [d.cols[0]], false), c = MODELE.mco(d.y, d.cols, false), f = noms.map((n, i) => ({ n, p: m.p[i + 1] })).filter(x => x.n !== 'marche'), nf = f.length, dit = l => l.map(x => t('f_' + x.n)).join(', ');
  const x = { bm: nb(m.b[1], 2), icb: nb(m.b[1] - 1.96 * m.se[1], 2), ich: nb(m.b[1] + 1.96 * m.se[1], 2), tm: nb(m.t[1], 1), nf, faux: nb(nf * 0.05, 1), solides: dit(f.filter(x => x.p < 0.05 / nf)), fragiles: dit(f.filter(x => x.p < 0.05 && x.p >= 0.05 / nf)),
    a: pc1(m.b[0] * 52), pa: pv(m.p[0]), asig: m.p[0] < 0.05, r2: nb(m.r2 * 100, 0), r2a: nb(m.r2aj * 100, 0), pF: pe(m.pF).slice(2), Fsig: m.pF < 0.05, ser: nb(m.ser * 100, 2) + ' %', sy: nb(m.sy * 100, 2) + ' %', bic1: nb(a.bic, 0), bicT: c ? nb(c.bic, 0) : '—', bicMieux: c && c.bic < a.bic, dw: nb(m.dw, 2), rho: nb(m.rho, 2), dwok: m.dw > 1.7 && m.dw < 2.3 };
  return `<div class="panel" id="gr-rappels" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('gr_rappels')}</h2><p class="mut" style="margin:0 0 4px">${t('gr_rappels_d')}</p>${RAPPELS({ ...x, or: orStat }, LANGUE === 'es').map(s => `<h3 style="font-size:15px;margin:14px 0 2px">${s.g}</h3>${s.l.map(([q, def, toi]) => `<details style="border-top:1px solid var(--line)"><summary style="cursor:pointer;padding:10px 0;font-weight:600">${q}</summary><p style="margin:0 0 6px">${def}</p>${toi ? `<p style="margin:0 0 12px;padding-inline-start:10px;border-inline-start:3px solid var(--sky)">${toi}</p>` : ''}</details>`).join('')}`).join('')}</div>`;
}
const W = 360, H = 190, ga = 40, ba = 24;
function cadre(xs, ys, corps, ex, ey) { const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), X = v => ga + (v - x0) / (x1 - x0 || 1) * (W - ga - 10), Y = v => H - ba - (v - y0) / (y1 - y0 || 1) * (H - ba - 10);
  const st = 'style="font-size:11px;fill:var(--mut)"';
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:560px;display:block" role="img"><rect x="${ga}" y="10" width="${W - ga - 10}" height="${H - ba - 10}" fill="none" stroke="var(--line)"/>${[y0, (y0 + y1) / 2, y1].map(v => `<text x="${ga - 4}" y="${Y(v) + (v === y1 ? 8 : 4)}" text-anchor="end" ${st}>${ey(v)}</text>`).join('')}${[x0, (x0 + x1) / 2, x1].map((v, i) => `<text x="${X(v)}" y="${H - 8}" text-anchor="${['start', 'middle', 'end'][i]}" ${st}>${ex(v)}</text>`).join('')}${corps(X, Y, x0, x1)}</svg>`; }
// Mines d'or : réserves, coûts et prix de l'or (docs/reserves.js)
function reservesHtml() {
  const P = window.SIMU?.prix?.(), c = window.SIMU?.capUSD?.(TK), g = P?.cours?.GLD, i = g ? g.findLastIndex(v => v) : -1; if (!c || i < 0) return '';
  const o = RESERVES.analyser(TK, RESERVES.once(g[i], P.dates[i]), c.cap, c.ke); if (!o) return '';
  const p = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nb(Math.abs(v) * 100, 0) + ' %', usd = v => nb(Math.round(v / 10) * 10, 0) + ' $', ent = (a, b) => p(a) === p(b) ? p(a) : `${p(Math.min(a, b))} ${t('rs_a')} ${p(Math.max(a, b))}`;
  const m = (o.bas + o.haut) / 2, concl = o.haut < -0.1 ? 'rs_c_cher' : o.bas > 0.1 ? 'rs_c_bas' : 'rs_c_juste', vieux = (Date.now() - new Date(o.d.maj)) / 86400000 > 400;
  return `<div class="panel" id="gr-res" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('rs_titre')}</h2>
    <p><b>${t(concl, { e: ent(o.bas, o.haut), o: usd(o.or) })}</b></p><p>${t('rs_impl', { a: usd(o.implBas), b: usd(o.implHaut), o: usd(o.or) })}</p>
    <div class="scroll"><table class="ptab" style="width:100%"><thead><tr><th style="white-space:normal">${t('rs_or')}</th><th class="n" style="white-space:normal">${t('rs_seules')}</th><th class="n" style="white-space:normal">${t('rs_plus')}</th></tr></thead><tbody>${o.table.map(x => `<tr${x.e ? '' : ' style="font-weight:700"'}><td style="white-space:nowrap">${usd(x.or)}</td><td class="n">${p(x.bas)}</td><td class="n">${p(x.haut)}</td></tr>`).join('')}</tbody></table></div><p class="mut" style="font-size:13px;margin:4px 0 0">${t('rs_table')}</p>
    <ul style="margin:10px 0 0;padding-inline-start:1.2em"><li>${t('rs_l1', { r: nb(o.d.res, 1), p: nb(o.d.p, 2), a: nb(o.ans, 0), s: nb(o.d.rsc, 1) })}</li><li>${t('rs_l2', { c: usd(o.cout), m: usd(o.or - o.cout) })}</li><li>${t('rs_l3', { t: nb(o.taux * 100, 1), n: nb(o.d.net / 1000, 1) })}</li>${o.d.evt ? `<li>${t(o.d.evt)}</li>` : ''}</ul>
    <p class="alerte">${t('rs_limite')}${vieux ? ' ' + t('rs_vieux') : ''}</p><p class="mut" style="font-size:13px;margin:0">${t('rs_src', { d: o.d.maj })} ${o.d.src.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(' · ')}</p></div>`;
}
// Mines d'or : prix relatif à l'or et aux autres producteurs (docs/or.js). Un commentaire, jamais une étoile.
let orStat = null;   // chiffres repris dans les rappels
function orHtml(poly) {
  orStat = null; const o = OR.analyser(window.SIMU?.prix?.(), TK); if (!o) return '';
  const p = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nb(Math.abs(v) * 100, 0) + ' %', n2 = v => nb(v, 2), g2 = o.groupe, etat = x => Math.abs(x.z) < 1 ? 'or_normal' : x.z < 0 ? 'or_bas' : 'or_haut', b = k => `<b>${t(k)}</b>`;
  const H = x => `<h3 style="font-size:15px;margin:14px 0 2px">${t(x)}</h3>`, niv = (k, x) => `<li>${t(k, { l: o.pairs.map(esc).join(', ') })} ${b(etat(x))} (${p(x.ecart)}, z = ${n2(x.z)}).</li>`;
  const x = g2 || o.or, ps = o.passe, fort = ps.filter(q => Math.abs(q.t) > 2), sens = fort.length && fort.every(q => q.m > 0) ? 'or_p_suite' : fort.length && fort.every(q => q.m < 0) ? 'or_p_retour' : 'or_p_rien';
  orStat = { z: n2(x.z), t: n2(x.t), c: n2(x.crit), lie: x.lie };
  const bas = x.z <= -1, prouve = x.lie && sens === 'or_p_retour', concl = !x.lie ? 'or_c_rien' : Math.abs(x.z) < 1 ? 'or_c_normal' : bas ? (prouve ? 'or_c_bas_oui' : 'or_c_bas_non') : 'or_c_haut';   // sans lien prouvé, aucune conclusion
  const e = x.e.map((v, i) => [i, Math.exp(v) - 1]), an = v => o.dates[Math.round(v)]?.slice(0, 7) || '';
  return `<div class="panel" id="gr-or" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('or_titre')}</h2><p>${b(concl)}</p>
    ${H('or_h1')}<p style="margin:0">${t('or_an', { r: p(o.an.reel), o: p(o.an.or), b: nb(o.an.beta, 1), a: p(o.an.attendu) })} ${t(Math.abs(o.an.t) > 1.96 ? (o.an.t < 0 ? 'or_an_pire' : 'or_an_mieux') : 'or_an_ns', { t: n2(o.an.t) })}</p>
    ${H('or_h2')}<ul style="margin:0;padding-inline-start:1.2em">${niv('or_seul', o.or)}${g2 ? niv('or_groupe', g2) : ''}</ul>
    ${cadre(e.map(q => q[0]), e.map(q => q[1]), (X, Y, a, c) => `<line x1="${X(a)}" x2="${X(c)}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--or)" stroke-dasharray="4 4"/>` + poly(e, X, Y, '--sky'), an, v => nb(v * 100, 0) + ' %')}<p class="mut" style="font-size:13px;margin:0">${t('or_graphe')}</p>
    ${H('or_h3')}<p style="margin:0">${t(x.lie ? 'or_lie' : 'or_pas_lie', { t: n2(x.t), c: n2(x.crit) })}</p>
    ${ps.length ? `<p style="margin:6px 0 0">${t(sens)} <span class="mut">${ps.map(q => t('or_p_detail', { h: q.h, x: p(-q.m), t: n2(-q.t) })).join('. ')}. ${t('or_p_ech', { m: ps[0].mines, n: ps[0].n })}</span></p>` : ''}
    <p class="alerte" style="margin-bottom:0">${t('or_limite')}</p></div>`;
}
function rendu() {
  if (!z() || $('#v-modele').hidden || !TK) return;
  const d = window.SIMU && window.SIMU.modele(TK);
  const eva = TK === 'portefeuille' ? '' : window.SIMU?.evaluation(TK) || '';
  if (!d) { z().innerHTML = `${eva ? `<h2 style="margin:0 0 12px">${esc(TK)}</h2>` : ''}${eva}<div class="panel"><p>${t(window.lignesCompte('tous').length ? 'gr_attente' : 'sm_vide')}</p></div>`; return; }
  const cols = APT ? d.cols : [d.cols[0]], noms = APT ? d.noms : [d.noms[0]], m = MODELE.mco(d.y, cols, HAC), nom = TK === 'portefeuille' ? t('gr_port_t') : `${esc(TK)} <span class="mut">${esc(d.nom || '')}</span>`;
  if (!m) { z().innerHTML = `<div class="panel"><p>${t('gr_impossible')}</p></div>`; return; }
  const T = MODELE.tests(d.y, cols), V = MODELE.vif(cols), m1 = MODELE.mco(d.y, [d.cols[0]], HAC), vol = m.sy * Math.sqrt(52);
  const sig = noms.map((n, i) => ({ n, b: m.b[i + 1], p: m.p[i + 1], t: m.t[i + 1] })).filter(x => x.n !== 'marche' && x.p < 0.05).sort((a, b) => Math.abs(b.t) - Math.abs(a.t));
  const an = v => d.dates[Math.round(v)]?.slice(0, 7) || '', idx0 = d.y.map((_, i) => i), rb = MODELE.glissant(d.y, d.cols[0]), rv = rb.map((v, i) => [i, v]).filter(x => x[1] != null), s2 = 2 * m.ser;
  const poly = (l, X, Y, c) => `<polyline points="${l.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(' ')}" fill="none" stroke="var(${c})" stroke-width="1.5"/>`;
  const seg = (id, l, v) => `<div class="seg" style="margin:6px 0">${l.map(([k, n]) => `<button data-gr="${id}:${k}" aria-pressed="${v === !!k}">${n}</button>`).join('')}</div>`;
  const faceOr = orHtml(poly), reserves = reservesHtml();
  z().innerHTML = `<h2 style="margin:0 0 8px">${nom}</h2><label class="chk" style="margin-bottom:8px">${t('at_choisir')} <select id="gr-sel">${d.liste.map(x => `<option value="${esc(x)}" ${x === TK ? 'selected' : ''}>${x === 'portefeuille' ? t('gr_port_t') : esc(x)}</option>`).join('')}</select></label>
    <form id="gr-form" style="display:flex;gap:8px;margin-bottom:8px"><input type="text" id="gr-t" list="p-liste" placeholder="${t('gr_autre')}" aria-label="${t('gr_autre')}" autocomplete="off" style="flex:1 1 auto;min-width:0;font:inherit;min-height:44px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:inherit"><button class="btn sec" type="submit">→</button></form>
    <div class="seg" style="margin:4px 0 12px">${[...(eva ? [['e-calc', 'gr_n_eval']] : []), ['gr-reg', 'gr_n_reg'], ['gr-tests', 'gr_n_tests'], ...(reserves ? [['gr-res', 'rs_n']] : []), ...(faceOr ? [['gr-or', 'or_n']] : []), ...(eva ? [['e-moment', 'gr_n_moment'], ['e-attrib', 'gr_n_attrib']] : [])].map(([id, k]) => `<button data-gr="aller:${id}">${t(k)}</button>`).join('')}</div>
    ${eva}${reserves}<div class="panel" id="gr-reg" style="margin-bottom:16px"><h2 style="margin:0 0 8px;font-size:18px">${t('gr_titre')}</h2>
      <p>${t('gr_l1', { s: pc1(vol), b: nb(m1.b[1], 2), m: nb(m1.r2 * 100, 0), r: nb(100 - m1.r2 * 100, 0), ref: esc(d.ref) })}</p>
      <p>${t(m1.p[0] < 0.05 ? (m1.b[0] > 0 ? 'gr_a_pos' : 'gr_a_neg') : 'gr_a_ns', { a: pc1(m1.b[0] * 52), p: pe(m1.p[0]) })}</p>
      ${APT ? (sig.length ? `<b>${t('gr_fact')}</b><ul style="margin:4px 0;padding-inline-start:1.2em">${sig.map(x => `<li><b>${t('f_' + x.n)}</b> (β = ${nb(x.b, 2)}, ${pe(x.p)}) : ${t('fx_' + x.n + (x.b > 0 ? '_pos' : '_neg'))}</li>`).join('')}</ul>` : `<p>${t('gr_fact_non')}</p>`) : ''}
      ${d.exclus.length ? `<p class="mut">${t('at_exclus', { tk: esc(TK), l: d.exclus.map(k => t('f_' + k)).join(', ') })}</p>` : ''}</div>
    <div class="panel" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('gr_sortie')}</h2>
      ${seg('apt', [[1, t('gr_apt')], [0, t('gr_medaf')]], APT)}${seg('hac', [[1, t('gr_b_hac')], [0, t('gr_b_cl')]], HAC)}
      <pre id="gr-pre" style="font:10.5px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-x:auto;margin:8px 0;padding:8px 6px;border:1px solid var(--line);border-radius:10px">${esc(sortie(d, m, noms))}</pre>
      <p class="mut" style="font-size:13px;margin:0 0 8px">${t('gr_legende')}</p><p style="margin:0 0 10px"><button class="lien" data-gr="rappels">${t('gr_rappels_btn')}</button></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-gr="copier">${t('gr_copier')}</button><button class="btn sec" data-gr="csv">${t('gr_csv')}</button><button class="btn sec" data-gr="inp">${t('gr_inp')}</button></div><p class="mut" style="font-size:13px;margin:8px 0 0">${t('gr_export')}</p></div>
    ${faceOr}${rappels(d, m, noms)}
    <div class="panel" id="gr-tests" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('gr_tests')}</h2>
      ${T.map(x => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${t('gr_' + x.c)}</b> <span class="mut n">${x.s} = ${nb(x.v, 2)} · ${pe(x.p)}</span><br><span class="${x.p < 0.05 ? '' : 'pos'}">${x.p < 0.05 ? '⚠' : '✓'} ${t('gr_' + x.c + (x.p < 0.05 ? '_non' : '_oui'), { d: x.coupe ? d.dates[x.coupe] : '' })}</span></div>`).join('')}
      ${V.length ? `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${t('gr_vif')}</b> <span class="mut n">max. ${nb(Math.max(...V), 1)}</span><br>${(l => l.length ? `⚠ ${t('gr_vif_non', { l: l.map(i => t('f_' + noms[i])).join(', ') })}` : `<span class="pos">✓ ${t('gr_vif_oui')}</span>`)(V.map((v, i) => v > 10 ? i : -1).filter(i => i >= 0))}</div>` : ''}</div>
    <div class="panel" style="margin-bottom:16px"><h2 style="margin:0 0 6px;font-size:18px">${t('gr_graphes')}</h2>
      <h3 style="font-size:15px;margin:10px 0 2px">${t('gr_g1')}</h3>${cadre(d.cols[0], d.y, (X, Y, a, b) => d.y.map((v, i) => `<circle cx="${X(d.cols[0][i]).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2" fill="var(--sky)" opacity=".6"/>`).join('') + poly([a, b].map(v => [v, m1.b[0] + m1.b[1] * v]), X, Y, '--or'), v => nb(v * 100, 0) + ' %', v => nb(v * 100, 0) + ' %')}<p class="mut" style="font-size:13px;margin:0">${t('gr_g1_d', { b: nb(m1.b[1], 2) })}</p>
      <h3 style="font-size:15px;margin:14px 0 2px">${t('gr_g2')}</h3>${rv.length > 10 ? cadre(rv.map(x => x[0]), [...rv.map(x => x[1]), m1.b[1]], (X, Y, a, b) => poly(rv, X, Y, '--sky') + `<line x1="${X(a)}" x2="${X(b)}" y1="${Y(m1.b[1])}" y2="${Y(m1.b[1])}" stroke="var(--or)" stroke-dasharray="4 4"/>`, an, v => nb(v, 1)) : ''}<p class="mut" style="font-size:13px;margin:0">${t('gr_g2_d')}</p>
      <h3 style="font-size:15px;margin:14px 0 2px">${t('gr_g3')}</h3>${cadre(idx0, [...m.e, s2, -s2], (X, Y, a, b) => `<rect x="${X(a)}" y="${Y(s2)}" width="${X(b) - X(a)}" height="${Y(-s2) - Y(s2)}" fill="var(--mut)" opacity=".12"/>` + poly(m.e.map((v, i) => [i, v]), X, Y, '--sky'), an, v => nb(v * 100, 0) + ' %')}<p class="mut" style="font-size:13px;margin:0">${t('gr_g3_d')} ${(l => l.map(i => `${d.dates[i]} (${nb(m.e[i] * 100, 1)} %)`).join(', '))(idx0.slice().sort((a, b) => Math.abs(m.e[b]) - Math.abs(m.e[a])).slice(0, 3))}.</p></div>
    ${eva ? window.SIMU.recent(TK) : ''}<p class="alerte">${t('gr_note')}</p>`;
  // toute la largeur du tableau doit être visible, étoiles comprises, même sur un petit écran
  const pre = $('#gr-pre'), av = pre.scrollWidth; if (av > pre.clientWidth) pre.style.fontSize = Math.max(8, 10.5 * (pre.clientWidth - 12) / (av - 6)).toFixed(2) + 'px';
}
const charger = (nom, txt) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
window.ouvrirModele = tk => { TK = tk; rendu(); };
$('#modele').addEventListener('click', e => { const b = e.target.closest('[data-gr]'); if (!b) return; const [k, v] = b.dataset.gr.split(':');
  if (k === 'aller') { document.getElementById(v)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (k === 'rappels') { $('#gr-rappels').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (k === 'apt') APT = v === '1'; else if (k === 'hac') HAC = v === '1'; else { const d = window.SIMU.modele(TK), n = MODELE.nomVar(TK);
    if (k === 'csv') charger(n + '.csv', MODELE.csv(d)); else if (k === 'inp') charger(n + '.inp', MODELE.script(d, APT ? d.noms : [d.noms[0]], MODELE.mco(d.y, [d.cols[0]]).L));
    else navigator.clipboard?.writeText($('#gr-pre').textContent).then(() => { b.textContent = t('gr_copie'); }).catch(() => {}); return; }
  rendu(); });
$('#modele').addEventListener('click', e => { const b = e.target.closest('#e-horizon [data-h]'); if (!b) return; const y = scrollY; window.SIMU.recent(TK, +b.dataset.h); rendu(); scrollTo({ top: y }); });
$('#modele').addEventListener('submit', e => { e.preventDefault(); const v = $('#gr-t').value.split(' — ')[0].trim().toUpperCase(); if (window.SIMU?.devise(v)) location.hash = '#modele/' + encodeURIComponent(v); else { $('#gr-t').value = ''; $('#gr-t').placeholder = t('inconnu'); } });
$('#modele').addEventListener('change', e => { if (e.target.id === 'gr-sel') location.hash = '#modele/' + encodeURIComponent(e.target.value); });
$('#gr-retour').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = ''));
document.addEventListener('simu', rendu); document.addEventListener('langue', () => setTimeout(rendu, 0));
if (location.hash.startsWith('#modele/')) route();
})();
