"""
Bilan du workflow : envoie une alerte Telegram si une étape a échoué (les étapes en
continue-on-error échouent sinon en silence).

Lit la variable ETAPES du workflow, au format « Nom=outcome;Nom=outcome », et LIEN (page du run).
Utilisation (dans le workflow) :  python bilan.py
               en local :         ETAPES="Relevé=success;Fiches=failure" python bilan.py --sans-telegram
"""

import argparse
import html
import os

from radar import envoyer_telegram


def echecs(etapes: str) -> list[str]:
    out = []
    for morceau in etapes.split(";"):
        nom, _, resultat = morceau.strip().partition("=")
        if nom and resultat.strip() == "failure":
            out.append(nom.strip())
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--sans-telegram", action="store_true")
    a = p.parse_args()
    rates = echecs(os.getenv("ETAPES", ""))
    if not rates:
        print("Toutes les étapes ont réussi.")
        return
    texte = (f"⚠️ <b>Radar des baisses</b> : {len(rates)} étape(s) en échec — "
             f"{html.escape(', '.join(rates))}. Le site garde les données de la veille pour ces parties.")
    if os.getenv("LIEN"):
        texte += f"\n<a href=\"{html.escape(os.getenv('LIEN'))}\">Voir le détail</a>"
    print(texte)
    if not a.sans_telegram:
        envoyer_telegram(texte)


if __name__ == "__main__":
    main()
