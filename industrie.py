"""
Indicateurs propres à chaque industrie : une banque ne se juge pas comme un logiciel ou une foncière.

appliquer(titres, brut) (appelé par valorisation.py, sans requête supplémentaire : tout vient de la fiche Yahoo déjà lue) :
  - range chaque action dans une famille, calcule ses indicateurs et son rang face à ses pairs (US + Europe + Canada) ;
  - écrit `indus` = {"f": famille, "n": nombre de pairs, "score": rang moyen 0-100, "l": [[code, valeur, médiane, rang 0-100]]} ;
  - remplace la valeur par comparables (`comp`) là où le P/E et le VE/EBITDA conviennent mal :
      banques et assureurs : P/E et P/B attendu pour leur ROE (régression ln P/B = a_marché + b × ROE) ;
      foncières : cours / flux d'exploitation (l'amortissement des immeubles fausse le P/E) ;
      logiciels : P/E et VE/ventes attendu pour leur règle des 40 ;
      mines et marchés financiers : P/E médian de la même industrie (producteurs d'or entre eux, sans les sociétés de redevances).
Le rang est un avertissement ou un point fort dans le commentaire (verdict.py), jamais un test ★.
"""

import re

import numpy as np
import pandas as pd

MIN_PAIRS = 8
# Sociétés de redevances : classées « Gold » par Yahoo, mais elles financent des mines sans en exploiter (P/E ≈ 30). Jamais comparées aux producteurs.
REDEVANCES = {"WPM.TO", "WPM", "FNV.TO", "FNV", "RGLD", "OR.TO", "OR", "TFPM.TO", "TFPM"}
IND_REDEVANCES = "Gold - Royalties"
# code : +1 = plus haut vaut mieux, -1 = plus bas vaut mieux
SENS = {"roe": 1, "roa": 1, "croissance": 1, "marge_op": 1, "marge_brute": 1, "marge_ebitda": 1, "regle40": 1, "rdt_fcf": 1, "conversion": 1,
        "cfo_dette": 1, "pcfo": -1, "vcfo": -1, "dette_ebitda": -1, "div_cfo": -1, "ve_ebitda": -1}
FAMILLES = {
    "banque": ["roe", "roa", "croissance"], "assurance": ["roe", "marge_op", "croissance"], "marches": ["roe", "marge_op", "croissance"],
    "fonciere": ["pcfo", "dette_ebitda", "div_cfo", "croissance"], "energie": ["vcfo", "rdt_fcf", "dette_ebitda", "roa"],
    "mines": ["vcfo", "marge_ebitda", "dette_ebitda", "roa"], "logiciel": ["regle40", "marge_brute", "croissance", "rdt_fcf"],
    "puces": ["marge_brute", "croissance", "marge_op", "ve_ebitda"], "pharma": ["marge_ebitda", "croissance", "rdt_fcf", "dette_ebitda"],
    "sante": ["marge_op", "roa", "croissance", "dette_ebitda"], "reseau": ["dette_ebitda", "cfo_dette", "div_cfo", "ve_ebitda"],
    "soins": ["roa", "croissance", "dette_ebitda", "rdt_fcf"], "services_ti": ["marge_op", "roa", "croissance", "rdt_fcf"],
    "commerce": ["roa", "croissance", "marge_op", "dette_ebitda"], "transport": ["marge_op", "roa", "dette_ebitda", "conversion"],
    "conso": ["marge_op", "roa", "croissance", "dette_ebitda"], "industrie": ["marge_op", "roa", "conversion", "dette_ebitda"],
}
REGLES = [("banque", r"^banks|banco"), ("assurance", r"^insurance"), ("fonciere", r"^reit|real estate"), ("mines", r"gold|silver|copper|steel|alumin|metals|mining|coking"),
          ("energie", r"oil|gas (e&p|integrated)|coal|uranium"), ("logiciel", r"software|internet content"), ("services_ti", r"information technology services"),
          ("puces", r"semiconductor|hardware|electronic|communication equipment|solar"), ("pharma", r"drug manufacturers|biotech"),
          ("soins", r"healthcare plans|medical care|medical distribution|pharmaceutical retail"), ("transport", r"trucking|railroads|airlines|freight|airports|marine shipping"),
          ("commerce", r"stores|retail|food distribution|industrial distribution|dealerships"), ("reseau", r"^utilities|telecom"), ("marches", r"capital markets|asset management|financial data|credit services|financial conglomerates|mortgage")]
PAR_SECTEUR = {"Santé": "sante", "Conso. discr.": "conso", "Conso. de base": "conso", "Énergie": "energie", "Serv. publics": "reseau", "Immobilier": "fonciere",
               "Techno": "logiciel", "Matériaux": "industrie", "Industrie": "industrie", "Financières": "marches", "Communication": "conso"}


def famille(industrie, secteur) -> str:
    ind = str(industrie or "")
    return next((f for f, rx in REGLES if re.search(rx, ind, re.I)), PAR_SECTEUR.get(secteur, "industrie"))


def indicateurs(brut: pd.DataFrame) -> pd.DataFrame:
    """Tous les indicateurs, une ligne par titre. Un ratio qui mélange cours et comptes est vide si les devises diffèrent."""
    b = brut.drop_duplicates("ticker").set_index("ticker")
    c = lambda k: pd.to_numeric(b[k], errors="coerce") if k in b else pd.Series(np.nan, index=b.index)
    div = lambda x, y: (x / y.where(y > 0)).replace([np.inf, -np.inf], np.nan)
    dev = b["devise"].fillna("").str.replace("GBp", "GBP")
    meme = b["devise_fin"].isna() | (b["devise_fin"] == dev)
    nette = c("dette").fillna(0) - c("tresorerie").fillna(0)
    ve, cap = (c("cap") + nette).where(meme), c("cap").where(meme)
    i = pd.DataFrame({k: c(k) for k in ("roe", "roa", "croissance", "marge_op", "marge_brute", "marge_ebitda")})
    i["regle40"] = c("croissance") + 100 * div(c("fcf"), c("rev"))
    i["rdt_fcf"], i["pcfo"], i["vcfo"] = 100 * div(c("fcf"), cap), div(cap, c("cfo")), div(ve, c("cfo"))
    i["ve_ebitda"], i["ve_ventes"] = div(ve, c("ebitda")), div(ve, c("rev"))
    i["conversion"] = 100 * div(c("fcf"), c("ni"))
    i["dette_ebitda"] = div(nette, c("ebitda")).where(c("dette").notna())
    i["cfo_dette"] = 100 * div(c("cfo"), c("dette"))
    i["div_cfo"] = 100 * div(c("rdt_div") / 100 * cap, c("cfo"))
    i["pb"] = c("p_b").where(meme & (b["devise"] != "GBp"))        # Londres : cours en pence, comptes en livres
    i["f"] = [famille(x, s) for x, s in zip(b["industrie"], b["groupe"])]
    i["ind"] = b["industrie"].fillna("").where(~b.index.isin(REDEVANCES), IND_REDEVANCES)
    i["marche"] = ["US" if "." not in t else "CA" if t.endswith(".TO") else "EU" for t in b.index]
    return i


def attendu(y: pd.Series, x: pd.Series, marche: pd.Series, n_min: int = 20) -> pd.Series:
    """Multiple attendu selon x : ln y = a_marché + b·x, valeurs extrêmes écartées. Vide si b ≤ 0 ou trop peu de pairs."""
    d = pd.DataFrame({"y": np.log(y.where(y > 0)), "x": x, "m": marche}).dropna()
    if len(d):
        d = d[d["x"].between(d["x"].quantile(0.02), d["x"].quantile(0.98)) & d["y"].between(d["y"].quantile(0.02), d["y"].quantile(0.98))]
    d = d[d.groupby("m")["y"].transform("size") >= MIN_PAIRS] if len(d) else d
    if len(d) < n_min:
        return pd.Series(dtype=float)
    my, mx = d.groupby("m")["y"].mean(), d.groupby("m")["x"].mean()
    ex, ey = d["x"] - d["m"].map(mx), d["y"] - d["m"].map(my)
    b = float((ex * ey).sum() / (ex ** 2).sum())
    if b <= 0:
        return pd.Series(dtype=float)
    # au-delà des valeurs observées, on ne prolonge pas la droite
    return np.exp(marche.map(my) + b * (x.clip(d["x"].min(), d["x"].max()) - marche.map(mx))).dropna()


def appliquer(titres: list[dict], brut: pd.DataFrame) -> None:
    i = indicateurs(brut)
    fin = i[i["f"].isin(["banque", "assurance"])]
    pb = pd.concat([attendu(g["pb"], g["roe"], g["marche"]) for _, g in fin.groupby("f")] or [pd.Series(dtype=float)])
    log = i[i["f"] == "logiciel"]
    vv = attendu(log["ve_ventes"], log["regle40"], log["marche"])
    med_pcfo = i[i["f"] == "fonciere"].groupby("marche")["pcfo"].agg(["median", "count"])
    pes = pd.Series({v["t"]: v["pe"] for v in titres if v.get("pe") and v["pe"] > 0}, dtype=float).reindex(i.index)
    r1 = lambda x: None if x is None or not np.isfinite(x) else round(float(x), 1)
    for v in titres:
        if v["t"] not in i.index:
            continue
        x = i.loc[v["t"]]
        # pairs = même industrie précise si elle compte assez d'entreprises (épiciers entre eux), sinon même famille
        exacts = i[(i["ind"] == x["ind"]) & (i["ind"] != "")]
        pairs, l = (exacts if len(exacts) >= 10 else i[i["f"] == x["f"]]), []
        for k in FAMILLES[x["f"]]:
            s = pairs[k].dropna()
            if len(s) >= MIN_PAIRS and np.isfinite(x[k]):
                mieux = (s < x[k]) if SENS[k] > 0 else (s > x[k])
                l.append([k, r1(x[k]), r1(s.median()), round(float(mieux.sum() / max(1, len(s) - 1)) * 100)])
        v["indus"] = {"f": x["f"], "n": int(len(pairs) - 1), "score": round(float(np.mean([z[3] for z in l]))) if len(l) >= 2 else None, "l": l}
        # valeur par le multiple qui convient au métier
        pe = v.get("pe") and v.get("pe_sect") and v["pe"] > 0 and v["pe_sect"] / v["pe"] - 1
        pe = pe if isinstance(pe, float) else None
        mult = None
        if x["f"] in ("banque", "assurance") and v["t"] in pb.index and x["pb"] > 0:
            mult = ("pb", x["pb"], pb[v["t"]])
        elif x["f"] == "logiciel" and v["t"] in vv.index and x["ve_ventes"] > 0:
            mult = ("vv", x["ve_ventes"], vv[v["t"]])
        elif x["f"] == "fonciere" and x["pcfo"] > 0 and x["marche"] in med_pcfo.index and med_pcfo.loc[x["marche"], "count"] >= MIN_PAIRS:
            mult, pe = ("pcfo", x["pcfo"], med_pcfo.loc[x["marche"], "median"]), None
        elif x["f"] in ("mines", "marches") and x["ind"] != IND_REDEVANCES and pe is not None:
            autres = i.index != v["t"]
            # l'or se compare à l'or (producteurs seulement), l'acier à l'acier ; toute la famille si moins de 5 pairs
            for g in ((i["ind"] == x["ind"]) & (x["ind"] != ""), (i["f"] == x["f"]) & (i["ind"] != IND_REDEVANCES)):
                s = pes[g & autres].dropna()
                if len(s) >= 5:
                    mult, pe = ("pe", v["pe"], s.median()), None
                    break
        if mult:
            pots = [mult[2] / mult[1] - 1] + ([pe] if pe is not None else [])
            v["indus"]["mult"] = [mult[0], round(float(mult[1]), 2), round(float(mult[2]), 2)]
            v["comp"] = round(float(np.clip(np.mean(pots), -1, 1)) * 100, 1)
