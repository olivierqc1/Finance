"""
Vue d'ensemble du marché et nouvelles, pour les onglets « Marché » et « Nouvelles » de la page.

- Indicateurs : S&P 500 (SPY), S&P 500 équipondéré (RSP), Nasdaq 100 (QQQ), VIX, taux US 10 ans, USD/CAD.
- Historique sur 12 mois de SPY et RSP (graphique), performance des 11 secteurs sur 1 mois, depuis
  le 1er janvier et sur 12 mois.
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

INDICATEURS = {
    "SPY": "S&P 500 (SPY)",
    "RSP": "S&P 500 équipondéré",
    "QQQ": "Nasdaq 100",
    "^VIX": "VIX (volatilité)",
    "^TNX": "Taux US 10 ans",
    "CAD=X": "USD/CAD",
}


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
    prix = telecharger(list(INDICATEURS) + list(secteurs))
    fin = prix.index[-1]
    reperes = {"m1": fin - pd.Timedelta(days=30), "ytd": pd.Timestamp(fin.year, 1, 1),
               "a1": fin - pd.Timedelta(days=365)}

    indic = []
    for tk, nom in INDICATEURS.items():
        if tk not in prix:
            continue
        s = prix[tk].dropna()
        if len(s) < 2:
            continue
        indic.append({"ticker": tk, "nom": nom, "dernier": round(float(s.iloc[-1]), 2),
                      "j1": round((s.iloc[-1] / s.iloc[-2] - 1) * 100, 2),
                      **{k: perf(s, d) for k, d in reperes.items()}})

    sect = [{"etf": etf, "nom": nom, **{k: perf(prix[etf], d) for k, d in reperes.items()}}
            for etf, nom in secteurs.items() if etf in prix]

    serie = prix[[c for c in ("SPY", "RSP") if c in prix]]
    serie = serie[serie.index >= reperes["a1"]].dropna(how="all").round(2)
    graph = {"dates": [d.date().isoformat() for d in serie.index],
             **{c: [None if pd.isna(v) else float(v) for v in serie[c]] for c in serie}}

    print("Nouvelles…")
    news, vus = [], set()
    for tk in ["SPY"] + tickers_a_suivre(a.nb_actions):
        for n in nouvelles(tk):
            if n["lien"] not in vus:
                vus.add(n["lien"])
                news.append(n)
    news = sorted(news, key=lambda n: n["date"], reverse=True)[:a.nb_nouvelles]

    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
                   "cloture": fin.date().isoformat(), "indicateurs": indic, "secteurs": sect,
                   "graph": graph, "nouvelles": news}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(indic)} indicateurs, {len(sect)} secteurs, {len(news)} nouvelles")


if __name__ == "__main__":
    main()
