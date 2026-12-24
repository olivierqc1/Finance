// Cours de la journée (cours.py, branche « cours ») posés sur le dernier point de prix.json. Fonction pure, testée par tests/test_capture.mjs.
const DIRECT = {
  URL: 'https://raw.githubusercontent.com/olivierqc1/Finance/cours/cours.json',
  lundi(d) { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); },
  poser(P, c) {
    const h = s => Date.parse(String(s).replace(' UTC', 'Z').replace(' ', 'T'));
    if (!P || !c || !c.cours || !(h(c.maj) > h(P.maj))) return P;                       // le relevé du soir est plus récent
    const sem = DIRECT.lundi(h(c.maj)), n = P.dates.length, neuf = sem > P.dates[n - 1], i = neuf ? n : n - 1;
    if (!neuf && sem !== P.dates[n - 1]) return P;
    if (neuf) P.dates.push(sem);
    const der = s => { for (let k = Math.min(i, s.length) - 1; k >= 0; k--) if (s[k] != null) return s[k]; return null; };
    const maj = (S, D) => { for (const [k, s] of Object.entries(S || {})) { const a = (neuf ? null : s[i]) ?? der(s), v = D?.[k];
      if (v > 0 && a > 0 && v / a > 0.6 && v / a < 1.67) s[i] = v; else if (neuf) s[i] = a; } };   // écart énorme = fractionnement ou erreur : on attend le relevé
    maj(P.cours, c.cours); maj(P.reperes, c.cours); maj(P.change_usd, c.change); P.direct = c.maj;
    return P;
  },
};
if (typeof module !== 'undefined') module.exports = DIRECT;
else {
  // Retour sur la page après plus de 20 min : on recharge pour avoir les derniers cours (sauf si une saisie est en cours)
  const t0 = Date.now();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - t0 > 12e5 && !window.captureEnCours && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) location.reload(); });
}
