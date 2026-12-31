"""
Valorisation des actions du S&P 500 et d'Europe en forte baisse : ratios comparés au secteur + DCF indicatif.

Part du dernier relevé du Radar (historique/AAAA-MM-JJ.csv), garde les actions du S&P 500 et
d'Europe qui ont baissé d'au moins --baisse-min % sur 12 mois, puis pour chacune :
  - ratios (P/E, P/E prévu, VE/EBITDA, P/ventes, rendement FCF, croissance, marge) ;
  - médiane du même ratio pour son secteur (GICS dans le S&P 500 ; secteur Yahoo pour l'Europe) ;
  - trois modèles de valeur (voir modeles_valeur()) : FCFF actualisé au CMPC, FCFE au coût des fonds
    propres et DDM (dividendes), sur des flux moyens de 3 ans diminués de la rémunération en actions ;
    la valeur centrale est la médiane des modèles disponibles ;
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
import io
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import requests
import yfinance as yf

from radar import univers_europe, univers_sp500
from esg import profil
from univers_canada import univers_canada
import industrie
import verdict
from yahoo import rendement_dividende, telecharger_robuste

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


DDM_RDT_MIN = 2.0   # rendement du dividende minimal (%) pour calculer un DDM


_TAUX: dict[tuple, float | None] = {}


def taux_change(de: str, vers: str) -> float | None:
    """Unités de `vers` pour 1 unité de `de` (Yahoo, mis en cache) ; None si indisponible."""
    if de == vers:
        return 1.0
    if (de, vers) not in _TAUX:
        try:
            _TAUX[(de, vers)] = float(yf.Ticker(f"{de}{vers}=X").history(period="10d")["Close"].dropna().iloc[-1])
        except Exception:
            _TAUX[(de, vers)] = None
    return _TAUX[(de, vers)]


def lire_taux(rf_usd: float) -> dict[str, float]:
    """Taux souverains à 10 ans par devise (%) : une action en dollars canadiens ne s'actualise pas au taux américain.
    Sources officielles : Banque du Canada (Valet) et BCE (courbe AAA de la zone euro). Repli : taux américain."""
    t = {"USD": rf_usd}
    sources = {
        "CAD": ("https://www.bankofcanada.ca/valet/observations/BD.CDN.10YR.DQ.YLD/json?recent=10",
                lambda r: [float(o["BD.CDN.10YR.DQ.YLD"]["v"]) for o in r.json()["observations"] if o.get("BD.CDN.10YR.DQ.YLD", {}).get("v")]),
        "EUR": ("https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?lastNObservations=1&format=csvdata",
                lambda r: [float(pd.read_csv(io.StringIO(r.text))["OBS_VALUE"].iloc[-1])])}
    for dev, (url, lire) in sources.items():
        try:
            r = requests.get(url, timeout=30)
            r.raise_for_status()
            x = lire(r)
            x = x[0] if dev == "CAD" and r.json()["observations"][0]["d"] > r.json()["observations"][-1]["d"] else x[-1]
            if not 0.5 <= x <= 10:
                raise ValueError(f"taux invraisemblable : {x}")
            t[dev] = round(x, 2)
        except Exception as e:
            print(f"Taux {dev} indisponible ({type(e).__name__} {e}) : taux américain utilisé")
    return t


BETA_MIN = 0.8                         # un β très bas gonfle la valeur terminale ; Damodaran situe le β de long terme entre 0,8 et 1,2
BRUTS: list[pd.DataFrame] = []         # ratios Yahoo de tous les marchés, pour industrie.py
TAUX: dict[str, float] = {}            # rempli par main()
CYCLIQUES = ("Énergie", "Matériaux")   # le flux d'une année de prix élevés ne se prolonge pas en croissance


def hypotheses(devise, rf: float, g_terminal: float) -> tuple[float, float]:
    """(taux sans risque, croissance à long terme) dans la devise du cours. La croissance perpétuelle ne dépasse jamais
    le taux sans risque (règle de Damodaran) : ici au moins 1 point en dessous."""
    r = TAUX.get(str(devise or "").replace("GBp", "GBP"), rf * 100) / 100
    return r, float(np.clip(min(g_terminal, r - 0.01), 0.01, g_terminal))


def potentiel_comparables(d, m) -> float | None:
    """Valeur par comparables : ce que vaudrait l'action aux multiples médians de son secteur.
    P/E prévu (sinon P/E) et VE/EBITDA (dette nette déduite) ; moyenne des deux, bornée à +100 %."""
    ok = lambda x: x is not None and not pd.isna(x) and x > 0
    l = []
    cle = "pe_prevu" if ok(d.get("pe_prevu")) and ok(m.get("pe_prevu")) else "pe"
    if ok(d.get(cle)) and ok(m.get(cle)):
        l.append(m[cle] / d[cle] - 1)
    dev = str(d.get("devise") or "").replace("GBp", "GBP")
    if ok(d.get("ve_ebitda")) and ok(m.get("ve_ebitda")) and ok(d.get("cap")) and (not d.get("devise_fin") or d.get("devise_fin") == dev):
        nette = sum((s * d[k] for k, s in (("dette", 1), ("tresorerie", -1)) if not pd.isna(d.get(k)) and d.get(k) is not None), 0.0)
        ve = d["cap"] + nette
        if ve > 0:
            l.append((m["ve_ebitda"] / d["ve_ebitda"] * ve - nette) / d["cap"] - 1)
    return round(float(np.clip(np.mean(l), -1, 1)) * 100, 1) if l else None


def groupe_comparables(groupe, industrie) -> str:
    """
    Groupe de comparaison des multiples. Les financières sont séparées en banques et assureurs :
    mélangés, le P/E médian des assureurs (≈ 12×) faisait paraître les banques (≈ 8×) beaucoup moins chères
    (Crédit Agricole « 43 % moins cher » au lieu d'environ 27 %). Voir CORRECTIONS.md.
    """
    ind = str(industrie or "")
    if groupe == "Financières":
        if re.search(r"bank|banco", ind, re.I):
            return "Financières – banques"
        if re.search(r"insurance|seguros", ind, re.I):
            return "Financières – assurances"
    return groupe


def dividende_prudent(divs: pd.Series, aujourdhui=None) -> float | None:
    """
    Dividende annuel prudent = le plus bas entre les versements des 12 derniers mois et ceux des 12 mois d'avant.
    Quand une société passe d'un dividende annuel à un acompte + solde (Crédit Agricole en 2026 : solde 1,13 € en mai
    + acompte 0,57 € en octobre), la somme sur 12 mois compte deux exercices et gonfle le DDM (+82 % au lieu de ≈ +12 %).
    None si aucun versement. Voir CORRECTIONS.md.
    """
    if divs is None or len(divs) == 0:
        return None
    s = divs.copy()
    s.index = pd.to_datetime(s.index, utc=True)
    fin = pd.Timestamp(aujourdhui, tz="UTC") if aujourdhui is not None else pd.Timestamp.now(tz="UTC")
    an1 = float(s[(s.index > fin - pd.Timedelta(days=365)) & (s.index <= fin)].sum())
    an2 = float(s[(s.index > fin - pd.Timedelta(days=730)) & (s.index <= fin - pd.Timedelta(days=365))].sum())
    if an1 <= 0:
        return None
    return min(an1, an2) if an2 > 0 else an1


def lire_info(tk: str) -> dict:
    """Infos Yahoo d'un ticker ; un dict vide si rien n'arrive (ticker radié, limite de requêtes)."""
    for essai in range(3):
        try:
            tick = yf.Ticker(tk)
            i = tick.info or {}
            if i.get("marketCap"):
                try:
                    i["_div_prudent"] = dividende_prudent(tick.dividends)
                except Exception:
                    pass
                return i
        except Exception:
            pass
        time.sleep(2 + 3 * essai)
    return {}


def lire_tous(tickers: list[str], pauses=(60, 120, 180)) -> dict[str, dict]:
    """Infos de tous les titres. Yahoo limite les requêtes en rafale (429) : on redemande plus lentement ce qui manque."""
    with ThreadPoolExecutor(max_workers=6) as ex:
        infos = dict(zip(tickers, ex.map(lire_info, tickers)))
    for p in pauses:
        manque = [tk for tk, i in infos.items() if not i]
        if len(manque) <= max(3, 0.02 * len(tickers)):      # quelques titres radiés : normal
            break
        print(f"{len(manque)} titres sans réponse de Yahoo : nouvel essai dans {p} s")
        time.sleep(p)
        with ThreadPoolExecutor(max_workers=2) as ex:
            infos.update({tk: i for tk, i in zip(manque, ex.map(lire_info, manque)) if i})
    return infos


def reprendre_anciens(rapides: list[dict], anciens: dict, voulus: set[str], aujourdhui: str, jours: int = 7) -> int:
    """Titres que Yahoo n'a pas renvoyés aujourd'hui : on garde leur dernière évaluation (7 jours au plus), datée (`du`),
    au lieu de les faire disparaître des idées. Le contrôle sera refait par verification.py."""
    presents, n = {x["t"] for x in rapides}, 0
    for x in anciens.get("titres", []):
        du = x.get("du") or (anciens.get("maj") or "")[:10]
        if x["t"] in voulus and x["t"] not in presents and du and (dt.date.fromisoformat(aujourdhui) - dt.date.fromisoformat(du)).days <= jours:
            rapides.append({**x, "du": du})
            n += 1
    return n


def ligne(tk: str, i: dict) -> dict:
    cap = i.get("marketCap")
    fcf = i.get("freeCashflow")
    r = {"ticker": tk, "cap": cap, "prix": i.get("currentPrice") or i.get("regularMarketPrice"),
         "beta": i.get("beta"), "fcf": fcf,
         "croissance": _pct(i.get("revenueGrowth")), "marge_op": _pct(i.get("operatingMargins")),
         "rdt_fcf": fcf / cap * 100 if fcf and cap else None,
         "cible": i.get("targetMeanPrice"), "cible_bas": i.get("targetLowPrice"), "cible_haut": i.get("targetHighPrice"),
         "n_analystes": i.get("numberOfAnalystOpinions"), "note_analystes": i.get("recommendationMean"), "recommandation": i.get("recommendationKey"),
         "devise": i.get("currency"), "secteur_yahoo": SECTEURS_YAHOO.get(i.get("sector"), i.get("sector")),
         "nom_yahoo": i.get("shortName") or i.get("longName"), "industrie": i.get("industry") or "", "gouv": i.get("overallRisk"),
         "dette": i.get("totalDebt"), "tresorerie": i.get("totalCash"), "devise_fin": i.get("financialCurrency"),
         "distribution": i.get("payoutRatio"),
         "roe": _pct(i.get("returnOnEquity")), "rdt_div": rdt_div_prudent(i),
         "rev": i.get("totalRevenue"), "ebitda": i.get("ebitda"), "cfo": i.get("operatingCashflow"), "roa": _pct(i.get("returnOnAssets")),
         "marge_brute": _pct(i.get("grossMargins")), "marge_ebitda": _pct(i.get("ebitdaMargins")),
         "bpa_prevu": i.get("forwardEps"), "actions": i.get("sharesOutstanding"), "ni": i.get("netIncomeToCommon")}
    for cle, (champ, _) in RATIOS.items():
        v = i.get(champ)
        r[cle] = v if isinstance(v, (int, float)) and 0 < v < 500 else None  # négatif = non significatif
    return r


def rdt_div_prudent(i: dict) -> float | None:
    """Rendement du dividende (%) : celui de Yahoo, plafonné par le dividende prudent (dividende_prudent)."""
    rdt, d = rendement_dividende(i), i.get("_div_prudent")
    prix = i.get("currentPrice") or i.get("regularMarketPrice")
    if isinstance(prix, (int, float)) and i.get("currency") == "GBp":
        prix = prix / 100
    if rdt is not None and isinstance(d, (int, float)) and d > 0 and isinstance(prix, (int, float)) and prix > 0:
        return min(rdt, d / prix * 100)
    return rdt


def _pct(v):
    return v * 100 if isinstance(v, (int, float)) else None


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


def facteur(g0: float, k: float, g_terminal: float, annees: int = 10) -> float:
    """
    Valeur actuelle d'un flux de 1 aujourd'hui : croissance g0 en année 1, qui converge linéairement
    vers g_terminal en année `annees`, puis valeur terminale de Gordon. Valeur = flux × facteur.
    """
    v, f = 0.0, 1.0
    for t in range(1, annees + 1):
        g = g0 + (g_terminal - g0) * (t - 1) / (annees - 1)
        f *= 1 + g
        v += f / (1 + k) ** t
    return v + f * (1 + g_terminal) / (k - g_terminal) / (1 + k) ** annees


def ligne_etat(df, *noms):
    """Première ligne trouvée d'un état financier Yahoo (colonnes = exercices, le plus récent d'abord)."""
    if df is None or getattr(df, "empty", True):
        return None
    for n in noms:
        if n in df.index:
            return df.loc[n].dropna()
    return None


def moyenne(serie, n=3):
    """Moyenne des n derniers exercices : lisse un FCF exceptionnel (impôts reportés, gros contrat…)."""
    return float(serie.iloc[:n].mean()) if serie is not None and len(serie) else None


def etats_financiers(tk: str) -> dict:
    """FCFF, FCFE et coût de la dette moyens sur tous les exercices publiés par Yahoo (4 au plus), rémunération en actions déduite."""
    try:
        t = yf.Ticker(tk)
        cf, res = t.cashflow, t.income_stmt
    except Exception:
        return {}
    cfo = ligne_etat(cf, "Operating Cash Flow", "Cash Flow From Continuing Operating Activities")
    capex = ligne_etat(cf, "Capital Expenditure")
    sbc = ligne_etat(cf, "Stock Based Compensation")
    emprunt = ligne_etat(cf, "Net Issuance Payments Of Debt", "Net Long Term Debt Issuance")
    interets = ligne_etat(res, "Interest Expense", "Interest Expense Non Operating")
    # IFRS (Europe) : les intérêts payés peuvent être classés en financement, donc absents du CFO
    interets_cff = ligne_etat(cf, "Interest Paid Cff")
    impot = ligne_etat(res, "Tax Rate For Calcs")
    if cfo is None:
        return {}
    n = min(4, len(cfo))
    # Changement de périmètre (scission, grosse cession) : revenus du dernier exercice < 75 % de la moyenne des
    # précédents → les anciennes années décrivent une autre entreprise : on ne garde que le dernier exercice.
    revenus = ligne_etat(res, "Total Revenue", "Operating Revenue")
    perimetre = False
    if revenus is not None and len(revenus.dropna()) >= 2:
        rv = revenus.dropna()
        if rv.iloc[0] < 0.75 * rv.iloc[1:n].mean():
            n, perimetre = 1, True
    aligne = lambda x: x.reindex(cfo.index[:n]).fillna(0) if x is not None else pd.Series(0.0, index=cfo.index[:n])
    c, k_, s_, e_, i_ = cfo.iloc[:n], aligne(capex), aligne(sbc), aligne(emprunt), aligne(interets).abs()
    t_ = float(np.clip(moyenne(impot) or 0.21, 0.0, 0.35))
    fcf_base = c + k_ - s_                                   # capex est négatif dans Yahoo
    if interets_cff is not None and interets_cff.abs().sum() > 0:
        # CFO avant intérêts : FCFF = CFO − intérêts × t − capex ; FCFE = CFO − intérêts − capex + emprunts nets
        fcff, fcfe = fcf_base - i_ * t_, fcf_base - i_ + e_
    else:
        # CFO après intérêts (US GAAP, cas le plus courant) : FCFF = CFO + intérêts × (1 − t) − capex
        fcff, fcfe = fcf_base + i_ * (1 - t_), fcf_base + e_
    return {"fcff": float(fcff.mean()), "fcfe": float(fcfe.mean()),
            "sbc": float(s_.iloc[0]) if len(s_) else None, "interets": float(i_.mean()), "impot": t_,
            "interets_en_financement": bool(interets_cff is not None and interets_cff.abs().sum() > 0), "perimetre": perimetre}


# Titres avec un événement d'entreprise (scission, fusion…) repéré au relevé précédent par fiches.py
EVT_PREC = set()


def flux_prospectif(d: dict) -> float | None:
    """
    Flux de trésorerie des 12 prochains mois tiré des prévisions des analystes (qui intègrent les prévisions
    de la direction) : BPA prévu × nombre d'actions × taux de conversion bénéfice → flux de trésorerie
    (FCF / bénéfice net des 12 derniers mois, borné à 0,5–1,2 ; 0,85 par défaut).
    """
    ok = lambda v: v is not None and not pd.isna(v)
    bpa, n = d.get("bpa_prevu"), d.get("actions")
    if not (ok(bpa) and ok(n) and bpa > 0 and n > 0):
        return None
    fcf, ni = d.get("fcf"), d.get("ni")
    conv = float(np.clip(fcf / ni, 0.5, 1.0)) if ok(fcf) and ok(ni) and ni > 0 and fcf > 0 else 0.8   # BPA prévu souvent « ajusté » : jamais > 1
    return float(bpa * n * conv)


def reevaluer(base: float | None, prosp: float | None, evt: bool, perimetre: bool) -> tuple[float | None, str | None]:
    """
    Réévaluation automatique du flux de départ du DCF :
      - scission, fusion ou changement de périmètre → les comptes passés ne décrivent plus l'entreprise : prévisions ;
      - prévisions inférieures de plus de 25 % au flux historique (prévisions abaissées, cycle) → prévisions ;
      - sinon le flux historique est gardé.
    Renvoie (flux retenu, raison du changement ou None).
    """
    if prosp is None or prosp <= 0:
        return base, None
    if evt or perimetre:                     # prudence : on garde le plus bas des deux flux
        return (min(prosp, base) if base is not None and base > 0 else prosp), "evenement" if evt else "perimetre"
    if base is not None and base > 0 and prosp < 0.75 * base:
        return prosp, "revision"
    return base, None


def marge_inverse(cap, flux_hist, flux_prosp, ke: float, g_terminal: float):
    """
    DCF inversé, sans opinion de personne : flux durable que le cours suppose (croissance g_terminal dès
    aujourd'hui, actualisé à ke) comparé au plus bas entre le flux réel et le flux prévu.
    Renvoie la marge en % (+30 = l'entreprise produit déjà 30 % de plus que ce que le cours suppose), ou None.
    """
    flux = [f for f in (flux_hist, flux_prosp) if f is not None and not pd.isna(f) and f > 0]
    if not flux or not cap or cap <= 0 or ke <= g_terminal:
        return None
    implicite = cap / facteur(g_terminal, ke, g_terminal)
    return round((min(flux) / implicite - 1) * 100, 1)


def modeles_valeur(d: dict, et: dict, rf: float, prime: float, g_terminal: float) -> dict:
    """
    Trois modèles, chacun donnant un potentiel en % par rapport à la capitalisation :
      - FCFF actualisé au CMPC (WACC) → valeur d'entreprise − dette + trésorerie ;
      - FCFE actualisé au coût des fonds propres → valeur des fonds propres ;
      - DDM (dividendes actualisés au coût des fonds propres), si l'entreprise verse un dividende.
    Hypothèses : Ke = rf + β ajusté (0,67 β + 0,33) × prime (7–14 %) ; Kd = intérêts / dette (3–10 %) ; croissance de départ =
    croissance des revenus bornée à −5/+15 %, qui converge vers g_terminal en 10 ans.
    """
    ok = lambda v: v is not None and not pd.isna(v)
    cap = d.get("cap")
    if not ok(cap) or cap <= 0:
        return {}
    beta = d.get("beta") if ok(d.get("beta")) and d.get("beta") > 0 else 1.0
    # bêta ajusté de Blume (0,67 β + 0,33, comme Bloomberg) : un bêta historique très bas (pharma, télécoms,
    # assureurs) sous-estime le risque futur, donc le coût des fonds propres, et gonfle le DCF
    beta = max(0.67 * beta + 0.33, BETA_MIN)
    ke = float(np.clip(rf + beta * prime, 0.07, 0.14))
    g0 = float(np.clip((d.get("croissance") if ok(d.get("croissance")) else 0) / 100, -0.05, g_terminal if d.get("groupe") in CYCLIQUES else 0.15))
    out = {"ke": round(ke * 100, 1), "g0": round(g0 * 100, 1), "perimetre": bool(et.get("perimetre"))}
    # Les flux sont dans la devise des comptes : on ne compare à la capitalisation que si c'est la même
    dev = (d.get("devise") or "").replace("GBp", "GBP")
    meme_devise = not d.get("devise_fin") or d.get("devise_fin") == dev
    if et and meme_devise and dev != "GBP":                  # Londres : capitalisation en pence, comptes en livres
        dette = d.get("dette") if ok(d.get("dette")) else 0.0
        treso = d.get("tresorerie") if ok(d.get("tresorerie")) else 0.0
        kd = float(np.clip((et.get("interets") or 0) / dette, 0.03, 0.10)) if dette > 0 else 0.05
        wacc = max(cap / (cap + dette) * ke + dette / (cap + dette) * kd * (1 - et.get("impot", 0.21)), g_terminal + 0.02)
        out["wacc"] = round(wacc * 100, 1)
        # réévaluation sur les prévisions si les comptes passés ne sont plus représentatifs
        fcfe_r, raison = reevaluer(et.get("fcfe"), flux_prospectif(d), d.get("ticker") in EVT_PREC, bool(et.get("perimetre")))
        if raison and et.get("fcfe") and et["fcfe"] > 0:
            et = {**et, "fcff": et.get("fcff", 0) * fcfe_r / et["fcfe"], "fcfe": fcfe_r}
        elif raison:
            et = {**et, "fcfe": fcfe_r, "fcff": fcfe_r + (et.get("interets") or 0) * (1 - et.get("impot", 0.21))}
        out["base"] = raison or "historique"
        # éléments du calcul, affichés pas à pas dans la fiche (pont VE → fonds propres)
        out.update({"fcff_base": et.get("fcff"), "fcfe_base": et.get("fcfe"), "dette": dette, "treso": treso,
                    "cap": cap, "g_term": round(g_terminal * 100, 2), "devise": d.get("devise_fin") or dev})
        if et.get("fcff") and et["fcff"] > 0:
            fp = et["fcff"] * facteur(g0, wacc, g_terminal) - dette + treso
            out["fcff"] = round((fp / cap - 1) * 100, 1)
        if et.get("fcfe") and et["fcfe"] > 0:
            out["fcfe"] = round((et["fcfe"] * facteur(g0, ke, g_terminal) / cap - 1) * 100, 1)
    rdt = d.get("rdt_div")
    # DDM seulement si le dividende est la vraie façon de rendre le cash (rendement ≥ 2 %) : sinon (Salesforce, GM,
    # Elevance…) il donne −60 à −90 % et fausse la médiane. Voir CORRECTIONS.md.
    # et si elle distribue au moins la moitié de ses bénéfices : sinon les rachats d'actions manquent au calcul
    if ok(rdt) and rdt >= DDM_RDT_MIN and not (ok(d.get("distribution")) and d["distribution"] < 0.5):
        # croissance soutenable du dividende = ROE × (1 − taux de distribution), plafonnée
        roe, dist = d.get("roe"), d.get("distribution")
        gd = (roe / 100) * (1 - dist) if ok(roe) and ok(dist) and 0 < dist < 1 else g0
        gd = float(np.clip(gd, 0.0, 0.10))
        out["ddm"] = round((rdt / 100 * facteur(gd, ke, g_terminal) - 1) * 100, 1)
        out["g_div"] = round(gd * 100, 1)
    return out


SECTEURS_EUROPE: dict[str, str] = {}   # ticker -> secteur, réutilisé par donnees_portefeuille.py


def detail_analystes(d) -> dict:
    """Nombre d'analystes et fourchette de leurs cibles (% du cours) : une moyenne de 3 avis dispersés ne vaut pas 30 avis serrés."""
    ok = lambda v: v is not None and not pd.isna(v)
    pct = lambda c: round((c / d["prix"] - 1) * 100, 1) if ok(c) and ok(d.get("prix")) and d["prix"] else None
    n = d.get("n_analystes")
    return {"an_n": int(n) if ok(n) else None, "an_bas": pct(d.get("cible_bas")), "an_haut": pct(d.get("cible_haut"))}


def cabinets(tk: str, prix: float, jours: int = 180) -> list[list]:
    """Dernière cible publiée par chaque cabinet : [[nom, % du cours], …], la plus récente d'abord. Titres en USD seulement
    (pour un titre de Toronto, la devise de la cible n'est pas sûre)."""
    try:
        h = yf.Ticker(tk).upgrades_downgrades
        h = h[pd.to_datetime(h.index).tz_localize(None) >= pd.Timestamp.now() - pd.Timedelta(days=jours)].sort_index(ascending=False)
        h = h[h["currentPriceTarget"] > 0].drop_duplicates("Firm")
        return [[str(r["Firm"]), round((float(r["currentPriceTarget"]) / prix - 1) * 100)] for _, r in h.head(8).iterrows()]
    except Exception:
        return []


def valeur_rapide(tous: pd.DataFrame, med: pd.DataFrame, rf_usd: float, prime: float, g_max: float) -> list[dict]:
    """
    Valorisation légère de TOUT l'univers (sans états financiers détaillés, donc rapide) :
      - décote moyenne vs la médiane du secteur sur P/E, P/E prévu, VE/EBITDA, P/ventes, P/B ;
      - FCFE « rapide » : flux de trésorerie disponible Yahoo (après intérêts, avant rémunération en actions)
        actualisé au coût des fonds propres avec la même trajectoire de croissance que modeles_valeur() ;
      - comparables (potentiel_comparables()), DDM si l'entreprise distribue au moins la moitié de ses bénéfices ;
      - cible moyenne des analystes.
    Le verdict (★ ou conditions ratées) est posé ensuite par verdict.py. Potentiel = médiane des modèles disponibles. Sert à l'onglet Économétrie (titres sous-évalués).
    """
    out = []
    for _, d in tous.iterrows():
        g_comp = d.get("comparables") or d["groupe"]
        m = med.loc[g_comp] if g_comp in med.index else pd.Series(dtype=float)
        # comptes dans une autre devise que le cours (Barrick, Celestica : comptes en USD, cours en CAD) : les ratios
        # VE/EBITDA, P/ventes et P/B de Yahoo mélangent les deux devises → seulement les P/E
        dev = str(d.get("devise") or "").replace("GBp", "GBP")
        meme = not d.get("devise_fin") or d.get("devise_fin") == dev
        ecarts = [(d[c] / m[c] - 1) * 100 for c in RATIOS if (meme or c in ("pe", "pe_prevu"))
                  and pd.notna(d[c]) and pd.notna(m.get(c)) and m.get(c)]
        rf, g_terminal = hypotheses(d.get("devise"), rf_usd, g_max)
        mod = modeles_valeur(d.to_dict(), {}, rf, prime, g_terminal)          # DDM seulement (pas d'états)
        cap, fcf = d.get("cap"), d.get("fcf")
        tx = 1.0
        if not meme and pd.notna(fcf):         # FCF ramené dans la devise du cours
            tx = taux_change(d["devise_fin"], dev)
            fcf = fcf * tx if tx else None
        # banques et assureurs : le FCF n'a pas de sens ; FCF > 20 % de la capitalisation : donnée douteuse
        # (filiales consolidées, activité de crédit, flux exceptionnels)
        fin = d["groupe"] == "Financières" and bool(re.search(r"bank|insurance|banco|seguros|capital markets", str(d.get("industrie") or ""), re.I))
        fcf_hist, prosp = (fcf if fcf is not None and pd.notna(fcf) else None), (flux_prospectif(d) if meme else None)
        fcf, raison = reevaluer(fcf_hist, prosp, d["ticker"] in EVT_PREC, False)
        mod["base"] = raison or "historique"
        if (pd.notna(cap) and cap > 0 and fcf is not None and fcf > 0 and d.get("devise") != "GBp"
                and not fin and fcf / cap <= 0.20):
            mod["fcfe"] = round((fcf * facteur(mod["g0"] / 100, mod["ke"] / 100, g_terminal) / cap - 1) * 100, 1)
        inverse = (marge_inverse(cap, fcf_hist, prosp, mod["ke"] / 100, g_terminal)
                   if "fcfe" in mod and not fin else None)
        # tout ce qui sert au DCF, pour l'afficher pas à pas (« Vérifier un calcul ») et le faire contrôler par verification.py
        arr = lambda x: None if x is None or pd.isna(x) else round(float(x))
        calc = ({"fcf": arr(fcf), "hist": arr(fcf_hist), "prosp": arr(prosp), "cap": arr(cap), "dev": dev, "tx": tx or 1.0,
                 "beta": round(float(d["beta"]), 2) if pd.notna(d.get("beta")) and d["beta"] > 0 else 1.0,
                 "rf": round(rf * 100, 2), "prime": round(prime * 100, 2), "gt": round(g_terminal * 100, 2)} if "fcfe" in mod else None)
        # banques et assureurs : de quoi faire leur propre DCF (bénéfices versables, banque.py, appelé par verification.py)
        bq0 = ({"cap": None if dev == "GBP" else arr(cap), "dev": dev, "tx": taux_change(d["devise_fin"], dev) if d.get("devise_fin") else 1.0, "beta": round(float(d["beta"]), 2) if pd.notna(d.get("beta")) and d["beta"] > 0 else 1.0,
                "rf": round(rf * 100, 2), "prime": round(prime * 100, 2), "gt": round(g_terminal * 100, 2)} if fin and mod.get("ke") else None)
        analystes = round((d["cible"] / d["prix"] - 1) * 100, 1) if pd.notna(d["cible"]) and pd.notna(d["prix"]) and d["prix"] else None
        # potentiel = médiane DCF / comparables / DDM / cible des analystes (valeurs > 150 % écartées : presque toujours un exercice exceptionnel ou une donnée Yahoo fausse)
        comp = potentiel_comparables(d, m)
        pots = [v for v in (mod.get("fcfe"), comp, mod.get("ddm"), analystes) if v is not None and v <= 150]
        out.append({"t": d["ticker"], "esg": profil(d.get("industrie"), d.get("gouv")), "secteur": d["groupe"], "comparables": d.get("comparables") or d["groupe"], "fin": fin, "base": mod["base"],
                    "decote": round(float(np.mean(ecarts)), 1) if ecarts else None,
                    "pe": d["pe_prevu"] if pd.notna(d["pe_prevu"]) else d["pe"],
                    "pe_sect": m.get("pe_prevu") if pd.notna(d["pe_prevu"]) else m.get("pe"),
                    "fcfe": mod.get("fcfe"), "comp": comp, "cyclique": d["groupe"] in CYCLIQUES, "brevets": bool(re.search(r"drug manufacturers", str(d.get("industrie") or ""), re.I)), "ddm": mod.get("ddm"), "ke": mod.get("ke"), "g0": mod.get("g0"),
                    "pot": round(float(np.median(pots)), 1) if pots else None,
                    "analystes": analystes, "inverse": inverse, "calc": calc, "bq0": bq0, "note": round(float(d["note_analystes"]), 1) if pd.notna(d.get("note_analystes")) else None, **detail_analystes(d)})
    return [{k: (None if isinstance(v, float) and np.isnan(v) else v) for k, v in o.items()} for o in out]


def valoriser(marche: str, cibles: pd.DataFrame, univ: pd.DataFrame, hyp, rapides: list | None = None) -> list[dict]:
    infos = lire_tous(list(univ["ticker"]))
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
    tous["comparables"] = [groupe_comparables(g, ind) for g, ind in zip(tous["groupe"], tous["industrie"])]
    BRUTS.append(tous)
    med = tous.groupby("comparables")[comp].median()
    if marche == "Canada":                     # médiane sur moins de 4 sociétés : pas une vraie comparaison
        n = tous.groupby("comparables").size()
        med = med[n.reindex(med.index) >= 4]
    if rapides is not None:
        nouveaux = valeur_rapide(tous, med, *hyp)
        if marche == "S&P 500":                # noms des cabinets : seulement pour les candidates (peu d'appels à Yahoo)
            prix = dict(zip(tous["ticker"], tous["prix"]))
            for o in nouveaux:
                if (o["decote"] or 1) <= 0 and (o["pot"] or 0) >= 10 and pd.notna(prix.get(o["t"])):
                    o["cabinets"] = cabinets(o["t"], prix[o["t"]])
        rapides += nouveaux
    lignes = []
    for _, r in cibles.iterrows():
        d = tous[tous["ticker"] == r["ticker"]]
        if d.empty:
            continue
        d = d.iloc[0]
        g_comp = d.get("comparables") or d["groupe"]
        m = med.loc[g_comp] if g_comp in med.index else pd.Series(dtype=float)
        # P/B justifié seulement pour les banques et assureurs (pas pour les fintech comme FIS ou Visa)
        financiere = d["groupe"] == "Financières" and bool(re.search(r"bank|insurance|banco|seguros|capital markets",
                                                                       str(d.get("industrie") or ""), re.I))
        et = {} if financiere else etats_financiers(r["ticker"])
        sbc = et.get("sbc")
        fcf_ajuste = d["fcf"] - sbc if pd.notna(d["fcf"]) and sbc else d["fcf"]
        rf, gt = hypotheses(d.get("devise"), hyp[0], hyp[2])
        hyp_t = (rf, hyp[1], gt)
        mod = modeles_valeur(d.to_dict(), et, *hyp_t)
        val = None
        if financiere:                       # banques, assureurs : P/B justifié + dividendes
            methode = "pb"
            pbj, pot_pb = pb_justifie(d["p_b"], d["roe"], d["beta"], *hyp_t)
            mod.pop("fcff", None), mod.pop("fcfe", None)
            if pot_pb is not None:
                mod["pb"] = round(pot_pb, 1)
        else:
            methode, pbj = "multi", None
        pots = [mod[m] for m in ("fcff", "fcfe", "ddm", "pb") if m in mod]
        pot = float(np.median(pots)) if pots else None       # valeur centrale = médiane des modèles
        # Décote moyenne vs secteur sur les ratios de prix disponibles (négatif = moins cher).
        ecarts = [(d[c] / m[c] - 1) * 100 for c in RATIOS if pd.notna(d[c]) and pd.notna(m.get(c))
                  and m.get(c)]
        decote = float(np.mean(ecarts)) if ecarts else None
        score = (-(decote or 0) / 2) + (np.clip(pot, -100, 150) / 2 if pot is not None else -25)
        cdr = CDR_CAD.get(r["ticker"]) if marche == "S&P 500" else None
        lignes.append({
            "marche": marche, "ticker": r["ticker"], "nom": d["nom"], "secteur": d["groupe"],
            "pays": d.get("pays") if marche == "Europe" else "Canada" if marche == "Canada" else "États-Unis", "devise": d["devise"],
            "indices": r.get("indices", "") if isinstance(r.get("indices", ""), str) else "",
            "categorie": r["categorie"], "baisse": r["baisse"], "ecart_groupe": r["ecart_groupe"],
            "cdr": cdr, "prix": d["prix"], "cap_g": d["cap"] / 1e9 if pd.notna(d["cap"]) else None,
            **{c: d[c] for c in comp}, **{f"{c}_sect": m.get(c) for c in comp},
            "decote": decote, "dcf_g": val / 1e9 if val else None, "potentiel_dcf": pot, "methode": methode,
            "modeles": mod,
            "pb_justifie": pbj, "sbc_g": sbc / 1e9 if sbc else None,
            "fcf_ajuste_g": fcf_ajuste / 1e9 if fcf_ajuste is not None and pd.notna(fcf_ajuste) else None,
            "cible_analystes": (d["cible"] / d["prix"] - 1) * 100 if pd.notna(d["cible"]) and pd.notna(d["prix"]) and d["prix"] else None,
            "recommandation": d["recommandation"], "score": score + (10 if cdr else 0),
        })
    return lignes


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--baisse-min", type=float, default=-25, help="baisse minimale sur 12 mois, en %%")
    p.add_argument("--taux-sans-risque", type=float, default=None,
                   help="en %%. Par défaut : taux américain à 10 ans du jour (^TNX), sinon 4,3 %%")
    p.add_argument("--prime-risque", type=float, default=4.4, help="prime de risque implicite du S&P 500 selon Damodaran (4,41 %% au 1er nov. 2026), en %%")
    p.add_argument("--croissance-terminale", type=float, default=3.5, help="maximum, en %% ; toujours au moins 1 point sous le taux sans risque de la devise")
    p.add_argument("--sortie", default="docs/valo.json")
    a = p.parse_args()
    try:                                     # événements repérés au relevé précédent (fiches.py)
        with open(os.path.join(os.path.dirname(a.sortie) or ".", "evenements.json"), encoding="utf-8") as fh:
            EVT_PREC.update(json.load(fh).keys())
    except (OSError, ValueError):
        pass

    date, releve = dernier_releve()
    source_rf = "argument"
    if a.taux_sans_risque is None:
        try:
            a.taux_sans_risque = round(float(telecharger_robuste(["^TNX"], period="10d")["Close"]["^TNX"].dropna().iloc[-1]), 2)
            source_rf = "^TNX (taux américain à 10 ans, Yahoo)"
        except Exception:
            a.taux_sans_risque, source_rf = 4.3, "valeur par défaut (^TNX indisponible)"
    print(f"Taux sans risque : {a.taux_sans_risque} % — {source_rf}")
    TAUX.update(lire_taux(a.taux_sans_risque))
    print(f"Taux par devise : {TAUX}")
    hyp = (a.taux_sans_risque / 100, a.prime_risque / 100, a.croissance_terminale / 100)
    lignes, rapides, voulus = [], [], set()
    for marche, univ in (("S&P 500", univers_sp500), ("Europe", univers_europe), ("Canada", univers_canada)):
        cibles = releve[(releve["marche"] == marche) & (releve["baisse"] <= a.baisse_min)]
        try:
            u = univ()
        except Exception as e:
            print(f"{marche} : univers indisponible ({e})")
            continue
        print(f"{marche} : {len(cibles)} actions en baisse ; ratios de {len(u)} titres…")
        voulus |= set(u["ticker"])
        lignes += valoriser(marche, cibles, u, hyp, rapides)
    if BRUTS:
        try:
            industrie.appliquer(rapides, pd.concat(BRUTS, ignore_index=True))
        except Exception as e:                 # les indicateurs par industrie sont un plus : la valorisation continue sans eux
            print(f"Indicateurs par industrie impossibles ({type(e).__name__} {e})")
        for v in rapides:
            pots = list(verdict.methodes(v).values())
            v["pot"] = round(float(np.median(pots)), 1) if pots else None
    if rapides:
        dossier = os.path.dirname(a.sortie) or "."
        os.makedirs(dossier, exist_ok=True)
        try:
            with open(os.path.join(dossier, "valeur_univers.json"), encoding="utf-8") as fh:
                n = reprendre_anciens(rapides, json.load(fh), voulus, dt.date.today().isoformat())
            print(f"{n} titres repris du relevé précédent")
        except (OSError, ValueError):
            pass
        with open(os.path.join(dossier, "valeur_univers.json"), "w", encoding="utf-8") as fh:
            json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"), "taux_sans_risque": a.taux_sans_risque, "taux": TAUX, "prime": a.prime_risque,
                       "titres": rapides}, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"valeur_univers.json : {len(rapides)} titres")
    if not lignes:
        raise RuntimeError("Aucune donnée de valorisation reçue de Yahoo")

    sortie = pd.DataFrame(lignes).sort_values("score", ascending=False)
    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"), "releve": date,
                   "hypotheses": {"taux_sans_risque": a.taux_sans_risque, "source_rf": source_rf, "prime": a.prime_risque,
                                  "g_terminal": a.croissance_terminale, "baisse_min": a.baisse_min},
                   "secteurs_europe": SECTEURS_EUROPE,
                   "actions": json.loads(sortie.round(2).to_json(orient="records", force_ascii=False))},
                  fh, ensure_ascii=False, separators=(",", ":"))
    print(sortie[["marche", "ticker", "cdr", "decote", "potentiel_dcf", "score"]].head(15).to_string(index=False))


if __name__ == "__main__":
    main()
