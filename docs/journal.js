// Journal des décisions : chaque achat ou vente noté avec sa raison, puis comparé à XEQT acheté (ou gardé) le même jour.
// Gardé dans ce navigateur (localStorage 'radar-journal'), joint à l'export du portefeuille. JOURNAL.calculer() est pur et testé.
const JOURNAL = (() => {
const REF = 'XEQT.TO', MIN = 10;                                          // en dessous de 10 achats ou d'un an : aucune conclusion
const conv = (P, dev, i) => dev === 'USD' ? 1 : dev === 'GBp' ? (P.change_usd.GBP?.[i] ?? null) / 100 : P.change_usd[dev]?.[i] ?? null;
// Rendement d'un titre entre deux semaines, converti en `base` ; un CDR (cad = true) est couvert : pas d'effet de change
function rendement(P, tk, dev, i0, i1, base) {
  const c = P.cours[tk]; if (!c || c[i0] == null || c[i1] == null) return null;
  const f = i => dev === base ? 1 : conv(P, dev, i) / conv(P, base, i), a = f(i0), b = f(i1);
  return a > 0 && b > 0 ? c[i1] * b / (c[i0] * a) - 1 : null;
}
// entrees : { id, d, t, sens: 'achat'|'vente', m: montant dans `base`, pot, et }. devise(t) = devise dans laquelle le titre est détenu
function calculer(entrees, P, devise, base = 'CAD') {
  const fin = P.dates.length - 1, avant = d => { let i = -1; while (i < fin && P.dates[i + 1] <= d) i++; return i; };
  const l = entrees.map(e => { const i0 = avant(e.d), sem = i0 < 0 ? null : fin - i0;
    if (sem == null || !P.cours[e.t]) return { ...e, etat: 'absent' };
    if (sem < 1) return { ...e, etat: 'tot', sem };
    const r = rendement(P, e.t, devise(e.t), i0, fin, base), x = rendement(P, REF, 'CAD', i0, fin, base);
    if (r == null || x == null) return { ...e, etat: 'absent' };
    const ecart = e.sens === 'vente' ? x - r : r - x;                     // une vente est bonne si le titre a ensuite fait moins bien que XEQT
    return { ...e, etat: 'ok', sem, r, x, ecart, gain: ecart * e.m }; }).sort((a, b) => b.d.localeCompare(a.d) || b.id - a.id);
  const ok = l.filter(e => e.etat === 'ok' && e.t !== REF), so = (a, f) => a.reduce((s, v) => s + f(v), 0), m = so(ok, e => e.m);
  const age = ok.length ? so(ok, e => e.sem) / ok.length : 0;
  return { l, bilan: ok.length ? { n: ok.length, m, gain: so(ok, e => e.gain), ecart: m ? so(ok, e => e.gain) / m : 0, battu: ok.filter(e => e.ecart > 0).length, age, assez: ok.length >= MIN && age >= 52 } : null };
}
const fusion = (a, b) => [...new Map([...a, ...b].map(e => [e.id, e])).values()];
const propre = l => (Array.isArray(l) ? l : []).filter(e => e && typeof e.t === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.d) && e.m > 0).map(e => ({ id: +e.id || Date.parse(e.d), d: e.d, t: e.t, sens: e.sens === 'vente' ? 'vente' : 'achat', m: +e.m, dev: ['CAD', 'EUR', 'USD'].includes(e.dev) ? e.dev : 'CAD', c: String(e.c || 'celiapp'), k: String(e.k || 'autre').slice(0, 20), n: String(e.n || '').slice(0, 300), ...(isFinite(e.pot) && e.pot != null ? { pot: +e.pot } : {}), ...(e.et ? { et: true } : {}) }));
return { calculer, fusion, propre, conv, REF };
})();
if (typeof module !== 'undefined') module.exports = JOURNAL;

if (typeof document !== 'undefined') (() => {
const CLE = 'radar-journal', CS = 'radar-sauve', R = { achat: ['valeur', 'risque', 'divers', 'conviction', 'autre'], vente: ['cher', 'risque', 'divers', 'argent', 'autre'] }, RAISONS = [...R.achat, ...R.vente];
let P = null, OUVERT = false, PRE = null, MSG = '';
const lire = () => { try { return JOURNAL.propre(JSON.parse(localStorage.getItem(CLE))); } catch (e) { return []; } };
const ecrire = l => { try { localStorage.setItem(CLE, JSON.stringify(l)); return true; } catch (e) { return false; } };
window.journal = { lire, importer: l => ecrire(JOURNAL.fusion(lire(), JOURNAL.propre(l))), sauve: () => { try { localStorage.setItem(CS, new Date().toISOString().slice(0, 10)); } catch (e) {} rendu(); } };
const auj = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pcs = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nb(Math.abs(v) * 100, 1) + ' %', z = () => $('#journal');
function rendu() {
  if (!z() || !P) return; const L = lire(), pos = window.lignesCompte('tous').length;
  if (!pos && !L.length) { z().innerHTML = ''; return; }
  const dv = tk => window.SIMU?.devise(tk) || P.titres.find(f => f.t === tk)?.d || 'CAD', enCad = e => { const i = P.dates.length - 1; return e.dev === 'CAD' ? e.m : e.m * JOURNAL.conv(P, e.dev, i) / JOURNAL.conv(P, 'CAD', i); };
  const { l, bilan: b } = JOURNAL.calculer(L.map(e => ({ ...e, m0: e.m, m: enCad(e) })), P, dv), ch = 'style="font:inherit;min-height:44px;width:100%;box-sizing:border-box;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:inherit"', cad = v => (v < 0 ? '−' : '+') + nb(Math.abs(v), 0) + ' CAD';
  const lab = (k, x) => `<label style="display:block;margin:8px 0"><span class="mut" style="font-size:13px">${t(k)}</span>${x}</label>`, sel = (id, o, v) => `<select id="${id}" ${ch}>${o.map(([a, n]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const p = PRE || {}, cpt = p.c || (window.SIMU?.lire()?.compte !== 'tous' && window.SIMU?.lire()?.compte) || 'celiapp';
  const form = !OUVERT ? `<button class="btn" data-j="ouvrir" style="margin-bottom:12px">${t('jo_noter')}</button>` : `<form id="jo-form">
      ${lab('jo_sens', sel('jo-sens', [['achat', t('sm_acheter')], ['vente', t('sm_vendre')]], p.sens || 'achat'))}${lab('jo_titre', `<input type="text" id="jo-t" list="p-liste" autocomplete="off" required value="${esc(p.t || '')}" ${ch}>`)}
      <div style="display:flex;gap:8px"><div style="flex:2 1 0">${lab('jo_montant', `<input type="number" id="jo-m" min="1" step="any" inputmode="decimal" required value="${p.m || ''}" ${ch}>`)}</div><div style="flex:1 1 0">${lab('jo_devise', sel('jo-dev', ['CAD', 'EUR', 'USD'].map(x => [x, x]), p.dev || 'CAD'))}</div></div>
      ${lab('jo_date', `<input type="date" id="jo-d" required max="${auj()}" value="${p.d || auj()}" ${ch}>`)}${lab('compte', sel('jo-c', ['celiapp', 'celi', 'reer', 'nonreg'].map(c => [c, t('cpt_' + c)]), cpt))}
      ${lab('jo_raison', sel('jo-k', R[p.sens || 'achat'].map(k => [k, t('jo_k_' + k)]), p.k))}${lab('jo_note', `<input type="text" id="jo-n" maxlength="300" placeholder="${t('jo_note_ex')}" value="${esc(p.n || '')}" ${ch}>`)}
      <label class="chk" style="display:flex;margin:8px 0"><input type="checkbox" id="jo-port"> ${t('jo_port')}</label>
      <div style="display:flex;gap:8px"><button class="btn" type="submit">${t('jo_enregistrer')}</button><button class="btn sec" type="button" data-j="fermer">${t('jo_annuler')}</button></div></form>`;
  const ligne = e => `<div style="border-top:1px solid var(--line);padding:10px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span><b>${t(e.sens === 'vente' ? 'jo_vendu' : 'jo_achete')} <a href="#modele/${encodeURIComponent(e.t)}">${esc(e.t)}</a></b> <span class="mut">${nb(e.m0, 0)} ${e.dev} · ${fd(e.d)}</span></span>${e.etat === 'ok' ? `<b class="${e.ecart >= 0 ? 'pos' : 'neg'}" style="white-space:nowrap">${pcs(e.ecart)}</b>` : ''}</div>
      <div style="font-size:14px">${e.etat === 'ok' ? t(e.t === JOURNAL.REF ? 'jo_ref' : e.sens === 'vente' ? 'jo_l_vente' : 'jo_l_achat', { r: pcs(e.r), x: pcs(e.x) }) : t('jo_' + e.etat)}</div>
      <div class="mut" style="font-size:13px">${t('jo_k_' + (RAISONS.includes(e.k) ? e.k : 'autre'))}${e.n ? ' : ' + esc(e.n) : ''}${e.pot != null ? ' · ' + t('jo_pot', { p: pcs(e.pot / 100) }) : ''}${e.et ? ' · ★' : ''} · <button class="lien" data-j="suppr:${e.id}" style="font-size:13px;min-height:30px;padding:2px 10px">${t('jo_suppr')}</button></div></div>`;
  let sv = null; try { sv = localStorage.getItem(CS); } catch (e) {}
  const vieux = !sv || (Date.now() - Date.parse(sv)) / 864e5 > 30;
  z().innerHTML = `<div class="panel" id="ac-journal" style="margin:16px 0"><div class="ph"><h2>${t('jo_h')}</h2></div><p class="mut" style="margin-top:0">${t('jo_intro')}</p>
    ${b ? `<p style="font-size:18px;margin:0 0 4px"><b class="${b.gain >= 0 ? 'pos' : 'neg'}">${cad(b.gain)}</b> ${t('jo_bilan', { e: pcs(b.ecart), k: b.battu, n: b.n })}</p><p class="mut" style="margin:0 0 12px">${t(b.assez ? 'jo_assez' : 'jo_peu', { n: b.n, a: nb(b.age, 0) })}</p>` : ''}
    ${MSG ? `<p class="pos" role="status">${MSG}</p>` : ''}${form}${l.slice(0, 5).map(ligne).join('')}${l.length > 5 ? `<details><summary style="cursor:pointer;min-height:36px"><b>${t('jo_plus', { n: l.length - 5 })}</b></summary>${l.slice(5).map(ligne).join('')}</details>` : ''}
    ${vieux ? `<p class="mut" style="border-top:1px solid var(--line);padding-top:10px;margin:10px 0 0;font-size:14px">${sv ? t('jo_sauve_vieux', { d: fd(sv) }) : t('jo_sauve_jamais')} <button class="lien" data-j="sauver">${t('jo_sauver')}</button></p>` : ''}</div>`;
}
window.journal.ouvrir = pre => { PRE = pre || null; OUVERT = true; MSG = ''; rendu(); z().scrollIntoView({ block: 'start', behavior: 'smooth' }); };
$('#journal').addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (!b) return; const [k, v] = b.dataset.j.split(':');
  if (k === 'ouvrir') { PRE = null; OUVERT = true; MSG = ''; } else if (k === 'fermer') { OUVERT = false; PRE = null; }
  else if (k === 'suppr') { if (!confirm(t('jo_suppr_ok'))) return; ecrire(lire().filter(x => x.id !== +v)); }
  else if (k === 'sauver') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([window.exportPortefeuille()], { type: 'application/json' })); a.download = `portefeuille-${auj()}.json`; document.body.appendChild(a); a.click(); a.remove(); window.journal.sauve(); return; }
  rendu(); });
$('#journal').addEventListener('change', e => { if (e.target.id === 'jo-sens') $('#jo-k').innerHTML = R[e.target.value].map(k => `<option value="${k}">${t('jo_k_' + k)}</option>`).join(''); });
$('#journal').addEventListener('submit', e => { e.preventDefault(); const tk = $('#jo-t').value.split(' — ')[0].trim().toUpperCase(), m = +$('#jo-m').value, d = $('#jo-d').value, sens = $('#jo-sens').value;
  if (!P.cours[tk]) { $('#jo-t').setCustomValidity(t('inconnu')); $('#jo-t').reportValidity(); setTimeout(() => $('#jo-t')?.setCustomValidity(''), 1500); return; }
  const v = window.SIMU?.valeur(tk), frais = (Date.now() - Date.parse(d)) / 864e5 < 8;       // le potentiel prévu n'est noté que pour une décision récente : on ne réécrit pas le passé
  const x = { id: Date.now(), d, t: tk, sens, m, dev: $('#jo-dev').value, c: $('#jo-c').value, k: $('#jo-k').value, n: $('#jo-n').value.trim(), ...(frais && v && v.pot != null ? { pot: Math.round(v.pot * 10) / 10 } : {}), ...(frais && v?.et ? { et: true } : {}) };
  if (!ecrire([...lire(), x])) { MSG = t('jo_echec'); rendu(); return; }
  const port = $('#jo-port').checked; OUVERT = false; PRE = null; MSG = t('jo_ok'); rendu();
  if (port) { window.majPosition(x.c, tk, sens === 'vente' ? -m : m, x.dev); document.dispatchEvent(new CustomEvent('vue', { detail: 'accueil' })); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-journal]'); if (!b) return; const [tk, m, dev, s] = b.dataset.journal.split('|'); vue('accueil'); window.journal.ouvrir({ t: tk, m, dev, sens: s, c: window.SIMU?.lire()?.compte !== 'tous' ? window.SIMU?.lire()?.compte : undefined }); });
document.addEventListener('langue', () => setTimeout(rendu, 0)); document.addEventListener('vue', e => { if (e.detail === 'accueil' && !OUVERT) rendu(); });
document.addEventListener('simu', () => { if (!OUVERT) rendu(); });
chargerJSON('prix.json').then(d => { P = d; rendu(); }).catch(() => {});
})();
