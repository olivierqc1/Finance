// Import des positions depuis des captures d'écran du courtier (Wealthsimple). La lecture (Tesseract, docs/lib/ocr) se fait dans le
// téléphone : aucune image n'est envoyée. CAPTURE est pur et testé par tests/test_capture.mjs avec un texte inventé.
const CAPTURE = (() => {
  const nombre = s => { s = String(s).replace(/\s/g, ''); const i = Math.max(s.lastIndexOf(','), s.lastIndexOf('.')); return i < 0 ? +s : +(s.slice(0, i).replace(/[.,]/g, '') + '.' + s.slice(i + 1)); };
  const LIGNE = /(?:^|\s)([A-Z][A-Z0-9]{0,6}(?:[.\-][A-Z]{1,2})?)\s+(\d[\d\s.,]*[.,]\d\d)\s*(CAD|USD|EUR)\b/;
  function lire(texte) {
    const L = texte.split('\n').map(x => x.trim()).filter(Boolean), titres = [];
    const compte = /CELIAPP|FHSA/.test(texte) ? 'celiapp' : /\bCELI\b|TFSA/.test(texte) ? 'celi' : /REER|RRSP/.test(texte) ? 'reer' : /non[ -]enregistr|non[ -]registered/i.test(texte) ? 'nonreg' : null;
    let cash = null; const k = L.findIndex(x => /montant disponible|available (cash|to)|cash available/i.test(x));
    if (k >= 0) for (const x of L.slice(k, k + 3)) { const m = x.match(/\d[\d\s.,]*[.,]\d\d/); if (m) { cash = nombre(m[0]); break; } }
    L.forEach((x, i) => {
      const m = x.match(LIGNE); if (!m) return;
      const suite = []; for (const y of L.slice(i + 1, i + 4)) { if (LIGNE.test(y)) break; suite.push(y); }
      const s = suite.join(' '), q = s.match(/\d[\d\s]*(?:,\d{3}(?=[,.]))*(?:[.,]\d+)?/); if (!q || !/actions?|parts?|shares?|units?/i.test(s)) return;
      const g = s.match(/([+\-—–−])\s*(\d+[.,]\d+)\s*%/), a = s.match(/[+\-—–−]\s*(\d[\d\s.,]*[.,]\d\d)\s*[S$]/);
      titres.push({ tk: m[1], v: nombre(m[2]), dev: m[3], q: nombre(q[0]), g: g ? (g[1] === '+' ? 1 : -1) * nombre(g[2]) / 100 : null, gm: a ? nombre(a[1]) : null });
    });
    return { titres, cash, compte, debut: /depuis le d[ée]but|all[ -]time/i.test(texte) };
  }
  // Plusieurs captures qui se chevauchent : un titre une seule fois
  function fusion(l) { const m = new Map(); l.flatMap(x => x.titres).forEach(x => { if (!m.has(x.tk) || (m.get(x.tk).g == null && x.g != null)) m.set(x.tk, x); });
    return { titres: [...m.values()], cash: l.map(x => x.cash).find(x => x != null) ?? null, compte: l.map(x => x.compte).find(Boolean) || null, debut: l.some(x => x.debut) }; }
  // Ticker du courtier → ticker de l'app. px(t) = dernier cours natif ou null, devise(t), cdr(t) = CDR existant
  function resoudre(x, { px, devise, cdr }) {
    const b = x.tk.replace('.', '-'), pi = x.v / x.q, pres = t => { const p = px(t); return p > 0 && pi / p > 0.8 && pi / p < 1.25; }, douteux = x.g != null && x.gm != null && Math.abs(Math.abs(x.v * x.g / (1 + x.g)) - x.gm) > 0.05 + 0.03 * x.gm + 2e-4 * x.v;
    const cout = x.g != null && x.g > -1 ? 1 / (1 + x.g) : null;
    if (x.dev === 'CAD') { const c = ['.TO', '.NE', '.V', '.CN'].map(s => b + s).filter(t => px(t) > 0), t = c.find(pres);
      if (t) return { t, q: x.q, pr: cout && pi * cout, douteux };
      if (cdr(b) && px(b) > 0) return { t: b, cdr: true, valeur: x.v, pr: cout && px(b) * cout, douteux };   // 1 CDR n'est pas 1 action : on part de la valeur
      return c.length ? { t: c[0], q: x.q, pr: cout && pi * cout, douteux: true } : { t: b + '.TO', q: x.q, pr: cout && pi * cout, absent: true, douteux }; }
    if (x.dev === 'USD') return { t: b, q: x.q, pr: cout && pi * cout, absent: !(px(b) > 0), douteux: douteux || (px(b) > 0 && !pres(b)) };
    const e = (px.liste || []).filter(t => t.startsWith(b + '.') && devise(t) === x.dev).find(pres); return e ? { t: e, q: x.q, pr: cout && pi * cout, douteux } : { t: b, q: x.q, absent: true, douteux };
  }
  return { nombre, lire, fusion, resoudre };
})();
if (typeof module !== 'undefined') module.exports = CAPTURE;
else (() => {
  const Z = () => $('#p-capt-res'); let R = null;
  const script = () => window.Tesseract ? Promise.resolve() : new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'lib/ocr/tesseract.min.js'; s.onload = ok; s.onerror = ko; document.head.append(s); });
  window.lireCaptures = async fichiers => {
    window.captureEnCours = true; const dire = s => { Z().innerHTML = `<p class="msg" role="status">${s}</p>`; }; dire(t('ca_prep')); let w = null;
    try { await script(); const u = new URL('lib/ocr/', location.href).href;
      w = await Tesseract.createWorker('fra', 1, { workerPath: u + 'worker.min.js', corePath: u + 'tesseract-core-simd-lstm.wasm.js', langPath: u, workerBlobURL: false });
      await w.setParameters({ tessedit_pageseg_mode: '6' }); const lus = [];
      for (const [i, f] of [...fichiers].entries()) { dire(t('ca_lecture', { i: i + 1, n: fichiers.length })); lus.push(CAPTURE.lire((await w.recognize(f)).data.text)); }
      R = CAPTURE.fusion(lus); if (!R.titres.length && R.cash == null) { dire(t('ca_rien')); R = null; } else apercu();
    } catch (e) { console.warn(e); dire(t('ca_erreur')); } finally { if (w) w.terminate(); if (!R) window.captureEnCours = false; } };
  function apercu() {
    const c = R.compte || $('#p-compte').value, X = window.PORTEF.contexte(), ex = window.PORTEF.lignes(c);
    R.c = c; R.L = R.titres.map(x => { const r = CAPTURE.resoudre(x, X), q = r.valeur ? r.valeur / X.pxCad(r.t) : r.q; return { ...r, x, q: +q.toFixed(4), pr: R.debut ? r.pr : null, avant: ex.find(l => l.t === r.t) }; });
    R.partis = ex.filter(l => !R.L.some(y => y.t === l.t));
    const ch = (a, k, on, txt) => `<label class="chk" style="display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)"><input type="checkbox" data-${a}="${k}" ${on ? 'checked' : ''} style="margin-top:4px;flex:none"><span style="min-width:0">${txt}</span></label>`;
    const etat = y => y.douteux ? `<span class="neg">${t('ca_douteux')}</span>` : y.absent ? t('ca_absent') : !y.avant ? t('ca_nouveau') : Math.abs(y.avant.q / y.q - 1) < 0.001 ? t('ca_pareil') : y.cdr ? t('ca_corrige') : t('ca_change', { a: nb(y.avant.q, 4), z: nb(y.q, 4) });
    Z().innerHTML = `<div style="border:1px solid var(--line);border-radius:10px;padding:12px;margin:8px 0 16px"><b>${t('ca_trouve', { n: R.L.length, c: t('cpt_' + c) })}</b>
      ${R.L.map((y, i) => ch('ca', i, !y.douteux, `<b>${esc(y.t)}</b>${y.cdr ? ' <span class="pill">CDR</span>' : ''} ${nb(y.x.v, 2)} ${y.x.dev}<br><span class="mut" style="font-size:14px">${esc(X.nom(y.t))}${X.nom(y.t) ? ' · ' : ''}${nb(y.x.q, 4)} ${t('ca_parts')} · ${etat(y)}</span>`)).join('')}
      ${R.cash != null ? ch('ca-cash', 1, true, `💵 ${t('ca_cash', { m: nb(R.cash, 2) + ' CAD' })}`) : ''}
      ${R.partis.length ? `<p style="margin:12px 0 4px"><b>${t('ca_partis')}</b><br><span class="mut" style="font-size:14px">${t('ca_partis_d')}</span></p>${R.partis.map((l, i) => ch('ca-ote', i, false, t('ca_retirer', { t: esc(l.t) }))).join('')}` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" id="ca-ok">${t('ca_ok')}</button><button class="btn sec" id="ca-non">${t('ca_non')}</button></div></div>`;
  }
  document.addEventListener('change', e => { if (e.target.id === 'p-capt' && e.target.files.length) { R = null; window.lireCaptures(e.target.files).finally(() => { e.target.value = ''; }); } });
  document.addEventListener('click', e => {
    if (e.target.id === 'ca-non') { R = null; window.captureEnCours = false; Z().innerHTML = ''; }
    if (e.target.id === 'ca-ok' && R) { const c = s => !!Z().querySelector(s)?.checked, L = R.L.filter((_, i) => c(`[data-ca="${i}"]`));
      window.PORTEF.appliquer({ compte: R.c, lignes: L, cash: c('[data-ca-cash]') ? R.cash : null, retirer: R.partis.filter((_, i) => c(`[data-ca-ote="${i}"]`)).map(l => l.t) });
      R = null; window.captureEnCours = false; Z().innerHTML = `<p class="msg">${t('ca_fait', { n: L.length })}</p>`; }
  });
})();
