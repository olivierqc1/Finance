// Onglets Marché, Radar, Historique, Valorisation et Nouvelles. Données : data.json, valo.json, marche.json.
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => v == null || isNaN(v) ? '—' : (v > 0 ? '+' : '') + Number(v).toFixed(1).replace('.', ',') + ' %';
const cls = v => v < 0 ? 'neg' : v > 0 ? 'pos' : '';
const nb = (v, d = 1) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
const fd = s => { if (!s) return ''; const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }); };
const pbs = v => v == null ? '—' : (v > 0 ? '+' : '') + v + ' ' + t('pb');
const SEUILS = { 'S&P 500': -30, 'Europe': -25, 'Asie': -20 };
const barres = (l, cle, nom) => { const v = l.map(s => s[cle]).concat(0), lo = Math.min(...v), hi = Math.max(...v), X = x => (x - lo) / ((hi - lo) || 1) * 100;
  return l.map(s => { const a = X(Math.min(0, s[cle])), b = X(Math.max(0, s[cle])); return `<div class="sec"><span>${esc(nom(s))}</span><div class="trk"><i class="${s[cle] < 0 ? 'neg' : ''}" style="left:${a}%;width:${b - a}%"></i></div><span class="n ${cls(s[cle])}">${pct(s[cle])}</span></div>`; }).join(''); };

let FICHES = new Set();
const lienTk = tk => FICHES.has(tk) ? `<a class="tk" href="#fiche/${encodeURIComponent(tk)}">${esc(tk)}</a>` : `<span class="tk">${esc(tk)}</span>`;
let D = null, V = null, M = null, B = null, CALE = null, SY = null, tMkt = 'S&P 500', VUE = 'accueil', AVANT = 'accueil', POS = 0, region = 'us', plage = 9999, per = 'a1', nf = '';

// Libellés des tableaux en vue mobile (cartes)
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while (p = p.previousElementSibling) i++; c.dataset.l = c.closest('table').querySelector('thead tr').cells[i]?.textContent || ''; } })
  .observe(document.body, { childList: true, subtree: true });

// Vues regroupées sous un même onglet
const GROUPES = { marche: ['marche', 'news'], baisses: ['releve', 'histo', 'valo', 'test'] };
function sousNav() { const l = Object.values(GROUPES).find(l => l.includes(VUE)); $('#sous-nav').hidden = !l;
  if (l) $('#sous-nav').innerHTML = l.map(k => `<button data-v="${k}" aria-pressed="${k === VUE}">${t('nav_' + k)}</button>`).join(''); }
function vue(v, garderHash) {
  const detail = v === 'fiche' || v === 'modele';          // pages ouvertes par un lien : on revient d'où on vient, au même endroit
  if (!detail) AVANT = v; else if (VUE !== 'fiche' && VUE !== 'modele') POS = scrollY;
  VUE = v;
  if (!garderHash && /^#(fiche|modele)\//.test(location.hash)) history.replaceState(null, '', location.pathname);
  document.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-pressed', x.dataset.g ? GROUPES[x.dataset.g].includes(v) : x.dataset.v === v));
  sousNav();
  for (const k of ['accueil', 'marche', 'releve', 'histo', 'valo', 'test', 'port', 'eco', 'news', 'fiche', 'modele']) $('#v-' + k).hidden = k !== v;
  $('#filtres').hidden = !['releve', 'histo'].includes(v); $('#date').hidden = v !== 'releve';
  if (v === 'marche') graphe();
  if (v === 'test') test();
  document.dispatchEvent(new CustomEvent('vue', { detail: v }));
  scrollTo({ top: 0 });
}

// ------------------------------------------------------------ Radar et historique
function releve() {
  if (!D || !D.releves.length) return;
  const m = $('#marche').value, r = D.releves.find(x => x.date === $('#date').value) || D.releves[0];
  $('#g-titre').textContent = t(m === 'S&P 500' ? 'groupes_titre_s' : 'groupes_titre_p');
  const gs = r.groupes.filter(g => g.marche === m && g.perf != null), ref = gs.find(g => g.etat === 'référence'), autres = gs.filter(g => g.etat !== 'référence').sort((a, b) => b.perf - a.perf);
  const vals = gs.map(g => g.perf).concat(0), lo = Math.min(...vals), hi = Math.max(...vals), X = v => (v - lo) / ((hi - lo) || 1) * 100;
  $('#groupes').innerHTML = autres.map(g => { const a = X(Math.min(0, g.perf)), b = X(Math.max(0, g.perf)); return `<div class="sec"><span>${esc(tg(g.groupe))}</span><div class="trk"><i class="${g.perf < 0 ? 'neg' : ''}" style="left:${a}%;width:${b - a}%"></i>${ref ? `<b style="left:${X(ref.perf)}%"></b>` : ''}</div><span class="n ${cls(g.perf)}">${pct(g.perf)}</span></div>`; }).join('')
    + (ref ? `<p class="mut">${t('trait_noir')} ${esc(tg(ref.groupe))} <span class="n">${pct(ref.perf)}</span></p>` : '');
  const seuil = SEUILS[m] ?? -30, act = r.actions.filter(a => a.marche === m && a.baisse <= seuil);
  const CATS = [['isolee', 'cat_isolee'], ['delaisse', 'cat_delaisse'], ['autre', 'cat_autre']];
  $('#cats').innerHTML = CATS.map(([k, c]) => { const l = act.filter(a => a.categorie === k).sort((a, b) => a.ecart_groupe - b.ecart_groupe); if (!l.length) return '';
    return `<div class="cat"><h2>${t(c)}</h2><p>${t(c + '_d')}</p><div class="scroll"><table class="stack"><thead><tr><th>${t('c_titre')}</th><th class="n">${t('c_baisse')}</th><th class="n">${t('c_groupe')}</th><th class="n">${t('c_pire')}</th><th class="n">${t('c_sommet')}</th></tr></thead><tbody>${l.map(a => `<tr><td>${lienTk(a.ticker)}<br><span class="mut">${esc(a.nom)}${a.indices ? ' · ' + esc(a.indices) : ''}</span></td><td class="n neg">${pct(a.baisse)}</td><td class="n ${cls(a.groupe_perf)}">${pct(a.groupe_perf)}<br><span class="pill">${esc(tg(a.groupe))}</span></td><td class="n">${pct(a.pire_seance)}<br><span class="mut">${fd(a.date_pire_seance)}</span></td><td class="n">${pct(a.sous_sommet)}</td></tr>`).join('')}</tbody></table></div></div>`; }).join('')
    || `<div class="empty">${t('aucune_sous', { s: seuil })}</div>`;
}
function histo() {
  if (!D) return;
  const m = $('#marche').value, map = new Map(), seuil = SEUILS[m] ?? -30;
  for (const r of [...D.releves].reverse()) for (const a of r.actions) if (a.marche === m && a.baisse <= seuil) { const x = map.get(a.ticker) || { t: a.ticker, g: a.groupe, n: 0, first: r.date, b0: a.baisse }; x.n++; x.last = a.baisse; map.set(a.ticker, x); }
  const rows = [...map.values()].sort((a, b) => b.n - a.n || a.last - b.last);
  $('#h').innerHTML = rows.length ? rows.map(x => { const ev = x.last - x.b0; return `<tr><td>${lienTk(x.t)}</td><td>${esc(tg(x.g))}</td><td class="n">${x.n}</td><td>${fd(x.first)}</td><td class="n">${pct(x.b0)}</td><td class="n">${pct(x.last)}</td><td class="n ${cls(ev)}">${x.n > 1 ? (ev > 0 ? '+' : '') + nb(ev) + ' pts' : '—'}</td></tr>`; }).join('') : `<tr><td colspan="7" class="mut">${t('rien')}</td></tr>`;
}

// ------------------------------------------------------------ Valorisation
const RAT = [['pe', 'r_pe', 1, 'x'], ['pe_prevu', 'r_pe_prevu', 1, 'x'], ['ve_ebitda', 'r_ve', 1, 'x'], ['p_ventes', 'r_pv', 1, 'x'], ['p_b', 'r_pb', 1, 'x'], ['roe', 'r_roe', 0, '%'], ['rdt_fcf', 'r_fcf', 0, '%'], ['rdt_div', 'r_div', 0, '%'], ['croissance', 'r_croiss', 0, '%'], ['marge_op', 'r_marge', 0, '%']];
function modelesHtml(a) {
  const m = a.modeles || {}, l = [];
  if (m.fcff != null) l.push(`FCFF ${pct(m.fcff)} (${t('cmpc')} ${nb(m.wacc, 1)} %)`);
  if (m.fcfe != null) l.push(`FCFE ${pct(m.fcfe)} (Ke ${nb(m.ke, 1)} %)`);
  if (m.ddm != null) l.push(`DDM ${pct(m.ddm)} (g ${nb(m.g_div, 1)} %)`);
  if (m.pb != null) l.push(`P/B ${pct(m.pb)}`);
  return l.length ? `<br>${t('modeles')} : ${l.join(' · ')}${m.g0 != null ? ` · ${t('croiss_depart')} ${nb(m.g0, 1)} %` : ''}` : '';
}
function valo() {
  if (!V) { $('#valo').innerHTML = `<div class="empty">${t('valo_bientot')}</div>`; return; }
  const only = $('#cdr-only').checked, tri = $('#tri').value, sec = $('#secteur').value, mk = $('#v-mkt').value, ix = $('#v-idx').value;
  let l = V.actions.filter(a => (!only || a.cdr) && (!sec || a.secteur === sec) && (!mk || (a.marche || 'S&P 500') === mk) && (!ix || (a.indices || '').includes(ix)));
  const k = { score: a => -(a.score ?? -1e9), decote: a => a.decote ?? 1e9, potentiel_dcf: a => -(a.potentiel_dcf ?? -1e9), baisse: a => a.baisse }[tri]; l.sort((a, b) => k(a) - k(b));
  $('#valo').innerHTML = l.length ? l.map((a, i) => {
    const rows = RAT.map(([c, n, basMieux, u]) => { const v = a[c], m = a[c + '_sect']; if (v == null && m == null) return ''; let e = '';
      if (v != null && m) { const d = (v / m - 1) * 100, bon = basMieux ? d < 0 : d > 0; e = `<span class="${bon ? 'pos' : 'neg'}">${u === '%' ? (v - m > 0 ? '+' : '') + nb(v - m) + ' pts' : pct(d)}</span>`; }
      return `<tr><td>${t(n)}</td><td>${nb(v)}${v != null ? (u === 'x' ? '×' : ' %') : ''}</td><td>${nb(m)}${m != null ? (u === 'x' ? '×' : ' %') : ''}</td><td>${e}</td></tr>`; }).join('');
    const eu = a.marche === 'Europe', dev = a.devise || (eu ? 'EUR' : 'USD');
    const badge = a.cdr ? `<span class="pill cad">CDR ${esc(a.cdr)} · CAD</span>` : eu ? `<span class="pill">${esc(dev)}${a.indices ? ' · ' + esc(a.indices) : ''}</span>` : `<span class="pill usd">${t('usd_seul')}</span>`;
    return `<article class="card"><div class="hd"><div><span class="rk">#${i + 1} · ${esc(tg(a.secteur))}${eu && a.pays ? ' · ' + esc(tg(a.pays)) : ''}</span><h3>${lienTk(a.ticker)}</h3><span class="mut">${esc(a.nom)}</span></div>${badge}</div>
      <div class="kpi"><div><b class="neg">${pct(a.baisse)}</b><span>${t('sur_12')}</span></div><div><b class="${cls(-(a.decote ?? 0))}">${pct(a.decote)}</b><span>${t('prix_vs')}</span></div><div><b class="${cls(a.potentiel_dcf)}">${pct(a.potentiel_dcf)}</b><span>${t(a.methode === 'pb' ? 'pot_pb' : a.methode === 'multi' ? 'pot_central' : 'pot_dcf')}</span></div></div>
      <table class="cmp"><thead><tr><th>${t('ratio')}</th><th>${t('action')}</th><th>${t('secteur')}</th><th>${t('ecart')}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="mut" style="margin:8px 0 0">${t('capi')} ${nb(a.cap_g, 0)} G ${esc(dev === 'GBp' ? 'GBP' : dev)} · ${t('cible')} ${pct(a.cible_analystes)}${a.recommandation ? ' (' + esc(a.recommandation) + ')' : ''}${a.potentiel_dcf == null ? ' · ' + t('dcf_nd') : ''}${modelesHtml(a)}${a.sbc_g ? '<br>' + t('sbc_txt', { f: nb(a.fcf_ajuste_g, 2), s: nb(a.sbc_g, 2) }) : ''}${a.methode === 'pb' && a.pb_justifie != null ? '<br>' + t('pb_txt', { j: nb(a.pb_justifie, 2), p: nb(a.p_b, 2) }) : ''}<br>${liensSources(a.ticker, a.nom, a.marche)}</p></article>`; }).join('')
    : `<div class="empty">${t('aucune_filtre')}</div>`;
  const h = V.hypotheses || {};
  $('#valo-hyp').textContent = t('valo_hyp', { r: fd(V.releve), m: V.maj, g: h.g_terminal, rf: h.taux_sans_risque, p: h.prime });
}
function secteursValo() {
  if (!V) return;
  const cur = $('#secteur').value;
  $('#secteur').innerHTML = `<option value="">${t('tous_secteurs')}</option>` + [...new Set(V.actions.map(a => a.secteur).filter(Boolean))].sort().map(x => `<option value="${esc(x)}">${esc(tg(x))}</option>`).join('');
  $('#secteur').value = cur;
}

// ------------------------------------------------------------ Marché et nouvelles
const tps = s => { const d = new Date(s); if (isNaN(d)) return ''; const h = (Date.now() - d) / 36e5; return h < 1 ? t('moins_heure') : h < 24 ? t('il_y_a_h', { n: Math.round(h) }) : d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }); };
const nouv = n => `<div class="nw"><span class="m"><span class="pill">${esc(n.ticker)}</span> ${esc(n.source)} · ${tps(n.date)}</span><a href="${esc(n.lien)}" target="_blank" rel="noopener">${esc(n.titre)}</a>${n.resume ? `<p>${esc(n.resume)}</p>` : ''}</div>`;
const SERIES = { us: [['SPY', 'S&P 500 (SPY)', 'var(--sky)', ''], ['RSP', 'S&P 500 équipondéré', 'var(--or)', '4 3']],
  eu: [['^STOXX', 'Stoxx 600', 'var(--sky)', ''], ['^IBEX', 'IBEX 35', 'var(--or)', ''], ['^STOXX50E', 'Euro Stoxx 50', 'var(--mut)', '4 3']] };
function courbes(cible, dates, series, n) {
  // series : [{nom, couleur, tirets, valeurs}] ; base 100 au début de la fenêtre
  const i0 = Math.max(0, dates.length - n - 1), D2 = dates.slice(i0);
  const S = series.map(s => { const a = s.valeurs.slice(i0), b = a.find(v => v != null); return { ...s, v: b ? a.map(v => v == null ? null : v / b * 100) : [] }; }).filter(s => s.v.length);
  const all = S.flatMap(s => s.v).filter(v => v != null); if (!all.length) { $(cible).innerHTML = `<div class="empty">${t('pas_donnees')}</div>`; return []; }
  const W = Math.max(300, $(cible).clientWidth || 640), H = Math.round(Math.min(280, Math.max(200, W * .45))), pl = 8, pr = 62, pt = 10, pb = 24;
  const lo = Math.min(...all), hi = Math.max(...all), y = v => pt + (hi - v) / ((hi - lo) || 1) * (H - pt - pb), x = i => pl + i / ((D2.length - 1) || 1) * (W - pl - pr);
  const path = a => a.map((v, i) => v == null ? '' : `${i && a[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const ticks = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${W - pr + 6}" y="${y(v) + 4}">${(v - 100 > 0 ? '+' : '') + (v - 100).toFixed(0)} %</text>`).join('');
  const ans = (Date.parse(D2.at(-1)) - Date.parse(D2[0])) / 864e5 > 800;          // plus de 2 ans : des années en bas, pas des mois
  const lm = D2.map((d, i) => [d, i]).filter(([d, i]) => i > 0 && (ans ? d.slice(0, 4) !== D2[i - 1].slice(0, 4) : d.slice(5, 7) !== D2[i - 1].slice(5, 7))), pas = Math.ceil(lm.length / Math.max(3, Math.floor(W / 70)));
  const mois = lm.filter((_, j) => j % pas === 0).map(([d, i]) => `<text x="${Math.max(18, x(i))}" y="${H - 6}" text-anchor="middle">${ans ? d.slice(0, 4) : new Date(d + 'T12:00').toLocaleDateString(locale(), { month: 'short' })}</text>`).join('');
  $(cible).innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img">${ticks}${mois}${[...S].reverse().map(s => `<path d="${path(s.v)}" fill="none" stroke="${s.couleur}" stroke-width="${s.tirets ? 1.6 : 2.4}" ${s.tirets ? `stroke-dasharray="${s.tirets}"` : ''}/>`).join('')}</svg>`;
  return S.map(s => ({ nom: s.nom, couleur: s.couleur, perf: (s.v.filter(v => v != null).at(-1) ?? 100) - 100 }));
}
function graphe() {
  if (!M || $('#v-marche').hidden) return;
  const g = M.graph, ser = SERIES[region].filter(([k]) => g[k]).map(([k, nom, couleur, tirets]) => ({ nom, couleur, tirets, valeurs: g[k] }));
  const fin = courbes('#chart', g.dates, ser, plage);
  $('#chart-leg').innerHTML = fin.map(s => `<b style="color:${s.couleur}">━</b> ${esc(tg(s.nom))} <span class="${cls(s.perf)}">${pct(s.perf)}</span>`).join(' &nbsp; ') + '. ' + t(region === 'us' ? 'leg_us' : 'leg_eu');
}
function secteurs() {
  if (!M) return;
  const l = [...(region === 'us' ? M.secteurs : (M.pays_europe || []))].filter(s => s[per] != null).sort((a, b) => b[per] - a[per]);
  $('#secs').innerHTML = barres(l, per, s => tg(s.nom));
}
function newsListe() {
  if (!M) return;
  const tk = [...new Set(M.nouvelles.map(n => n.ticker))];
  $('#news-f').innerHTML = ['', ...tk].map(k => `<button data-t2="${esc(k)}" aria-pressed="${k === nf}">${k ? esc(k) : t('toutes')}</button>`).join('');
  $('#news').innerHTML = M.nouvelles.filter(n => !nf || n.ticker === nf).map(nouv).join('') || `<div class="empty">${t('aucune_news')}</div>`;
}
function topBaisses() {
  if (!D || !D.releves.length) return;
  const mk = region === 'us' ? 'S&P 500' : 'Europe';
  const l = D.releves[0].actions.filter(a => a.marche === mk).sort((a, b) => a.baisse - b.baisse).slice(0, 8);
  $('#top-baisses').innerHTML = l.map(a => `<div class="tb">${lienTk(a.ticker)}<span class="mut">${esc(a.nom)} · ${esc(tg(a.groupe))}</span><span class="n neg">${pct(a.baisse)}</span></div>`).join('') || `<div class="empty">${t('rien')}</div>`;
}
function marche() {
  $('#graph-titre').textContent = t(region === 'us' ? 'graph_us' : 'graph_eu');
  $('#secs-titre').textContent = t(region === 'us' ? 'secteurs' : 'pays');
  topBaisses();
  if (!M) { $('#kpis').innerHTML = `<div class="empty">${t('marche_bientot')}</div>`; $('#news').innerHTML = `<div class="empty">${t('news_bientot')}</div>`; return; }
  const ind = region === 'us' ? M.indicateurs : (M.indicateurs_europe || []);
  $('#kpis').innerHTML = ind.map(k => { const taux = k.ticker === '^TNX', inv = k.ticker === '^VIX', fx = k.ticker.includes('=X');
    return `<div class="kpi1"><div class="l"><a href="https://finance.yahoo.com/quote/${encodeURIComponent(k.ticker)}/" target="_blank" rel="noopener" style="color:inherit">${esc(tg(k.nom))} ↗</a></div><div class="v">${taux ? nb(k.dernier, 2) + ' %' : nb(k.dernier, fx ? 4 : k.dernier > 100 ? 0 : 2)}</div><div class="d">${taux && k.pb_j1 != null ? `${pbs(k.pb_j1)} ${t('jour')} · ${pbs(k.pb_ytd)} ${t('annee')}` : `<span class="${inv ? cls(-k.j1) : cls(k.j1)}">${pct(k.j1)}</span> ${t('jour')} · <span class="${inv ? cls(-k.ytd) : cls(k.ytd)}">${pct(k.ytd)}</span> ${t('annee')}`}</div></div>`; }).join('');
  graphe(); secteurs(); newsListe();
  $('#top-news').innerHTML = M.nouvelles.slice(0, 5).map(nouv).join('') || `<div class="empty">${t('aucune_news')}</div>`;
  $('#marche-maj').textContent = `${t('cloture')} ${fd(M.cloture)} · ${t('maj')} ${M.maj}. ${t('source_yahoo')}`;
}

// ------------------------------------------------------------ Calendrier des résultats et test historique
function calendrier() {
  if (!CALE) { $('#calendrier').innerHTML = `<div class="empty">${t('news_bientot')}</div>`; return; }
  const fin = Date.now() + 14 * 864e5, l = CALE.resultats.filter(x => new Date(x.date + 'T12:00') <= fin);
  $('#calendrier').innerHTML = l.map(x => `<div class="tb" style="grid-template-columns:7.5em 6em minmax(0,1fr)"><span class="n" style="text-align:left">${fd(x.date)}</span>${lienTk(x.ticker)}<span class="mut">${esc(x.nom)}</span></div>`).join('') || `<p class="mut">${t('rien')}</p>`;
}
const CAT_LIB = { isolee: 'tc_isolee', delaisse: 'tc_delaisse', autre: 'tc_autre', toutes: 'test_toutes' };
function test() {
  if (!B) { $('#t-stats').innerHTML = `<div class="empty">${t('test_bientot')}</div>`; return; }
  const c = B.courbes[tMkt];
  if (c && !$('#v-test').hidden) {
    const ser = [['isolee', 'var(--sky)', ''], ['delaisse', 'var(--or)', ''], ['toutes', '#a78bfa', '4 3'], ['indice', 'var(--mut)', '4 3']].filter(([k]) => c[k])
      .map(([k, couleur, tirets]) => ({ nom: k === 'indice' ? (tMkt === 'Europe' ? 'Europe (VGK)' : 'S&P 500 (SPY)') : t(CAT_LIB[k]), couleur, tirets, valeurs: c[k] }));
    const fin = courbes('#t-chart', c.dates, ser, 9999);
    $('#t-leg').innerHTML = fin.map(s => `<b style="color:${s.couleur}">━</b> ${esc(s.nom)} <span class="${cls(s.perf)}">${pct(s.perf)}</span>`).join('<br>');
  }
  const st = B.stats.filter(s => s.marche === tMkt), H = { m1: '1M', m3: '3M', m6: '6M' };
  $('#t-stats').innerHTML = `<table><thead><tr><th>${t('test_cat')}</th><th>${t('test_h')}</th><th class="n">${t('test_n')}</th><th class="n">${t('test_rdt')}</th><th class="n">${t('test_exces')}</th><th class="n">${t('test_exces_g')}</th><th class="n">${t('test_gagnants')}</th></tr></thead><tbody>`
    + st.map(s => `<tr><td>${t(CAT_LIB[s.categorie])}</td><td>${H[s.horizon]}</td><td class="n">${s.n}</td><td class="n ${cls(s.rendement_moyen)}">${pct(s.rendement_moyen)}</td><td class="n ${cls(s.exces_median)}">${pct(s.exces_median)}</td><td class="n ${cls(s.exces_groupe_moyen)}">${pct(s.exces_groupe_moyen)}</td><td class="n">${nb(s.gagnants, 0)} %</td></tr>`).join('') + '</tbody></table>';
  const dl = B.derniers.filter(x => x.marche === tMkt).reverse();
  $('#t-derniers').innerHTML = `<table class="stack"><thead><tr><th>${t('test_date')}</th><th>${t('c_titre')}</th><th class="n">${t('c_baisse')}</th><th class="n">+1M</th><th class="n">+3M</th><th class="n">+6M</th></tr></thead><tbody>`
    + dl.map(x => `<tr><td>${fd(x.date)}</td><td>${lienTk(x.ticker)}<br><span class="mut">${esc(x.nom || '')}</span></td><td class="n neg">${pct(x.baisse)}</td><td class="n ${cls(x.r_m1)}">${pct(x.r_m1)}</td><td class="n ${cls(x.r_m3)}">${pct(x.r_m3)}</td><td class="n ${cls(x.r_m6)}">${pct(x.r_m6)}</td></tr>`).join('') + '</tbody></table>';
  $('#t-maj').textContent = `${t('maj')} ${B.maj}. ${t('non_avis')}`;
}

// ------------------------------------------------------------ « À creuser aujourd'hui » (synthese.json)
function creuser() {
  if (!SY) { $('#creuser').innerHTML = `<p class="mut">${t('creuser_bientot')}</p>`; return; }
  const mk = region === 'us' ? 'S&P 500' : 'Europe', l = SY.actions.filter(a => a.marche === mk).slice(0, 5);
  $('#creuser').innerHTML = l.map((a, i) => { const x = a.textes[LANGUE] || a.textes.fr;
    const badge = a.cdr ? `<span class="pill cad">CDR ${esc(a.cdr)} · CAD</span>` : `<span class="pill">${esc(a.devise === 'GBp' ? 'GBP' : a.devise || '')}${a.indices ? ' · ' + esc(a.indices) : ''}</span>`;
    return `<article class="card"><div class="hd"><div><span class="rk">#${i + 1} · ${esc(tg(a.groupe))} · ${t('score')} ${a.score}/100</span><h3>${lienTk(a.ticker)}</h3><span class="mut">${esc(a.nom)}</span></div>${badge}</div>
      ${['chute', 'pourquoi'].filter(k => x[k]).map(k => `<p style="margin:8px 0 0">${esc(x[k])}</p>`).join('')}
      ${a.article ? `<p style="margin:6px 0 0">📰 <a href="${esc(a.article.lien)}" target="_blank" rel="noopener">${esc(a.article.titre)}</a></p>` : ''}
      ${['valo', 'qualite', 'technique'].filter(k => x[k]).map(k => `<p class="mut" style="margin:6px 0 0">${esc(x[k])}</p>`).join('')}
      ${x.risques ? `<p style="margin:6px 0 0" class="neg">⚠️ ${esc(x.risques)}</p>` : ''}</article>`; }).join('') || `<p class="mut">${t('rien')}</p>`;
}

function toutRedessiner() { appliquerTextes(); marche(); creuser(); calendrier(); test(); releve(); histo(); secteursValo(); valo(); if (D) $('#maj').textContent = t('maj') + ' ' + D.maj; }

// ------------------------------------------------------------ Événements et chargement
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => vue(b.dataset.v)));
$('#sous-nav').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) vue(b.dataset.v); });
document.addEventListener('langue', () => setTimeout(sousNav, 0));
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { if (b.dataset.go === 'releve') $('#marche').value = region === 'us' ? 'S&P 500' : 'Europe'; releve(); histo(); vue(b.dataset.go); }));
document.querySelectorAll('#langue button').forEach(b => b.addEventListener('click', () => changerLangue(b.dataset.l)));
document.addEventListener('langue', toutRedessiner);
const seg = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); f(b); });
seg('#region', b => { region = b.dataset.r; marche(); creuser(); });
seg('#t-mkt', b => { tMkt = b.dataset.m; test(); });
seg('#plage', b => { plage = +b.dataset.p; graphe(); });
seg('#per', b => { per = b.dataset.k; secteurs(); });
$('#news-f').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; nf = b.dataset.t2; newsListe(); });
addEventListener('resize', () => { if (VUE === 'marche') graphe(); if (VUE === 'test') test(); });
$('#marche').addEventListener('change', () => { releve(); histo(); }); $('#date').addEventListener('change', releve);
['#cdr-only', '#tri', '#secteur', '#v-mkt', '#v-idx'].forEach(x => $(x).addEventListener('change', valo));

function route() {
  const m = location.hash.match(/^#fiche\/(.+)$/), g = location.hash.match(/^#modele\/(.+)$/);
  if (g) { vue('modele', true); window.ouvrirModele?.(decodeURIComponent(g[1])); }
  else if (m) { vue('fiche', true); ouvrirFiche(decodeURIComponent(m[1])); }
  else if (VUE === 'fiche' || VUE === 'modele') { const y = POS; vue(AVANT); setTimeout(() => scrollTo({ top: y }), 0); }
}
addEventListener('hashchange', route);
// Bandeau si des données ont plus de 80 heures (une étape du workflow a échoué plusieurs jours)
const VIEUX = {};
function fraicheur(nom, maj) {
  const d = new Date(String(maj || '').replace(' UTC', 'Z').replace(' ', 'T'));
  if (isNaN(d)) return; VIEUX[nom] = (Date.now() - d) / 36e5 > 80 ? d : null;
  const l = Object.entries(VIEUX).filter(([, v]) => v);
  $('#alerte-donnees').hidden = !l.length;
  $('#alerte-donnees').textContent = l.length ? t('donnees_vieilles', { l: l.map(([k, v]) => `${t(k)} (${v.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })})`).join(', ') }) : '';
}
const charger = chargerJSON;
appliquerTextes(); $('#maj').textContent = t('chargement'); marche(); valo();
charger('data.json').then(d => { D = d; fraicheur('nav_releve', d.maj); if (!d.releves.length) return;
  $('#date').innerHTML = d.releves.map(r => `<option value="${esc(r.date)}">${fd(r.date)}</option>`).join('');
  $('#maj').textContent = t('maj') + ' ' + d.maj; releve(); histo(); topBaisses(); }).catch(() => { $('#maj').textContent = ''; });
charger('valo.json').then(d => { V = d; fraicheur('nav_valo', d.maj); secteursValo(); valo(); }).catch(() => valo());
charger('marche.json').then(d => { M = d; fraicheur('nav_marche', d.maj); marche(); }).catch(() => marche());
charger('synthese.json').then(d => { SY = d; creuser(); }).catch(() => creuser());
charger('calendrier.json').then(d => { CALE = d; calendrier(); }).catch(() => calendrier());
charger('backtest.json').then(d => { B = d; test(); }).catch(() => test());
charger('fiches/index.json').then(l => { FICHES = new Set(l); releve(); histo(); valo(); topBaisses(); document.dispatchEvent(new Event('fiches')); calendrier(); test(); creuser(); }).catch(() => {});
addEventListener('load', route);
