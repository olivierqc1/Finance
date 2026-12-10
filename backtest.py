"""
Test historique du Radar : que se serait-il passé si on avait acheté les actions signalées ?

On remonte 3 ans en arrière. Toutes les 4 semaines (21 séances), on refait le relevé du Radar avec les
cours connus ce jour-là (même logique que radar.py), puis on mesure ce que les actions signalées ont fait
1, 3 et 6 mois plus tard, comparé à l'indice (SPY / VGK) et à leur groupe (FNB du secteur ou du pays).
Stratégie simulée : chaque mois, poids égaux dans les actions signalées d'une catégorie, gardées un mois.

Limites (affichées sur la page) : composition actuelle des indices (biais du survivant : les sociétés
sorties de l'indice après une chute manquent, ce qui embellit les résultats), sans frais, sans impôts,
sans dividendes pour les FNB de référence (cours ajustés pour les actions).

Lourd (≈ 800 titres sur 4 ans) : ne tourne qu'une fois par semaine, sauf --forcer.
Sortie : docs/backtest.json.
Utilisation :  python backtest.py --forcer
               python backtest.py --annees 4 --pas 21
Pas un conseil financier.
"""

import argparse
import datetime as dt
import json
import os
import time

import numpy as np
import pandas as pd
import yfinance as yf

from radar import (PAYS_EUROPE, REF_EUROPE, REF_SP500, SECTEURS_SP500, analyser, univers_europe,
                   univers_sp500)

HORIZONS = {"m1": 21, "m3": 63, "m6": 126}
SEUILS = {"S&P 500": -30, "Europe": -25}


def a_jour(sortie: str, jours: int) -> bool:
    try:
        with open(sortie, encoding="utf-8") as fh:
            maj = dt.datetime.strptime(json.load(fh)["maj"], "%Y-%m-%d %H:%M UTC")
        return (dt.datetime.utcnow() - maj).days < jours
    except Exception:
        return False


def telecharger(tickers, annees: int) -> pd.DataFrame:
    for essai in range(3):
        try:
            d = yf.download(sorted(set(tickers)), period=f"{annees}y", auto_adjust=True, progress=False,
                            threads=True, group_by="column")
            prix = d["Close"] if isinstance(d.columns, pd.MultiIndex) else d
            prix = prix.dropna(how="all")
            if not prix.empty:
                return prix
        except Exception as e:
            print(f"  essai {essai + 1} échoué : {e}")
        time.sleep(30)
    raise RuntimeError("Téléchargement des cours impossible")


def signaux(prix: pd.DataFrame, univ: pd.DataFrame, ref: str, marche: str, pas: int,
            seance_min: float) -> pd.DataFrame:
    """Un relevé toutes les `pas` séances, avec les rendements futurs des actions signalées."""
    lignes = []
    for i in range(252, len(prix) - pas, pas):
        passe = prix.iloc[: i + 1]
        df, _, _ = analyser(passe, univ, ref, 365, seance_min)
        df = df[df["baisse"] <= SEUILS[marche]].copy()
        if df.empty:
            continue
        p0 = prix.iloc[i]
        for nom, h in HORIZONS.items():
            if i + h >= len(prix):
                continue
            futur = prix.iloc[i + h] / p0 - 1
            df[f"r_{nom}"] = df["ticker"].map(futur) * 100
            df[f"ex_ref_{nom}"] = df[f"r_{nom}"] - futur.get(ref, np.nan) * 100
            df[f"ex_grp_{nom}"] = df[f"r_{nom}"] - df["etf_groupe"].map(futur) * 100
        df["date"] = prix.index[i].date().isoformat()
        df["i"] = i
        lignes.append(df)
    return pd.concat(lignes, ignore_index=True) if lignes else pd.DataFrame()


def statistiques(sig: pd.DataFrame, marche: str) -> list[dict]:
    out = []
    for cat in ("isolee", "delaisse", "autre", "toutes"):
        s = sig if cat == "toutes" else sig[sig["categorie"] == cat]
        for nom in HORIZONS:
            col = f"ex_ref_{nom}"
            if col not in s or s[col].dropna().empty:
                continue
            x, r = s[col].dropna(), s[f"r_{nom}"].dropna()
            out.append({"marche": marche, "categorie": cat, "horizon": nom, "n": int(len(x)),
                        "rendement_moyen": round(float(r.mean()), 2), "rendement_median": round(float(r.median()), 2),
                        "exces_moyen": round(float(x.mean()), 2), "exces_median": round(float(x.median()), 2),
                        "exces_groupe_moyen": round(float(s[f"ex_grp_{nom}"].dropna().mean()), 2),
                        "gagnants": round(float((x > 0).mean() * 100), 1)})
    return out


def courbe(sig: pd.DataFrame, prix: pd.DataFrame, ref: str, pas: int) -> dict:
    """Stratégie mensuelle à poids égaux par catégorie, comparée à l'indice (base 100)."""
    dates = sorted(sig["i"].unique()) if not sig.empty else []
    if not dates:
        return {}
    grille = list(range(dates[0], len(prix) - pas, pas))
    res = {"dates": [prix.index[dates[0]].date().isoformat()]}
    for cat in ("isolee", "delaisse", "toutes", "indice"):
        v, serie = 100.0, [100.0]
        for i in grille:
            if cat == "indice":
                r = prix[ref].iloc[i + pas] / prix[ref].iloc[i] - 1 if ref in prix else 0
            else:
                s = sig[(sig["i"] == i) & ((sig["categorie"] == cat) | (cat == "toutes"))]
                tk = [t for t in s["ticker"] if t in prix]
                rr = (prix[tk].iloc[i + pas] / prix[tk].iloc[i] - 1).dropna() if tk else pd.Series(dtype=float)
                r = float(rr.mean()) if len(rr) else 0.0          # aucun signal : on reste en liquidités
            v *= 1 + (0 if pd.isna(r) else r)
            serie.append(round(v, 2))
        res[cat] = serie
    res["dates"] += [prix.index[i + pas].date().isoformat() for i in grille]
    return res


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--annees", type=int, default=4, help="historique téléchargé (1 an sert au premier relevé)")
    p.add_argument("--pas", type=int, default=21, help="séances entre deux relevés simulés")
    p.add_argument("--seance-min", type=float, default=-10)
    p.add_argument("--frequence", type=int, default=7, help="jours minimum entre deux calculs")
    p.add_argument("--forcer", action="store_true")
    p.add_argument("--sortie", default="docs/backtest.json")
    a = p.parse_args()
    if not a.forcer and a_jour(a.sortie, a.frequence):
        print("Test historique de moins d'une semaine : rien à faire.")
        return

    marches = []
    try:
        marches.append(("S&P 500", univers_sp500(), REF_SP500, [e for e, _ in SECTEURS_SP500.values()]))
    except Exception as e:
        print(f"S&P 500 indisponible : {e}")
    marches.append(("Europe", univers_europe(), REF_EUROPE, [e for e, _ in PAYS_EUROPE.values()]))

    stats, courbes, derniers = [], {}, []
    for marche, univ, ref, etfs in marches:
        print(f"{marche} : cours de {len(univ)} titres sur {a.annees} ans…")
        prix = telecharger(univ["ticker"].tolist() + etfs + [ref], a.annees)
        sig = signaux(prix, univ, ref, marche, a.pas, a.seance_min)
        print(f"  {len(sig)} signaux")
        if sig.empty:
            continue
        stats += statistiques(sig, marche)
        courbes[marche] = courbe(sig, prix, ref, a.pas)
        recents = sig[sig["categorie"] == "isolee"].sort_values("date").tail(15)
        derniers += [{"marche": marche, "date": r.date, "ticker": r.ticker, "nom": r.nom, "baisse": round(r.baisse, 1),
                      **{f"r_{h}": None if pd.isna(getattr(r, f"r_{h}", np.nan)) else round(getattr(r, f"r_{h}"), 1)
                         for h in HORIZONS}} for r in recents.itertuples()]

    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
                   "hypotheses": {"pas": a.pas, "annees": a.annees - 1, "seuils": SEUILS},
                   "stats": stats, "courbes": courbes, "derniers": derniers},
                  fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(stats)} statistiques écrites")


if __name__ == "__main__":
    main()
