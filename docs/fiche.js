// Fiche d'un titre (#fiche/TICKER) : graphique en chandelles avec moyennes mobiles et Bollinger,
// MACD et RSI synchronisés, explication de la chute, articles autour des pires séances, nouvelles.
(() => {
let F = null, graphes = [], plageF = 9999, opts = { m20: true, m50: true, m200: true, boll: false };

// --------------------------------------------------- indicateurs
const ema = (a, n) => { const k = 2 / (n + 1), o = []; let p = null; a.forEach((v, i) => { if (v == null) { o.push(null); return; } p = p == null ? v : v * k + p * (1 - k); o.push(i >= n - 1 ? p : null); }); return o; };
const sma = (a, n) => a.map((_, i) => i < n - 1 ? null : a.slice(i - n + 1, i + 1).reduce((s, x) => s + x, 0) / n);
function macd(c) { const e12 = ema(c, 12), e26 = ema(c, 26), m = c.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null);
  const debut = m.findIndex(v => v != null), sig = Array(debut).fill(null).concat(ema(m.slice(debut), 9)); return { m, sig, h: m.map((v, i) => v != null && sig[i] != null ? v - sig[i] : null) }; }
function rsi(c, n = 14) { const o = Array(c.length).fill(null); let g = 0, p = 0;
  for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up / n; p += dn / n; if (i === n) o[i] = 100 - 100 / (1 + g / (p || 1e-9)); }
    else { g = (g * (n - 1) + up) / n; p = (p * (n - 1) + dn) / n; o[i] = 100 - 100 / (1 + g / (p || 1e-9)); } } return o; }
function bollinger(c, n = 20) { const m = sma(c, n); return c.map((_, i) => { if (m[i] == null) return [null, null]; const s = Math.sqrt(c.slice(i - n + 1, i + 1).reduce((t, x) => t + (x - m[i]) ** 2, 0) / n); return [m[i] + 2 * s, m[i] - 2 * s]; }); }
const croisement = (a, b) => { for (let i = a.length - 1; i > 0; i--) { if ([a[i], b[i], a[i - 1], b[i - 1]].includes(null)) return null; if ((a[i] > b[i]) !== (a[i - 1] > b[i - 1])) return i; } return null; };

// --------------------------------------------------- rendu
// Couleur CSS résolue en rgb(…) (les variables utilisent light-dark(), que la librairie ne lit pas)
const css = v => { const e = document.createElement('span'); e.style.color = `var(${v})`; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c || '#888'; };
const alpha = (c, a) => { const m = c.match(/[\d.]+/g); return m ? `rgba(${m[0]},${m[1]},${m[2]},${a})` : c; };
function detruire() { graphes.forEach(g => g.remove()); graphes = []; }
function graphique(el, h, sansAxe) {
  const c = LightweightCharts.createChart(el, { height: h, width: el.clientWidth, layout: { background: { color: 'transparent' }, textColor: css('--mut'), fontFamily: 'Inter, system-ui, sans-serif' },
    grid: { vertLines: { color: css('--line') }, horzLines: { color: css('--line') } }, rightPriceScale: { borderColor: css('--line'), minimumWidth: 64 },
    timeScale: { borderColor: css('--line'), visible: !sansAxe }, crosshair: { mode: 0 }, handleScroll: true, handleScale: true });
  graphes.push(c); return c;
}
function dessiner() {
  detruire(); if (!F) return;
  const k = F.cours, T = k.t, C = k.c, vert = css('--up'), orange = css('--dn'), bleu = '#4fb3e8', or = '#ff7a1a', gris = css('--mut');
  const serie = a => a.map((v, i) => v == null ? { time: T[i] } : { time: T[i], value: v });
  const main = graphique($('#f-prix'), Math.round(Math.min(380, Math.max(260, innerWidth * .6))));
  const bougies = main.addCandlestickSeries({ upColor: vert, downColor: orange, borderVisible: false, wickUpColor: vert, wickDownColor: orange, priceLineVisible: false });
  bougies.setData(T.map((t, i) => ({ time: t, open: k.o[i] ?? C[i], high: k.h[i] ?? C[i], low: k.l[i] ?? C[i], close: C[i] })));
  const vol = main.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
  main.priceScale('vol').applyOptions({ scaleMargins: { top: .82, bottom: 0 } });
  vol.setData(T.map((t, i) => ({ time: t, value: k.v[i] || 0, color: alpha(C[i] >= (k.o[i] ?? C[i]) ? vert : orange, .35) })));
  const ligne = (a, couleur, l = 2, tirets) => main.addLineSeries({ color: couleur, lineWidth: l, lineStyle: tirets ? 2 : 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }).setData(serie(a));
  if (opts.m20) ligne(ema(C, 20), '#a78bfa', 1); if (opts.m50) ligne(ema(C, 50), bleu, 2); if (opts.m200) ligne(ema(C, 200), gris, 2);
  if (opts.boll) { const b = bollinger(C); ligne(b.map(x => x[0]), bleu, 1, 1); ligne(b.map(x => x[1]), bleu, 1, 1); }
  bougies.setMarkers(F.seances.filter(s => T.includes(s.date)).sort((a, b) => a.date < b.date ? -1 : 1).map(s => ({ time: s.date, position: 'aboveBar', color: orange, shape: 'arrowDown', text: pct(s.variation) })));

  const M = macd(C), gm = graphique($('#f-macd'), 130, true);
  gm.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false }).setData(M.h.map((v, i) => v == null ? { time: T[i] } : { time: T[i], value: v, color: alpha(v >= 0 ? vert : orange, .65) }));
  gm.addLineSeries({ color: bleu, lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(serie(M.m));
  gm.addLineSeries({ color: or, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false }).setData(serie(M.sig));
  const R = rsi(C), gr = graphique($('#f-rsi'), 110, true);
  const sr = gr.addLineSeries({ color: '#a78bfa', lineWidth: 2, priceLineVisible: false, lastValueVisible: true }); sr.setData(serie(R));
  sr.createPriceLine({ price: 70, color: gris, lineStyle: 2, lineWidth: 1, axisLabelVisible: false }); sr.createPriceLine({ price: 30, color: gris, lineStyle: 2, lineWidth: 1, axisLabelVisible: false });

  // Synchronisation du zoom entre les trois graphiques
  let verrou = false;
  graphes.forEach(g => g.timeScale().subscribeVisibleLogicalRangeChange(r => { if (verrou || !r) return; verrou = true; graphes.forEach(x => x !== g && x.timeScale().setVisibleLogicalRange(r)); verrou = false; }));
  const n = T.length, debut = Math.max(0, n - Math.min(plageF, n));
  main.timeScale().setVisibleLogicalRange({ from: debut, to: n + 2 });
}
function signaux() {
  const C = F.cours.c, T = F.cours.t, R = rsi(C), r = R.at(-1), M = macd(C), e50 = ema(C, 50), e200 = ema(C, 200), out = [];
  if (r != null) out.push(t(r < 30 ? 's_rsi_bas' : r > 70 ? 's_rsi_haut' : 's_rsi', { v: nb(r, 0) }));
  const im = croisement(M.m, M.sig); if (im != null) out.push(t(M.m.at(-1) > M.sig.at(-1) ? 's_macd_h' : 's_macd_b', { d: fd(T[im]) }));
  if (e200.at(-1) != null) { const d = (C.at(-1) / e200.at(-1) - 1) * 100; out.push(t('s_mme200', { p: t(d < 0 ? 's_sous' : 's_sur'), c: pct(d) }));
    const ic = croisement(e50, e200); if (ic != null && ic > T.length - 130) out.push(t(e50.at(-1) < e200.at(-1) ? 's_croix_m' : 's_croix_d', { d: fd(T[ic]) })); }
  const an = C.slice(-252).filter(v => v != null), bas = Math.min(...an); out.push(t('s_bas', { p: pct((C.at(-1) / bas - 1) * 100) }));
  return out;
}
const art = a => `<div class="nw"><span class="m">${esc(a.source)}${a.date ? ' · ' + fd(a.date.slice(0, 10)) : ''}</span><a href="${esc(a.lien)}" target="_blank" rel="noopener">${esc(a.titre)}</a></div>`;
function infosHtml(i) {
  const l = [];
  if (i.rdt_div) l.push(t('f_div', { r: nb(i.rdt_div, 2) }) + (i.ex_div ? ' ' + t('f_exdiv', { d: fd(i.ex_div) }) : '') + (i.distribution ? ' ' + t('f_payout', { p: nb(i.distribution, 0) }) : ''));
  else if (i.devise) l.push(t('f_nodiv'));
  if (i.cap_g) l.push(`${t('capi')} ${nb(i.cap_g, 1)} G ${esc(i.devise === 'GBp' ? 'GBP' : i.devise || '')}`);
  if (i.pe) l.push(`${t('r_pe')} ${nb(i.pe, 1)}×`); if (i.pe_prevu) l.push(`${t('r_pe_prevu')} ${nb(i.pe_prevu, 1)}×`);
  return (l.length ? `<p class="mut" style="margin-top:-4px">${l.join(' · ')}</p>` : '')
    + (i.description ? `<details class="aide"><summary>${t('f_activite')}</summary><p>${esc(i.description)}…</p></details>` : '');
}
// --------------------------------------------------- des revenus au cash-flow, puis valorisation pas à pas
const mm = v => v == null ? '—' : Math.abs(v) >= 1000 ? nb(v / 1000, 1) + ' G' : nb(v, 0) + ' M';
const ETATS = [['revenus', 'e_revenus'], ['ebitda', 'e_ebitda'], ['ebit', 'e_ebit'], ['interets', 'e_interets'], ['impots', 'e_impots'], ['net', 'e_net'],
  ['cfo', 'e_cfo'], ['capex', 'e_capex'], ['fcf', 'e_fcf'], ['sbc', 'e_sbc'], ['fcf_sbc', 'e_fcf_sbc'], ['emprunts_nets', 'e_emprunts'], ['dividendes', 'e_dividendes'], ['rachats', 'e_rachats']];
function etatsHtml(e, devise) {
  if (!e || !e.annees) return '';
  const L = { ...e.lignes }, n = e.annees.length;
  if (L.cfo && L.capex) L.fcf = L.fcf || L.cfo.map((v, i) => v == null || L.capex[i] == null ? null : v + L.capex[i]);
  if (L.fcf && L.sbc) L.fcf_sbc = L.fcf.map((v, i) => v == null || L.sbc[i] == null ? null : v - L.sbc[i]);
  const marge = (a, b) => (L[a] && L[b]) ? L[a].map((v, i) => v == null || !L[b][i] ? null : v / L[b][i] * 100) : null;
  const ratios = [['m_ebitda', marge('ebitda', 'revenus')], ['m_ebit', marge('ebit', 'revenus')], ['m_fcf', marge('fcf_sbc', 'revenus')], ['m_conv', marge('fcf_sbc', 'net')]].filter(([, v]) => v);
  const tete = `<tr><th>${t('e_poste')} (${esc(devise || '')})</th>${e.annees.map(a => `<th class="n">${a.slice(0, 4)}</th>`).join('')}</tr>`;
  const corps = ETATS.filter(([k]) => L[k]).map(([k, lib]) => `<tr${['fcf', 'fcf_sbc', 'net'].includes(k) ? ' style="font-weight:600"' : ''}><td>${t(lib)}</td>${L[k].map(v => `<td class="n ${v < 0 ? 'neg' : ''}">${mm(v)}</td>`).join('')}</tr>`).join('')
    + ratios.map(([lib, v]) => `<tr><td class="mut">${t(lib)}</td>${v.map(x => `<td class="n mut">${x == null ? '—' : nb(x, 1) + ' %'}</td>`).join('')}</tr>`).join('');
  // cascade de la dernière année : revenus → EBITDA → EBIT → résultat net → CFO → FCF → FCF après SBC
  const d = n - 1, cas = [['revenus'], ['ebitda'], ['ebit'], ['net'], ['cfo'], ['fcf'], ['fcf_sbc']].map(([k]) => [k, L[k] ? L[k][d] : null]).filter(([, v]) => v != null);
  const max = Math.max(...cas.map(([, v]) => Math.abs(v)), 1);
  const barres = cas.map(([k, v]) => `<div class="bar2"><span>${t('e_' + (k === 'fcf_sbc' ? 'fcf_sbc' : k === 'fcf' ? 'fcf' : k))}</span><div class="trk"><i class="${v < 0 ? 'neg' : ''}" style="left:0;width:${Math.abs(v) / max * 100}%"></i></div><span class="n">${mm(v)}</span></div>`).join('');
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('e_titre')}</h2></div><p class="mut" style="margin-top:0">${t('e_d', { a: e.annees[d].slice(0, 4) })}</p><p>${liensSources(F.ticker, F.nom, F.marche)}</p>
    <div class="rows" style="margin-bottom:16px">${barres}</div><div class="scroll"><table class="ptab">${tete}${corps}</table></div></div>`;
}
function pasApasHtml(v) {
  const m = v && v.modeles; if (!m || m.fcff_base == null || m.wacc == null) return '';
  const k = m.wacc / 100, gt = (m.g_term ?? 2.5) / 100, g0 = m.g0 / 100, l = []; let f = m.fcff_base, somme = 0;
  for (let i = 1; i <= 10; i++) { const g = g0 + (gt - g0) * (i - 1) / 9; f *= 1 + g; const fa = 1 / (1 + k) ** i; somme += f * fa; l.push([i, g, f, fa, f * fa]); }
  const vt = f * (1 + gt) / (k - gt), vta = vt / (1 + k) ** 10, ve = somme + vta, fp = ve - (m.dette || 0) + (m.treso || 0), M = x => mm(x / 1e6);
  const lignes = l.map(([i, g, f, fa, va]) => `<tr><td>${t('annee_n', { n: i })}</td><td class="n">${nb(g * 100, 1)} %</td><td class="n">${M(f)}</td><td class="n">${nb(fa, 3)}</td><td class="n">${M(va)}</td></tr>`).join('');
  const pont = [[t('p_somme'), somme], [t('p_vt', { g: nb(gt * 100, 1) }), vta], [t('p_ve'), ve], [t('p_dette'), -(m.dette || 0)], [t('p_treso'), m.treso || 0], [t('p_fp'), fp], [t('p_cap'), m.cap]]
    .map(([lib, x], i) => `<tr${i === 2 || i === 5 ? ' style="font-weight:600"' : ''}><td>${lib}</td><td class="n">${M(x)}</td></tr>`).join('');
  const pot = (fp / m.cap - 1) * 100;
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('p_titre')}</h2></div>
    <p class="mut" style="margin-top:0">${t('p_d', { f: M(m.fcff_base), w: nb(m.wacc, 1), ke: nb(m.ke, 1), g0: nb(m.g0, 1), gt: nb(gt * 100, 1) })}</p>
    ${m.base && m.base !== 'historique' ? `<p class="alerte">${t('base_' + m.base)}</p>` : ''}
    <div class="scroll"><table class="ptab"><tr><th></th><th class="n">${t('p_g')}</th><th class="n">FCFF</th><th class="n">${t('p_fa')}</th><th class="n">${t('p_va')}</th></tr>${lignes}</table></div>
    <div class="scroll" style="margin-top:12px"><table class="ptab">${pont}<tr style="font-weight:600"><td>${t('p_pot')}</td><td class="n ${cls(pot)}">${pct(pot)}</td></tr></table></div>
    <p class="mut">${[m.fcfe != null ? `FCFE ${pct(m.fcfe)}` : '', m.ddm != null ? `DDM ${pct(m.ddm)}` : '', v.potentiel_dcf != null ? `${t('pot_central')} ${pct(v.potentiel_dcf)}` : ''].filter(Boolean).join(' · ')}. ${t('p_note')}</p></div>`;
}
// Sensibilité du DCF (FCFF) au CMPC et à la croissance terminale, et DCF inversé : ce que le cours actuel suppose.
// Lien avec le secteur et le marché (corrélation et bêta des rendements quotidiens)
function liensHtml(L) {
  if (!L || L.corr_secteur == null) return '';
  const niv = c => c >= 0.7 ? 'forte' : c >= 0.4 ? 'moyenne' : 'faible';
  const decroche = L.corr_secteur_3m != null && L.corr_secteur - L.corr_secteur_3m >= 0.2;
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('l_titre')}</h2></div>
    <div class="scroll"><table class="ptab"><tr><th></th><th class="n">${t('l_corr')}</th><th class="n">${t('l_corr3')}</th><th class="n">β</th></tr>
    <tr><td>${t('l_secteur', { e: esc(L.etf || '') })}</td><td class="n">${nb(L.corr_secteur, 2)}</td><td class="n">${L.corr_secteur_3m != null ? nb(L.corr_secteur_3m, 2) : '—'}</td><td class="n">${nb(L.beta_secteur, 2)}</td></tr>
    ${L.corr_marche != null ? `<tr><td>${t('l_marche', { e: esc(L.ref || '') })}</td><td class="n">${nb(L.corr_marche, 2)}</td><td class="n">${L.corr_marche_3m != null ? nb(L.corr_marche_3m, 2) : '—'}</td><td class="n">${nb(L.beta_marche, 2)}</td></tr>` : ''}</table></div>
    <p>${t('l_lire_' + niv(L.corr_secteur), { c: nb(L.corr_secteur, 2), r2: nb(L.corr_secteur ** 2 * 100, 0) })}${decroche ? ' ' + t('l_decroche', { a: nb(L.corr_secteur, 2), b: nb(L.corr_secteur_3m, 2) }) : ''}</p></div>`;
}
// Résultats publiés vs attentes des analystes, et réaction du cours
function surprisesHtml(S) {
  if (!S || !S.length) return '';
  const rows = S.map(x => `<tr><td>${fd(x.date)}</td><td class="n">${x.estime != null ? nb(x.estime, 2) : '—'}</td><td class="n">${nb(x.publie, 2)}</td><td class="n ${cls(x.surprise)}">${x.surprise != null ? pct(x.surprise) : '—'}</td><td class="n ${cls(x.reaction)}">${x.reaction != null ? pct(x.reaction) : '—'}</td></tr>`).join('');
  const d = S[0], bat = S.filter(x => x.surprise != null && x.surprise > 0).length, n = S.filter(x => x.surprise != null).length;
  const lire = d.surprise == null ? '' : t(d.surprise >= 0 ? (d.reaction != null && d.reaction < -3 ? 's2_bat_baisse' : 's2_bat') : 's2_rate', { s: pct(d.surprise), r: d.reaction != null ? pct(d.reaction) : '—', d: fd(d.date) });
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('s2_titre')}</h2></div>
    <p class="mut" style="margin-top:0">${t('s2_d')}</p>
    <div class="scroll"><table class="ptab"><tr><th>${t('s2_date')}</th><th class="n">${t('s2_est')}</th><th class="n">${t('s2_pub')}</th><th class="n">${t('s2_surp')}</th><th class="n">${t('s2_reac')}</th></tr>${rows}</table></div>
    <p>${lire} ${t('s2_bilan', { b: bat, n })}</p></div>`;
}
function facteurDCF(g0, k, gt) { let v = 0, f = 1; for (let i = 1; i <= 10; i++) { f *= 1 + g0 + (gt - g0) * (i - 1) / 9; v += f / (1 + k) ** i; } return v + f * (1 + gt) / (k - gt) / (1 + k) ** 10; }
function sensibiliteHtml(v) {
  const m = v && v.modeles; if (!m || m.fcff_base == null || m.wacc == null || !m.cap) return '';
  const w0 = m.wacc / 100, g0 = m.g0 / 100, net = (m.dette || 0) - (m.treso || 0);
  const pot = (w, gt) => (m.fcff_base * facteurDCF(g0, w, gt) - net) / m.cap - 1;
  const ws = [-0.02, -0.01, 0, 0.01, 0.02].map(d => w0 + d).filter(w => w > 0.045), gs = [0.015, 0.025, 0.035];
  const cell = x => `<td class="n ${x >= 0 ? 'pos' : 'neg'}">${pct(x * 100)}</td>`;
  const tab = `<table class="ptab"><tr><th>${t('s_wacc')} ↓ · g →</th>${gs.map(g => `<th class="n">${nb(g * 100, 1)} %</th>`).join('')}</tr>`
    + ws.map(w => `<tr${Math.abs(w - w0) < 1e-9 ? ' style="font-weight:600"' : ''}><td>${nb(w * 100, 1)} %</td>${gs.map(g => cell(pot(w, g))).join('')}</tr>`).join('') + '</table>';
  let seuil = null; for (let w = w0; w < 0.4; w += 0.0025) if (pot(w, 0.025) < 0) { seuil = w; break; }
  const fcfImpl = (m.cap + net) / facteurDCF(g0, w0, 0.025);
  return `<div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('s_titre')}</h2></div>
    <p class="mut" style="margin-top:0">${t('s_d')}</p>${m.perimetre ? `<p class="alerte">${t('s_perim')}</p>` : ''}<div class="scroll">${tab}</div>
    <p>${t('s_inverse', { s: seuil ? nb(seuil * 100, 1) + ' %' : '> 40 %', w: nb(w0 * 100, 1) + ' %', f: mm(fcfImpl / 1e6), f0: mm(m.fcff_base / 1e6), r: nb((fcfImpl / m.fcff_base - 1) * 100, 0) })}</p>
    <p class="mut">${t('s_lire')}</p></div>`;
}
function afficher() {
  const H = (V && V.hypotheses) || {};
  const f = F, pire = [...f.seances].sort((a, b) => a.variation - b.variation)[0];
  const exp = t('exp_intro', { n: esc(f.nom || f.ticker), b: nb(Math.abs(f.baisse)) + ' %', g: esc(tg(f.groupe)), gp: pct(f.groupe_perf), s: nb(Math.abs(f.sous_sommet)) + ' %' })
    + (pire ? ' ' + t('exp_pire', { v: pct(pire.variation), d: fd(pire.date), r: pire.resultats ? t('exp_pire_res') : '' }) : '')
    + ' ' + t('exp_' + (f.categorie || 'autre'));
  const q = (f.nom || f.ticker);
  $('#fiche').innerHTML = `<div class="fh"><div><span class="rk">${esc(tg(f.groupe))}${f.indices ? ' · ' + esc(f.indices) : ''}</span><h2>${esc(f.ticker)}</h2><span class="mut">${esc(f.nom)}</span></div>
      <div><span class="n neg" style="font:600 24px Outfit,Inter,sans-serif">${pct(f.baisse)}</span> <span class="mut">${t('sur_12m')}</span></div></div>
    <p style="font-size:16px;max-width:75ch">${exp}${f.prochains_resultats ? ' ' + t('prochains_res', { d: fd(f.prochains_resultats) }) : ''}</p>
    ${f.evenement ? `<p class="alerte">${t('evt_alerte', { ty: t('evt_' + f.evenement.type), d: fd(f.evenement.date) })} <a href="${esc(f.evenement.lien || '#')}" target="_blank" rel="noopener">${esc(f.evenement.titre || '')}</a></p>` : ''}
    ${infosHtml(f.infos || {})}
    ${surprisesHtml(f.surprises)}
    ${liensHtml(f.liens)}
    <div class="panel" style="margin-bottom:20px">
      <div class="ph"><div class="seg" id="f-plage"><button data-p="21">1M</button><button data-p="63">3M</button><button data-p="126">6M</button><button data-p="9999">1A</button></div>
        <div class="seg toggles" id="f-opts"><button data-o="m20">${t('mme')} 20</button><button data-o="m50">${t('mme')} 50</button><button data-o="m200">${t('mme')} 200</button><button data-o="boll">${t('bollinger')}</button></div></div>
      <div class="ch" id="f-prix"></div><div class="chl">MACD (12, 26, 9)</div><div class="ch" id="f-macd"></div><div class="chl">RSI (14)</div><div class="ch" id="f-rsi"></div>
      <details class="aide" style="margin:14px 0 0"><summary>${t('aide_graph')}</summary><p>${t('aide_graph_t')}</p></details>
    </div>
    ${etatsHtml(f.etats, (f.infos || {}).devise)}
    ${pasApasHtml(V && V.actions ? V.actions.find(a => a.ticker === f.ticker) : null)}
    ${sensibiliteHtml(V && V.actions ? V.actions.find(a => a.ticker === f.ticker) : null)}
    <div class="grid2">
      <div class="panel"><div class="ph"><h2>${t('pourquoi')}</h2></div><p class="mut" style="margin-top:0">${t('pourquoi_d')}</p>
        ${f.seances.map(s => `<div class="sea"><h3><span class="neg">${pct(s.variation)}</span> ${fd(s.date)} ${s.resultats ? `<span class="pill res">${t('resultats_badge', { d: fd(s.resultats) })}</span>` : ''}</h3>
          ${s.articles.length ? s.articles.map(art).join('') : `<p class="mut">${t('aucun_article', { q: esc(q + ' ' + s.date) })}</p>`}</div>`).join('')}</div>
      <div><div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('signaux')}</h2></div>${signaux().map(x => `<p style="margin:6px 0">• ${esc(x)}</p>`).join('')}</div>
        <div class="panel"><div class="ph"><h2>${t('news_recentes')}</h2></div>${f.nouvelles.length ? f.nouvelles.map(art).join('') : `<p class="mut">${t('aucune_news')}</p>`}</div></div>
    </div>
    <div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('methode_titre')}</h2></div>
      <p>${liensSources(f.ticker, f.nom, f.marche)}</p>
      <p class="mut">${t('methode_t', { rf: nb(H.taux_sans_risque, 2), src: esc(H.source_rf || 'Yahoo'), p: nb(H.prime, 1), g: nb(H.g_terminal, 1) })}</p>
      <p><a href="https://pages.stern.nyu.edu/~adamodar/" target="_blank" rel="noopener">${t('ref_damodaran')}</a> · <a href="https://finance.yahoo.com/quote/%5ETNX/" target="_blank" rel="noopener">${t('ref_tnx')}</a></p></div>
    <p class="mut">${t('maj')} ${esc(f.maj)}. ${t('source_yahoo')}</p>`;
  $('#f-plage').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.p === plageF));
  $('#f-opts').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', !!opts[b.dataset.o]));
  $('#f-plage').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; plageF = +b.dataset.p; $('#f-plage').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); const n = F.cours.t.length; graphes[0]?.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - Math.min(plageF, n)), to: n + 2 }); });
  $('#f-opts').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; opts[b.dataset.o] = !opts[b.dataset.o]; b.setAttribute('aria-pressed', opts[b.dataset.o]); dessiner(); });
  requestAnimationFrame(dessiner);
}
function ouvrir(tk) {
  F = null; detruire();
  $('#fiche').innerHTML = `<p class="mut">${t('chargement')}</p>`;
  chargerJSON('fiches/' + encodeURIComponent(tk) + '.json')
    .then(d => { F = d; return V ? null : chargerJSON('valo.json').then(v => { V = v; }).catch(() => {}); })
    .then(() => { if (F) afficher(); }).catch(() => { $('#fiche').innerHTML = `<div class="empty" style="margin-top:16px">${t('fiche_absente')}</div>`; });
}
window.ouvrirFiche = ouvrir;
$('#f-retour').addEventListener('click', () => history.length > 1 ? history.back() : (location.hash = ''));
document.addEventListener('langue', () => { if (F && !$('#v-fiche').hidden) afficher(); });
let largeur = innerWidth; addEventListener('resize', () => { if (F && !$('#v-fiche').hidden && Math.abs(innerWidth - largeur) > 40) { largeur = innerWidth; dessiner(); } });
})();
