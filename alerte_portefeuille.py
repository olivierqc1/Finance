"""
Alertes Telegram sur les titres détenus, sans ouvrir le site.

La liste vient du secret GitHub PORTEFEUILLE : des tickers Yahoo séparés par des virgules, des espaces ou
des retours à la ligne, sans quantité ni montant. Le dépôt ET les journaux d'Actions sont publics : ce script
n'affiche jamais un ticker, ni le détail d'une erreur, et n'écrit aucun fichier. Tout passe par Telegram.

Alertes (aucun message s'il n'y en a pas) :
  - séance inhabituelle : |z| >= --z et |variation| >= --min, ou |variation| >= --fort,
    avec la part expliquée par le marché (β contre XAW.TO) et la part propre au titre ;
  - résultats dans --jours-resultats jours ou moins (une seule fois) ;
  - scission, fusion ou rachat repéré dans les 3 derniers jours ;
  - le vendredi : cible des analystes en baisse de 5 % ou plus en une semaine, titre devenu surévalué,
    et titres sans cours.

Usage : PORTEFEUILLE="AAA.TO, BBB" python alerte_portefeuille.py [--donnees DOSSIER] [--toujours]
"""

import argparse
import contextlib
import html
import io
import json
import logging
import os
import re
import sys
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

MARCHE = "XAW.TO"
# Hors analyse, même liste que FNB_CRYPTO dans docs/portefeuille.js
CRYPTO = re.compile(r"-USD$|^(ETHH|ETHX|ETHR|ETHY|BTCC|BTCX|BTCQ|QBTC|QETH|EBIT|FBTC|IBIT|ETHA|ETHE|GBTC|BITO|SOLQ|XRPQ)\b")
SITE = "https://olivierqc1.github.io/Finance/#modele/"


def lire_tickers(texte: str) -> list[str]:
    vus = dict.fromkeys(t.upper() for t in re.split(r"[\s,;]+", texte or "") if t)
    return [t for t in vus if not CRYPTO.search(t)]


def pct(x: float) -> str:
    return f"{x * 100:+.1f} %".replace(".", ",").replace("-", "−")


def alerte_seance(cours: pd.Series, marche: pd.Series | None, jour, z_min=2.5, mini=0.02, fort=0.05) -> str | None:
    """Mouvement de la séance `jour` face à l'année précédente. None si le titre n'a pas coté ce jour-là."""
    r = cours.dropna().pct_change().dropna().iloc[-253:]
    if len(r) < 60 or r.index[-1].date() != jour:
        return None
    der, passe = float(r.iloc[-1]), r.iloc[:-1]
    sigma = float(passe.std())
    z = der / sigma if sigma > 0 else 0.0
    if not (abs(der) >= fort or (abs(z) >= z_min and abs(der) >= mini)):
        return None
    texte = f"Séance {pct(der)}"
    if sigma > 0:
        texte += f", {abs(z):.1f} fois son mouvement habituel".replace(".", ",")
    if marche is not None:
        m = marche.dropna().pct_change().dropna()
        d = pd.concat([passe, m], axis=1, join="inner").dropna()
        if len(d) >= 60 and r.index[-1] in m.index and d.iloc[:, 1].var() > 0:
            beta = float(d.cov().iloc[0, 1] / d.iloc[:, 1].var())
            part = beta * float(m[r.index[-1]])
            texte += f". Marché : {pct(part)} ; propre au titre : {pct(der - part)}"
    return texte


def veille_ouvree(jour):
    j = jour - timedelta(days=1)
    while j.weekday() > 4:
        j -= timedelta(days=1)
    return j


def alerte_resultats(date: str | None, jour, delai=3) -> str | None:
    """Seulement le premier soir où la date entre dans le délai : pas de répétition, sans rien mémoriser."""
    if not date:
        return None
    d = datetime.strptime(date[:10], "%Y-%m-%d").date()
    n = (d - jour).days
    if not 0 <= n <= delai or (d - veille_ouvree(jour)).days <= delai:
        return None
    quand = "aujourd'hui" if n == 0 else "demain" if n == 1 else f"dans {n} jours"
    return f"Résultats {quand} ({d:%d/%m})"


def alerte_evenement(e: dict | None, jour) -> str | None:
    if not e or not e.get("date"):
        return None
    n = (jour - datetime.strptime(e["date"][:10], "%Y-%m-%d").date()).days
    if not 0 <= n <= 3:
        return None
    return f"{html.escape(e.get('type', 'événement')).capitalize()} : « {html.escape(e.get('titre', ''))} ». Les modèles de valeur ne sont plus fiables."


def alertes_evaluation(memoire: dict, tk: str) -> list[str]:
    """Dernière archive hebdomadaire contre la précédente (memoire.json)."""
    v = (memoire.get("t") or {}).get(tk) or []
    if len(v) < 2 or not v[-1] or not v[-2]:
        return []
    a, b = (dict(zip(memoire["champs"], x)) for x in v[-2:])
    out = []
    if None not in (a.get("prix"), a.get("analystes"), b.get("prix"), b.get("analystes")):
        ca, cb = (x["prix"] * (1 + x["analystes"] / 100) for x in (a, b))
        if ca > 0 and cb / ca - 1 <= -0.05:
            out.append(f"Cible des analystes {pct(cb / ca - 1)} en une semaine")
    if a.get("pot") is not None and b.get("pot") is not None and a["pot"] > -10 >= b["pot"]:
        out.append(f"Devenu surévalué : potentiel {pct(b['pot'] / 100)} (médiane des méthodes)")
    return out


def analyser(tickers, prix: pd.DataFrame, donnees: dict, jour, options, hebdo=False) -> tuple[dict, list[str]]:
    """Renvoie ({ticker: [alertes]}, [tickers sans cours])."""
    dates = {k: v.get("res") for k, v in (donnees["actus"].get("t") or {}).items()}
    dates |= {r["ticker"]: r["date"] for r in donnees["calendrier"].get("resultats", [])}
    marche = prix[MARCHE] if MARCHE in prix else None
    out, absents = {}, []
    for tk in tickers:
        al = []
        if tk in prix and prix[tk].notna().any():
            al.append(alerte_seance(prix[tk], None if tk == MARCHE else marche, jour, options.z, options.min / 100, options.fort / 100))
        else:
            absents.append(tk)
        al.append(alerte_resultats(dates.get(tk), jour, options.jours_resultats))
        al.append(alerte_evenement(donnees["evenements"].get(tk), jour))
        if hebdo:
            al += alertes_evaluation(donnees["memoire"], tk)
        al = [x for x in al if x]
        if al:
            out[tk] = al
    return out, absents


def message(alertes: dict, absents: list[str], jour, nb: int) -> str:
    lignes = [f"<b>💼 Tes titres, {jour:%d/%m}</b>"]
    for tk, al in alertes.items():
        t = html.escape(tk)
        lignes += [f'\n<b>{t}</b> · <a href="{SITE}{t}">analyse</a>'] + [f"• {a}" for a in al]
    if not alertes:
        lignes.append(f"\nRien d'inhabituel sur tes {nb} titres.")
    if absents:
        lignes.append("\nSans cours, ticker à vérifier dans le secret PORTEFEUILLE : " + html.escape(", ".join(absents)))
    lignes.append("\n<i>Pas un conseil financier.</i>")
    return "\n".join(lignes)


def lire_donnees(dossier: str) -> dict:
    out = {}
    for nom in ("actus", "calendrier", "evenements", "memoire"):
        try:
            with open(os.path.join(dossier, nom + ".json"), encoding="utf-8") as f:
                out[nom] = json.load(f)
        except (OSError, ValueError):
            out[nom] = {}
            print(f"{nom}.json absent : alertes correspondantes ignorées")
    return out


@contextlib.contextmanager
def silence():
    """yfinance écrit les tickers en échec dans la sortie, et les journaux d'Actions sont publics."""
    sortie = io.StringIO()
    logging.disable(logging.CRITICAL)
    try:
        with contextlib.redirect_stdout(sortie), contextlib.redirect_stderr(sortie):
            yield sortie
    finally:
        logging.disable(logging.NOTSET)


def envoyer(texte: str):
    from radar import envoyer_telegram
    with silence() as s:
        envoyer_telegram(texte)
    if s.getvalue():                        # la fonction n'écrit que si l'envoi a échoué
        raise RuntimeError("envoi Telegram")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--donnees", default="docs", help="dossier des JSON de la branche donnees")
    p.add_argument("--z", type=float, default=2.5, help="mouvement en nombre d'écarts-types")
    p.add_argument("--min", type=float, default=2, help="variation minimale avec --z, en %%")
    p.add_argument("--fort", type=float, default=5, help="variation toujours signalée, en %%")
    p.add_argument("--jours-resultats", type=int, default=3)
    p.add_argument("--toujours", action="store_true", help="envoyer un message même sans alerte (test)")
    a = p.parse_args()

    tickers = lire_tickers(os.getenv("PORTEFEUILLE", ""))
    if not tickers:
        print("Secret PORTEFEUILLE absent ou vide : rien à faire.")
        return
    try:
        donnees = lire_donnees(a.donnees)
        from yahoo import telecharger_robuste
        with silence():
            prix = telecharger_robuste([*tickers, MARCHE], period="14mo")["Close"]
        prix.index = pd.DatetimeIndex(prix.index).tz_localize(None).normalize()
        # Un cron en retard peut passer minuit UTC : on reste sur la séance qui vient de finir.
        jour = (datetime.now(timezone.utc) - timedelta(hours=8)).date()
        if a.toujours:                      # test un jour férié ou un week-end : dernière séance connue
            jour = min(jour, prix.index[-1].date())
        hebdo = a.toujours or jour.weekday() == 4
        alertes, absents = analyser(tickers, prix, donnees, jour, a, hebdo)
        if not hebdo:
            absents = []
        if alertes or absents or a.toujours:
            envoyer(message(alertes, absents, jour, len(tickers)))
    except Exception as e:                  # jamais le détail : il peut contenir un ticker
        print(f"Échec : {type(e).__name__}")
        with contextlib.suppress(Exception):
            envoyer("⚠️ Alertes du portefeuille : le contrôle du soir a échoué (Yahoo ou données indisponibles). Nouvel essai au prochain passage.")
        sys.exit(1)
    print("Contrôle terminé.")


if __name__ == "__main__":
    main()
