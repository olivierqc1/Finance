// « Réserves et prix de l'or » : valeur d'une mine d'or = onces en réserve × marge par once, année par année. Calcul pur, tests/test_reserves.mjs.
// Dollars américains constants, prix de l'or constant. Un commentaire, jamais une étoile.
// DONNEES : à refaire chaque année en février-mars (réserves au 31 décembre), et quand la société change ses prévisions.
//   p = production prévue (M oz/an), c = coût complet de maintien (AISC, $/once), g = prix de l'or supposé dans ce coût (null si non publié : coût laissé tel quel),
//   res = réserves prouvées et probables (M oz, part de la société), rsc = ressources mesurées et indiquées EN PLUS des réserves, net = trésorerie nette (M$)
// Pas encore faits, faute de chiffres vérifiés : Barrick (cuivre à compter à part, ressources publiées réserves comprises), Endeavour (parts des États à retirer),
// Alamos (production qui doit presque doubler), Lundin, Equinox, IAMGOLD, B2Gold. Ne jamais deviner un chiffre : source obligatoire dans `src`.
const RESERVES = (() => {
  const DONNEES = {
    'K.TO': { p: 1.85, c: 1875, g: 4350, res: 20.9, rsc: 27.5, net: 1900, maj: '2026-10-28', evt: 'rs_evt_k', src: [['Réserves 2025', 'https://www.sec.gov/Archives/edgar/data/701818/000117184326000896/exh_991.htm'], ['T3 2026', 'https://finviz.com/news/410743/kinross-reports-2026-third-quarter-results'], ['Production réduite', 'https://www.bnnbloomberg.ca/business/company-news/2026/09/24/kinross-shares-down-more-than-10-after-lowering-gold-production-forecast']] },
    'AEM.TO': { p: 3.4, c: 1475, g: 4500, res: 55.4, rsc: 47.1, net: 2670, maj: '2026-02-12', src: [['Réserves 2025', 'https://www.mining.com/?p=1199473'], ['Prévisions 2026', 'https://www.kitco.com/news/article/2026-02-12/agnico-eagle-posts-record-free-cash-flow-2025-higher-gold-prices-drive']] },
    'NEM': { p: 5.3, c: 1680, g: null, res: 118.2, rsc: 88.1, net: 2100, maj: '2026-02-19', src: [['Réserves et prévisions', 'https://www.barchart.com/story/news/313992/newmont-reports-fourth-quarter-and-full-year-2025-results-provides-2026-guidance-and-announces-enhanced-capital-allocation-framework']] },
  };
  const H = { recup: 0.9, impot: 0.30, redev: 0.05, inflation: 0.02, convers: 0.5, dev: 230 };   // dev = $ par once de ressource à mettre en production (Kinross : 1,05 G$ par an pendant 3 ans)
  // GLD contient un peu moins de 0,1 once, et 0,4 % de moins chaque année (frais)
  const once = (gld, date) => gld / (0.09124 * Math.pow(0.996, (new Date(date) - new Date('2025-12-31')) / 31557600000));
  const rente = (r, n) => (1 - Math.pow(1 + r, -n)) / r * Math.sqrt(1 + r);   // flux en milieu d'année
  // valeur des fonds propres en M$ ; plus = compter aussi la moitié des ressources, avec le coût pour les mettre en production
  function valeur(d, or, taux, plus) { const marge = or - (d.c + H.redev * (or - (d.g || or))), sup = plus ? d.rsc * H.convers : 0, onces = (d.res + sup) * H.recup;
    return marge * d.p * (marge > 0 ? 1 - H.impot : 1) * rente(taux, onces / d.p) - sup * H.dev * rente(taux, 3) / 3 + d.net; }
  function implicite(d, cap, taux, plus) { let a = 0, b = 20000; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; valeur(d, m, taux, plus) < cap ? a = m : b = m; } return (a + b) / 2; }
  // cap en M$ US, ke = coût des fonds propres de l'app (0.097)
  function analyser(tk, or, cap, ke) { const d = DONNEES[tk]; if (!d || !(or > 0) || !(cap > 0)) return null;
    const taux = Math.max(0.05, (ke || 0.09) - H.inflation), pot = (o, x) => valeur(d, o, taux, x) / cap - 1;
    return { d, H, or, taux, cout: d.c + H.redev * (or - (d.g || or)), ans: d.res * H.recup / d.p, ans2: (d.res + d.rsc * H.convers) * H.recup / d.p, bas: pot(or, false), haut: pot(or, true),
      implBas: implicite(d, cap, taux, true), implHaut: implicite(d, cap, taux, false), table: [-0.2, -0.1, 0, 0.1, 0.2].map(e => ({ e, or: or * (1 + e), bas: pot(or * (1 + e), false), haut: pot(or * (1 + e), true) })) }; }
  return { DONNEES, H, once, valeur, analyser };
})();
if (typeof module !== 'undefined') module.exports = RESERVES;
