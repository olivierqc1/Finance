"""
Fiches détaillées des actions du Radar : cours quotidiens (chandelles), pires séances et la nouvelle
qui explique probablement chaque chute.

Pour chaque action du dernier relevé sous le seuil de son marché (S&P 500 −30 %, Europe −25 %,
Asie −20 %) et pour celles de l'onglet Valorisation :
  - cours quotidiens sur 18 mois (la moyenne 200 jours couvre toute l'année affichée) (ouverture, haut, bas, clôture, volume) pour le graphique ;
  - les 3 pires séances sur 12 mois ;
  - pour chacune : date de résultats trimestriels proche (Yahoo) et articles Google News publiés
    autour de la séance (flux RSS public, sans clé) ;
  - les nouvelles récentes Yahoo.
Les indicateurs (moyennes mobiles, MACD, RSI, Bollinger) sont calculés sur la page.

Sorties : docs/fiches/<TICKER>.json et docs/fiches/index.json.
Utilisation :  python fiches.py
               python fiches.py --nb-seances 3 --nb-articles 5
Pas un conseil financier.
"""

import argparse
import datetime as dt
import glob
import json
import os
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET

import pandas as pd
import requests
import yfinance as yf

SEUILS = {"S&P 500": -30, "Europe": -25, "Asie": -20}
# Langue de Google News selon la place de cotation (les articles locaux expliquent mieux les chutes)
LANGUES = {".MC": ("es", "ES"), ".DE": ("de", "DE"), ".PA": ("fr", "FR"), ".MI": ("it", "IT"),
           ".AS": ("nl", "NL"), ".BR": ("fr", "BE"), ".SW": ("de", "CH")}
SUFFIXES_NOM = r"(,?\s+(inc\.?|corp\.?|corporation|company|co\.|ltd\.?|plc|s\.?a\.?|se|n\.?v\.?|ag|holdings?|group|limited|class [a-c]))+$"


def nom_court(nom: str, tk: str) -> str:
    n = re.sub(SUFFIXES_NOM, "", (nom or "").strip(), flags=re.I).strip(" ,.")
    return n or tk.split(".")[0]


def cibles() -> pd.DataFrame:
    f = sorted(x for x in glob.glob("historique/*.csv") if not x.endswith("-groupes.csv"))[-1]
    r = pd.read_csv(f)
    garde = r.apply(lambda x: x["baisse"] <= SEUILS.get(x["marche"], -30), axis=1)
    sel = r[garde]
    if os.path.exists("docs/valo.json"):
        with open("docs/valo.json", encoding="utf-8") as fh:
            vt = {a["ticker"] for a in json.load(fh).get("actions", [])}
        sel = pd.concat([sel, r[r["ticker"].isin(vt)]])
    return sel.drop_duplicates("ticker")


def telecharger(tickers) -> dict[str, pd.DataFrame]:
    for essai in range(3):
        try:
            d = yf.download(sorted(tickers), period="550d", auto_adjust=True, progress=False,
                            threads=True, group_by="column")
            if d.empty:
                raise RuntimeError("vide")
            out = {}
            for tk in tickers:
                try:
                    o = pd.DataFrame({c: d[c][tk] for c in ("Open", "High", "Low", "Close", "Volume")}).dropna(
                        subset=["Close"])
                except KeyError:
                    continue
                if len(o) > 30:
                    out[tk] = o
            return out
        except Exception as e:
            print(f"  essai {essai + 1} échoué : {e}")
            time.sleep(20)
    raise RuntimeError("Téléchargement des cours impossible")


def dates_resultats(tk: str) -> list[pd.Timestamp]:
    try:
        e = yf.Ticker(tk).get_earnings_dates(limit=12)
        return [pd.Timestamp(x).tz_localize(None).normalize() for x in e.index] if e is not None else []
    except Exception:
        return []


def google_news(requete: str, jour: pd.Timestamp, langue=("en", "US"), n=5) -> list[dict]:
    """Articles Google News publiés entre la veille et le surlendemain de la séance."""
    hl, gl = langue
    q = f"{requete} after:{(jour - pd.Timedelta(days=2)).date()} before:{(jour + pd.Timedelta(days=3)).date()}"
    url = (f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}"
           f"&hl={hl}{'-' + gl if hl == 'en' else ''}&gl={gl}&ceid={gl}:{hl}")
    try:
        r = requests.get(url, timeout=20, headers={"User-Agent": "Mozilla/5.0 radar-baisses"})
        r.raise_for_status()
        items = ET.fromstring(r.content).findall(".//item")
    except Exception:
        return []
    out = []
    for it in items[:n]:
        titre = (it.findtext("title") or "").strip()
        source = (it.findtext("source") or "").strip()
        if source and titre.endswith(" - " + source):
            titre = titre[: -len(source) - 3]
        try:
            date = pd.Timestamp(it.findtext("pubDate")).tz_convert(None).isoformat()
        except Exception:
            date = ""
        out.append({"titre": titre, "lien": it.findtext("link") or "", "source": source, "date": date})
    return out


def nouvelles_yahoo(tk: str, n=5) -> list[dict]:
    try:
        brut = yf.Ticker(tk).news or []
    except Exception:
        return []
    out = []
    for x in brut[:n]:
        c = x.get("content", x)
        lien = (c.get("canonicalUrl") or {}).get("url") or c.get("link")
        if c.get("title") and lien:
            out.append({"titre": c["title"], "lien": lien, "date": c.get("pubDate") or "",
                        "source": (c.get("provider") or {}).get("displayName") or c.get("publisher") or ""})
    return out


def num(v, chiffres=5):
    return None if pd.isna(v) else float(f"{v:.{chiffres}g}")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--nb-seances", type=int, default=3, help="pires séances expliquées par titre")
    p.add_argument("--nb-articles", type=int, default=5)
    p.add_argument("--dossier", default="docs/fiches")
    a = p.parse_args()

    sel = cibles()
    print(f"{len(sel)} fiches à préparer…")
    cours = telecharger(sel["ticker"].tolist())
    os.makedirs(a.dossier, exist_ok=True)
    for f in glob.glob(f"{a.dossier}/*.json"):      # retire les fiches des titres sortis du radar
        os.remove(f)

    index = []
    for r in sel.itertuples():
        o = cours.get(r.ticker)
        if o is None:
            continue
        an = o[o.index >= o.index[-1] - pd.Timedelta(days=365)]
        rj = an["Close"].pct_change() * 100
        pires = rj.nsmallest(a.nb_seances)
        res = dates_resultats(r.ticker)
        nom = r.nom if isinstance(r.nom, str) else ""
        requete = f'"{nom_court(nom, r.ticker)}"' + (" stock" if "." not in r.ticker else "")
        langue = next((v for s, v in LANGUES.items() if r.ticker.endswith(s)), ("en", "US"))
        seances = []
        for jour, var in pires.items():
            if pd.isna(var):
                continue
            proche = [d for d in res if -3 <= (jour.normalize() - d).days <= 1]
            seances.append({"date": jour.date().isoformat(), "variation": round(float(var), 2),
                            "resultats": proche[0].date().isoformat() if proche else None,
                            "articles": google_news(requete, jour, langue, a.nb_articles)})
            time.sleep(0.5)
        fiche = {
            "ticker": r.ticker, "nom": nom, "marche": r.marche, "groupe": r.groupe, "categorie": r.categorie,
            "baisse": r.baisse, "groupe_perf": r.groupe_perf, "sous_sommet": r.sous_sommet,
            "indices": r.indices if isinstance(getattr(r, "indices", ""), str) else "",
            "maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
            "prochains_resultats": next((d.date().isoformat() for d in sorted(res) if d > pd.Timestamp.now().normalize()), None),
            "cours": {"t": [d.date().isoformat() for d in o.index], "o": [num(v) for v in o["Open"]],
                      "h": [num(v) for v in o["High"]], "l": [num(v) for v in o["Low"]],
                      "c": [num(v) for v in o["Close"]], "v": [num(v, 3) for v in o["Volume"]]},
            "seances": seances, "nouvelles": nouvelles_yahoo(r.ticker),
        }
        with open(f"{a.dossier}/{r.ticker}.json", "w", encoding="utf-8") as fh:
            json.dump(fiche, fh, ensure_ascii=False, separators=(",", ":"))
        index.append(r.ticker)
    with open(f"{a.dossier}/index.json", "w", encoding="utf-8") as fh:
        json.dump(sorted(index), fh)
    print(f"{len(index)} fiches écrites")


if __name__ == "__main__":
    main()
