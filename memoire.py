"""
Mémoire par titre : garde au même endroit ce que l'app pensait de chaque action, puis vérifie si elle avait raison.

1. Archive (source de vérité) : historique/predictions/AAAA-Sxx.csv, un fichier par semaine (le dernier relevé de la semaine
   remplace les précédents). Une ligne par titre : potentiels par méthode, décote, contrôle, nombre d'analystes.
2. docs/memoire.json, lu par l'accueil du site : les dernières semaines de chaque titre (pour signaler ce qui a changé sur
   les titres détenus) et la qualité des prédictions.
3. Qualité : après 13, 26 et 52 semaines, corrélation de rang (Spearman) entre le potentiel annoncé et le rendement réalisé
   au-delà de la médiane de l'univers, par méthode. Une mesure n'est dite significative que si |t| > 2, avec un nombre
   d'observations ramené aux périodes qui ne se chevauchent pas. Aucune donnée n'est reconstituée pour le passé.

Utilisation : python memoire.py [--dossier docs] [--archive historique/predictions]
"""

import argparse
import datetime as dt
import glob
import json
import os

import numpy as np
import pandas as pd

METHODES = ["pot", "fcfe", "comp", "analystes", "ddm", "ctrl"]
COLONNES = ["date", "t", "prix", "pot", "fcfe", "ddm", "analystes", "an_n", "decote", "inverse", "ctrl", "ctrl_recent", "base",
            "comp", "note", "corr_s", "etoile", "rates", "avis", "indus"]
HORIZONS = [13, 26, 52]


def dernier(serie: list) -> float | None:
    return next((x for x in reversed(serie or []) if x is not None), None)


def photo(titres: list[dict], cours: dict, jour: str) -> pd.DataFrame:
    """Évaluations du jour ; un titre repris d'un relevé précédent (`du`) n'est pas réarchivé comme s'il était frais."""
    l = []
    for v in titres:
        if v.get("du"):
            continue
        c = v.get("ctrl") or {}
        l.append({"date": jour, "t": v["t"], "prix": dernier(cours.get(v["t"])), **{k: v.get(k) for k in ("pot", "fcfe", "ddm", "analystes", "an_n", "decote", "inverse", "base")},
                  "ctrl": c.get("pot"), "ctrl_recent": c.get("pot_recent"),
                  "comp": v.get("comp"), "note": v.get("note"), "corr_s": v.get("corr_s"), "indus": (v.get("indus") or {}).get("score"),
                  "etoile": None if v.get("rates") is None else int(not v["rates"]), "rates": " ".join(v.get("rates") or []),
                  "avis": " ".join(s + ":".join(map(str, x)) for s, k in (("+", "pour"), ("-", "contre")) for x in (v.get("avis") or {}).get(k, []))})
    return pd.DataFrame(l, columns=COLONNES)


def rang_corr(a: pd.Series, b: pd.Series) -> float | None:
    d = pd.concat([a, b], axis=1).dropna()
    if len(d) < 30:
        return None
    r = d.rank()
    return float(r.iloc[:, 0].corr(r.iloc[:, 1])) if r.std().min() > 0 else None


def qualite(archives: list[pd.DataFrame], dates: list[str], cours: dict) -> dict:
    """Prédit contre réalisé, à partir de prix.json seulement (cours ajustés aux deux dates, donc comparables)."""
    jours = pd.to_datetime(pd.Series(dates))
    out = {}
    for h in HORIZONS:
        ics = {m: [] for m in METHODES}
        for a in archives:
            i = int(jours.searchsorted(pd.Timestamp(a["date"].iloc[0]), side="right")) - 1
            if i < 0 or i + h >= len(dates):
                continue
            r = pd.Series({t: cours[t][i + h] / cours[t][i] - 1 for t in a["t"] if cours.get(t) and cours[t][i] and cours[t][i + h]}, dtype=float)
            if len(r) < 30:
                continue
            r -= r.median()
            for m in METHODES:
                ic = rang_corr(a.set_index("t")[m].astype(float), r)
                if ic is not None:
                    ics[m].append(ic)
        res = {}
        for m, l in ics.items():
            if not l:
                continue
            n_eff = max(1.0, len(l) / h)                     # semaines qui se chevauchent : ce ne sont pas des preuves séparées
            tstat = float(np.mean(l) / (np.std(l, ddof=1) / np.sqrt(n_eff))) if n_eff >= 3 and np.std(l, ddof=1) > 0 else None
            res[m] = {"ic": round(float(np.mean(l)), 3), "n": len(l), "t": None if tstat is None else round(tstat, 2)}
        if res:
            out[str(h)] = res
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--dossier", default="docs")
    p.add_argument("--archive", default="historique/predictions")
    p.add_argument("--semaines", type=int, default=9, help="semaines gardées dans memoire.json")
    a = p.parse_args()
    lire = lambda n: json.load(open(os.path.join(a.dossier, n), encoding="utf-8"))
    V, P = lire("valeur_univers.json"), lire("prix.json")
    jour = dt.datetime.now(dt.timezone.utc).date()
    os.makedirs(a.archive, exist_ok=True)
    x = photo(V["titres"], P["cours"], jour.isoformat())
    an, sem, _ = jour.isocalendar()
    chemin = os.path.join(a.archive, f"{an}-S{sem:02d}.csv")
    if len(x) >= 100:
        if os.path.exists(chemin):                           # titres absents aujourd'hui : on garde leur ligne de la semaine
            vieux = pd.read_csv(chemin)
            x = pd.concat([x, vieux[~vieux["t"].isin(x["t"])]], ignore_index=True)
        x.sort_values("t").to_csv(chemin, index=False)
    archives = [pd.read_csv(f) for f in sorted(glob.glob(os.path.join(a.archive, "*.csv")))]
    archives = [d for d in archives if len(d)]
    if not archives:
        raise RuntimeError("Aucune évaluation à garder")
    champs = ["prix", "pot", "fcfe", "analystes", "decote", "ctrl", "ctrl_recent"]
    recents, t = archives[-a.semaines:], {}
    for i, d in enumerate(recents):
        for r in d[["t", *champs]].itertuples(index=False):
            t.setdefault(r[0], [None] * len(recents))[i] = [None if pd.isna(v) else round(float(v), 2) for v in r[1:]]
    # date majoritaire de la semaine (une ligne gardée d'un relevé précédent peut être plus vieille)
    date_de = lambda d: str(d["date"].max())
    premiere = dt.date.fromisoformat(date_de(archives[0]))
    M = {"maj": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"), "champs": champs, "dates": [date_de(d) for d in recents], "t": t,
         "qualite": qualite(archives, P["dates"], P["cours"]), "semaines": len(archives), "depuis": premiere.isoformat(),
         "premiere_mesure": (premiere + dt.timedelta(weeks=HORIZONS[0] + 1)).isoformat()}
    with open(os.path.join(a.dossier, "memoire.json"), "w", encoding="utf-8") as fh:
        json.dump(M, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(x)} titres archivés ({chemin}), {len(archives)} semaine(s), qualité : {M['qualite'] or 'pas encore mesurable'}")


if __name__ == "__main__":
    main()
