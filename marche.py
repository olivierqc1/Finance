"""
Vue d'ensemble du marché et nouvelles, pour les onglets « Marché » et « Nouvelles » de la page.

- Indicateurs États-Unis : S&P 500 (SPY), S&P 500 équipondéré (RSP), Nasdaq 100 (QQQ), VIX, taux 10 ans, USD/CAD.
- Indicateurs Europe : Stoxx 600, Euro Stoxx 50, IBEX 35, DAX, CAC 40, EUR/USD, EUR/CAD.
- Historique sur 12 mois pour les graphiques (SPY, RSP, Stoxx 600, Euro Stoxx 50, IBEX 35), performance
  des 11 secteurs américains et des pays européens (FNB pays) sur 1 mois, depuis le 1er janvier et sur 12 mois.
- Nouvelles Yahoo Finance : marché (SPY) + actions du dernier relevé du Radar en plus forte baisse
  (S&P 500) et mieux classées dans l'onglet Valorisation.

Sortie : docs/marche.json.
Utilisation :  python marche.py
               python marche.py --nb-actions 15 --nb-nouvelles 80
Pas un conseil financier.
"""

import argparse
import datetime as dt
import glob
import json
import os
import time

import pandas as pd
import yfinance as yf

from radar import SECTEURS_SP500
from univers_europe import PAYS_EUROPE

INDICATEURS = {
    "SPY": "S&P 500 (SPY)",
    "RSP": "S&P 500 équipondéré",
    "QQQ": "Nasdaq 100",
    "^VIX": "VIX (volatilité)",
    "^TNX": "Taux US 10 ans",
    "CAD=X": "USD/CAD",
}
INDICATEURS_EUROPE = {
    "^STOXX": "Stoxx 600",
    "^STOXX50E": "Euro Stoxx 50",
    "^IBEX": "IBEX 35",
    "^GDAXI": "DAX",
    "^FCHI": "CAC 40",
    "EURUSD=X": "EUR/USD",
    "EURCAD=X": "EUR/CAD",
}
SERIES = ["SPY", "RSP", "^STOXX", "^STOXX50E", "^IBEX"]


def perf(s: pd.Series, depuis) -> float | None:
    s = s.dropna()
    s0 = s[s.index >= depuis]
    if s.empty or s0.empty:
        return None
    return round((s.iloc[-1] / s0.iloc[0] - 1) * 100, 2)


def telecharger(tickers) -> pd.DataFrame:
    for essai in range(3):
        try:
            d = yf.download(tickers, period="400d", auto_adjust=True, progress=False,
                            threads=True, group_by="column")
            prix = d["Close"] if isinstance(d.columns, pd.MultiIndex) else d
            prix = prix.dropna(how="all")
            if not prix.empty:
                return prix
        except Exception as e:
            print(f"  essai {essai + 1} échoué : {e}")
        time.sleep(15)
    raise RuntimeError("Téléchargement des cours impossible")


def nouvelles(tk: str, n: int = 8) -> list[dict]:
    """Nouvelles Yahoo d'un ticker ; gère l'ancien et le nouveau format de yfinance."""
    try:
        brut = yf.Ticker(tk).news or []
    except Exception:
        return []
    out = []
    for x in brut[:n]:
        c = x.get("content", x)
        titre = c.get("title")
        lien = (c.get("canonicalUrl") or {}).get("url") or (c.get("clickThroughUrl") or {}).get("url") \
            or c.get("link")
        date = c.get("pubDate") or c.get("displayTime")
        if not date and x.get("providerPublishTime"):
            date = dt.datetime.utcfromtimestamp(x["providerPublishTime"]).isoformat() + "Z"
        source = (c.get("provider") or {}).get("displayName") or c.get("publisher") or ""
        if titre and lien:
            out.append({"ticker": tk, "titre": titre, "lien": lien, "date": date or "",
                        "source": source, "resume": (c.get("summary") or "")[:280]})
    return out


def tickers_a_suivre(nb: int) -> list[str]:
    choix = []
    f = sorted(x for x in glob.glob("historique/*.csv") if not x.endswith("-groupes.csv"))
    if f:
        r = pd.read_csv(f[-1])
        choix += r[r["marche"] == "S&P 500"].sort_values("baisse")["ticker"].head(nb).tolist()
        choix += r[r["marche"] == "Europe"].sort_values("baisse")["ticker"].head(nb // 2).tolist()
    if os.path.exists("docs/valo.json"):
        with open("docs/valo.json", encoding="utf-8") as fh:
            choix += [a["ticker"] for a in json.load(fh).get("actions", [])[:nb]]
    return list(dict.fromkeys(choix))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--nb-actions", type=int, default=12, help="actions suivies pour les nouvelles")
    p.add_argument("--nb-nouvelles", type=int, default=60, help="nouvelles gardées au total")
    p.add_argument("--sortie", default="docs/marche.json")
    a = p.parse_args()

    secteurs = {etf: nom for etf, nom in SECTEURS_SP500.values()}
    pays = {etf: nom for nom, (etf, _) in PAYS_EUROPE.items()}
    prix = telecharger(list(INDICATEURS) + list(INDICATEURS_EUROPE) + list(secteurs) + list(pays))
    fin = prix.index[-1]
    reperes = {"m1": fin - pd.Timedelta(days=30), "ytd": pd.Timestamp(fin.year, 1, 1),
               "a1": fin - pd.Timedelta(days=365)}

    def indicateurs(liste):
        out = []
        for tk, nom in liste.items():
            if tk not in prix:
                continue
            s = prix[tk].dropna()
            if len(s) < 2:
                continue
            out.append({"ticker": tk, "nom": nom, "dernier": round(float(s.iloc[-1]), 4 if "=X" in tk else 2),
                        "j1": round((s.iloc[-1] / s.iloc[-2] - 1) * 100, 2),
                        **{k: perf(s, d) for k, d in reperes.items()}})
        return out
    indic, indic_eu = indicateurs(INDICATEURS), indicateurs(INDICATEURS_EUROPE)
    pays_eu = [{"etf": etf, "nom": nom, **{k: perf(prix[etf], d) for k, d in reperes.items()}}
               for etf, nom in pays.items() if etf in prix]

    sect = [{"etf": etf, "nom": nom, **{k: perf(prix[etf], d) for k, d in reperes.items()}}
            for etf, nom in secteurs.items() if etf in prix]

    serie = prix[[c for c in SERIES if c in prix]].ffill()
    serie = serie[serie.index >= reperes["a1"]].dropna(how="all").round(2)
    graph = {"dates": [d.date().isoformat() for d in serie.index],
             **{c: [None if pd.isna(v) else float(v) for v in serie[c]] for c in serie}}

    print("Nouvelles…")
    news, vus = [], set()
    for tk in ["SPY", "VGK"] + tickers_a_suivre(a.nb_actions):
        for n in nouvelles(tk):
            if n["lien"] not in vus:
                vus.add(n["lien"])
                news.append(n)
    news = sorted(news, key=lambda n: n["date"], reverse=True)[:a.nb_nouvelles]

    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
                   "cloture": fin.date().isoformat(), "indicateurs": indic, "secteurs": sect,
                   "indicateurs_europe": indic_eu, "pays_europe": pays_eu,
                   "graph": graph, "nouvelles": news}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(indic)} indicateurs, {len(sect)} secteurs, {len(news)} nouvelles")


if __name__ == "__main__":
    main()
