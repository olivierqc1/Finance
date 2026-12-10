"""
Radar des baisses : S&P 500, Europe (IBEX 35, DAX, CAC 40, Euro Stoxx 50…) et actions asiatiques cotées aux États-Unis.

Classe les actions en forte baisse selon la performance de leur groupe
(secteur pour le S&P 500, pays pour l'Europe et l'Asie) :
  - "isolee"   : le groupe monte, l'action a plongé avec au moins une séance à -10 % (annonce probable)
  - "delaisse" : le groupe lui-même fait au moins 5 points de moins que l'indice de référence
  - "autre"    : le reste

Sorties :
  - historique/AAAA-MM-JJ.csv   (gardé dans le dépôt, un fichier par jour)
  - un message Telegram (si TELEGRAM_TOKEN et TELEGRAM_CHAT_ID sont définis)
  - un résumé dans la console

Utilisation locale :  python radar.py            (fenêtre 365 jours)
                      python radar.py --jours 180 --sans-telegram
Pas un conseil financier.
"""

import argparse
import datetime as dt
import html
import os
import sys
import time

import numpy as np
import pandas as pd
import requests
import yfinance as yf

from univers_europe import PAYS_EUROPE, REF_EUROPE, indices_du_titre

# ---------------------------------------------------------------- univers

SECTEURS_SP500 = {
    "Information Technology": ("XLK", "Techno"),
    "Health Care": ("XLV", "Santé"),
    "Financials": ("XLF", "Financières"),
    "Consumer Discretionary": ("XLY", "Conso. discr."),
    "Consumer Staples": ("XLP", "Conso. de base"),
    "Energy": ("XLE", "Énergie"),
    "Industrials": ("XLI", "Industrie"),
    "Materials": ("XLB", "Matériaux"),
    "Utilities": ("XLU", "Serv. publics"),
    "Real Estate": ("XLRE", "Immobilier"),
    "Communication Services": ("XLC", "Communication"),
}

# Actions asiatiques cotées à New York (NYSE/NASDAQ) : achetables sur Wealthsimple.
# Les tickers finissant en Y/F sont hors cote (OTC) : Wealthsimple n'en offre qu'une partie.
PAYS_ASIE = {
    "Chine": ("MCHI", ["BABA", "PDD", "JD", "BIDU", "NTES", "TCOM", "BILI", "LI", "NIO", "XPEV",
                       "YUMC", "TME", "ZTO", "BEKE", "VIPS", "HTHT", "FUTU", "TAL", "EDU", "QFIN",
                       "IQ", "WB", "TCEHY", "BYDDY"]),
    "Japon": ("EWJ", ["TM", "SONY", "MUFG", "SMFG", "MFG", "HMC", "NMR", "IX", "TAK"]),
    "Corée du Sud": ("EWY", ["KB", "SHG", "PKX", "KEP", "CPNG"]),
    "Taïwan": ("EWT", ["TSM", "UMC", "ASX", "CHT"]),
    "Inde": ("INDA", ["INFY", "WIT", "HDB", "IBN", "RDY", "MMYT"]),
    "Singapour": ("EWS", ["SE", "GRAB"]),
    "Indonésie": ("EIDO", ["TLK"]),
}
REF_SP500 = "SPY"
REF_ASIE = "AAXJ"   # Asie hors Japon ; sert aussi de repère pour juger un pays "délaissé"


def univers_sp500() -> pd.DataFrame:
    url = "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies"
    r = requests.get(url, headers={"User-Agent": "Mozilla/5.0 radar-baisses"}, timeout=30)
    r.raise_for_status()
    from io import StringIO
    t = pd.read_html(StringIO(r.text))[0]
    t = t.rename(columns={"Symbol": "ticker", "Security": "nom", "GICS Sector": "secteur_gics"})
    t["ticker"] = t["ticker"].str.replace(".", "-", regex=False)
    t["groupe"] = t["secteur_gics"].map(lambda s: SECTEURS_SP500.get(s, (None, s))[1])
    t["etf_groupe"] = t["secteur_gics"].map(lambda s: SECTEURS_SP500.get(s, (None,))[0])
    return t[["ticker", "nom", "groupe", "etf_groupe"]]


def univers_asie() -> pd.DataFrame:
    rows = [{"ticker": tk, "nom": "", "groupe": pays, "etf_groupe": etf}
            for pays, (etf, tks) in PAYS_ASIE.items() for tk in tks]
    return pd.DataFrame(rows)


def univers_europe() -> pd.DataFrame:
    rows = [{"ticker": tk, "nom": "", "groupe": pays, "etf_groupe": etf}
            for pays, (etf, tks) in PAYS_EUROPE.items() for tk in tks]
    return pd.DataFrame(rows)


# ---------------------------------------------------------------- données

def telecharger(tickers, jours: int) -> pd.DataFrame:
    tickers = sorted(set(t for t in tickers if t))
    for essai in range(3):
        try:
            data = yf.download(tickers, period=f"{jours + 10}d", auto_adjust=True,
                               progress=False, threads=True, group_by="column")
            prix = data["Close"] if isinstance(data.columns, pd.MultiIndex) else data
            prix = prix.dropna(how="all")
            if not prix.empty:
                return prix
        except Exception as e:  # réseau, limite de requêtes
            print(f"  essai {essai + 1} échoué : {e}")
        time.sleep(20)
    raise RuntimeError("Téléchargement des prix impossible")


def noms_manquants(df: pd.DataFrame, baisse_max: float | None = None) -> pd.DataFrame:
    """Complète les noms vides via Yahoo ; avec baisse_max, seulement pour les titres sous ce seuil."""
    a_completer = df["nom"] == ""
    if baisse_max is not None:
        a_completer &= df["baisse"] <= baisse_max
    for i, row in df[a_completer].iterrows():
        try:
            df.at[i, "nom"] = yf.Ticker(row["ticker"]).info.get("shortName", "") or ""
        except Exception:
            pass
    return df


# ---------------------------------------------------------------- analyse

def analyser(prix: pd.DataFrame, univers: pd.DataFrame, ref: str, jours: int,
             seance_min: float) -> tuple[pd.DataFrame, pd.DataFrame, float]:
    fin = prix.index[-1]
    prix = prix[prix.index >= fin - pd.Timedelta(days=jours)]
    prix = prix.dropna(axis=1, how="all")      # titre radié ou sans aucun cours : ignoré
    rend = (prix.ffill().iloc[-1] / prix.bfill().iloc[0] - 1) * 100
    rj = prix.pct_change(fill_method=None) * 100
    pire, date_pire = rj.min(), rj.idxmin()
    perf_ref = rend.get(ref, np.nan)

    groupes = (univers[["groupe", "etf_groupe"]].drop_duplicates()
               .assign(perf=lambda d: d["etf_groupe"].map(rend)))

    def etat(p):
        if pd.isna(p) or pd.isna(perf_ref):
            return "inconnu"
        return "fort" if p - perf_ref > 5 else "délaissé" if p - perf_ref < -5 else "neutre"

    groupes["etat"] = groupes["perf"].map(etat)
    groupes = groupes.sort_values("perf", ascending=False)

    df = univers.copy()
    df["baisse"] = df["ticker"].map(rend)
    df["groupe_perf"] = df["etf_groupe"].map(rend)
    df["ecart_groupe"] = df["baisse"] - df["groupe_perf"]
    df["pire_seance"] = df["ticker"].map(pire)
    df["date_pire_seance"] = df["ticker"].map(date_pire).map(
        lambda d: d.date().isoformat() if pd.notna(d) else "")
    df["sous_sommet"] = df["ticker"].map((prix.ffill().iloc[-1] / prix.max() - 1) * 100)
    df["etat_groupe"] = df["groupe"].map(dict(zip(groupes["groupe"], groupes["etat"])))
    df = df.dropna(subset=["baisse"])

    def cat(r):
        if r["etat_groupe"] == "délaissé":
            return "delaisse"
        if r["etat_groupe"] in ("fort", "neutre") and r["groupe_perf"] > 0 \
                and r["pire_seance"] <= seance_min:
            return "isolee"
        return "autre"

    df["categorie"] = df.apply(cat, axis=1)
    return df, groupes, perf_ref


# ---------------------------------------------------------------- sorties

def ecrire_donnees_page(nb_jours: int = 90, dossier: str = "historique",
                        sortie: str = "docs/data.json"):
    """Regroupe les derniers relevés CSV dans docs/data.json, lu par la page GitHub Pages."""
    import glob
    import json
    fichiers = sorted(f for f in glob.glob(f"{dossier}/*.csv") if not f.endswith("-groupes.csv"))
    releves = []
    for f in fichiers[-nb_jours:]:
        date = os.path.basename(f)[:10]
        try:
            actions = pd.read_csv(f)
        except Exception:
            continue
        fg = f"{dossier}/{date}-groupes.csv"
        groupes = pd.read_csv(fg) if os.path.exists(fg) else pd.DataFrame()
        nettoie = lambda d: json.loads(d.to_json(orient="records", force_ascii=False))
        releves.append({"date": date, "actions": nettoie(actions), "groupes": nettoie(groupes)})
    os.makedirs(os.path.dirname(sortie), exist_ok=True)
    with open(sortie, "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
                   "releves": releves[::-1]}, fh, ensure_ascii=False, separators=(",", ":"))


def fmt(v):
    return "—" if pd.isna(v) else f"{v:+.1f} %".replace(".", ",")


def bloc_telegram(titre, df, groupes, perf_ref, nom_ref, baisse_min, n=6):
    e = html.escape
    lignes = [f"<b>{e(titre)}</b>  ({e(nom_ref)} {fmt(perf_ref)})"]
    g = " · ".join(f"{e(r.groupe)} {fmt(r.perf)}" for r in groupes.itertuples() if pd.notna(r.perf))
    lignes.append(f"<i>{g}</i>")
    perdants = df[df["baisse"] <= baisse_min]
    for cle, lib in (("isolee", "🔎 Chute isolée (groupe en hausse)"),
                     ("delaisse", "🧊 Groupe délaissé")):
        sel = perdants[perdants["categorie"] == cle].sort_values("ecart_groupe").head(n)
        if sel.empty:
            continue
        lignes.append(f"\n<b>{lib}</b>")
        for r in sel.itertuples():
            lignes.append(f"• <b>{e(r.ticker)}</b> {fmt(r.baisse)} vs {e(r.groupe)} {fmt(r.groupe_perf)}"
                          f" — pire séance {fmt(r.pire_seance)} le {e(r.date_pire_seance)}")
    if perdants.empty:
        lignes.append(f"Aucune action sous {baisse_min:.0f} %.")
    return "\n".join(lignes)


def envoyer_telegram(texte: str):
    token, chat = os.getenv("TELEGRAM_TOKEN"), os.getenv("TELEGRAM_CHAT_ID")
    if not token or not chat:
        print("(Telegram non configuré : message non envoyé)")
        return
    morceaux, cur = [], ""
    for ligne in texte.split("\n"):           # limite Telegram : 4096 caractères
        if len(cur) + len(ligne) + 1 > 3900:
            morceaux.append(cur)
            cur = ""
        cur += ligne + "\n"
    morceaux.append(cur)
    for m in morceaux:
        r = requests.post(f"https://api.telegram.org/bot{token}/sendMessage",
                          json={"chat_id": chat, "text": m, "parse_mode": "HTML",
                                "disable_web_page_preview": True}, timeout=30)
        if not r.ok:
            print("Erreur Telegram :", r.status_code, r.text[:300])


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--jours", type=int, default=365)
    p.add_argument("--baisse-min-sp500", type=float, default=-30)
    p.add_argument("--baisse-min-asie", type=float, default=-20)
    p.add_argument("--baisse-min-europe", type=float, default=-25)
    p.add_argument("--seance-min", type=float, default=-10)
    p.add_argument("--sans-telegram", action="store_true")
    p.add_argument("--message-fichier", help="écrit aussi le message Telegram dans ce fichier (secours si la synthèse échoue)")
    a = p.parse_args()

    print("Univers S&P 500…")
    u_sp = univers_sp500()
    u_as = univers_asie()
    u_eu = univers_europe()
    tickers = (u_sp["ticker"].tolist() + u_as["ticker"].tolist() + u_eu["ticker"].tolist()
               + [e for e, _ in SECTEURS_SP500.values()]
               + [e for e, _ in PAYS_ASIE.values()] + [e for e, _ in PAYS_EUROPE.values()]
               + [REF_SP500, REF_ASIE, REF_EUROPE])
    print(f"Prix de {len(set(tickers))} titres…")
    prix = telecharger(tickers, a.jours)

    sp, g_sp, ref_sp = analyser(prix, u_sp, REF_SP500, a.jours, a.seance_min)
    asie, g_as, ref_as = analyser(prix, u_as, REF_ASIE, a.jours, a.seance_min)
    asie = noms_manquants(asie)
    europe, g_eu, ref_eu = analyser(prix, u_eu, REF_EUROPE, a.jours, a.seance_min)
    europe = noms_manquants(europe, baisse_max=-15)
    europe["indices"] = europe["ticker"].map(indices_du_titre)

    aujourd_hui = dt.date.today().isoformat()
    os.makedirs("historique", exist_ok=True)
    sortie = pd.concat([sp.assign(marche="S&P 500"), europe.assign(marche="Europe"),
                        asie.assign(marche="Asie")])
    if "indices" not in sortie:
        sortie["indices"] = ""
    sortie["indices"] = sortie["indices"].fillna("")
    cols = ["marche", "ticker", "nom", "groupe", "categorie", "baisse", "groupe_perf",
            "ecart_groupe", "pire_seance", "date_pire_seance", "sous_sommet", "indices"]
    sortie = sortie[(sortie["marche"] == "Asie") | (sortie["baisse"] <= -15)]  # garde le fichier léger
    sortie[cols].round(2).sort_values(["marche", "baisse"]).to_csv(
        f"historique/{aujourd_hui}.csv", index=False)
    refs = pd.DataFrame([
        {"groupe": "S&P 500 (SPY)", "etf_groupe": REF_SP500, "perf": ref_sp, "etat": "référence", "marche": "S&P 500"},
        {"groupe": "Asie hors Japon (AAXJ)", "etf_groupe": REF_ASIE, "perf": ref_as, "etat": "référence", "marche": "Asie"},
        {"groupe": "Europe (VGK)", "etf_groupe": REF_EUROPE, "perf": ref_eu, "etat": "référence", "marche": "Europe"}])
    pd.concat([g_sp.assign(marche="S&P 500"), g_eu.assign(marche="Europe"), g_as.assign(marche="Asie"), refs]).round(2).to_csv(
        f"historique/{aujourd_hui}-groupes.csv", index=False)
    ecrire_donnees_page()

    texte = (f"📉 <b>Radar des baisses</b> — {aujourd_hui} (sur {a.jours} jours)\n\n"
             + bloc_telegram("S&P 500", sp, g_sp, ref_sp, "SPY", a.baisse_min_sp500)
             + "\n\n"
             + bloc_telegram("Europe", europe, g_eu, ref_eu, "VGK", a.baisse_min_europe)
             + "\n\n"
             + bloc_telegram("Asie (cotées à New York)", asie, g_as, ref_as, "Asie hors Japon",
                             a.baisse_min_asie)
             + "\n\n<i>Pas un conseil financier.</i>")
    print("\n" + html.unescape(texte.replace("<b>", "").replace("</b>", "")
                               .replace("<i>", "").replace("</i>", "")))
    if a.message_fichier:
        with open(a.message_fichier, "w", encoding="utf-8") as fh:
            fh.write(texte)
    if not a.sans_telegram:
        envoyer_telegram(texte)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        envoyer_telegram(f"⚠️ Radar des baisses : échec du relevé ({html.escape(str(e))[:300]})")
        raise
