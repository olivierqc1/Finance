"""
Pourquoi une action ★ ou ≈ est-elle peu chère ? Et quand publie-t-elle ses prochains résultats ?

  python actus.py --dossier docs        # après verification.py ; écrit actus.json

Pour chaque ★ et chaque « presque ★ » (un seul test raté) :
  - baisse depuis le sommet d'un an et pire séance des 9 derniers mois (si elle dépasse -6 %) ;
  - articles Google News autour de cette séance, cause probable d'après leurs titres (mêmes règles que synthese.py) ;
  - prochaine date de résultats.
Une scission, ou un rachat de l'entreprise annoncé dans un titre qui la nomme, retire l'étoile (règle 3 d'Olivier).
Les entrées de moins de 5 jours sont reprises telles quelles : Yahoo et Google limitent les requêtes.
"""

import argparse
import datetime as dt
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

import verdict
from fiches import dates_resultats, google_news, nom_court
from synthese import cause
from yahoo import telecharger_robuste

SEUIL = -0.06
RACHAT = re.compile(r"to be acquired|agrees? to be (bought|acquired)|agrees? to (go private|sell itself)|takeover (bid|offer) for|buyout of", re.I)
SCISSION = re.compile(r"spin[- ]?off|spinoff|spin(s|ning)? out|demerger|(to|will|plans? to) (break|split) up|break(s|ing)? up (its|the|\$)|break[- ]?up (of|plan)|"
                      r"(to|will|plans? to) split (into|its business|off)|splits? (into|off)|separat(e|es|ing) (its|the|into|\w+ from)|into (two|three) (public |separate |independent )?companies|scission", re.I)

RUMEUR = re.compile(r"\b(may|might|could|considers?|considering|weighs?|weighing|mulls?|explores?|exploring|should|rumou?rs?)\b", re.I)   # pas encore un fait

# Un mot-clé ne suffit pas (« AI financing win » n'est pas une crainte de l'IA) : le titre doit aussi parler d'une baisse
BAISSE = re.compile(r"\b(falls?|fell|falling|drops?|dropp\w+|plung\w+|sinks?|sank|slump\w*|tumbl\w+|crash\w*|plummet\w*|slid\w*|declin\w+|down|lower|worst|loses?|miss(es|ed)?|cuts?|weak\w*|"
                    r"hammered|sell[- ]?off|sells? off|disappoint\w*|warn\w*|downgrade\w*|probe|lawsuit|baisse|chute|recule|cae|caen|desploma)\b", re.I)
CHOC = -20.0                            # chute en une séance (%) qui suspend la ★
VERSION = 5                             # à augmenter quand les règles changent : les fiches gardées sont alors refaites


def pire_seance(c: pd.Series, jours: int = 190) -> tuple[pd.Timestamp, float] | None:
    """Pire séance récente, si elle dépasse le seuil."""
    r = c.dropna().pct_change(fill_method=None).tail(jours).dropna()
    return (r.idxmin(), float(r.min())) if len(r) and r.min() <= SEUIL else None


def choc(x: dict, aujourdhui: str) -> bool:
    """Chute d'au moins 20 % en une séance depuis moins de 120 jours : les comptes ne disent pas encore ce que le marché craint."""
    return x.get("chute") is not None and x["chute"] <= CHOC and (dt.date.fromisoformat(aujourdhui) - dt.date.fromisoformat(x["jour"])).days < 120


def evenement(arts: list[dict], nom: str) -> dict | None:
    """Scission ou rachat, seulement si le titre nomme l'entreprise."""
    mot = re.escape(nom.split()[0]) if nom else "$^"
    for a in arts:
        t = a.get("titre") or ""
        if re.search(rf"\b{mot}", t, re.I) and (SCISSION.search(t) or RACHAT.search(t)) and not RUMEUR.search(t):
            return {"type": "scission" if SCISSION.search(t) else "fusion", "titre": t, "lien": a.get("lien"), "date": (a.get("date") or "")[:10]}
    return None


def completer(neuve: dict, ancienne: dict | None, aujourdhui: str) -> dict:
    """Google News refuse parfois les serveurs : sans article cette fois, on garde celui déjà trouvé pour la même séance.
    Une scission ou un rachat connu reste connu pendant un an, même si l'article ne ressort plus."""
    a = ancienne or {}
    if "art" not in neuve and a.get("art") and a.get("jour") == neuve.get("jour"):
        neuve.update({"art": a["art"], "cause": a["cause"]})
    e = a.get("evt")
    if e and "evt" not in neuve and e.get("date") and (dt.date.fromisoformat(aujourdhui) - dt.date.fromisoformat(e["date"])).days < 365 and not RUMEUR.search(e.get("titre") or ""):
        neuve["evt"] = e
    return neuve


def fiche(tk: str, nom: str, c: pd.Series, connue: str | None, aujourdhui: str) -> dict:
    c = c.dropna()
    x = {"maj": aujourdhui, "v": VERSION, "sommet": round((float(c.iloc[-1]) / float(c.tail(252).max()) - 1) * 100, 1)}
    futures, passees = [], []
    for d in dates_resultats(tk):
        (futures if d.date().isoformat() >= aujourdhui else passees).append(d)
    if not connue or connue < aujourdhui:
        connue = min(futures).date().isoformat() if futures else None
    if connue:
        x["res"] = connue
    p = pire_seance(c)
    if p:
        court = nom_court(nom, tk)
        arts = google_news(f'"{court}" (stock OR shares)', p[0])
        nommes = [a for a in arts if re.search(rf"\b{re.escape(court.split()[0])}", a["titre"], re.I)]
        negatifs = [a for a in nommes if BAISSE.search(a["titre"])]
        code, ex = cause({"articles": negatifs, "resultats": any(abs((d.normalize() - p[0]).days) <= 1 for d in passees)})
        if code in ("inconnue", "resultats"):              # garde-fou : une forte chute sans vraie cause est recherchée une deuxième fois
            arts2 = google_news(f'"{court}" (guidance OR outlook OR forecast OR lawsuit OR investigation)', p[0])
            neg2 = [a for a in arts2 if re.search(rf"\b{re.escape(court.split()[0])}", a["titre"], re.I) and BAISSE.search(a["titre"])]
            code2, ex2 = cause({"articles": neg2, "resultats": False})
            if code2 != "inconnue" and (code == "inconnue" or code2 == "previsions"):
                code, ex = code2, ex2
        ex = ex or (nommes[0] if nommes else None)
        x.update({"jour": p[0].date().isoformat(), "chute": round(p[1] * 100, 1), "cause": code})
        if ex:
            x["art"] = {k: ex[k] for k in ("titre", "lien", "source") if ex.get(k)}
        e = evenement(nommes, court)
        if e:
            x["evt"] = e
    return x


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--dossier", default="docs")
    a = a.parse_args()
    lire = lambda f, d: json.load(open(os.path.join(a.dossier, f), encoding="utf-8")) if os.path.exists(os.path.join(a.dossier, f)) else d
    D, P, anc = lire("valeur_univers.json", {"titres": []}), lire("prix.json", {"titres": []}), lire("actus.json", {}).get("t", {})
    noms = {f["t"]: f.get("n") or "" for f in P["titres"]}
    cal = {x["ticker"]: x["date"] for x in lire("calendrier.json", {}).get("resultats", [])}
    auj = dt.date.today()
    recent = lambda x: x.get("v") == VERSION and ("chute" not in x or "art" in x) and (auj - dt.date.fromisoformat(x["maj"])).days < 5 and (not x.get("res") or x["res"] >= auj.isoformat())
    voulus = [v["t"] for v in D["titres"] if v.get("rates") is not None and (len(v["rates"]) <= 1 or v.get("choc") or (v.get("pot") or 0) >= 10 and not {"cher", "evt"} & set(v["rates"])) or v["t"] in anc and (recent(anc[v["t"]]) or anc[v["t"]].get("evt"))]
    faits = {t: anc[t] for t in voulus if t in anc and recent(anc[t])}
    reste = [t for t in voulus if t not in faits]
    if reste:
        cours = telecharger_robuste(reste, period="1y")["Close"]
        cours = cours.to_frame(reste[0]) if isinstance(cours, pd.Series) else cours

        def un(t):
            try:
                if t in cours and cours[t].notna().sum() > 60:
                    faits[t] = completer(fiche(t, noms.get(t, ""), cours[t], cal.get(t), auj.isoformat()), anc.get(t), auj.isoformat())
            except Exception as e:
                print(f"{t} : actualité impossible ({type(e).__name__} {e})")
        with ThreadPoolExecutor(max_workers=3) as ex:
            list(ex.map(un, reste))
    evts = {**{t: {} for t in lire("evenements.json", {})}, **{t: x["evt"] for t, x in faits.items() if x.get("evt")}}
    for v in D["titres"]:
        c = choc(faits.get(v["t"], {}), auj.isoformat())
        if c != bool(v.get("choc")):
            v["choc"] = c
            verdict.ajouter(v, evts)
            if c:
                print("Choc récent, pas d'étoile :", v["t"])
        if faits.get(v["t"], {}).get("evt"):
            verdict.ajouter(v, evts)
            print("Étoile retirée :", v["t"], faits[v["t"]]["evt"])
    with open(os.path.join(a.dossier, "valeur_univers.json"), "w", encoding="utf-8") as fh:
        json.dump(D, fh, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(a.dossier, "actus.json"), "w", encoding="utf-8") as fh:
        json.dump({"maj": auj.isoformat(), "t": faits}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"actus.json : {len(faits)} titres ({len(reste)} nouveaux), {sum('art' in x for x in faits.values())} avec article")


if __name__ == "__main__":
    main()
