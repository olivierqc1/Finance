"""
Ce que les ★ ont en commun, testé sur le passé, avec seulement ce qui ne dépend que des cours.

  python signaux.py --dossier docs      # lit prix.json, écrit signaux.json

Toutes les 4 semaines sur 10 ans : achat à poids égaux des actions qui portent le signal, comparé à la moyenne de leur marché
(US, Europe, Canada) sur 13, 26 et 52 semaines, à risque de marché égal : écart = r - [r_f + β (marché - r_f)], β des 52 semaines
précédentes ramené vers 1 (Blume). Sans cet ajustement, un titre calme paraît mauvais seulement parce qu'il prend moins de risque. t de Newey-West (fenêtres qui se chevauchent).
Limites, à toujours afficher : univers d'aujourd'hui (biais du survivant : les perdantes disparues manquent, ce qui embellit surtout
les signaux de baisse), pas de frais. Le DCF, les comparables et les analystes d'époque n'existent pas ici : seul memoire.py les jugera.
"""

import argparse
import datetime as dt
import json
import os

import numpy as np
import pandas as pd

HORIZONS = (13, 26, 52)
PAS = 4
RF = 0.025                              # taux sans risque moyen approximatif de la période, par an


def nw(x: np.ndarray, L: int) -> tuple[float, float]:
    """Moyenne et t de Newey-West."""
    n, e = len(x), x - x.mean()
    v = (e @ e) / n + 2 * sum((1 - l / (L + 1)) * (e[l:] @ e[:-l]) / n for l in range(1, min(L, n - 1) + 1))
    return float(x.mean()), float(x.mean() / np.sqrt(v / n)) if v > 0 else 0.0


def signaux(p: pd.DataFrame, i: int, sect: pd.Series) -> dict[str, pd.Series]:
    """Signaux connus à la semaine i (aucune donnée postérieure)."""
    an, r12 = p.iloc[i - 52:i + 1], p.iloc[i] / p.iloc[i - 52] - 1
    bas = lambda s: s <= s.quantile(0.2)
    ecart = r12 - r12.groupby(sect).transform("mean")
    vol = an.pct_change(fill_method=None).std()
    chute = p.iloc[i] / an.max() - 1
    return {"secteur": bas(ecart), "sommet": chute <= -0.30, "rebond": (chute <= -0.30) & (p.iloc[i] > p.iloc[i - 4]), "calme": bas(vol),
            "secteur_calme": bas(ecart) & (vol <= vol.median()), "elan": (p.iloc[i - 4] / p.iloc[i - 52] - 1).rank(pct=True) >= 0.8}


def etudier(prix: pd.DataFrame, marche: pd.Series, sect: pd.Series) -> dict:
    res = {}
    for m in marche.unique():
        p = prix.loc[:, marche == m]
        if p.shape[1] < 30:
            continue
        for i in range(52, len(p) - min(HORIZONS), PAS):
            q = p.loc[:, p.iloc[i - 52:i + 1].notna().all()]
            if q.shape[1] < 30:
                continue
            S = signaux(q, i, sect.reindex(q.columns))
            r = q.iloc[i - 52:i + 1].pct_change(fill_method=None).iloc[1:]
            mk = r.mean(axis=1)
            beta = 0.67 * r.sub(r.mean()).mul(mk - mk.mean(), axis=0).sum() / ((mk - mk.mean()) ** 2).sum() + 0.33
            for h in HORIZONS:
                if i + h >= len(p):
                    continue
                f = (q.iloc[i + h] / q.iloc[i] - 1).dropna()
                rf = RF * h / 52
                f = f - rf - beta.reindex(f.index) * (f.mean() - rf)
                for k, s in S.items():
                    t = f[s.reindex(f.index).fillna(False).astype(bool)]
                    if len(t) >= 3:
                        res.setdefault((k, h), {}).setdefault(i, []).append((t.sum(), len(t), (t > 0).sum()))
    out = {}
    for (k, h), d in res.items():
        x = np.array([sum(a for a, _, _ in l) / sum(n for _, n, _ in l) for _, l in sorted(d.items())])
        if len(x) < 24:
            continue
        moy, t = nw(x, int(np.ceil(h / PAS)))
        n = sum(n for l in d.values() for _, n, _ in l)
        out.setdefault(k, {})[str(h)] = {"m": round(moy * 100, 2), "t": round(t, 2), "dates": len(x), "n": int(n), "bat": round(sum(b for l in d.values() for _, _, b in l) / n * 100),
                                        "moities": [round(float(y.mean()) * 100, 2) for y in np.array_split(x, 2)]}
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--dossier", default="docs")
    a = a.parse_args()
    with open(os.path.join(a.dossier, "prix.json"), encoding="utf-8") as fh:
        P = json.load(fh)
    act = {f["t"]: f for f in P["titres"] if f.get("c") == "Actions" and f["t"] in P["cours"]}
    prix = pd.DataFrame({t: P["cours"][t] for t in act}, index=P["dates"], dtype=float)
    marche = pd.Series({t: "US" if "." not in t else "CA" if t.endswith(".TO") else "EU" for t in act})
    r = etudier(prix, marche, pd.Series({t: f.get("s") for t, f in act.items()}))
    with open(os.path.join(a.dossier, "signaux.json"), "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.date.today().isoformat(), "debut": P["dates"][52], "titres": len(act), "signaux": r}, fh, ensure_ascii=False, separators=(",", ":"))
    for k, h in r.items():
        print(k, {x: (y["m"], y["t"], y["moities"]) for x, y in h.items()})


if __name__ == "__main__":
    main()
