"""
Liste de suivi : alertes Telegram sur les tickers de liste_suivi.txt.

Alertes (seuils réglables) :
  - RSI 14 sous --rsi-bas (survente) ou au-dessus de --rsi-haut (surachat) ;
  - croisement du MACD (12, 26, 9) à la dernière séance (haussier ou baissier) ;
  - séance du jour <= --seance (forte baisse) ;
  - cassure de la MME 200 (le cours passe dessous ou dessus) ;
  - résultats publiés dans --jours-resultats jours ou moins.

Écrit docs/suivi.json et envoie un seul message (rien si aucune alerte, sauf --toujours).
Usage : python suivi.py [--fichier liste_suivi.txt] [--rsi-bas 30] [--jours-resultats 3]
"""

import argparse
import json
import os
from datetime import date

import numpy as np
import pandas as pd

from synthese import ema, rsi


def lire_liste(chemin: str) -> list[str]:
    if not os.path.exists(chemin):
        return []
    out = []
    for ligne in open(chemin, encoding="utf-8"):
        t = ligne.split("#")[0].strip().upper()
        if t and t not in out:
            out.append(t)
    return out


def alertes_titre(c: np.ndarray, rsi_bas=30.0, rsi_haut=70.0, seance=-5.0) -> tuple[dict, list[str]]:
    """Indicateurs et alertes d'un titre à partir de ses cours de clôture (plus ancien → plus récent)."""
    c = c[~np.isnan(c)]
    if len(c) < 35:
        return {}, []
    ind, al = {"cours": round(float(c[-1]), 2), "seance": round((c[-1] / c[-2] - 1) * 100, 1)}, []
    r = rsi(c)
    ind["rsi"] = round(r, 1)
    if r < rsi_bas:
        al.append(f"RSI {r:.0f} : survente")
    elif r > rsi_haut:
        al.append(f"RSI {r:.0f} : surachat")
    m = ema(c, 12) - ema(c, 26)
    s = ema(m, 9)
    if m[-1] > s[-1] and m[-2] <= s[-2]:
        al.append("MACD : croisement haussier")
    elif m[-1] < s[-1] and m[-2] >= s[-2]:
        al.append("MACD : croisement baissier")
    if ind["seance"] <= seance:
        al.append(f"Séance {ind['seance']:+.1f} %")
    if len(c) >= 201:
        e = ema(c, 200)
        ind["vs_mme200"] = round((c[-1] / e[-1] - 1) * 100, 1)
        if c[-1] < e[-1] and c[-2] >= e[-2]:
            al.append("Passe sous la MME 200")
        elif c[-1] > e[-1] and c[-2] <= e[-2]:
            al.append("Repasse au-dessus de la MME 200")
    return ind, al


def alerte_resultats(dates, aujourdhui: pd.Timestamp, jours: int) -> str | None:
    futures = sorted(d for d in dates if aujourdhui <= d <= aujourdhui + pd.Timedelta(days=jours))
    if not futures:
        return None
    n = (futures[0] - aujourdhui).days
    return "Résultats " + ("aujourd'hui" if n == 0 else f"dans {n} j") + f" ({futures[0]:%d/%m})"


def message(resultats: list[dict]) -> str:
    lignes = ["<b>👀 Liste de suivi</b>"]
    for r in resultats:
        if not r["alertes"]:
            continue
        i = r["indicateurs"]
        tete = f"\n<b>{r['ticker']}</b>"
        if i:
            tete += f" {i['cours']} ({i['seance']:+.1f} %, RSI {i['rsi']:.0f})"
        lignes.append(tete)
        lignes += [f"• {a}" for a in r["alertes"]]
    lignes.append("\n<i>Pas un conseil financier.</i>")
    return "\n".join(lignes)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--fichier", default="liste_suivi.txt")
    p.add_argument("--rsi-bas", type=float, default=30)
    p.add_argument("--rsi-haut", type=float, default=70)
    p.add_argument("--seance", type=float, default=-5, help="seuil de forte baisse sur une séance, en %%")
    p.add_argument("--jours-resultats", type=int, default=3)
    p.add_argument("--sortie", default="docs/suivi.json")
    p.add_argument("--toujours", action="store_true", help="envoyer le message même sans alerte")
    a = p.parse_args()

    tickers = lire_liste(a.fichier)
    if not tickers:
        print("Liste de suivi vide : rien à faire.")
        return
    from fiches import dates_resultats          # importés ici : les tests n'ont pas besoin du réseau
    from radar import envoyer_telegram
    from yahoo import telecharger_robuste

    try:
        prix = telecharger_robuste(tickers, period="14mo")["Close"]
    except RuntimeError as e:
        envoyer_telegram(f"⚠️ Liste de suivi : {e}")
        raise
    aujourdhui = pd.Timestamp(date.today())
    resultats = []
    for tk in tickers:
        if tk not in prix:
            resultats.append({"ticker": tk, "indicateurs": {}, "alertes": ["Pas de cours (ticker à vérifier)"]})
            continue
        ind, al = alertes_titre(prix[tk].to_numpy(dtype=float), a.rsi_bas, a.rsi_haut, a.seance)
        res = alerte_resultats(dates_resultats(tk), aujourdhui, a.jours_resultats)
        if res:
            al.append(res)
        resultats.append({"ticker": tk, "indicateurs": ind, "alertes": al})

    os.makedirs(os.path.dirname(a.sortie) or ".", exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as f:
        json.dump({"date": str(aujourdhui.date()), "titres": resultats}, f, ensure_ascii=False, indent=1)
    nb = sum(1 for r in resultats if r["alertes"])
    print(f"{len(tickers)} titres suivis, {nb} avec alerte")
    if nb or a.toujours:
        envoyer_telegram(message(resultats))


if __name__ == "__main__":
    main()
