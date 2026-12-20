"""
Fiches détaillées des actions du Radar : cours quotidiens (chandelles), pires séances et la nouvelle
qui explique probablement chaque chute.

Pour chaque action du dernier relevé sous le seuil de son marché (S&P 500 −30 %, Europe −25 %,
Asie −20 %) et pour celles de l'onglet Valorisation :
  - cours quotidiens sur 18 mois (la moyenne 200 jours couvre toute l'année affichée) (ouverture, haut, bas, clôture, volume) pour le graphique ;
  - les 3 pires séances sur 12 mois ;
  - pour chacune : date de résultats trimestriels proche (Yahoo) et articles Google News publiés
    autour de la séance (flux RSS public, sans clé) ;
  - les nouvelles récentes Yahoo, le dividende et une courte description de l'entreprise.
Écrit aussi le calendrier des résultats des 60 prochains jours (titres des fiches, IBEX 35, Euro Stoxx 50,
actions américaines avec CDR en CAD et titres de univers_extra.txt).
Les indicateurs (moyennes mobiles, MACD, RSI, Bollinger) sont calculés sur la page.

Sorties : docs/fiches/<TICKER>.json, docs/fiches/index.json et docs/calendrier.json.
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

from univers_europe import EURO_STOXX_50, PAYS_EUROPE
from yahoo import rendement_dividende, telecharger_robuste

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
    d = telecharger_robuste(tickers, champs=("Open", "High", "Low", "Close", "Volume"), period="550d")
    out = {}
    for tk in d["Close"].columns:
        o = pd.DataFrame({c: d[c][tk] if tk in d[c] else float("nan") for c in d}).dropna(subset=["Close"])
        if len(o) > 30:
            out[tk] = o
    return out


_RES = {}


def _resultats_df(tk: str):
    """Tableau Yahoo des publications (estimation et BPA publié), mis en cache : un seul appel par titre."""
    if tk not in _RES:
        try:
            _RES[tk] = yf.Ticker(tk).get_earnings_dates(limit=12)
        except Exception:
            _RES[tk] = None
    return _RES[tk]


def dates_resultats(tk: str) -> list[pd.Timestamp]:
    e = _resultats_df(tk)
    return [pd.Timestamp(x).tz_localize(None).normalize() for x in e.index] if e is not None else []


def surprises(tk: str, cours: pd.Series | None = None, n: int = 8) -> list[dict]:
    """
    Résultats publiés vs attentes des analystes (BPA) pour les n dernières publications, avec la réaction
    du cours (clôture de la veille → clôture du lendemain, pour couvrir avant et après la séance).
    """
    e = _resultats_df(tk)
    if e is None or e.empty:
        return []
    col = {c.lower(): c for c in e.columns}
    est, pub = col.get("eps estimate"), col.get("reported eps")
    if not est or not pub:
        return []
    out = []
    for date, ligne in e.sort_index(ascending=False).iterrows():
        if pd.isna(ligne[pub]):
            continue
        j = pd.Timestamp(date).tz_localize(None).normalize()
        reac = None
        if cours is not None and len(cours):
            avant, apres = cours[cours.index < j], cours[cours.index > j]
            if len(avant) and len(apres):
                reac = round(float(apres.iloc[0] / avant.iloc[-1] - 1) * 100, 2)
        e_, p_ = ligne[est], ligne[pub]
        out.append({"date": j.date().isoformat(), "estime": None if pd.isna(e_) else round(float(e_), 3), "publie": round(float(p_), 3),
                    "surprise": round(float((p_ - e_) / abs(e_) * 100), 1) if pd.notna(e_) and e_ else None, "reaction": reac})
        if len(out) >= n:
            break
    return out


# Événements qui rendent les comptes passés non comparables (le DCF sur 3 ans devient faux)
EVENEMENTS = [
    ("scission", re.compile(r"spin[- ]?off|spinoff|split[- ]?off|demerger|scission|escisi[oó]n|separation of (its|the)|completes separation|abspaltung", re.I)),
    ("fusion", re.compile(r"completes? (the )?(merger|acquisition|sale|divestiture)|closes? (the )?(merger|acquisition|sale)|to be acquired|agrees? to be bought|definitive (merger )?agreement", re.I)),
]


def evenement(seances: list[dict], nouvelles: list[dict]) -> dict | None:
    """Premier événement d'entreprise trouvé dans les titres d'articles (séances + nouvelles), le plus récent d'abord."""
    arts = [a for s in seances for a in s.get("articles", [])] + list(nouvelles or [])
    for a in sorted(arts, key=lambda x: x.get("date") or "", reverse=True):
        for typ, rx in EVENEMENTS:
            if rx.search(a.get("titre") or ""):
                return {"type": typ, "date": (a.get("date") or "")[:10], "titre": a.get("titre"), "lien": a.get("lien")}
    return None


def liens(c: pd.Series, secteur: pd.Series | None, marche: pd.Series | None) -> dict:
    """Corrélation et bêta (rendements quotidiens) avec le FNB du secteur ou du pays et avec le marché, sur ~18 mois et 3 mois."""
    r = c.pct_change()
    out = {}
    for nom, ref in (("secteur", secteur), ("marche", marche)):
        if ref is None or len(ref) < 60:
            continue
        d = pd.concat([r, ref.pct_change()], axis=1, join="inner").dropna()
        if len(d) < 60:
            continue
        for suf, x in (("", d), ("_3m", d.iloc[-63:])):
            out[f"corr_{nom}{suf}"] = round(float(x.iloc[:, 0].corr(x.iloc[:, 1])), 2)
            out[f"beta_{nom}{suf}"] = round(float(x.iloc[:, 0].cov(x.iloc[:, 1]) / x.iloc[:, 1].var()), 2)
    return out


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


def infos(tk: str) -> dict:
    """Dividende, valorisation et description courte (Yahoo)."""
    try:
        i = yf.Ticker(tk).info or {}
    except Exception:
        return {}
    rdt = rendement_dividende(i)
    ex = i.get("exDividendDate")
    return {"rdt_div": round(rdt, 2) if isinstance(rdt, (int, float)) else None,
            "ex_div": dt.datetime.utcfromtimestamp(ex).date().isoformat() if isinstance(ex, (int, float)) else None,
            "distribution": round(i["payoutRatio"] * 100, 1) if isinstance(i.get("payoutRatio"), (int, float)) else None,
            "pe": i.get("trailingPE"), "pe_prevu": i.get("forwardPE"), "devise": i.get("currency"),
            "cap_g": round(i["marketCap"] / 1e9, 1) if i.get("marketCap") else None,
            "description": (i.get("longBusinessSummary") or "")[:500]}


# Lignes des états financiers Yahoo, des revenus jusqu'au cash-flow libre (noms possibles par ligne)
LIGNES_ETATS = [
    ("revenus", "res", ("Total Revenue", "Operating Revenue")),
    ("ebitda", "res", ("EBITDA", "Normalized EBITDA")),
    ("ebit", "res", ("EBIT", "Operating Income")),
    ("interets", "res", ("Interest Expense", "Interest Expense Non Operating")),
    ("impots", "res", ("Tax Provision",)),
    ("net", "res", ("Net Income", "Net Income Common Stockholders")),
    ("cfo", "cf", ("Operating Cash Flow", "Cash Flow From Continuing Operating Activities")),
    ("capex", "cf", ("Capital Expenditure",)),
    ("sbc", "cf", ("Stock Based Compensation",)),
    ("fcf", "cf", ("Free Cash Flow",)),
    ("emprunts_nets", "cf", ("Net Issuance Payments Of Debt", "Net Long Term Debt Issuance")),
    ("dividendes", "cf", ("Cash Dividends Paid", "Common Stock Dividend Paid")),
    ("rachats", "cf", ("Repurchase Of Capital Stock", "Common Stock Payments")),
]


def etats_annuels(tk: str) -> dict:
    """Comptes annuels (4 exercices, en millions, devise des comptes) : des revenus jusqu'au cash-flow."""
    try:
        t = yf.Ticker(tk)
        tables = {"res": t.income_stmt, "cf": t.cashflow}
    except Exception:
        return {}
    cols = None
    for df in tables.values():
        if df is not None and not df.empty:
            cols = sorted(df.columns)[-4:]
            break
    if cols is None:
        return {}
    lignes = {}
    for cle, table, noms in LIGNES_ETATS:
        df = tables[table]
        nom = next((n for n in noms if df is not None and n in df.index), None)
        if nom is None:
            continue
        lignes[cle] = [None if c not in df.columns or pd.isna(df.at[nom, c]) else round(float(df.at[nom, c]) / 1e6, 1)
                       for c in cols]
    return {"annees": [pd.Timestamp(c).date().isoformat() for c in cols], "lignes": lignes} if lignes else {}


def tickers_calendrier(fiches: list[str]) -> dict[str, str]:
    """Ticker -> nom, pour le calendrier des résultats."""
    from valorisation import CDR_CAD
    noms = {}
    try:
        from radar import univers_sp500
        sp = univers_sp500()
        noms.update({t: n for t, n in zip(sp["ticker"], sp["nom"]) if t in CDR_CAD})
    except Exception:
        noms.update({t: "" for t in CDR_CAD})
    noms.update({t: "" for t in PAYS_EUROPE["Espagne"][1]})
    noms.update({t: "" for t in EURO_STOXX_50})
    if os.path.exists("univers_extra.txt"):
        with open("univers_extra.txt", encoding="utf-8") as fh:
            noms.update({l.split("#")[0].strip(): "" for l in fh if l.split("#")[0].strip()})
    noms.update({t: "" for t in fiches if t not in noms})
    return noms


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
    # FNB du secteur (S&P 500) ou du pays (Europe, Asie) de chaque titre, d'après le relevé du jour
    etf_groupe, ref_marche = {}, {"S&P 500": "SPY", "Europe": "VGK", "Asie": "AAXJ"}
    fg = sorted(glob.glob("historique/*-groupes.csv"))
    if fg:
        g = pd.read_csv(fg[-1])
        etf_groupe = {(m, gr): e for m, gr, e in zip(g["marche"], g["groupe"], g["etf_groupe"]) if isinstance(e, str)}
    refs = sorted(set(etf_groupe.values()) | set(ref_marche.values()))
    cours = telecharger(sel["ticker"].tolist() + refs)
    os.makedirs(a.dossier, exist_ok=True)
    for f in glob.glob(f"{a.dossier}/*.json"):      # retire les fiches des titres sortis du radar
        os.remove(f)

    index, resultats, evenements = [], {}, {}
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
            "seances": seances, "nouvelles": (nouv := nouvelles_yahoo(r.ticker)), "evenement": evenement(seances, nouv), "infos": infos(r.ticker), "etats": etats_annuels(r.ticker),
            "surprises": surprises(r.ticker, o["Close"]),
            "liens": {"etf": etf_groupe.get((r.marche, r.groupe)), "ref": ref_marche.get(r.marche),
                      **liens(o["Close"], cours[etf_groupe[(r.marche, r.groupe)]]["Close"] if etf_groupe.get((r.marche, r.groupe)) in cours else None,
                              cours[ref_marche[r.marche]]["Close"] if ref_marche.get(r.marche) in cours else None)},
        }
        resultats[r.ticker] = (nom, res)
        with open(f"{a.dossier}/{r.ticker}.json", "w", encoding="utf-8") as fh:
            json.dump(fiche, fh, ensure_ascii=False, separators=(",", ":"))
        index.append(r.ticker)
        if fiche.get("evenement"):
            evenements[r.ticker] = fiche["evenement"]
    with open(f"{a.dossier}/index.json", "w", encoding="utf-8") as fh:
        json.dump(sorted(index), fh)
    with open(os.path.join(os.path.dirname(a.dossier.rstrip("/")) or ".", "evenements.json"), "w", encoding="utf-8") as fh:
        json.dump(evenements, fh, ensure_ascii=False)
    print(f"{len(index)} fiches écrites")

    # Calendrier des résultats des 60 prochains jours
    aujourdhui, cal = pd.Timestamp.now().normalize(), []
    for tk, nom in tickers_calendrier(index).items():
        nom_f, res = resultats.get(tk, (nom, None))
        if res is None:
            res = dates_resultats(tk)
            time.sleep(0.2)
        prochaines = [d for d in res if 0 <= (d - aujourdhui).days <= 60]
        if prochaines:
            cal.append({"ticker": tk, "nom": nom_f or nom, "date": min(prochaines).date().isoformat(),
                        "fiche": tk in index})
    with open("docs/calendrier.json", "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
                   "resultats": sorted(cal, key=lambda x: x["date"])}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Calendrier : {len(cal)} publications de résultats à venir")


if __name__ == "__main__":
    main()
