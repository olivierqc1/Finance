"""
Cours de la journée pour le site : dernier cours de tous les titres de prix.json, plus le change.

    python cours.py --prix prix.json --sortie cours.json

Lancé plusieurs fois par jour par .github/workflows/cours.yml, qui publie le résultat sur la branche « cours ».
Le site (docs/direct.js) pose ces cours sur le dernier point de prix.json ; le relevé du soir reste la référence.
"""

import argparse
import datetime as dt
import json

import pandas as pd

from donnees_portefeuille import CHANGE
from yahoo import telecharger_robuste


def derniers(prix: pd.DataFrame) -> dict[str, float]:
    """Dernier cours connu de chaque titre ; les titres sans cours sont absents."""
    out = {}
    for tk in prix:
        s = prix[tk].dropna()
        if len(s) and s.iloc[-1] > 0:
            out[tk] = float(f"{s.iloc[-1]:.6g}")
    return out


def assembler(d: dict[str, float], titres: list[str], maj: str) -> dict:
    change = {dev: round(1 / d[tk] if inverse else d[tk], 6) for dev, (tk, inverse) in CHANGE.items() if tk in d}
    return {"maj": maj, "cours": {t: d[t] for t in titres if t in d}, "change": change}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--prix", default="docs/prix.json")
    p.add_argument("--sortie", default="cours.json")
    a = p.parse_args()
    with open(a.prix, encoding="utf-8") as fh:
        base = json.load(fh)
    titres = list(base["cours"]) + list(base["reperes"])
    maj = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    prix = telecharger_robuste(titres + [tk for tk, _ in CHANGE.values()], essais=1, period="5d", interval="1d")["Close"]
    out = assembler(derniers(prix), titres, maj)
    if len(out["cours"]) < len(titres) / 2 or "CAD" not in out["change"]:
        raise SystemExit(f"Trop peu de cours ({len(out['cours'])} sur {len(titres)}) : on garde les précédents")
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print(f"{len(out['cours'])} cours sur {len(titres)}")


if __name__ == "__main__":
    main()
