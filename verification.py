"""
Contrôleur indépendant de la valorisation (étape du workflow après valorisation.py et donnees_portefeuille.py).

Il ne fait pas confiance à valorisation.py : il refait le DCF à partir d'une AUTRE source et avec ses propres paramètres.
  - flux : comptes annuels déposés à la SEC (XBRL, 10-K/20-F/40-F) pour les actions américaines ; comptes annuels Yahoo
    ailleurs (source moins indépendante : c'est dit dans l'app) ;
  - deux flux de départ, rémunération en actions DÉDUITE : moyenne des 3 derniers exercices, et 12 derniers mois
    recalculés trimestre par trimestre (le « freeCashflow » résumé de Yahoo s'en écarte parfois beaucoup) ;
  - bêta : régression sur les cours hebdomadaires de prix.json (l'app prend celui de Yahoo) ;
  - croissance : la plus basse entre celle de l'app et la croissance annuelle médiane des revenus, 10 % au plus.
Il complète docs/valeur_univers.json : `ctrl` (résultat et alertes) et déduit la rémunération en actions du DCF de l'app.
Un titre dont le potentiel recalculé est sous +10 % perd sa ★ (règles dans verdict.py).
Ajoute aussi pour chaque titre sa corrélation avec son secteur, puis le verdict et le commentaire (verdict.py).

Utilisation : python verification.py            (tout)
              python verification.py --titres INTU,PFE
"""

import argparse
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from io import StringIO

import numpy as np
import pandas as pd
import requests
import yfinance as yf

import banque
import verdict
from valorisation import BETA_MIN, facteur, ligne_etat

UA = {"User-Agent": "Finance-Radar olivierqc1@users.noreply.github.com"}
ETIQUETTES = {
    "cfo": ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"],
    "capex": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets",
              "PaymentsForCapitalImprovements", "PaymentsToAcquireOtherPropertyPlantAndEquipment"],
    "sbc": ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"],
    "rev": ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet",
            "RevenueFromContractWithCustomerIncludingAssessedTax"],
}


def annuels(faits: dict, etiquettes: list[str]) -> dict[str, tuple[float, str]]:
    """{fin d'exercice: (valeur, numéro du dépôt)} : périodes d'un an des rapports annuels ; dernier dépôt retenu,
    et la première étiquette de la liste l'emporte pour un même exercice."""
    out = {}
    for e in etiquettes:
        lignes = {}
        for x in faits.get("facts", {}).get("us-gaap", {}).get(e, {}).get("units", {}).get("USD", []):
            if not x.get("start") or x.get("form", "").split("/")[0] not in ("10-K", "20-F", "40-F"):
                continue
            if not 340 <= (pd.Timestamp(x["end"]) - pd.Timestamp(x["start"])).days <= 380:
                continue
            if x["end"] not in lignes or x["filed"] > lignes[x["end"]]["filed"]:
                lignes[x["end"]] = x
        for fin, x in lignes.items():
            out.setdefault(fin, (float(x["val"]), x["accn"]))
    return out


def comptes_sec(faits: dict, cik: int, n: int = 4) -> dict | None:
    """Exercices [{a, cfo, capex, sbc, rev}] du plus récent au plus ancien, et lien vers le dépôt."""
    s = {k: annuels(faits, v) for k, v in ETIQUETTES.items()}
    fins = sorted(s["cfo"], reverse=True)[:n]
    if not fins or not s["capex"].get(fins[0]):          # capex introuvable : pas de contrôle plutôt qu'un contrôle faux
        return None
    ans = [{"a": f[:10], "cfo": s["cfo"][f][0], "capex": abs(s["capex"][f][0]), "sbc": s["sbc"].get(f, (0.0,))[0],
            "rev": s["rev"].get(f, (None,))[0]} for f in fins if f in s["capex"]]
    depot = s["cfo"][fins[0]][1]
    return {"src": "SEC", "url": f"https://www.sec.gov/Archives/edgar/data/{cik}/{depot.replace('-', '')}/{depot}-index.htm", "ans": ans}


def douze_mois(tk: str) -> dict | None:
    """Quatre derniers trimestres additionnés {a, cfo, capex, sbc} ; None s'il en manque un (entreprises semestrielles, trous de Yahoo)."""
    try:
        q = yf.Ticker(tk).quarterly_cashflow
    except Exception:
        return None
    return somme_trimestres(q)


def somme_trimestres(q) -> dict | None:
    cfo, capex = ligne_etat(q, "Operating Cash Flow", "Cash Flow From Continuing Operating Activities"), ligne_etat(q, "Capital Expenditure")
    if cfo is None or capex is None or len(cfo) < 4:
        return None
    d = cfo.index[:4]
    if not all(x in capex.index for x in d) or not 250 <= (d[0] - d[3]).days <= 290:
        return None
    sbc = ligne_etat(q, "Stock Based Compensation")
    return {"a": str(d[0])[:10], "cfo": float(cfo[d].sum()), "capex": abs(float(capex[d].sum())),
            "sbc": float(sbc.reindex(d).fillna(0).sum()) if sbc is not None else 0.0}


def comptes_yahoo(tk: str, n: int = 4) -> dict | None:
    try:
        t = yf.Ticker(tk)
        cf, res = t.cashflow, t.income_stmt
    except Exception:
        return None
    cfo, capex = ligne_etat(cf, "Operating Cash Flow", "Cash Flow From Continuing Operating Activities"), ligne_etat(cf, "Capital Expenditure")
    if cfo is None or capex is None or not len(cfo) or cfo.index[0] not in capex.index:
        return None
    sbc, rev = ligne_etat(cf, "Stock Based Compensation"), ligne_etat(res, "Total Revenue", "Operating Revenue")
    val = lambda s, d, defaut: float(s[d]) if s is not None and d in s.index else defaut
    return {"src": "Yahoo", "url": f"https://finance.yahoo.com/quote/{tk}/cash-flow/",
            "ans": [{"a": str(d)[:10], "cfo": float(cfo[d]), "capex": abs(float(capex[d])), "sbc": val(sbc, d, 0.0), "rev": val(rev, d, None)}
                    for d in cfo.index[:n] if d in capex.index]}


def beta_regression(cours: list, marche: list, n: int = 260) -> float | None:
    """β hebdomadaire sur n semaines (rendements communs), sans passer par Yahoo."""
    r = pd.DataFrame({"y": cours, "x": marche}, dtype=float).pct_change(fill_method=None).replace([np.inf, -np.inf], np.nan).dropna().tail(n)
    return float(r["y"].cov(r["x"]) / r["x"].var()) if len(r) >= 100 else None


def controler(v: dict, c: dict, beta: float | None, aujourdhui=None) -> dict | None:
    """Refait le DCF du titre `v` (ligne de valeur_univers.json, avec `calc`) à partir des comptes `c`."""
    k, ans = v["calc"], c["ans"]
    jour = pd.Timestamp(aujourdhui) if aujourdhui else pd.Timestamp.now()
    if not ans or (jour - pd.Timestamp(ans[0]["a"])).days > 550:
        return None
    libre = [(a["cfo"] - a["capex"] - a["sbc"]) * k["tx"] for a in ans[:3]]
    flux = float(np.mean(libre))
    b = max(0.67 * (beta if beta is not None and beta > 0 else k["beta"]) + 0.33, BETA_MIN)
    ke = float(np.clip(k["rf"] / 100 + b * k["prime"] / 100, 0.07, 0.14))
    # mines, énergie, chimie : le β contre les actions mondiales ignore le risque du métal ou du pétrole (Kinross : 0,8, soit
    # 7,6 % au lieu de 9,7 %). On garde le coût le plus élevé des deux ; le flux moyen sur 3 ans sert de milieu de cycle.
    if v.get("cyclique") and v.get("ke"):
        ke = max(ke, v["ke"] / 100)
    # croissance médiane des revenus : une année hors norme (vaccins de Pfizer en 2022) ne fausse pas tout
    revs = [a["rev"] for a in ans if a["rev"]]
    tcam = float(np.median([x / y - 1 for x, y in zip(revs, revs[1:])])) if len(revs) >= 2 and min(revs) > 0 else None
    g = float(np.clip(min(x for x in (tcam, v["g0"] / 100) if x is not None), -0.05, 0.10))
    potentiel = lambda f: round((f * facteur(g, ke, k["gt"] / 100) / k["cap"] - 1) * 100, 1) if f > 0 else -100.0
    r = c.get("ttm") or ans[0]                             # 12 derniers mois, sinon dernier exercice
    recent = (r["cfo"] - r["capex"] - r["sbc"]) * k["tx"]
    alertes, dernier = [], (r["cfo"] - r["capex"]) * k["tx"]
    if k.get("hist") and (dernier <= 0 or abs(k["hist"] / dernier - 1) > 0.30):
        alertes.append("flux")                            # le FCF de Yahoo ne ressemble pas à celui des comptes publiés
    if dernier > 0 and r["sbc"] * k["tx"] / dernier > 0.15:
        alertes.append("sbc")
    if abs(ke * 100 - v["ke"]) > 1.5:
        alertes.append("ke")
    if min(libre) < 0.5 * max(libre):
        alertes.append("instable")
    return {"src": c["src"], "url": c["url"], "ans": ans, "ttm": c.get("ttm"), "flux": round(flux), "flux_recent": round(recent), "beta": None if beta is None else round(beta, 2),
            "ke": round(ke * 100, 1), "g": round(g * 100, 1), "tcam": None if tcam is None else round(tcam * 100, 1),
            "pot": potentiel(flux), "pot_recent": potentiel(recent), "alertes": alertes}


def deduire_sbc(v: dict, sbc: float) -> None:
    """Retire la rémunération en actions du flux de l'app : c'est un vrai coût (dilution), que le FCF de Yahoo ignore."""
    k = v["calc"]
    if k.get("sbc") is not None or not k.get("fcf") or v.get("fcfe") is None:
        return
    k["sbc"], net = round(sbc), k["fcf"] - sbc
    v["fcfe"] = round(((1 + v["fcfe"] / 100) * net / k["fcf"] - 1) * 100, 1) if net > 0 else -100.0
    bas = min(x for x in (k.get("hist"), k.get("prosp"), k["fcf"]) if x and x > 0)
    if v.get("inverse") is not None:
        v["inverse"] = round(((1 + v["inverse"] / 100) * (bas - sbc) / bas - 1) * 100, 1) if bas > sbc else -100.0


def marche_de(t: str) -> str:
    return "US" if "." not in t else "CA" if t.endswith(".TO") else "EU"


def liens_secteur(titres: list[dict], cours: dict, n: int = 156) -> None:
    """Corrélation et β hebdomadaires (3 ans) de chaque titre avec la moyenne à poids égaux de ses comparables, lui-même exclu.
    Une corrélation faible veut dire que comparer ses multiples à ceux du secteur prouve peu de choses."""
    for v in titres:
        v.pop("corr_s", None), v.pop("beta_s", None), v.pop("n_pairs", None)
    groupes = {}
    for v in titres:
        if cours.get(v["t"]):
            groupes.setdefault((marche_de(v["t"]), v.get("comparables")), []).append(v)
    for g in groupes.values():
        if len(g) < 5:
            continue
        r = pd.DataFrame({v["t"]: cours[v["t"]] for v in g}, dtype=float).tail(n + 1).pct_change(fill_method=None)
        r = r.replace([np.inf, -np.inf], np.nan)
        somme, nb = r.sum(axis=1, min_count=1), r.count(axis=1)
        for v in g:
            x = r[v["t"]]
            d = pd.DataFrame({"x": x, "s": (somme - x.fillna(0)) / (nb - x.notna()).replace(0, np.nan)}).dropna()
            if len(d) >= 100 and d["s"].var() > 0 and d["x"].var() > 0:
                v["corr_s"] = round(float(d["x"].corr(d["s"])), 2)
                v["beta_s"] = round(float(d["x"].cov(d["s"]) / d["s"].var()), 2)
                v["n_pairs"] = len(g) - 1


SEC_REFUS = []            # la SEC refuse les accès de certains hébergeurs (403) : on n'insiste pas


def matieres_elan(titres: list[dict], cours: dict, spy: list, n: int = 156) -> None:
    """Sensibilité au pétrole (énergie) ou à l'or (mines d'or) à marché égal, et élan : rang dans son marché du rendement
    de 52 à 4 semaines en arrière, seul signal de cours qui ressort de signaux.py."""
    rend = lambda c: pd.Series(c, dtype=float).tail(n + 1).pct_change(fill_method=None).replace([np.inf, -np.inf], np.nan)
    m, r12 = rend(spy), {}
    for v in titres:
        v.pop("mat", None), v.pop("elan", None)
        c = cours.get(v["t"])
        if not c:
            continue
        if c[-5] and c[-53]:
            r12.setdefault(marche_de(v["t"]), {})[v["t"]] = c[-5] / c[-53] - 1
        f = (v.get("indus") or {}).get("f")
        ref = "USO" if f == "energie" else "GLD" if f == "mines" else None
        if ref and cours.get(ref):
            d = pd.DataFrame({"y": rend(c), "m": m, "x": rend(cours[ref])}).dropna()
            if len(d) < 100:
                continue
            X = np.column_stack([np.ones(len(d)), d["m"], d["x"]])
            b, *_ = np.linalg.lstsq(X, d["y"].to_numpy(), rcond=None)
            e = d["y"].to_numpy() - X @ b
            q = np.linalg.inv(X.T @ X)
            se = np.sqrt((q @ (X.T * e ** 2) @ X @ q)[2, 2])          # écarts-types robustes de White
            if se > 0 and abs(b[2] / se) >= 2:
                v["mat"] = [ref, round(float(b[2]), 2), round(float(b[2] / se), 1)]
    rangs = {k: pd.Series(x).rank(pct=True) for k, x in r12.items() if len(x) >= 20}
    for v in titres:
        x = rangs.get(marche_de(v["t"]), {}).get(v["t"])
        if x is not None:
            v["elan"] = round(float(x) * 100)


def lire_sec(cik: int) -> dict | None:
    if SEC_REFUS:
        return None
    for essai in range(3):
        try:
            r = requests.get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json", headers=UA, timeout=40)
            time.sleep(0.4)                                # la SEC accepte 10 requêtes par seconde au plus
            if r.status_code == 200:
                return r.json()
            if r.status_code == 403:
                SEC_REFUS.append(cik)
                return None
            if r.status_code == 404:
                return None
        except (requests.RequestException, ValueError):
            pass
        time.sleep(2 + 3 * essai)
    return None


def ciks_wikipedia() -> dict:
    try:
        r = requests.get("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies", headers=UA, timeout=30)
        r.raise_for_status()
        t = pd.read_html(StringIO(r.text))[0]
        return {str(s).replace(".", "-"): int(c) for s, c in zip(t["Symbol"], t["CIK"])}
    except Exception as e:
        print(f"CIK indisponibles ({e})")
        return {}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--dossier", default="docs")
    p.add_argument("--titres", default="", help="seulement ces titres (séparés par des virgules)")
    a = p.parse_args()
    chemin = os.path.join(a.dossier, "valeur_univers.json")
    with open(chemin, encoding="utf-8") as fh:
        D = json.load(fh)
    with open(os.path.join(a.dossier, "prix.json"), encoding="utf-8") as fh:
        P = json.load(fh)
    spy = P["reperes"]["SPY"]
    voulus = set(filter(None, a.titres.split(",")))
    titres = [v for v in D["titres"] if v.get("calc") and v.get("fcfe") is not None and (not voulus or v["t"] in voulus)]
    try:
        r = requests.get("https://www.sec.gov/files/company_tickers.json", headers=UA, timeout=40)
        r.raise_for_status()
        ciks = {x["ticker"]: x["cik_str"] for x in r.json().values()}
    except (requests.RequestException, ValueError) as e:
        print(f"Liste de la SEC refusée ({e}) : numéros CIK pris sur Wikipédia")
        ciks = ciks_wikipedia()

    def un(v):
        try:
            tk, c = v["t"], None
            if "." not in tk and tk in ciks:
                faits = lire_sec(ciks[tk])
                c = comptes_sec(faits, ciks[tk]) if faits else None
            # hors SEC : Yahoo limite les requêtes → seulement les titres qui pourraient être proposés
            if c is None and (v.get("decote") or 1) <= 0 and (v.get("pot") or 0) >= 0:
                c = comptes_yahoo(tk)
            if not c or not c["ans"]:
                return
            if (v.get("decote") or 1) <= 0:
                c["ttm"] = douze_mois(tk)
            deduire_sbc(v, c["ans"][0]["sbc"] * v["calc"]["tx"])
            if v["base"] != "evenement":                   # scission, fusion : l'historique décrit une autre entreprise
                v["ctrl"] = controler(v, c, beta_regression(P["cours"][tk], spy) if P["cours"].get(tk) else None)
        except Exception as e:
            print(f"{v['t']} : contrôle impossible ({type(e).__name__} {e})")

    with ThreadPoolExecutor(max_workers=3) as ex:
        list(ex.map(un, titres))

    def une_banque(v):
        try:
            for k in ("fcfe", "ctrl", "bq"):
                v[k] = None
            c, cours = banque.comptes(v["t"]), P["cours"].get(v["t"])
            if not c:
                return
            prix = next((x for x in reversed(cours or []) if x), None)
            cap = c["actions"] * prix / 100 if v["bq0"]["dev"] == "GBP" and c["actions"] and prix else None      # Londres : cours en pence
            banque.evaluer(v, c, beta_regression(cours, spy) if cours else None, cap)
        except Exception as e:
            print(f"{v['t']} : DCF de banque impossible ({type(e).__name__} {e})")

    banques = [v for v in D["titres"] if v.get("fin") and v.get("bq0") and (not voulus or v["t"] in voulus)]
    with ThreadPoolExecutor(max_workers=3) as ex:
        list(ex.map(une_banque, banques))
    print(f"DCF de banques et assureurs : {sum(v.get('fcfe') is not None for v in banques)} sur {len(banques)}")
    for v in banques:
        if v.get("bq") and v["t"] in ("GS", "JPM", "RY.TO", "TD.TO", "BNP.PA", "BARC.L", "HSBA.L", "TSU.TO"):
            print(v["t"], v["fcfe"], v["ctrl"]["pot"], v["ctrl"]["pot_recent"], {x: y for x, y in v["bq"].items() if x != "l"})
    faits = [v for v in titres if v.get("ctrl")]
    D["controle"] = {"n": len(titres), "faits": len(faits), "sec": sum(v["ctrl"]["src"] == "SEC" for v in faits)}
    print(D["controle"], "— accès SEC refusé (403)" if SEC_REFUS else "")
    for v in faits:
        if v["t"] in ("INTU", "PFE", "CRM", "GIB-A.TO", "BCE.TO", "ABX.TO") or v["t"] in voulus:
            print(v["t"], "app", v["fcfe"], "contrôle", {x: y for x, y in v["ctrl"].items() if x not in ("ans", "url")}, v["calc"])
    liens_secteur(D["titres"], P["cours"])
    matieres_elan(D["titres"], P["cours"], spy)
    try:
        with open(os.path.join(a.dossier, "evenements.json"), encoding="utf-8") as fh:
            evenements = json.load(fh)
    except (OSError, ValueError):
        evenements = {}
    for v in D["titres"]:
        verdict.ajouter(v, evenements)
    print("★", sorted(v["t"] for v in D["titres"] if not v["rates"]))
    with open(chemin, "w", encoding="utf-8") as fh:
        json.dump(D, fh, ensure_ascii=False, separators=(",", ":"))
    if titres and not faits:
        raise RuntimeError("Aucun titre contrôlé")


if __name__ == "__main__":
    main()
