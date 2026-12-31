"""
Données pour l'onglet « Portefeuille » de la page : cours hebdomadaires sur 3 ans de tout l'univers
(S&P 500, Europe, Asie, FNB courants) + taux de change, et une fiche par titre (nom, secteur, pays, devise).

Le portefeuille lui-même n'est JAMAIS écrit ici : le dépôt est public. Olivier le saisit sur la page,
qui le garde dans son navigateur et calcule les risques (volatilité, VaR, corrélations, bêta…).

Titres ajoutés à la main : univers_extra.txt (public : tickers seulement).
Sortie : docs/prix.json (≈ 1 Mo).
Utilisation :  python donnees_portefeuille.py
               python donnees_portefeuille.py --annees 5   (10 ans par défaut)
Pas un conseil financier.
"""

import argparse
import datetime as dt
import json
import os

import pandas as pd
import yfinance as yf

from radar import univers_asie, univers_europe, univers_sp500
from univers_canada import univers_canada
from yahoo import telecharger_robuste

# FNB courants : (ticker Yahoo, nom, classe d'actif, région). Achetables sur Wealthsimple (US, .TO)
# ou dans une banque espagnole (UCITS cotés à Amsterdam, Xetra, Paris).
FNB = [
    ("SPY", "SPDR S&P 500", "Actions", "États-Unis"), ("QQQ", "Invesco Nasdaq 100", "Actions", "États-Unis"),
    ("VTI", "Vanguard Total US Market", "Actions", "États-Unis"), ("SCHD", "Schwab US Dividend", "Actions", "États-Unis"),
    ("VEA", "Vanguard Developed Markets", "Actions", "Monde hors US"), ("VWO", "Vanguard Emerging Markets", "Actions", "Émergents"),
    ("VGK", "Vanguard FTSE Europe", "Actions", "Europe"), ("AAXJ", "iShares Asia ex Japan", "Actions", "Asie"),
    ("VNQ", "Vanguard Real Estate", "Immobilier", "États-Unis"), ("AGG", "iShares US Aggregate Bond", "Obligations", "États-Unis"),
    ("TLT", "iShares 20+ Year Treasury", "Obligations", "États-Unis"), ("IEF", "iShares 7-10 Year Treasury", "Obligations", "États-Unis"),
    ("GLD", "SPDR Gold", "Or", "Monde"),
    # Facteurs pour le modèle APT de l'onglet Économétrie (aussi achetables sur Wealthsimple)
    ("IWM", "iShares Russell 2000 (petites capi.)", "Actions", "États-Unis"), ("VTV", "Vanguard Value", "Actions", "États-Unis"),
    ("VUG", "Vanguard Growth", "Actions", "États-Unis"), ("MTUM", "iShares MSCI USA Momentum", "Actions", "États-Unis"),
    ("HYG", "iShares High Yield Corporate Bond", "Obligations", "États-Unis"), ("DBC", "Invesco DB Commodity", "Matières premières", "Monde"),
    ("USO", "United States Oil", "Matières premières", "Monde"),
    ("UUP", "Invesco DB US Dollar Bullish", "Devises", "États-Unis"),
    ("TIP", "iShares TIPS (obligations indexées)", "Obligations", "États-Unis"), ("XLE", "Energy Select Sector SPDR", "Actions", "États-Unis"),
    ("VFV.TO", "Vanguard S&P 500 (CAD)", "Actions", "États-Unis"), ("XUS.TO", "iShares S&P 500 (CAD)", "Actions", "États-Unis"),
    ("ZSP.TO", "BMO S&P 500 (CAD)", "Actions", "États-Unis"), ("VSP.TO", "Vanguard S&P 500 couvert (CAD)", "Actions", "États-Unis"),
    ("XIC.TO", "iShares S&P/TSX Capped", "Actions", "Canada"), ("XEQT.TO", "iShares All-Equity (CAD)", "Actions", "Monde"),
    ("VEQT.TO", "Vanguard All-Equity (CAD)", "Actions", "Monde"), ("VGRO.TO", "Vanguard Growth 80/20 (CAD)", "Mixte", "Monde"),
    ("XEF.TO", "iShares EAFE (CAD)", "Actions", "Monde hors US"), ("ZAG.TO", "BMO Aggregate Bond (CAD)", "Obligations", "Canada"),
    # équivalents canadiens des FNB de New York (Olivier évite New York : pas de change à payer)
    ("XHY.TO", "iShares US High Yield couvert (CAD)", "Obligations", "États-Unis"), ("ZHY.TO", "BMO US High Yield couvert (CAD)", "Obligations", "États-Unis"),
    ("ZTM.NE", "BMO Trésor US 5-10 ans (CAD)", "Obligations", "États-Unis"), ("ZTL.NE", "BMO Trésor US long terme (CAD)", "Obligations", "États-Unis"),
    ("XSB.TO", "iShares obligations canadiennes court terme", "Obligations", "Canada"), ("VBAL.TO", "Vanguard Balanced 60/40 (CAD)", "Mixte", "Monde"),
    ("XMU.TO", "iShares MSCI Min Vol USA (CAD)", "Actions", "États-Unis"), ("VGG.TO", "Vanguard US Dividend Appreciation (CAD)", "Actions", "États-Unis"),
    ("XQLT.TO", "iShares MSCI USA Quality (CAD)", "Actions", "États-Unis"), ("XVLU.TO", "iShares MSCI USA Value (CAD)", "Actions", "États-Unis"),
    ("XMTM.TO", "iShares MSCI USA Momentum (CAD)", "Actions", "États-Unis"), ("VUN.TO", "Vanguard US Total Market (CAD)", "Actions", "États-Unis"),
    # fonds ESG canadiens qui excluent les énergies fossiles (gamme « ESG Advanced ») : option ESG du simulateur (ESG_FNB, econometrie.js)
    ("XCSR.TO", "iShares ESG Advanced Canada", "Actions", "Canada"), ("XUSR.TO", "iShares ESG Advanced USA (CAD)", "Actions", "États-Unis"),
    ("XDSR.TO", "iShares ESG Advanced EAFE (CAD)", "Actions", "Monde hors US"), ("XSHG.TO", "iShares ESG Advanced obligations 1-5 ans", "Obligations", "Canada"),
    ("IWDA.AS", "iShares Core MSCI World (UCITS)", "Actions", "Monde"), ("VWCE.DE", "Vanguard FTSE All-World (UCITS)", "Actions", "Monde"),
    ("SXR8.DE", "iShares Core S&P 500 (UCITS)", "Actions", "États-Unis"), ("EUNL.DE", "iShares Core MSCI World (UCITS, Xetra)", "Actions", "Monde"),
    ("EXSA.DE", "iShares Stoxx Europe 600 (UCITS)", "Actions", "Europe"), ("MEUD.PA", "Amundi Stoxx Europe 600 (UCITS)", "Actions", "Europe"),
    ("IS3N.DE", "iShares Core MSCI EM IMI (UCITS)", "Actions", "Émergents"),
]
REPERES = ["SPY", "^STOXX"]
# Devise -> ticker Yahoo donnant le nombre d'USD pour 1 unité (inverse=True : le ticker donne l'inverse)
CHANGE = {"EUR": ("EURUSD=X", False), "GBP": ("GBPUSD=X", False), "CHF": ("CHF=X", True),
          "DKK": ("DKK=X", True), "SEK": ("SEK=X", True), "CAD": ("CAD=X", True),
          "NOK": ("NOK=X", True), "JPY": ("JPY=X", True), "HKD": ("HKD=X", True), "AUD": ("AUDUSD=X", False)}
SUFFIXES = {".MC": "EUR", ".DE": "EUR", ".PA": "EUR", ".AS": "EUR", ".MI": "EUR", ".BR": "EUR",
            ".HE": "EUR", ".L": "GBp", ".SW": "CHF", ".CO": "DKK", ".ST": "SEK", ".TO": "CAD",
            ".V": "CAD", ".NE": "CAD", ".CN": "CAD"}


def sans_pics(v: list, seuil: float = 0.06) -> list:
    """Retire les pics isolés d'une série de change (aller-retour > seuil en une semaine : erreur Yahoo, ex. CAD=X)."""
    v = list(v)
    for i in range(1, len(v) - 1):
        a, b, c = v[i - 1], v[i], v[i + 1]
        if a and b and c and abs(b / a - 1) > seuil and abs(c / b - 1) > seuil and (b - a) * (c - b) < 0 and abs(c / a - 1) < seuil:
            v[i] = None
    return v


def devise(tk: str) -> str:
    for suf, dev in SUFFIXES.items():
        if tk.endswith(suf):
            return dev
    return "USD"


def telecharger(tickers, annees: int) -> pd.DataFrame:
    return telecharger_robuste(tickers, period=f"{annees}y", interval="1wk")["Close"]


def extras() -> list[str]:
    """Tickers ajoutés par Olivier dans univers_extra.txt (une ligne par ticker, # = commentaire)."""
    if not os.path.exists("univers_extra.txt"):
        return []
    with open("univers_extra.txt", encoding="utf-8") as fh:
        return [l.split("#")[0].strip().upper() for l in fh if l.split("#")[0].strip()]


def completer_extras(titres: list[dict]) -> None:
    """Nom, secteur, pays et devise des titres ajoutés à la main (quelques appels Yahoo)."""
    for f in titres:
        if not f.pop("extra", False):
            continue
        try:
            i = yf.Ticker(f["t"]).info or {}
        except Exception:
            continue
        f["n"] = i.get("shortName") or i.get("longName") or ""
        f["s"] = i.get("sector") or ("FNB" if i.get("quoteType") == "ETF" else "")
        f["p"] = i.get("country") or ""
        if i.get("currency"):
            f["d"] = i["currency"]


def fiches() -> list[dict]:
    secteurs_eu = {}
    if os.path.exists("docs/valo.json"):
        with open("docs/valo.json", encoding="utf-8") as fh:
            secteurs_eu = json.load(fh).get("secteurs_europe", {})
    out = []
    try:
        for r in univers_sp500().itertuples():
            out.append({"t": r.ticker, "n": r.nom, "s": r.groupe, "p": "États-Unis", "c": "Actions"})
    except Exception as e:
        print(f"S&P 500 indisponible : {e}")
    for r in univers_europe().itertuples():
        out.append({"t": r.ticker, "n": r.nom, "s": secteurs_eu.get(r.ticker, ""), "p": r.groupe, "c": "Actions"})
    for r in univers_canada().itertuples():
        out.append({"t": r.ticker, "n": r.nom, "s": r.groupe, "p": "Canada", "c": "Actions"})
    for r in univers_asie().itertuples():
        out.append({"t": r.ticker, "n": r.nom, "s": "", "p": r.groupe, "c": "Actions"})
    for tk, nom, classe, region in FNB:
        out.append({"t": tk, "n": nom, "s": "FNB", "p": region, "c": classe})
    for tk in extras():
        out.append({"t": tk, "n": "", "s": "", "p": "", "c": "Actions", "extra": True})
    vus, uniques = set(), []
    for f in out:
        if f["t"] not in vus:
            vus.add(f["t"])
            f["d"] = devise(f["t"])
            uniques.append(f)
    return uniques


def ajouter(tickers: list[str], chemin: str, annees: int | None = None) -> tuple[list[str], list[str]]:
    """Ajoute des titres à un prix.json existant sans tout retélécharger (quelques secondes).
    Renvoie (ajoutés, introuvables)."""
    with open(chemin, encoding="utf-8") as fh:
        d = json.load(fh)
    nouveaux = [t for t in dict.fromkeys(x.strip().upper() for x in tickers) if t and t not in d["cours"]]
    if not nouveaux:
        return [], []
    if annees is None:                              # même profondeur que le fichier existant
        annees = int((pd.Timestamp.today() - pd.Timestamp(d["dates"][0])).days / 365.25) + 1
    try:
        prix = telecharger(nouveaux, annees)
    except RuntimeError:
        return [], nouveaux
    prix = prix[prix.index.dayofweek < 5]
    prix.index = [i.date().isoformat() for i in prix.index]
    prix = prix.reindex(d["dates"])                 # mêmes semaines que le reste du fichier
    titres = [{"t": t, "n": "", "s": "", "p": "", "c": "Actions", "d": devise(t), "extra": True}
              for t in nouveaux if t in prix and prix[t].notna().sum() >= 20]
    completer_extras(titres)
    connus = {**{x[0]: (*x, "FNB") for x in FNB}, **{r.ticker: (r.ticker, r.nom, "Actions", "Canada", r.groupe) for r in univers_canada().itertuples()}}                 # nom et classe d'actif de la liste FNB, plus propres que ceux de Yahoo
    for f in titres:
        if f["t"] in connus:
            _, f["n"], f["c"], f["p"], f["s"] = connus[f["t"]]
        d["cours"][f["t"]] = [None if pd.isna(v) else float(f"{v:.5g}") for v in prix[f["t"]]]
        d["titres"].append(f)
    with open(chemin, "w", encoding="utf-8") as fh:
        json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))
    ok = [f["t"] for f in titres]
    return ok, [t for t in nouveaux if t not in ok]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--annees", type=int, default=10)
    p.add_argument("--sortie", default="docs/prix.json")
    p.add_argument("--ajouter", help="tickers séparés par des virgules : ajout rapide à un prix.json existant")
    a = p.parse_args()
    if a.ajouter:
        ok, ko = ajouter(a.ajouter.replace(" ", ",").split(","), a.sortie)
        print("AJOUTES=" + ",".join(ok)); print("INTROUVABLES=" + ",".join(ko))
        return

    titres = fiches()
    completer_extras(titres)
    tickers = [f["t"] for f in titres] + REPERES + [x for x, _ in CHANGE.values()]
    print(f"Cours hebdomadaires de {len(tickers)} titres…")
    prix = telecharger(tickers, a.annees)
    prix = prix[prix.index.dayofweek < 5] if len(prix) else prix
    dates = [d.date().isoformat() for d in prix.index]

    def serie(tk):
        if tk not in prix:
            return None
        s = prix[tk]
        if s.notna().sum() < 20:
            return None
        return [None if pd.isna(v) else float(f"{v:.5g}") for v in s]

    change = {}
    for dev, (tk, inverse) in CHANGE.items():
        s = serie(tk)
        if s:
            change[dev] = sans_pics([None if v is None else round(1 / v if inverse else v, 6) for v in s])

    noms = {f["t"]: f for f in titres}
    # Noms manquants (Asie, Europe) : complétés par le relevé du jour s'il les contient
    f_rel = sorted(x for x in os.listdir("historique") if x.endswith(".csv") and "groupes" not in x) \
        if os.path.isdir("historique") else []
    if f_rel:
        rel = pd.read_csv(os.path.join("historique", f_rel[-1]))
        for r in rel.itertuples():
            if r.ticker in noms and not noms[r.ticker]["n"] and isinstance(r.nom, str):
                noms[r.ticker]["n"] = r.nom

    cours, gardes = {}, []
    for f in titres:
        s = serie(f["t"])
        if s:
            cours[f["t"]] = s
            gardes.append(f)
    reperes = {tk: serie(tk) for tk in REPERES if serie(tk)}

    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"), "dates": dates,
                   "titres": gardes, "cours": cours, "reperes": reperes, "change_usd": change},
                  fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(gardes)} titres, {len(dates)} semaines, {os.path.getsize(a.sortie) / 1e6:.1f} Mo")


if __name__ == "__main__":
    main()
