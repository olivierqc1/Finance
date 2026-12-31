// Accueil guidé : 1) ton risque, 2) ton portefeuille, 3) ce qui a changé, 4) des idées chiffrées, 5) le simulateur.
// Tout vient du simulateur de l'onglet Économétrie (window.SIMU) : une seule source de calcul, donc jamais deux réponses différentes.
(() => {
let S = null, MEMO = null, CHARGE = false, REGLES = false;
const pc = (v, d = 1) => v == null || isNaN(v) ? '—' : nb(v * 100, d) + ' %', sg = (v, d = 1) => (v >= 0 ? '+' : '−') + nb(Math.abs(v) * 100, d);
const z = () => $('#accueil'), CR = 'radar-repere';
const reperes = () => { try { return JSON.parse(localStorage.getItem(CR)) || {}; } catch (e) { return {}; } };
const garder = () => { try { const r = reperes(); r[S.compte] = { d: new Date().toISOString().slice(0, 10), s: S.q0.s, p: S.signature, w: Object.fromEntries(S.lignes.map(l => [l.t, l.w])) }; localStorage.setItem(CR, JSON.stringify(r)); } catch (e) {} };
const panneau = (n, titre, corps, id = '') => `<div class="panel" style="margin-bottom:16px"${id ? ` id="${id}"` : ''}><div class="ph"><h2>${n ? `<span class="num">${n}</span> ` : ''}${titre}</h2></div>${corps}</div>`;
const barre = (nom, v, max, txt, coul) => `<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><span>${nom}</span><b class="n">${txt}</b></div><div style="height:8px;border-radius:99px;background:var(--line)"><div style="height:8px;border-radius:99px;width:${Math.max(2, Math.min(100, v / max * 100))}%;background:var(${coul})"></div></div></div>`;
function vide() {
  return `<div class="panel" style="margin-bottom:16px"><h2 style="margin-bottom:10px">${t('ac_v_titre')}</h2><p style="margin-top:0">${t('ac_v_txt')}</p>
    <ol style="padding-inline-start:1.2em;margin:0 0 16px">${[1, 2, 3].map(i => `<li style="margin:6px 0">${t('ac_v_' + i)}</li>`).join('')}</ol>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-ac="port">${t('ac_entrer')}</button><button class="btn sec" data-ac="exemple">${t('ac_exemple')}</button></div>
    <p class="mut" style="margin-bottom:0">${t('ac_prive')}</p></div>`;
}
function alerteTxt(a) {
  const p = a.p, f = { cours: () => ({ r: sg(p.r), imp: sg(p.imp) }), resultats: () => ({ j: p.j, d: fd(p.d) }), evenement: () => ({ type: t('ac_evt_' + p.type), d: fd(p.d) }), poids: () => ({ w: pc(p.w, 0), m: pc(p.m, 0) }), cher: () => ({ p: nb(p.p, 0) }),
    cible: () => ({ r: sg(p.r, 0) }), plus_cher: () => ({ d: nb(p.d, 0) }), moins_cher: () => ({ d: nb(Math.abs(p.d), 0) }), facteur: () => ({ f: t('f_' + p.f), r: sg(p.r), b: nb(p.b, 2), imp: sg(p.imp) }), agite: () => ({ a: pc(p.a), z: pc(p.z) }),
    risque: () => ({ a: pc(p.a), z: pc(p.z), d: fd(p.d) }), derive: () => ({ a: pc(p.a, 0), z: pc(p.z, 0), d: fd(p.d) }) }[a.k];
  return t('al_' + a.k, f ? f() : {});
}
// Test sur le passé (signaux.py) : seulement les signaux de cours ; seuil strict |t| ≥ 3 car 18 essais
let SIG = null;
const signauxTxt = () => { if (!SIG) return ''; const h = '26';
  return `<h3 style="font-size:15px;margin:12px 0 4px">${t('si_titre')}</h3><p>${t('si_txt', { n: SIG.titres, d: SIG.debut.slice(0, 4) })}</p>${Object.entries(SIG.signaux).filter(([, x]) => x[h]).sort((a, b) => b[1][h].t - a[1][h].t).map(([k, x]) => { const y = x[h], a = Math.abs(y.t);
    return `<div style="border-top:1px solid var(--line);padding:6px 0"><b>${t('si_' + k)}</b><br><span class="mut" style="font-size:14px">${(y.m > 0 ? '+' : '−') + nb(Math.abs(y.m), 1)} pt · t = ${nb(y.t, 1)} · ${t(a >= 3 ? 'si_solide' : a >= 2 ? 'si_faible' : 'si_rien')}</span></div>`; }).join('')}${['secteur', 'sommet'].every(k => !(SIG.signaux[k]?.[h]?.t >= 2)) ? `<p style="margin-top:8px">${t('si_lecon')}</p>` : ''}<p class="mut" style="font-size:13px">${t('si_limites')}</p>`; };
// Ventes proposées (docs/ventes.js) : quoi, dans quel compte, pourquoi, effet sur l'impôt, puis où mettre l'argent
function ventesHtml(lien) {
  const V = window.SIMU.ventes(); if (!V) return '';
  const { plan: p, gardes, front } = V, arg = v => nb(Math.abs(v), 0) + ' ' + S.base, cp = c => `<b>${t('cpt_' + c)}</b>`;
  const garde = gardes.length ? `<p class="mut" style="font-size:13px">${t('ve_gardes')} ${gardes.map(tk => `<b>${esc(tk)}</b> <button class="lien" data-degarder="${esc(tk)}" style="font-size:13px">${t('ec_remettre')}</button>`).join(' · ')}</p>` : '';
  const titre = `<h3 style="margin:0 0 4px;font-size:16px">${t('ve_titre')}</h3>`;
  if (!p) return titre + `<p style="margin-top:0">${t('ve_rien')}</p>` + garde;
  const raison = (r, x) => t('ve_r_' + r, { d: nb(x.decote ?? 0, 0), p: nb(x.pot ?? 0, 0), w: pc(x.w), ri: pc(x.risque, 0) });
  const fisc = l => l.c !== 'nonreg' ? t('ve_f_abri') : l.g == null ? t('ve_f_inconnu') : l.gain > 0 ? t('ve_f_gain', { g: arg(l.gain) }) : t('ve_f_perte', { g: arg(l.gain) });
  const cartes = p.ventes.map(x => `<div style="border-top:1px solid var(--line);padding:12px 0"><div style="display:flex;justify-content:space-between;gap:8px"><b>${t(x.v >= x.w - 1e-6 ? 've_tout' : 've_partie', { t: esc(x.t) })}</b><b class="neg">${arg(x.v * S.T0)}</b></div>
      <div style="font-size:14px"><b>${t('sm_part', { a: pc(x.w), z: pc(x.w - x.v) })}</b></div>
      <ul style="margin:4px 0;padding-inline-start:1.2em;font-size:14px">${x.raisons.map(r => `<li>${raison(r, x)}</li>`).join('')}${x.analystes != null && x.an_n ? `<li class="mut">${t('ve_analystes', { n: x.an_n, m: sg(x.analystes / 100, 0) })}</li>` : ''}</ul>
      ${x.lots.map(l => `<div style="font-size:14px">${cp(l.c)} : ${arg(l.v)}. ${fisc(l)}</div>`).join('')}
      <div style="margin-top:4px">${lien(x.t, t('gr_lien') + ' →')} · <button class="lien" data-garder="${esc(x.t)}" style="font-size:14px">${t('ve_garder')}</button></div></div>`).join('');
  const ou = Object.entries(p.achats).map(([c, l]) => `<li>${cp(c)} : ${l.map(a => `${lien(a.t, esc(a.t))}${CDR_CAD[a.t] ? ' (★ CDR)' : S.lignes.some(x => x.t === a.t && !x.action) || S.options.some(o => o.tk === a.t && !o.action) ? '' : ' (★)'} ${arg(a.v)}`).join(', ')}</li>`).join('');
  const f = p.fisc, d = VENTES.limite(new Date()), nonreg = p.ventes.some(x => x.lots.some(l => l.c === 'nonreg')), perte = p.ventes.filter(x => x.lots.some(l => l.c === 'nonreg' && l.gain < 0)).map(x => esc(x.t));
  const impot = !nonreg ? `<p>${t('ve_i_abri')}</p>` : `<p>${f.inconnus.length ? t('ve_i_inconnu', { l: f.inconnus.map(esc).join(', ') }) + ' ' : ''}${f.net > 1 ? t('ve_i_gain', { g: arg(f.net), m: arg(f.net / 2), i: arg(f.impot), x: nb(V.taux, 0) }) : f.net < -1 ? t('ve_i_perte', { g: arg(f.net) }) : f.inconnus.length ? '' : t('ve_i_zero')}</p>
      ${perte.length ? `<p>${t('ve_i_31', { l: perte.join(', ') })}</p>` : ''}${d ? `<p><b>${t(d.passe ? 've_i_apres' : 've_i_limite', { d: fd(d.jour), a: d.an })}</b></p>` : ''}`;
  return titre + `<p class="mut" style="margin:0 0 8px;font-size:14px">${t('ve_intro')}</p>${cartes}
    <div style="border:1px solid var(--line);border-radius:10px;padding:12px;margin:4px 0"><b>${t('ve_ou')}</b><ul style="margin:4px 0;padding-inline-start:1.2em">${ou}</ul>
      ${Object.entries(p.achats).map(([c, l]) => { const h = window.SIMU.change(p.ventes.flatMap(x => x.lots.filter(y => y.c === c).map(y => ({ tk: x.t, v: Math.abs(y.v) }))), l.map(a => ({ tk: a.t, v: a.v })), c); return h ? cp(c) + h : ''; }).join('')}
      <p style="margin:8px 0 0"><b>${t('ve_effet', { s0: pc(p.q0.s), s1: pc(p.q.s), r0: pc(p.q0.r), r1: pc(p.q.r) })}</b><br><span class="mut" style="font-size:13px">${t('sm_decomp', { r: pc(p.q.r), f: pc(S.rf), p: pc(p.q.r - S.rf) })}</span> ${t(p.q0.s - p.q.s >= 0.005 && p.q.r - p.q0.r >= 0.002 ? 've_deux' : p.q0.s - p.q.s < 0.005 && p.dsh < 0.02 ? 've_minime' : p.q.r >= p.q0.r - 5e-4 ? 've_pareil' : 've_prudent')}</p>
      ${front ? `<p style="margin:8px 0 0">${t(front.a < 0.002 ? 've_front_ok' : 've_front', { a: nb(front.a * 100, 1), z: nb(front.z * 100, 1) })}${front.gauche ? ' ' + t('ve_gauche') : ''}</p>${front.svg}` : ''}</div>
    <h4 style="margin:12px 0 0;font-size:15px">${t('ve_impot')}</h4><div style="font-size:14px">${impot}<p class="mut" style="font-size:13px">${t('ve_i_note')}</p></div>${garde}`;
}
function rendu() {
  if (!z() || $('#v-accueil').hidden) return;
  if (!window.lignesCompte('tous').length) { z().innerHTML = vide(); return; }
  if (!S) { z().innerHTML = panneau('', t('ac_calcul'), `<p class="mut">${t(CHARGE ? 'ac_court' : 'chargement')}</p><button class="btn sec" data-ac="port">${t('ac_modifier')}</button>`); return; }
  const arg = v => nb(Math.abs(v), 0) + ' ' + S.base, ex = S.q0;
  if (reperes()[S.compte]?.p !== S.signature) garder();   // titres ajoutés, achetés ou vendus : le point de repère repart, sinon l'app prend une saisie pour un mouvement
  const rep = reperes()[S.compte];
  // 1. risque, en premier : chiffre du portefeuille, risque de chaque titre seul contre risque de l'ensemble, liens vers les régressions
  const lien = (tk, txt) => `<a href="#modele/${encodeURIComponent(tk)}" style="font-weight:600">${txt}</a>`;
  const seuls = S.lignes.reduce((a, l) => a + l.w * l.vol, 0) / S.lignes.reduce((a, l) => a + l.w, 0), tri = [...S.lignes].sort((a, b) => b.risque - a.risque), mx = Math.max(...tri.map(x => x.risque), 0.01);
  const sens = S.facteurs.filter(f => Math.abs(f.b) >= 0.05), chiffre = (v, txt, c = '') => `<div style="flex:1 1 0;min-width:0;border:1px solid var(--line);border-radius:10px;padding:10px"><div class="n" style="text-align:left;font-size:20px;font-weight:700${c}">${v}</div><div class="mut" style="font-size:12px;line-height:1.3;overflow-wrap:anywhere">${txt}</div></div>`;
  const h1 = `${S.comptes.length > 1 ? `<label class="chk">${t('compte')} <select id="ac-compte">${['tous', ...S.comptes].map(c => `<option value="${c}" ${c === S.compte ? 'selected' : ''}>${t('cpt_' + c)}</option>`).join('')}</select></label>` : ''}
    <div style="font-size:44px;font-weight:700;line-height:1.1;margin:4px 0" id="ac-risque-n">± ${pc(ex.s)}</div>
    <p style="margin:0 0 12px">${t('ac_risque', { m: arg(ex.s * S.T0), v: arg(S.T0) })}</p>
    <div style="display:flex;gap:8px">${chiffre(pc(seuls), t('ac_seuls'))}${chiffre('−' + nb((seuls - ex.s) * 100, 1) + ' pt', t('ac_divers'), ';color:var(--up)')}${chiffre(pc(ex.s), t('ac_ensemble'))}</div>
    <p style="margin:12px 0">${t('ac_marche', { m: nb(S.r2 * 100, 0), r: nb(100 - S.r2 * 100, 0) })} ${t('ac_krach', { m: arg(0.2 * S.beta * S.T0), p: pc(0.2 * S.beta, 0), b: nb(S.beta, 2) })}</p>
    <p style="margin:0 0 4px">${lien('portefeuille', t('ac_lien_port') + ' →')}</p>
    <h3 style="margin:16px 0 4px;font-size:16px">${t('ac_dou')}</h3>${tri.map(x => barre(lien(x.t, esc(x.t)), Math.max(0, x.risque), mx, t('ac_part', { p: pc(x.risque, 0) }), x.risque > x.w * 1.3 ? '--or' : '--sky') + `<div class="mut" style="font-size:13px;margin-top:-4px">${t('ac_seul_l', { w: pc(x.w, 0), v: pc(x.vol, 0), b: nb(x.b, 2) })}</div>`).join('')}<p class="mut" style="margin:8px 0 0;font-size:13px">${t('ac_dou_txt')}</p>
    ${sens.length ? `<details class="aide" style="margin-top:12px"><summary>${t('ac_sens')}</summary><ul style="margin:0;padding-inline-start:1.2em">${sens.map(f => `<li>${t(f.b > 0 ? 'ac_sens_p' : 'ac_sens_n', { f: t('f_' + f.k), x: nb(Math.abs(f.b), 2) })}</li>`).join('')}</ul></details>` : ''}`;
  // 2. portefeuille et place sur la frontière
  const g = S.front, fr = g ? (g.dr >= 0.002 || g.ds >= 0.004 ? t('ac_front', { r: nb(g.dr * 100, 1), s: nb(g.ds * 100, 1) }) : t('ac_front_ok')) : '';
  const h2 = `<p style="margin:0 0 4px;font-size:20px"><b>${arg(S.T0)}</b> <span class="mut">${t('ac_titres', { n: S.lignes.length, c: t('cpt_' + S.compte) })}</span></p>
    <p style="margin:0 0 12px">${S.cash > 0 ? t('ac_cash', { m: arg(S.cash) }) : t('ac_sans_cash')}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-ac="capture">${t('ca_bouton')}</button><button class="btn sec" data-ac="port">${t('ac_modifier')}</button></div>
    <p style="border-top:1px solid var(--line);padding-top:12px;margin:14px 0 0"><b>${t('ac_front_titre')}</b> ${fr}</p>`;
  // 3. changements
  const AL = ALERTES.calculer({ lignes: S.lignes, valo: S.valo, memoire: MEMO, resultats: S.resultats, evenements: S.evenements, aujourdhui: new Date().toISOString().slice(0, 10), facteurs: S.facteurs, risque: ex.s, repere: rep, vol: S.vol, max: window.SIMU.regles().max });
  const ic = ['●', '●', '○'], cl = ['--rouge', '--or', '--mut'];
  const h3 = (AL.length ? AL.slice(0, 8).map(a => `<div style="border-top:1px solid var(--line);padding:10px 0;display:flex;gap:10px"><span style="color:var(${cl[a.niv]})" aria-label="${t('ac_niv' + a.niv)}">${ic[a.niv]}</span><div>${a.tk ? `<b>${esc(a.tk)}</b> ` : ''}${alerteTxt(a)}</div></div>`).join('') : `<p style="margin-top:0">${t('ac_rien')}</p>`)
    + `<p class="mut" style="margin:8px 0 0;font-size:13px">${t('ac_repere', { d: fd(rep.d) })} <button class="lien" data-ac="repere" style="font-size:13px">${t('ac_repere_btn')}</button>${MEMO && MEMO.dates.length < 2 ? ' ' + t('ac_memo_debut') : ''}</p>`;
  // 4. idées : la meilleure action, puis la meilleure baisse de risque, puis la suivante ; une phrase chiffrée chacune
  const O = S.options.filter(o => o.g !== 'autre'), act = O.filter(o => o.action).sort((a, b) => !!b.et - !!a.et || b.dsh - a.dsh), ris = O.filter(o => o.ds < -0.002).sort((a, b) => (b.dr - b.ds * 0.3) - (a.dr - a.ds * 0.3));
  const id = [...new Set([act[0], ris.find(o => o !== act[0]), act[1], ...O.filter(o => o.dsh > 0)].filter(Boolean))].slice(0, 3);
  const h4 = id.map(o => `<div style="border-top:1px solid var(--line);padding:12px 0"><div><b>${esc(o.nom || o.tk)}</b> <span class="mut">${esc(o.tk)} · ${t('ac_t_' + (o.et ? 'et' : o.raison ? 'presque' : o.action ? 'rond' : 'fnb'))}</span></div>
      <p style="margin:4px 0 8px">${t('sm_phrase', { m: arg(o.m), p: pc(o.dose, 0), tk: esc(o.tk), s0: pc(ex.s), s1: pc(ex.s + o.ds), r0: pc(ex.r), r1: pc(ex.r + o.dr) })}</p>${o.resume || `<div>${lien(o.tk, t('gr_lien') + ' →')}</div>`}<button class="btn sec" data-voir-sim="${esc(o.tk)}">${t('ac_voir')}</button></div>`).join('') || `<p style="margin-top:0">${t('ac_pas_idee')}</p>`;
  const h5 = `<p style="margin-top:0">${t('ac_sim_txt')}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-ac="optimiser">${t('ac_optimiser')}</button><button class="btn sec" data-ac="sim">${t('ac_libre')}</button></div>`;
  // fiabilité des prédictions
  const q = MEMO?.qualite || {}, h = Object.keys(q)[0];
  const h6 = !MEMO ? '' : `<details class="aide"><summary>${t('ac_fiab')}</summary><p>${h ? Object.entries(q[h]).map(([m, x]) => t('ac_fiab_l', { m: t('ac_m_' + m), ic: nb(x.ic, 2), h: +h, v: t(x.t == null || Math.abs(x.t) < 2 ? 'ac_fiab_ns' : x.ic > 0 ? 'ac_fiab_oui' : 'ac_fiab_non') })).join('<br>') : t('ac_fiab_attente', { n: Object.keys(MEMO.t).length, d: fd(MEMO.premiere_mesure) })}</p>${signauxTxt()}</details>`;
  // mes règles : appliquées à toutes les idées et à l'optimiseur, pour le compte choisi
  const r = window.SIMU.regles(), coche = k => `<label class="chk" style="display:flex;min-height:36px"><input type="checkbox" data-regle="${k}" ${r[k] ? 'checked' : ''}> ${t('rg_' + k)}</label>`, choixR = (k, l, v) => `<label class="chk" style="display:flex;justify-content:space-between;margin:8px 0">${t('rg_' + k)} <select data-regle="${k}">${l.map(([x, n]) => `<option value="${x}" ${String(x) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const h0 = `<details class="aide" id="ac-regles"${REGLES ? ' open' : ''}><summary>${t('rg_titre', { c: t('cpt_' + S.compte) })}</summary><p>${t('rg_txt')}</p><b>${t('rg_bourses')}</b>${['ca', 'ny', 'eu'].map(coche).join('')}<b>USD</b>${coche('usd')}<b>ESG</b>${coche('esg')}
    ${choixR('max', [0.05, 0.1, 0.15].map(x => [x, pc(x, 0)]), r.max)}${choixR('objectif', ['', 'prudent', 'equilibre', 'croissance'].map(x => [x, t('ob_' + (x || 'aucun'))]), r.objectif)}
    <label class="chk" style="display:flex;justify-content:space-between;margin:8px 0">${t('rg_rf')} <span><input type="number" data-regle="rf" step="0.1" min="0" max="15" value="${esc(r.rf)}" style="width:5em"> %</span></label>
    ${S.compte === 'tous' || S.compte === 'nonreg' ? `<label class="chk" style="display:flex;justify-content:space-between;margin:8px 0">${t('rg_impot')} <span><input type="number" data-regle="impot" step="1" min="0" max="60" value="${esc(r.impot)}" style="width:5em"> %</span></label>` : ''}</details>`;
  z().innerHTML = panneau(1, t('ac_1'), h1, 'ac-risque') + panneau(2, t('ac_2'), h2) + h0 + panneau(3, t('ac_3'), h3, 'ac-alertes') + panneau(4, t('ac_4'), ventesHtml(lien) + `<h3 style="margin:20px 0 4px;font-size:16px">${t('ve_acheter_titre')}</h3>` + h4, 'ac-idees') + panneau(5, t('ac_5'), h5) + h6 + `<p class="alerte">${t('sm_note')}</p>`;
}
document.addEventListener('click', e => { const q = s => e.target.closest(s); let b;
  if (b = q('[data-ac]')) { const a = b.dataset.ac;
    if (a === 'port') vue('port'); else if (a === 'capture') { vue('port'); $('#p-capt').click(); } else if (a === 'exemple') { $('#p-ex').click(); S = null; vue('accueil'); }
    else if (a === 'repere') { garder(); rendu(); }
    else if (a === 'sim' || a === 'optimiser') { vue('eco'); window.SIMU.ouvrir(null, a === 'optimiser'); } }
  else if (b = q('[data-garder],[data-degarder]')) window.SIMU.garder(b.dataset.garder || b.dataset.degarder, !!b.dataset.garder);
  else if (b = q('[data-voir-sim]')) { const tk = b.dataset.voirSim; vue('eco'); window.SIMU.ouvrir(tk, false); } });
document.addEventListener('change', e => { const k = e.target.dataset?.regle; if (k) { const x = e.target, v = x.type === 'checkbox' ? x.checked : k === 'max' || k === 'impot' ? +x.value : x.value; if (k === 'impot' && !(x.value !== '' && +x.value >= 0 && +x.value <= 60)) return; if (k === 'rf' && !(x.value !== '' && +x.value >= 0 && +x.value <= 15)) return; REGLES = true; window.SIMU.definir(k, v); return; }
  if (e.target.id === 'ac-compte') { const c = $('#e-compte'); c.value = e.target.value; c.dispatchEvent(new Event('change')); } });
document.addEventListener('simu', () => { S = window.SIMU.lire(); CHARGE = true; rendu(); });
document.addEventListener('vue', e => { if (e.detail === 'accueil') rendu(); });
document.addEventListener('langue', () => setTimeout(rendu, 0));
chargerJSON('signaux.json').then(x => { SIG = x?.signaux ? x : null; rendu(); }).catch(() => {});
chargerJSON('memoire.json').then(m => { MEMO = m; rendu(); }).catch(() => {});
rendu();
})();
