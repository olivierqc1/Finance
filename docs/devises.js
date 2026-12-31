// Devises et frais de change (Wealthsimple) : dans quelle devise racheter après une vente, pour convertir le moins possible.
// Calcul pur, testé par tests/test_devises.mjs. Tous les montants sont dans la devise de référence.
const DEVISES = (() => {
  // Version de New York du même titre. Fonds : même indice ou presque ; actions canadiennes cotées aux deux endroits : la même action.
  const US = { 'XUS.TO': 'IVV', 'VFV.TO': 'VOO', 'ZSP.TO': 'IVV', 'VUN.TO': 'VTI', 'XEC.TO': 'IEMG', 'XEF.TO': 'IEFA', 'VA.TO': 'VPL', 'ZTM.NE': 'IEF', 'ZTL.NE': 'TLT', 'XMU.TO': 'USMV', 'XQLT.TO': 'QUAL', 'XVLU.TO': 'VLUE', 'XMTM.TO': 'MTUM',
    'VGG.TO': 'VIG', 'XUSR.TO': 'USXF', 'XDSR.TO': 'DMXF', 'TFII.TO': 'TFII', 'MG.TO': 'MGA', 'GIB-A.TO': 'GIB', 'CNQ.TO': 'CNQ', 'SU.TO': 'SU', 'CVE.TO': 'CVE', 'ENB.TO': 'ENB', 'TRP.TO': 'TRP', 'NTR.TO': 'NTR', 'BCE.TO': 'BCE', 'T.TO': 'TU',
    'RY.TO': 'RY', 'TD.TO': 'TD', 'BNS.TO': 'BNS', 'BMO.TO': 'BMO', 'CM.TO': 'CM', 'MFC.TO': 'MFC', 'SLF.TO': 'SLF', 'CNR.TO': 'CNI', 'CP.TO': 'CP', 'WCN.TO': 'WCN', 'SHOP.TO': 'SHOP', 'FTS.TO': 'FTS', 'GIL.TO': 'GIL', 'QSR.TO': 'QSR' };
  // Barème Wealthsimple vérifié le 31 déc. 2026 : 1,5 % sous 10 000, 1 % à partir de 10 000 (moins encore au-delà, ignoré par prudence)
  const taux = v => v >= 10000 ? 0.01 : 0.015;
  // achats : { tk, v, us: ticker de New York ou null, cad: achetable en CAD }. ventes : { tk, v, usd: true si détenu en USD }
  function plan({ ventes, achats, cad = 0, usd = 0, compteUSD = true }) {
    const som = l => l.reduce((s, x) => s + x.v, 0), vu = som(ventes.filter(x => x.usd)), PU = usd + vu, PC = cad + som(ventes.filter(x => !x.usd));
    const force = achats.filter(a => a.us && !a.cad), libres = achats.filter(a => a.us && a.cad).slice(0, 12), fixes = achats.filter(a => !a.us && a.cad);
    if (!compteUSD) { const converti = vu + som(force); return { us: new Set(force.map(a => a.tk)), PU, converti, sens: 'cad', frais: [...ventes.filter(x => x.usd), ...force].reduce((s, x) => s + x.v * taux(x.v), 0), toutCad: null }; }
    const cout = set => { const bu = som(force) + som(libres.filter(a => set.has(a.tk))), bc = som(fixes) + som(libres.filter(a => !set.has(a.tk))), versUS = Math.max(0, bu - PU), versCA = Math.max(0, bc - PC); return { converti: versUS + versCA, sens: versUS > versCA ? 'usd' : 'cad', frais: versUS * taux(versUS) + versCA * taux(versCA) }; };
    let m = null; for (let b = 0; b < 1 << libres.length; b++) { const set = new Set(libres.filter((_, i) => b >> i & 1).map(a => a.tk)), c = cout(set); if (!m || c.frais < m.frais - 1e-6 || (c.frais < m.frais + 1e-6 && set.size < m.set.size)) m = { ...c, set }; }
    return { us: new Set([...force.map(a => a.tk), ...m.set]), PU, converti: m.converti, sens: m.sens, frais: m.frais, toutCad: cout(new Set()).frais }; }
  return { plan, taux, US };
})();
if (typeof module !== 'undefined') module.exports = DEVISES;
