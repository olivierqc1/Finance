"""
Valorisation des actions du S&P 500 et d'Europe en forte baisse : ratios comparés au secteur + DCF indicatif.

Part du dernier relevé du Radar (historique/AAAA-MM-JJ.csv), garde les actions du S&P 500 et
d'Europe qui ont baissé d'au moins --baisse-min % sur 12 mois, puis pour chacune :
  - ratios (P/E, P/E prévu, VE/EBITDA, P/ventes, rendement FCF, croissance, marge) ;
  - médiane du même ratio pour son secteur (GICS dans le S&P 500 ; secteur Yahoo pour l'Europe) ;
  - un DCF indicatif sur 10 ans à partir du FCF diminué de la rémunération en actions (voir dcf()) ;
    pour les financières (banques, assureurs), un P/B justifié par le ROE à la place (voir pb_justifie()) ;
  - un CDR en CAD disponible ou non (achat sans frais de change sur Wealthsimple).
Les actions sont classées par score : décote vs secteur + potentiel DCF, priorité aux CDR.

Les montants (capitalisation, DCF) sont dans la devise de cotation (USD, EUR, GBP…).
Sortie : docs/valo.json, lu par l'onglet « Valorisation » de la page.

Utilisation :  python valorisation.py
               python valorisation.py --baisse-min -20 --taux-sans-risque 4.3
Pas un conseil financier.
"""

import argparse
import datetime as dt
import glob
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import yfinance as yf

from radar import univers_europe, univers_sp500

# Secteurs Yahoo (Europe) -> mêmes libellés que les secteurs GICS du S&P 500
SECTEURS_YAHOO = {
    "Technology": "Techno", "Healthcare": "Santé", "Financial Services": "Financières",
    "Consumer Cyclical": "Conso. discr.", "Consumer Defensive": "Conso. de base", "Energy": "Énergie",
    "Industrials": "Industrie", "Basic Materials": "Matériaux", "Utilities": "Serv. publics",
    "Real Estate": "Immobilier", "Communication Services": "Communication"}

# Ticker américain -> CDR CIBC en CAD (couvert contre le change).
# Source : annuaire cdr.cibc.com, relevé le 8 déc. 2026. À mettre à jour quand CIBC en ajoute.
CDR_CAD = {
    "MMM": "MMMM", "ABT": "ABT", "ABBV": "ABBV", "ADBE": "ADBE", "AMD": "AMD", "ABNB": "ABNB",
    "GOOGL": "GOOG", "GOOG": "GOOG", "AMZN": "AMZN", "AXP": "AXP", "AMGN": "AMGN", "APH": "APH",
    "AAPL": "AAPL", "AMAT": "AMAT", "APP": "APPS", "ANET": "ANET", "AZO": "AZO", "BAC": "BOFA",
    "BRK-B": "BRK", "BLK": "BLK", "BX": "BX", "BA": "BA", "BKNG": "BKNG", "BMY": "BMY",
    "AVGO": "AVGO", "CAT": "CATR", "SCHW": "SCHW", "CVX": "CVX", "CMG": "CMGS", "CSCO": "CSCO",
    "C": "CITI", "KO": "COLA", "COIN": "COIN", "STZ": "STZ", "CEG": "CEGS", "COST": "COST",
    "CRWD": "CRWD", "CVS": "CVS", "DHI": "DHI", "DDOG": "DDOG", "DE": "DEER", "DELL": "DELL",
    "LLY": "LLY", "XOM": "XOM", "FISV": "FISV", "FI": "FISV", "F": "F", "FTNT": "FTNT",
    "FCX": "FCXS", "GE": "GE", "GEV": "GEV", "GILD": "GILD", "GS": "GS", "HD": "HD",
    "HON": "HON", "HONA": "HONA", "IBM": "IBM", "INTC": "INTC", "INTU": "INTU", "ISRG": "ISRG",
    "JNJ": "JNJ", "JPM": "JPM", "KKR": "KKR", "KLAC": "KLAC", "LRCX": "LRCX", "LMT": "LMT",
    "LULU": "LULU", "MRVL": "MRV", "MA": "MA", "MCD": "MCD", "MRK": "MRK", "META": "META",
    "MU": "MU", "MSFT": "MSFT", "MS": "MS", "NFLX": "NFLX", "NEE": "NEE", "NKE": "NKE",
    "NOC": "NOC", "NVDA": "NVDA", "OXY": "OXY", "ORCL": "ORAC", "PLTR": "PLTR", "PANW": "PANW",
    "PYPL": "PYPL", "PEP": "PEP", "PFE": "PFE", "PM": "ZYNS", "PG": "PG", "QCOM": "QCOM",
    "PWR": "PWRS", "RDDT": "RDDT", "HOOD": "HOOD", "RTX": "RTX", "SPGI": "SPGI", "CRM": "CRM",
    "SNDK": "SNDK", "NOW": "NOWS", "SBUX": "SBUX", "SYK": "SYK", "SMCI": "SMCI", "TMUS": "TMUS",
    "TSLA": "TSLA", "TXN": "TXN", "TMO": "TMO", "TJX": "TJX", "UBER": "UBER", "UNP": "UNP",
    "UNH": "UNH", "UPS": "UPS", "VLO": "VLO", "VZ": "VZ", "VRT": "VRT", "V": "VISA",
    "WMT": "WMT", "DIS": "DIS", "WM": "WAST", "WFC": "WFCS", "WDC": "WDC",
}

# Ratios lus dans yfinance : clé de sortie -> (champ Yahoo, « plus bas = moins cher » ?)
RATIOS = {
    "pe": ("trailingPE", True),
    "pe_prevu": ("forwardPE", True),
    "ve_ebitda": ("enterpriseToEbitda", True),
    "p_ventes": ("priceToSalesTrailing12Months", True),
    "p_b": ("priceToBook", True),
}


def dernier_releve(dossier="historique") -> tuple[str, pd.DataFrame]:
    f = sorted(x for x in glob.glob(f"{dossier}/*.csv") if not x.endswith("-groupes.csv"))[-1]
    return os.path.basename(f)[:10], pd.read_csv(f)


def lire_info(tk: str) -> dict:
    """Infos Yahoo d'un ticker ; un dict vide si rien n'arrive (ticker radié, limite de requêtes)."""
    for essai in range(3):
        try:
            i = yf.Ticker(tk).info or {}
            if i.get("marketCap"):
                return i
        except Exception:
            pass
        time.sleep(2 + 3 * essai)
    return {}


def ligne(tk: str, i: dict) -> dict:
    cap = i.get("marketCap")
    fcf = i.get("freeCashflow")
    r = {"ticker": tk, "cap": cap, "prix": i.get("currentPrice") or i.get("regularMarketPrice"),
         "beta": i.get("beta"), "fcf": fcf,
         "croissance": _pct(i.get("revenueGrowth")), "marge_op": _pct(i.get("operatingMargins")),
         "rdt_fcf": fcf / cap * 100 if fcf and cap else None,
         "cible": i.get("targetMeanPrice"), "recommandation": i.get("recommendationKey"),
         "devise": i.get("currency"), "secteur_yahoo": SECTEURS_YAHOO.get(i.get("sector"), i.get("sector")),
         "nom_yahoo": i.get("shortName") or i.get("longName"), "industrie": i.get("industry") or "",
         "roe": _pct(i.get("returnOnEquity")), "rdt_div": _pct(i.get("dividendYield")) if (i.get("dividendYield") or 0) < 1
         else i.get("dividendYield")}
    for cle, (champ, _) in RATIOS.items():
        v = i.get(champ)
        r[cle] = v if isinstance(v, (int, float)) and 0 < v < 500 else None  # négatif = non significatif
    return r


def _pct(v):
    return v * 100 if isinstance(v, (int, float)) else None


def remuneration_actions(tk: str):
    """Rémunération en actions (SBC) du dernier exercice, dans la devise des états financiers."""
    try:
        cf = yf.Ticker(tk).cashflow
        for ligne_cf in ("Stock Based Compensation", "StockBasedCompensation"):
            if ligne_cf in cf.index:
                v = cf.loc[ligne_cf].dropna()
                return float(v.iloc[0]) if len(v) else None
    except Exception:
        pass
    return None


def pb_justifie(pb, roe, beta, rf, prime, g_terminal):
    """
    Banques et assureurs : le FCF n'a pas de sens. Valeur juste = P/B justifié × valeur comptable,
    avec P/B justifié = (ROE − g) / (k − g). Retourne (P/B justifié, potentiel en %).
    """
    if pb is None or pd.isna(pb) or pb <= 0 or roe is None or pd.isna(roe):
        return None, None
    k = float(np.clip(rf + (beta if beta and not pd.isna(beta) and beta > 0 else 1.0) * prime, 0.07, 0.14))
    juste = max((roe / 100 - g_terminal) / (k - g_terminal), 0.0)
    return juste, (juste / pb - 1) * 100


def dcf(fcf, cap, croissance, beta, rf, prime, g_terminal):
    """
    DCF indicatif sur 10 ans, en valeur de l'action (FCF après intérêts, donc valeur des fonds propres).
    - Croissance de départ : croissance des revenus bornée entre -5 % et 20 %,
      puis convergence linéaire vers g_terminal en année 10.
    - Taux d'actualisation : rf + bêta × prime, borné entre 7 % et 14 %.
    Retourne (valeur, potentiel en % vs capitalisation) ou (None, None) si FCF ≤ 0.
    """
    ok = lambda v: v is not None and not pd.isna(v)
    if not ok(fcf) or fcf <= 0 or not ok(cap) or cap <= 0:
        return None, None
    g0 = np.clip((croissance if ok(croissance) else 0) / 100, -0.05, 0.20)
    k = float(np.clip(rf + (beta if ok(beta) and beta > 0 else 1.0) * prime, 0.07, 0.14))
    v, f = 0.0, fcf
    for t in range(1, 11):
        g = g0 + (g_terminal - g0) * (t - 1) / 9
        f *= 1 + g
        v += f / (1 + k) ** t
    v += f * (1 + g_terminal) / (k - g_terminal) / (1 + k) ** 10
    return v, (v / cap - 1) * 100


SECTEURS_EUROPE: dict[str, str] = {}   # ticker -> secteur, réutilisé par donnees_portefeuille.py


def valoriser(marche: str, cibles: pd.DataFrame, univ: pd.DataFrame, hyp) -> list[dict]:
    with ThreadPoolExecutor(max_workers=6) as ex:
        infos = dict(zip(univ["ticker"], ex.map(lire_info, univ["ticker"])))
    tous = pd.DataFrame([ligne(tk, i) for tk, i in infos.items() if i])
    if tous.empty:
        return []
    tous = tous.merge(univ[["ticker", "nom", "groupe"]], on="ticker", how="left")
    if marche == "Europe":                     # comparables = même secteur, toute l'Europe
        tous["pays"] = tous["groupe"]
        tous["groupe"] = tous["secteur_yahoo"]
        tous["nom"] = tous["nom"].where(tous["nom"].fillna("") != "", tous["nom_yahoo"])
        SECTEURS_EUROPE.update({t: g for t, g in zip(tous["ticker"], tous["groupe"]) if isinstance(g, str)})
    print(f"  {len(tous)} titres avec données")

    comp = ["pe", "pe_prevu", "ve_ebitda", "p_ventes", "p_b", "roe", "rdt_fcf", "rdt_div", "croissance", "marge_op"]
    med = tous.groupby("groupe")[comp].median()
    lignes = []
    for _, r in cibles.iterrows():
        d = tous[tous["ticker"] == r["ticker"]]
        if d.empty:
            continue
        d = d.iloc[0]
        m = med.loc[d["groupe"]] if d["groupe"] in med.index else pd.Series(dtype=float)
        # P/B justifié seulement pour les banques et assureurs (pas pour les fintech comme FIS ou Visa)
        financiere = d["groupe"] == "Financières" and bool(re.search(r"bank|insurance|banco|seguros|capital markets",
                                                                       str(d.get("industrie") or ""), re.I))
        sbc = None if financiere else remuneration_actions(r["ticker"])
        fcf_ajuste = d["fcf"] - sbc if pd.notna(d["fcf"]) and sbc else d["fcf"]
        if financiere:
            methode, val = "pb", None
            pbj, pot = pb_justifie(d["p_b"], d["roe"], d["beta"], *hyp)
        else:
            methode, pbj = "dcf", None
            val, pot = dcf(fcf_ajuste, d["cap"], d["croissance"], d["beta"], *hyp)
        # Décote moyenne vs secteur sur les ratios de prix disponibles (négatif = moins cher).
        ecarts = [(d[c] / m[c] - 1) * 100 for c in RATIOS if pd.notna(d[c]) and pd.notna(m.get(c))
                  and m.get(c)]
        decote = float(np.mean(ecarts)) if ecarts else None
        score = (-(decote or 0) / 2) + (np.clip(pot, -100, 150) / 2 if pot is not None else -25)
        cdr = CDR_CAD.get(r["ticker"]) if marche == "S&P 500" else None
        lignes.append({
            "marche": marche, "ticker": r["ticker"], "nom": d["nom"], "secteur": d["groupe"],
            "pays": d.get("pays") if marche == "Europe" else "États-Unis", "devise": d["devise"],
            "indices": r.get("indices", "") if isinstance(r.get("indices", ""), str) else "",
            "categorie": r["categorie"], "baisse": r["baisse"], "ecart_groupe": r["ecart_groupe"],
            "cdr": cdr, "prix": d["prix"], "cap_g": d["cap"] / 1e9 if pd.notna(d["cap"]) else None,
            **{c: d[c] for c in comp}, **{f"{c}_sect": m.get(c) for c in comp},
            "decote": decote, "dcf_g": val / 1e9 if val else None, "potentiel_dcf": pot, "methode": methode,
            "pb_justifie": pbj, "sbc_g": sbc / 1e9 if sbc else None,
            "fcf_ajuste_g": fcf_ajuste / 1e9 if fcf_ajuste is not None and pd.notna(fcf_ajuste) else None,
            "cible_analystes": (d["cible"] / d["prix"] - 1) * 100 if pd.notna(d["cible"]) and pd.notna(d["prix"]) and d["prix"] else None,
            "recommandation": d["recommandation"], "score": score + (10 if cdr else 0),
        })
    return lignes


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--baisse-min", type=float, default=-25, help="baisse minimale sur 12 mois, en %%")
    p.add_argument("--taux-sans-risque", type=float, default=4.3, help="en %%")
    p.add_argument("--prime-risque", type=float, default=5.0, help="prime de risque du marché, en %%")
    p.add_argument("--croissance-terminale", type=float, default=2.5, help="en %%")
    p.add_argument("--sortie", default="docs/valo.json")
    a = p.parse_args()

    date, releve = dernier_releve()
    hyp = (a.taux_sans_risque / 100, a.prime_risque / 100, a.croissance_terminale / 100)
    lignes = []
    for marche, univ in (("S&P 500", univers_sp500), ("Europe", univers_europe)):
        cibles = releve[(releve["marche"] == marche) & (releve["baisse"] <= a.baisse_min)]
        if cibles.empty:
            continue
        try:
            u = univ()
        except Exception as e:
            print(f"{marche} : univers indisponible ({e})")
            continue
        print(f"{marche} : {len(cibles)} actions en baisse ; ratios de {len(u)} titres…")
        lignes += valoriser(marche, cibles, u, hyp)
    if not lignes:
        raise RuntimeError("Aucune donnée de valorisation reçue de Yahoo")

    sortie = pd.DataFrame(lignes).sort_values("score", ascending=False)
    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"), "releve": date,
                   "hypotheses": {"taux_sans_risque": a.taux_sans_risque, "prime": a.prime_risque,
                                  "g_terminal": a.croissance_terminale, "baisse_min": a.baisse_min},
                   "secteurs_europe": SECTEURS_EUROPE,
                   "actions": json.loads(sortie.round(2).to_json(orient="records", force_ascii=False))},
                  fh, ensure_ascii=False, separators=(",", ":"))
    print(sortie[["marche", "ticker", "cdr", "decote", "potentiel_dcf", "score"]].head(15).to_string(index=False))


if __name__ == "__main__":
    main()
