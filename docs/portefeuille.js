// Onglet Portefeuille : saisie des positions (gardées dans ce navigateur seulement), calcul des risques
// et suggestions de diversification à partir des cours hebdomadaires de prix.json.
(() => {
const CLE = 'radar-portefeuille';
let P = null, etat = lire(), idx = new Map(), CAL = new Map();

function lire() { try { const e = JSON.parse(localStorage.getItem(CLE)); if (e && Array.isArray(e.lignes)) return e; } catch (e) {} return { base: 'EUR', lignes: [] }; }
function ecrire() { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) {} }
const msg = (s, err) => { $('#p-msg').textContent = s || ''; $('#p-msg').className = 'msg' + (err ? ' neg' : ''); };
const pc = v => v == null || isNaN(v) ? '—' : nb(v * 100, 1) + ' %';
const fiche = tk => idx.get(tk);

// --------------------------------------------------- comptes (CELIAPP, CELI, REER, non enregistré)
const COMPTES = ['celiapp', 'celi', 'reer', 'nonreg', 'crypto'];
const compteDe = l => COMPTES.includes(l.c) ? l.c : 'celiapp';
// Positions d'un compte ('tous' = tous les comptes), fusionnées par titre (quantités additionnées, prix de revient moyen pondéré)
// Crypto (compte crypto, paires -USD, FNB crypto comme ETHH) : affichée mais hors analyse par défaut ;
// l.x === false = réincluse à la main, l.x === true = exclue à la main (ex. conviction)
const FNB_CRYPTO = /^(ETHH|ETHX|ETHR|ETHY|BTCC|BTCX|BTCQ|QBTC|QETH|EBIT|FBTC|IBIT|ETHA|ETHE|GBTC|BITO|SOLQ|XRPQ)\b/;
const estCrypto = l => compteDe(l) === 'crypto' || /-USD$/.test(l.t) || FNB_CRYPTO.test(l.t);
const exclu = l => l.x === true || (l.x !== false && estCrypto(l));
window.estExclu = exclu;
window.tickersExclus = () => { try { return new Set(lire().lignes.filter(exclu).map(l => l.t)); } catch (e) { return new Set(); } };
function lignesCompte(compte, lignes) {
  const m = new Map();
  for (const l of lignes.filter(l => l.q > 0 && !exclu(l) && (compte === 'tous' || compteDe(l) === compte))) {   // l.x : hors analyse (ex. conviction)
    const x = m.get(l.t);
    if (!x) { m.set(l.t, { t: l.t, q: l.q, ...(l.pr > 0 ? { pr: l.pr } : {}), ...(l.cdr ? { cdr: true } : {}), cs: [compteDe(l)] }); continue; }
    if (!l.cdr) delete x.cdr;
    x.pr = x.pr > 0 && l.pr > 0 ? (x.pr * x.q + l.pr * l.q) / (x.q + l.q) : undefined; x.q += l.q; x.cs.push(compteDe(l));
  }
  return [...m.values()];
}
window.lienAjout = tk => 'https://github.com/olivierqc1/Finance/issues/new?title=' + encodeURIComponent('Ajouter ' + tk) + '&body=' + encodeURIComponent('Ajout automatique au site (cours sur 3 ans).');
const lienAjout = window.lienAjout;
window.lignesCompte = compte => lignesCompte(compte, lire().lignes);
// Liquidités par compte (argent disponible, pas encore investi) : { compte: { m: montant, d: devise } }
window.liquidites = compte => { const c = lire().cash || {}; return Object.entries(c).filter(([k, v]) => v && v.m > 0 && (compte === 'tous' || k === compte)).map(([k, v]) => ({ c: k, m: +v.m, d: v.d || 'CAD' })); };
const vueCompte = () => etat.vue && (etat.vue === 'tous' || COMPTES.includes(etat.vue)) ? etat.vue : 'tous';

// --------------------------------------------------- conversion de devises
function usdPar(dev, i) {               // USD pour 1 unité de la devise à la semaine i
  if (dev === 'USD') return 1;
  if (dev === 'GBp') { const g = P.change_usd.GBP; return g && g[i] != null ? g[i] / 100 : null; }
  const s = P.change_usd[dev]; return s && s[i] != null ? s[i] : null;
}
function enBase(serie, dev, base) {      // cours convertis dans la devise de référence
  return serie.map((v, i) => { if (v == null) return null; const a = usdPar(dev, i), b = usdPar(base, i); return a == null || b == null ? null : v * a / b; });
}
const dernier = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return [a[i], i]; return [null, -1]; };
const rend = a => a.map((v, i) => i && v != null && a[i - 1] != null ? v / a[i - 1] - 1 : null);
const moy = a => a.reduce((s, x) => s + x, 0) / a.length;
const cov = (a, b) => { const ma = moy(a), mb = moy(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); };

// Cours d'une position : un CDR est couvert contre le change, donc converti au taux du jour partout (sa valeur est juste, ses variations sont celles de l'action)
const CDR = tk => typeof CDR_CAD !== 'undefined' ? CDR_CAD[tk] : null;
function serieLigne(l, base) { const c = enBase(P.cours[l.t], fiche(l.t).d, base); if (!l.cdr) return c; const [v, i] = dernier(c); return P.cours[l.t].map(x => x == null || v == null ? null : x * v / P.cours[l.t][i]); }
// --------------------------------------------------- calculs
function analyser() {
  const base = etat.base, pos = lignesCompte(vueCompte(), etat.lignes).filter(l => P.cours[l.t]);
  const lignes = pos.map(l => { const f = fiche(l.t), c = serieLigne(l, base), [px, ip] = dernier(c), [natif] = dernier(P.cours[l.t]);
    return { ...l, f, c, valeur: px == null ? 0 : px * l.q, natif, gain: l.pr ? natif / l.pr - 1 : null }; });
  const total = lignes.reduce((s, l) => s + l.valeur, 0);
  lignes.forEach(l => l.w = total ? l.valeur / total : 0);
  if (lignes.length < 2 || !total) return { lignes, total };

  // Fenêtre commune : semaines où tous les titres ont un rendement
  const R = lignes.map(l => rend(l.c)), T = P.dates.length;
  const ok = [...Array(T).keys()].filter(i => i > 0 && R.every(r => r[i] != null));
  const courts = lignes.filter((l, j) => R[j].filter(v => v != null).length < 26).map(l => l.t);
  if (ok.length < 26) return { lignes, total, courts, trop_court: true };
  const X = R.map(r => ok.map(i => r[i])), w = lignes.map(l => l.w), n = ok.length;
  const S = X.map(a => X.map(b => cov(a, b)));
  const Sw = S.map(row => row.reduce((s, v, j) => s + v * w[j], 0)), vp = w.reduce((s, wi, i) => s + wi * Sw[i], 0), sp = Math.sqrt(vp);
  const rp = ok.map((_, k) => X.reduce((s, a, j) => s + w[j] * a[k], 0));
  const croiss = rp.reduce((s, r) => s * (1 + r), 1), ann = Math.pow(croiss, 52 / n) - 1, vol = sp * Math.sqrt(52);
  let pic = 1, v = 1, mdd = 0; const cumul = [1]; for (const r of rp) { v *= 1 + r; cumul.push(v); pic = Math.max(pic, v); mdd = Math.min(mdd, v / pic - 1); }
  const tri = [...rp].sort((a, b) => a - b), q = Math.max(1, Math.floor(n * 0.05)), var95 = -tri[q - 1], cvar = -moy(tri.slice(0, q));
  const beta = tk => { const s = P.reperes[tk]; if (!s) return null; const dev = tk === 'SPY' ? 'USD' : 'EUR', rb = rend(enBase(s, dev, base)); const kk = ok.map((i, k) => [rb[i], rp[k]]).filter(([b]) => b != null);
    if (kk.length < 26) return null; const a = kk.map(x => x[1]), b = kk.map(x => x[0]); return cov(a, b) / cov(b, b); };
  const sig = S.map((r, i) => Math.sqrt(r[i]));
  lignes.forEach((l, i) => { l.vol = sig[i] * Math.sqrt(52); l.risque = vp ? w[i] * Sw[i] / vp : 0; });
  const corr = S.map((r, i) => r.map((c, j) => c / (sig[i] * sig[j] || 1)));
  const neff = 1 / w.reduce((s, x) => s + x * x, 0), dr = w.reduce((s, x, i) => s + x * sig[i], 0) / sp;

  // Séries de référence (base 100) pour le graphique
  const ref = tk => { const s = P.reperes[tk]; if (!s) return null; const c = enBase(s, tk === 'SPY' ? 'USD' : 'EUR', base), i0 = ok[0] - 1; let b = c[i0]; return b ? [i0, ...ok].map(i => c[i] == null ? null : c[i] / b * 100) : null; };

  // Suggestions : ajouter 10 % d'un titre non détenu, en réduisant le reste à 90 %
  const detenus = new Set(lignes.map(l => l.t)), cand = [];
  for (const f of P.titres) {
    if (detenus.has(f.t)) continue;
    const r = rend(enBase(P.cours[f.t], f.d, base)), x = ok.map(i => r[i]);
    if (x.some(v => v == null)) continue;
    const vc = cov(x, x), cp = cov(x, rp), nv = 0.81 * vp + 2 * 0.09 * cp + 0.01 * vc;
    cand.push({ f, vol: Math.sqrt(Math.max(nv, 0) * 52), corr: cp / Math.sqrt(vc * vp) });
  }
  cand.sort((a, b) => a.vol - b.vol);
  return { lignes, total, courts, ok, n, vol, ann, sharpe: (ann - 0.03) / vol, mdd, var95, cvar, beta_us: beta('SPY'), beta_eu: beta('^STOXX'), neff, dr, corr, cumul, ref_us: ref('SPY'), ref_eu: ref('^STOXX'),
    fnb: cand.filter(c => c.f.s === 'FNB').slice(0, 5), actions: cand.filter(c => c.f.s !== 'FNB').slice(0, 5) };
}

// --------------------------------------------------- affichage
function bar2(nom, a, b, lib) { return `<div class="bar2"><span>${esc(nom)}</span><div class="trk" style="height:${b == null ? 14 : 18}px">${`<i style="left:0;width:${Math.min(100, a * 100)}%;${b == null ? '' : 'height:50%'}"></i>`}${b == null ? '' : `<i class="or" style="left:0;top:50%;width:${Math.min(100, b * 100)}%"></i>`}</div><span class="n">${lib}</span></div>`; }
function groupe(lignes, cle) { const m = new Map(); for (const l of lignes) { const k = cle(l) || 'Autre'; m.set(k, (m.get(k) || 0) + l.w); } return [...m].sort((a, b) => b[1] - a[1]); }
function rendu() {
  if (!P) { $('#p-risques').innerHTML = `<div class="empty">${t('port_bientot')}</div>`; return; }
  $('#p-base').value = etat.base;
  $('#p-mv').placeholder = etat.base;
  const A = analyser(), b = etat.base;
  const fmtV = v => nb(v, 0) + ' ' + b;
  const liq = Object.entries(etat.cash || {}).filter(([k, v]) => v && v.m > 0 && (vueCompte() === 'tous' || k === vueCompte()));
  const it = P.dates.length - 1, cash = liq.reduce((s, [, v]) => s + v.m * usdPar(v.d, it) / usdPar(b, it), 0);
  $('#p-vue').innerHTML = ['tous', ...COMPTES].map(c => `<button data-c="${c}" aria-pressed="${c === vueCompte()}">${t('cpt_' + c)}</button>`).join('');
  const brutes = etat.lignes.filter(l => P.cours[l.t] && l.q > 0 && (vueCompte() === 'tous' || compteDe(l) === vueCompte()));
  $('#p-lignes').innerHTML = brutes.map(l => { const f = fiche(l.t), [px] = dernier(enBase(P.cours[l.t], f.d, b)), [natif] = dernier(P.cours[l.t]), v = px == null ? 0 : px * l.q, g = l.pr ? natif / l.pr - 1 : null;
    const cle = esc(l.t + '|' + compteDe(l));
    return `<tr style="${exclu(l) ? 'opacity:.55' : ''}"><td>${lienTk(l.t)} <span class="pill">${t('cpt_' + compteDe(l))}</span>${exclu(l) ? ` <span class="pill res">${t(estCrypto(l) && l.x !== true ? 'hors_analyse_crypto' : 'hors_analyse')}</span>` : ''}<br><span class="mut">${esc(f.n)}</span><br><button class="lien" style="padding:0;min-height:24px;font-size:13px" data-x="${cle}">${exclu(l) ? t('inclure') : t('exclure')}</button>${CDR(l.t) ? ` · <button class="lien" style="padding:0;min-height:24px;font-size:13px" data-cdr="${cle}" aria-pressed="${!!l.cdr}">${t(l.cdr ? 'cdr_oui' : 'cdr_non')}</button>` : ''}</td><td class="n">${nb(l.q, l.q % 1 ? 2 : 0)}</td><td class="n">${nb(natif, 2)} ${esc(f.d)}</td><td class="n">${fmtV(v)}</td><td class="n">${exclu(l) ? '—' : pc(A.total ? v / A.total : 0)}</td><td class="n ${cls(g)}">${g == null ? '—' : pct(g * 100)}${resultatsProches(l.t)}</td><td><button class="btn x" data-del="${esc(l.t + '|' + compteDe(l))}" aria-label="${t('supprimer')}">✕</button></td></tr>`; }).join('');
  // total du compte, à comparer avec celui du courtier : titres analysés + hors analyse + argent disponible
  const hors = brutes.filter(exclu).reduce((s, l) => s + (dernier(enBase(P.cours[l.t], fiche(l.t).d, b))[0] || 0) * l.q, 0), lt = (n, v, g) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line)${g ? ';font-weight:700;font-size:18px' : ''}"><span style="min-width:0">${n}</span><span style="white-space:nowrap;font-variant-numeric:tabular-nums">${nb(v, 2)} ${b}</span></div>`;
  window.majTelegram?.();
  // titres saisis dont le cours n'est pas encore dans l'app : un seul lien pour tous les ajouter ; ils apparaissent d'eux-mêmes ensuite
  const att = [...new Set(etat.lignes.filter(l => !P.cours[l.t] && l.q > 0 && (vueCompte() === 'tous' || compteDe(l) === vueCompte())).map(l => l.t))];
  $('#p-total').innerHTML = `${att.length ? `<div class="alerte">${t('ca_attente', { l: esc(att.join(', ')) })} <a href="${lienAjout(att.join(' '))}" target="_blank" rel="noopener"><b>${t('ca_ajouter')}</b></a></div>` : ''}${lt(t('tot_compte', { c: t('cpt_' + vueCompte()) }), A.total + hors + cash, true)}${lt(t('tot_analyse', { n: A.lignes.length }), A.total)}${hors > 0 ? lt(t('tot_hors'), hors) : ''}${lt('💵 ' + t('tot_cash'), cash)}<p class="mut" style="font-size:13px;margin:4px 0 8px">${t('tot_note')} ${P.direct || P.maj ? t('tot_maj', { d: new Date((P.direct || P.maj).replace(' UTC', 'Z').replace(' ', 'T')).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : ''}</p>`;
  if (A.lignes.length < 2 || !A.ok) { $('#p-risques').innerHTML = `<div class="empty">${A.trop_court ? t('court') + ' ' + esc((A.courts || []).join(', ')) : t('port_vide')}</div>`; return; }

  const K = (l, v, d = '', c = '') => `<div class="kpi1"><div class="l">${l}</div><div class="v ${c}">${v}</div>${d ? `<div class="d mut">${d}</div>` : ''}</div>`;
  const kpis = K(t('k_valeur'), fmtV(A.total), t('k_valeur_d')) + K(t('k_vol'), pc(A.vol)) + K(t('k_rend', { d: P.dates[A.ok[0]].slice(0, 4) }), pc(A.ann), '', cls(A.ann)) + K(t('k_sharpe'), nb(A.sharpe, 2))
    + K(t('k_mdd'), pc(A.mdd), '', 'neg') + K(t('k_var'), pc(-A.var95), fmtV(-A.var95 * A.total) + ' · ' + t('k_var_d'), 'neg')
    + K(t('k_beta_us'), nb(A.beta_us, 2)) + K(t('k_beta_eu'), nb(A.beta_eu, 2)) + K(t('k_neff'), nb(A.neff, 1), t('k_neff_d', { n: A.lignes.length })) + K(t('k_dr'), nb(A.dr, 2), t('k_dr_d'));

  const rep = (titre, l) => `<div><h3 style="font:600 16px Outfit,Inter,sans-serif;margin:0 0 8px">${titre}</h3><div class="rows">${l.map(([k, w]) => bar2(tg(k), w, null, pc(w))).join('')}</div></div>`;
  const parCompte = new Map(); if (vueCompte() === 'tous') for (const l of etat.lignes.filter(l => P.cours[l.t] && l.q > 0)) { const f = fiche(l.t), [px] = dernier(enBase(P.cours[l.t], f.d, b)); if (px) parCompte.set(t('cpt_' + compteDe(l)), (parCompte.get(t('cpt_' + compteDe(l))) || 0) + px * l.q / A.total); }
  const repart = (parCompte.size > 1 ? rep(t('par_compte'), [...parCompte].sort((a, b) => b[1] - a[1])) : '') + rep(t('par_secteur'), groupe(A.lignes, l => l.f.s === 'FNB' ? 'FNB' : l.f.s)) + rep(t('par_pays'), groupe(A.lignes, l => l.f.p))
    + rep(t('par_devise'), groupe(A.lignes, l => l.f.d === 'GBp' ? 'GBP' : l.f.d)) + rep(t('par_classe'), groupe(A.lignes, l => l.f.c));

  const contrib = [...A.lignes].sort((a, b) => b.risque - a.risque).map(l => bar2(l.t, l.w, Math.max(0, l.risque), `${pc(l.w)}<br><span class="neg">${pc(l.risque)}</span>`)).join('');

  const top = [...A.lignes].map((l, i) => [l, i]).sort((a, b) => b[0].w - a[0].w).slice(0, 10);
  const coul = c => { const a = Math.abs(c); return c >= 0 ? `rgba(255,122,26,${(a * .85).toFixed(2)})` : `rgba(79,179,232,${(a * .85).toFixed(2)})`; };
  const heat = `<div class="scroll"><table class="heat"><tr><th></th>${top.map(([l]) => `<th>${esc(l.t)}</th>`).join('')}</tr>${top.map(([l, i]) => `<tr><th>${esc(l.t)}</th>${top.map(([, j]) => `<td style="background:${i === j ? 'var(--line)' : coul(A.corr[i][j])}">${i === j ? '' : nb(A.corr[i][j], 2)}</td>`).join('')}</tr>`).join('')}</table></div>`;

  const al = [];
  for (const l of A.lignes) { if (l.w > .2 && l.f.s !== 'FNB') al.push(t('a_pos', { t: l.t, p: pc(l.w) })); if (l.risque > 2 * l.w && l.risque > .1) al.push(t('a_risque', { t: l.t, r: pc(l.risque), p: pc(l.w) })); }
  for (const [k, w] of groupe(A.lignes, l => l.f.s)) if (w > .35 && k !== 'FNB' && k !== 'Autre') al.push(t('a_sect', { s: tg(k), p: pc(w) }));
  for (const [k, w] of groupe(A.lignes, l => l.f.p)) if (w > .6) al.push(t('a_pays', { s: tg(k), p: pc(w) }));
  const horsBase = A.lignes.filter(l => (l.f.d === 'GBp' ? 'GBP' : l.f.d) !== b).reduce((s, l) => s + l.w, 0); if (horsBase > .5) al.push(t('a_dev', { p: pc(horsBase), b }));
  for (let i = 0; i < A.lignes.length; i++) for (let j = i + 1; j < A.lignes.length; j++) if (A.corr[i][j] > .8) al.push(t('a_corr', { a: A.lignes[i].t, b: A.lignes[j].t, c: nb(A.corr[i][j], 2) }));
  // un FNB contient déjà beaucoup de titres : le nombre de positions ne dit rien quand les FNB dominent
  if (A.neff < 8 && A.lignes.filter(l => l.f.s === 'FNB').reduce((s, l) => s + l.w, 0) < .5) al.push(t('a_neff', { n: nb(A.neff, 1) }));

  const sug = l => l.map(c => `<div class="tb" style="grid-template-columns:6em minmax(0,1fr) auto"><span class="tk">${esc(c.f.t)}</span><span class="mut">${esc(c.f.n)} · ${esc(tg(c.f.p))}</span><span class="n">${pc(c.vol)}<br><span class="mut">${t('corr_port')} ${nb(c.corr, 2)}</span></span></div>`).join('');

  $('#p-risques').innerHTML = `<div class="kpis">${kpis}</div>
    <div class="grid2"><div class="panel"><div class="ph"><h2>${t('hist_port', { d: fd(P.dates[A.ok[0] - 1]) })}</h2></div><p class="mut" style="margin-top:0">${t('hist_port_d')}</p><div id="p-chart"></div><p class="mut" id="p-leg"></p></div>
      <div class="panel"><div class="ph"><h2>${t('alertes')}</h2></div>${al.length ? al.map(a => `<div class="alerte">${esc(a)}</div>`).join('') : `<p class="mut">${t('rien_signaler')}</p>`}</div></div>
    <div class="panel" style="margin-bottom:20px"><div class="ph"><h2>${t('repartition')}</h2></div><div class="two">${repart}</div></div>
    <div class="grid2"><div class="panel"><div class="ph"><h2>${t('contrib')}</h2></div><p class="mut" style="margin-top:0">${t('contrib_d')}</p><div class="rows">${contrib}</div></div>
      <div class="panel"><div class="ph"><h2>${t('correl')}</h2></div><p class="mut" style="margin-top:0">${t('correl_d')}</p>${heat}</div></div>
    <div class="panel"><div class="ph"><h2>${t('diversifier')}</h2></div><p class="mut" style="margin-top:0">${t('diversifier_d')} ${t('k_vol')} : ${pc(A.vol)}.</p>
      <div class="two"><div><h3 style="font:600 16px Outfit,Inter,sans-serif;margin:0 0 4px">${t('fnb')}</h3>${sug(A.fnb)}</div><div><h3 style="font:600 16px Outfit,Inter,sans-serif;margin:0 0 4px">${t('actions_l')}</h3>${sug(A.actions)}</div></div></div>
    <p class="mut">${t('fenetre', { n: A.n, d: fd(P.dates[A.ok[0]]), f: fd(P.dates[A.ok.at(-1)]), b })} ${A.courts && A.courts.length ? t('court') + ' ' + esc(A.courts.join(', ')) + '.' : ''} ${t('non_avis')}</p>`;

  const dts = [P.dates[A.ok[0] - 1], ...A.ok.map(i => P.dates[i])];
  const ser = [{ nom: t('leg_port'), couleur: 'var(--sky)', valeurs: A.cumul.map(v => v * 100) }];
  if (A.ref_us) ser.push({ nom: 'S&P 500', couleur: 'var(--or)', tirets: '4 3', valeurs: A.ref_us });
  if (A.ref_eu) ser.push({ nom: 'Stoxx 600', couleur: 'var(--mut)', tirets: '4 3', valeurs: A.ref_eu });
  const fin = courbes('#p-chart', dts, ser, 9999);
  $('#p-leg').innerHTML = fin.map(s => `<b style="color:${s.couleur}">━</b> ${esc(s.nom)} <span class="${cls(s.perf)}">${pct(s.perf)}</span>`).join(' &nbsp; ') + ` (${b})`;
}

const resultatsProches = tk => { const d = CAL.get(tk); if (!d) return ''; const j = (new Date(d + 'T12:00') - Date.now()) / 864e5;
  return j >= -1 && j <= 14 ? `<br><span class="pill res">${t('res_le', { d: fd(d) })}</span>` : ''; };

// --------------------------------------------------- saisie
function trouver(saisie) {
  const s = saisie.trim(); if (!s) return null;
  const tk = s.split(' — ')[0].trim().toUpperCase();
  if (idx.has(tk)) return tk;
  const l = P.titres.find(f => f.n && f.n.toLowerCase() === s.toLowerCase()); return l ? l.t : null;
}
$('#p-form').addEventListener('submit', e => {
  e.preventDefault(); if (!P) return;
  const tk = trouver($('#p-t').value), pr = parseFloat($('#p-pr').value);
  if (!tk) { const brut = $('#p-t').value.split(' — ')[0].trim().toUpperCase();
    $('#p-msg').innerHTML = esc(t('inconnu')) + ' ' + t('ajout_extra', { t: esc(brut), lien: lienAjout(brut) }); $('#p-msg').className = 'msg neg'; return; }
  // quantité, ou valeur affichée par le courtier : plus simple, et la seule façon juste pour un CDR (1 CDR n'est pas 1 action)
  const mv = parseFloat($('#p-mv').value), px = dernier(enBase(P.cours[tk], fiche(tk).d, CDR(tk) ? 'CAD' : etat.base))[0], q = mv > 0 && px ? +(mv / px).toFixed(4) : parseFloat($('#p-q').value), viaCdr = mv > 0 && !!CDR(tk);
  if (!(q > 0)) return msg(t('quantite') + ' ?', true);
  const c = $('#p-compte').value, ex = etat.lignes.find(l => l.t === tk && compteDe(l) === c);
  if (ex) { ex.q = q; ex.c = c; if (viaCdr) ex.cdr = true; if (pr > 0) ex.pr = pr; } else etat.lignes.push({ t: tk, q, c, ...(pr > 0 ? { pr } : {}), ...(viaCdr ? { cdr: true } : {}) });
  ecrire(); $('#p-form').reset(); msg(''); rendu();
});
// Utilisé par capture.js : contexte pour reconnaître les titres, puis application de ce qu'Olivier a coché
window.PORTEF = {
  lignes: c => etat.lignes.filter(l => compteDe(l) === c && l.q > 0),
  contexte: () => { const px = tk => P?.cours[tk] ? dernier(P.cours[tk])[0] : null; px.liste = P ? P.titres.map(f => f.t) : [];
    return { px, devise: tk => fiche(tk)?.d, cdr: tk => !!CDR(tk), nom: tk => fiche(tk)?.n || '', pxCad: tk => dernier(enBase(P.cours[tk], fiche(tk).d, 'CAD'))[0] }; },
  appliquer: ({ compte, lignes, cash, retirer }) => {
    const ote = new Set(retirer); etat.lignes = etat.lignes.filter(l => !(compteDe(l) === compte && ote.has(l.t)));
    for (const y of lignes) { let l = etat.lignes.find(l => l.t === y.t && compteDe(l) === compte); if (!l) etat.lignes.push(l = { t: y.t, c: compte });
      l.q = y.q; if (y.pr > 0) l.pr = +y.pr.toFixed(4); if (y.cdr) l.cdr = true; else delete l.cdr; }
    if (cash != null) { etat.cash = { ...(etat.cash || {}) }; if (cash > 0) etat.cash[compte] = { m: cash, d: 'CAD' }; else delete etat.cash[compte]; }
    etat.vue = compte; ecrire(); rendu(); },
};
$('#p-lignes').addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; const l = etat.lignes.find(l => l.t + '|' + compteDe(l) === b.dataset.x); if (l) { const ex = !exclu(l); if (ex === estCrypto(l)) delete l.x; else l.x = ex; } ecrire(); rendu(); });
$('#p-lignes').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; etat.lignes = etat.lignes.filter(l => l.t + '|' + compteDe(l) !== b.dataset.del); ecrire(); rendu(); });
$('#p-lignes').addEventListener('click', e => { const b = e.target.closest('[data-cdr]'); if (!b) return; const l = etat.lignes.find(l => l.t + '|' + compteDe(l) === b.dataset.cdr); if (l) { if (l.cdr) delete l.cdr; else l.cdr = true; } ecrire(); rendu(); });
$('#p-cash-det').addEventListener('toggle', () => { if ($('#p-cash-det').open) { if (vueCompte() !== 'tous' && vueCompte() !== 'crypto') $('#p-cash-c').value = vueCompte(); $('#p-cash-c').dispatchEvent(new Event('change')); } });
$('#p-cash-c').addEventListener('change', () => { const v = (etat.cash || {})[$('#p-cash-c').value]; $('#p-cash-m').value = v ? v.m : ''; if (v) $('#p-cash-d').value = v.d; });
$('#p-cash-form').addEventListener('submit', e => { e.preventDefault(); const c = $('#p-cash-c').value, m = +$('#p-cash-m').value;
  etat.cash = { ...(etat.cash || {}) }; if (m > 0) etat.cash[c] = { m, d: $('#p-cash-d').value }; else delete etat.cash[c]; ecrire(); rendu(); });
$('#p-vue').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; etat.vue = b.dataset.c; if (b.dataset.c !== 'tous') $('#p-compte').value = b.dataset.c; ecrire(); rendu(); });
$('#p-base').addEventListener('change', () => { etat.base = $('#p-base').value; ecrire(); rendu(); });
// Export : positions, liquidités et journal des décisions
window.exportPortefeuille = () => JSON.stringify({ ...etat, ...(window.journal ? { journal: window.journal.lire() } : {}) });
// Achat (montant > 0) ou vente (< 0) noté dans le journal : quantité et liquidités du compte mises à jour au dernier cours
window.majPosition = (c, tk, montant, dev) => { etat = lire(); const px = dernier(enBase(P.cours[tk], fiche(tk).d, dev))[0]; if (!(px > 0)) return;
  const l = etat.lignes.find(x => x.t === tk && compteDe(x) === c), q = (l ? l.q : 0) + montant / px;
  if (q * px < 1) etat.lignes = etat.lignes.filter(x => x !== l); else if (l) l.q = +q.toFixed(4); else etat.lignes.push({ t: tk, q: +q.toFixed(4), c, pr: +dernier(P.cours[tk])[0].toFixed(4), ...(CDR(tk) && dev === 'CAD' ? { cdr: true } : {}) });
  const k = (etat.cash || {})[c], i = P.dates.length - 1; if (k || montant < 0) { const d = k?.d || dev, m = (k?.m || 0) - montant * usdPar(dev, i) / usdPar(d, i); etat.cash = { ...(etat.cash || {}) }; if (m > 0.5) etat.cash[c] = { m: Math.round(m * 100) / 100, d }; else delete etat.cash[c]; }
  ecrire(); rendu(); };
$('#p-exp').addEventListener('click', () => { const s = window.exportPortefeuille(); window.journal?.sauve(); $('#p-zone').hidden = false; $('#p-json').value = s;
  (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(() => msg(t('copie'))).catch(() => { $('#p-json').select(); }); });
$('#p-imp').addEventListener('click', () => { $('#p-zone').hidden = false; $('#p-json').value = ''; $('#p-json').focus(); });
$('#p-ok').addEventListener('click', () => { try { const e = JSON.parse($('#p-json').value); if (!Array.isArray(e.lignes)) throw 0;
  etat = { base: ['EUR', 'CAD', 'USD'].includes(e.base) ? e.base : 'EUR', ...(e.cash && typeof e.cash === 'object' ? { cash: e.cash } : {}), lignes: e.lignes.filter(l => l && typeof l.t === 'string' && l.q > 0).map(l => ({ t: l.t, q: +l.q, c: COMPTES.includes(l.c) ? l.c : 'celiapp', ...(l.pr > 0 ? { pr: +l.pr } : {}), ...(l.cdr ? { cdr: true } : {}), ...(l.x === true ? { x: true } : l.x === false ? { x: false } : {}) })) };
  if (e.journal && window.journal) window.journal.importer(e.journal);
  ecrire(); $('#p-zone').hidden = true; msg(t('import_ok')); rendu(); } catch (err) { msg(t('import_err'), true); } });
$('#p-ex').addEventListener('click', () => { etat = { base: 'EUR', lignes: [{ t: 'VFV.TO', q: 40 }, { t: 'SAN.MC', q: 300 }, { t: 'ITX.MC', q: 40 }, { t: 'IBE.MC', q: 100 }, { t: 'ASML.AS', q: 3 }, { t: 'INTU', q: 4 }, { t: 'LULU', q: 10 }, { t: 'IWDA.AS', q: 30 }].filter(l => P && P.cours[l.t]) }; ecrire(); rendu(); });
$('#p-vider').addEventListener('click', () => { if (confirm(t('confirmer_vider'))) { etat = { base: etat.base, ...(etat.cash ? { cash: etat.cash } : {}), lignes: etat.lignes.filter(l => vueCompte() !== 'tous' && compteDe(l) !== vueCompte()) }; ecrire(); rendu(); } });
document.addEventListener('langue', rendu);
document.addEventListener('fiches', rendu);
addEventListener('resize', () => { if (!$('#v-port').hidden && P) rendu(); });

chargerJSON('calendrier.json').then(c => { if (c) { CAL = new Map(c.resultats.map(x => [x.ticker, x.date])); if (P) rendu(); } }).catch(() => {});
chargerJSON('prix.json').then(d => {
  P = d; idx = new Map(d.titres.map(f => [f.t, f]));
  $('#p-liste').innerHTML = d.titres.map(f => `<option value="${esc(f.t)} — ${esc(f.n || '')}"></option>`).join('');
  rendu();
}).catch(() => rendu());
})();
