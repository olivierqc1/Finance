// Alertes Telegram : envoie la liste des titres (sans quantité ni montant) au bot d'Olivier, d'une touche.
// tg:// ouvre directement l'application : la liste ne passe par aucun site web. Le bot la garde dans un message épinglé
// (alerte_portefeuille.py) et ignore tout autre expéditeur.
const TELEGRAM = (() => {
  const BOT = 'radar_finance_olivier_bot', CLE_TG = 'radar-telegram';
  const liste = lignes => [...new Set(lignes.map(l => l.t))].sort();
  const texte = l => 'titres ' + l.join(' ');
  const lien = l => `tg://resolve?domain=${BOT}&text=${encodeURIComponent(texte(l))}`;
  // null : rien à faire ; sinon ce qui a changé depuis le dernier envoi
  const ecart = (l, envoye) => { const a = envoye ? envoye.split(' ').filter(Boolean) : null;
    if (!l.length) return null;
    if (!a) return { nouveau: true, plus: l, moins: [] };
    const plus = l.filter(x => !a.includes(x)), moins = a.filter(x => !l.includes(x));
    return plus.length || moins.length ? { nouveau: false, plus, moins } : null; };
  return { BOT, CLE_TG, liste, texte, lien, ecart };
})();
if (typeof module !== 'undefined') module.exports = TELEGRAM;
else {
  window.majTelegram = () => {
    const z = document.getElementById('p-tg'); if (!z || !window.lignesCompte) return;
    let envoye = null; try { envoye = localStorage.getItem(TELEGRAM.CLE_TG); } catch (e) {}
    const l = TELEGRAM.liste(window.lignesCompte('tous')), e = TELEGRAM.ecart(l, envoye);
    if (!l.length) { z.innerHTML = ''; return; }
    const quoi = !e ? t('tg_ok', { n: l.length }) : e.nouveau ? t('tg_nouveau') : t('tg_change', { l: [...e.plus.map(x => '+ ' + x), ...e.moins.map(x => '− ' + x)].join(', ') });
    z.innerHTML = `<div class="${e ? 'alerte' : 'mut'}" style="margin:0 0 10px;font-size:14px"><span></span> <a href="#" style="display:inline-block;padding:8px 0"><b>${t(e ? 'tg_envoyer' : 'tg_renvoyer')}</b></a></div>`;
    z.querySelector('span').textContent = quoi;
    z.querySelector('a').addEventListener('click', ev => { ev.preventDefault();
      try { navigator.clipboard?.writeText(TELEGRAM.texte(l)).catch(() => {}); } catch (x) {}
      try { localStorage.setItem(TELEGRAM.CLE_TG, l.join(' ')); } catch (x) {}
      location.href = TELEGRAM.lien(l);
      window.majTelegram(); });
  };
  window.majTelegram();
}
