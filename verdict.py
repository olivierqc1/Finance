"""
Verdict sur chaque action : une seule règle, calculée ici, écrite dans valeur_univers.json, lue par le site et archivée par
memoire.py (le site ne refait pas ces tests).

★ = toutes les conditions :
  - moins chère que son secteur (décote ≤ 0), pas de scission ni de fusion, P/E ≥ 5 (sinon bénéfice exceptionnel) ;
  - au moins 2 méthodes parmi DCF, comparables, dividendes (DDM), analystes ; potentiel médian ≥ 10 % ;
  - les méthodes vont dans le même sens : plus de la moitié ≥ 10 %, aucune sous −10 % ;
  - un DCF (banques et assureurs : sur les bénéfices versables, banque.py), confirmé par le contrôle (moyenne ≥ 10 %, aucun scénario sous −10 %), et un cours qui
    n'exige pas plus de cash-flow que l'entreprise n'en produit (DCF inversé ≥ 0) ; DCF > 150 % = donnée douteuse ;
  - au moins 4 analystes quand leur nombre est connu ; foncière : cours / cash ET dividendes ≥ 10 %.
L'instabilité du bêta et l'α passé négatif sont des avertissements, pas des refus : une action sous-évaluée a presque toujours baissé.
"""

import numpy as np

SEUIL = 10
MIN_ANALYSTES = 4
HAUT_CYCLE = 1.4      # cash-flow de départ / moyenne de 3 ans : au-delà, une cyclique est au sommet de son cycle
# Scissions et fusions confirmées par la presse, au cas où la recherche automatique échoue (actus.py). À retirer une fois terminées.
EVT_CONNUS = {"CVS": "2026-11-04 : séparation annoncée des pharmacies et de l'assurance (Reuters)", "WSP.TO": "2026 : offre d'achat sur Arcadis"}
METHODES = ("fcfe", "comp", "ddm", "analystes")


def methodes(v: dict, evt: bool = False) -> dict[str, float]:
    """Potentiels utilisables (%). Un DCF au-delà de 150 % vient presque toujours d'une année exceptionnelle."""
    m = {k: v.get(k) for k in METHODES}
    if evt:
        m["fcfe"] = m["ddm"] = None
    return {k: x for k, x in m.items() if x is not None and x <= 150}


def normaliser_cycle(v: dict) -> None:
    """Garde-fou : une cyclique (or, pétrole, acier) au sommet de son cycle est évaluée sur son cash-flow moyen de 3 ans
    (scénario `pot` du contrôle), pas sur l'année record. L'ancien résultat reste dans `fcfe_haut`. Peut être rappelé sans effet cumulé."""
    if "fcfe_haut" in v:
        v["fcfe"] = v.pop("fcfe_haut")
    v.pop("cycle", None)
    c, k = v.get("ctrl"), v.get("calc")
    if not (v.get("cyclique") and c and k and k.get("fcf") and v.get("fcfe") is not None and c.get("flux")):
        return
    ratio = k["fcf"] / c["flux"] if c["flux"] > 0 else 4.0
    if ratio > HAUT_CYCLE and c["pot"] < v["fcfe"]:
        v["fcfe_haut"], v["fcfe"], v["cycle"] = v["fcfe"], c["pot"], round((min(ratio, 4.0) - 1) * 100)


def rates(v: dict, evt: bool = False) -> list[str]:
    """Conditions ratées (liste vide = ★)."""
    if evt:
        return ["evt"]
    m, r, c = methodes(v), [], v.get("ctrl")
    if v.get("decote") is None or v["decote"] > 0:
        r.append("cher")
    if v.get("pe") is not None and 0 < v["pe"] < 5:
        r.append("pe")
    if v.get("fcfe") is None:
        r.append("sans_dcf")
    elif v.get("fcfe_haut", v["fcfe"]) > 150:          # un garde-fou ne doit jamais donner une ★ (APA, MPC)
        r.append("douteux")
    if len(m) < 2:
        r.append("voix")
    elif np.median(list(m.values())) < SEUIL:
        r.append("pot")
    elif min(m.values()) < -10 or sum(x >= SEUIL for x in m.values()) <= len(m) / 2:
        r.append("contredit")
    if v.get("fcfe") is not None:
        if not c:
            r.append("ctrl_absent")
        else:
            s = [c["pot"], c.get("pot_recent", c["pot"])]
            if np.mean(s) < SEUIL or min(s) < -10:
                r.append("controle")
        if v.get("inverse") is not None and v["inverse"] < 0:
            r.append("inverse")
    # choc récent (posé par actus.py) : les comptes publiés ne montrent pas encore la perte possible (Trisura, −30 % le 6 nov. 2026)
    if v.get("choc"):
        r.append("choc")
    # petites sociétés (tout le S&P/TSX est évalué) : une cible faite par 1 à 3 analystes n'est pas une voix solide
    if v.get("an_n") is not None and v["an_n"] < MIN_ANALYSTES:
        r.append("suivi")
    # foncières : leur cash-flow ne compte pas tous les travaux, le DCF les flatte. Il faut aussi le cours / cash et le dividende.
    if (v.get("indus") or {}).get("f") == "fonciere" and any((v.get(k) if v.get(k) is not None else -99) < SEUIL for k in ("comp", "ddm")):
        r.append("fonciere")
    return r


def commenter(v: dict, evt: bool = False) -> dict[str, list]:
    """Points pour et contre : [code, chiffre]. Les textes FR/ES sont dans docs/i18n.js (vd_<code>)."""
    pour, contre, m, c = [], [], methodes(v, evt), v.get("ctrl")
    a = lambda l, code, x=None: l.append([code] if x is None else [code, round(float(x), 2 if abs(x) < 5 else 0)])
    if evt:
        a(contre, "evt")
    # limites propres au métier : dites en premier, car aucun modèle ne les voit
    if v.get("cyclique"):
        a(contre, "cyclique")
    if v.get("cycle"):
        a(contre, "haut_cycle", v["cycle"])
    if v.get("brevets"):
        a(contre, "brevets")
    if v.get("decote") is not None:
        a(pour if v["decote"] <= 0 else contre, "decote" if v["decote"] <= 0 else "cher", abs(v["decote"]))
    if c and not evt:
        s = [c["pot"], c.get("pot_recent", c["pot"])]
        if min(s) >= SEUIL:
            a(pour, "ctrl", min(s))
        elif min(s) < 0:
            a(contre, "ctrl", min(s))
        if "instable" in c.get("alertes", []):
            a(contre, "instable")
        if "roe" in c.get("alertes", []):
            a(contre, "roe")
        if "sbc" in c.get("alertes", []):
            a(contre, "sbc")
    if v.get("inverse") is not None and not evt:
        if v["inverse"] >= 20:
            a(pour, "inverse", v["inverse"])
        elif v["inverse"] < 0:
            a(contre, "inverse", abs(v["inverse"]))
    if "ddm" in m:
        a(pour if m["ddm"] >= SEUIL else contre, "ddm", m["ddm"]) if m["ddm"] >= SEUIL or m["ddm"] < 0 else None
    if v.get("analystes") is not None:
        if v["analystes"] >= 15 and (v.get("an_n") or 0) >= 5:
            a(pour, "analystes", v["analystes"])
        elif v["analystes"] < SEUIL:
            a(contre, "tiedes", v["analystes"])
        if v.get("an_n") is not None and v["an_n"] < 5:
            a(contre, "peu_avis", v["an_n"])
    if v.get("base") == "revision":
        a(contre, "revision")
    if v.get("mat"):
        a(contre, "petrole" if v["mat"][0] == "USO" else "or", v["mat"][1] * 10)
    if v.get("elan") is not None and v["elan"] >= 80:
        a(pour, "elan", 100 - v["elan"])
    elif v.get("elan") is not None and v["elan"] <= 20:
        a(contre, "elan", v["elan"])
    s = (v.get("indus") or {}).get("score")
    if s is not None and s >= 60:
        a(pour, "indus", s)
    elif s is not None and s <= 35:
        a(contre, "indus", s)
    if v.get("corr_s") is not None:
        if v["corr_s"] >= 0.6:
            a(pour, "corr", v["corr_s"])
        elif v["corr_s"] < 0.35:
            a(contre, "corr", v["corr_s"])
    return {"pour": pour, "contre": contre}


def ajouter(v: dict, evenements: dict) -> None:
    evt = v["t"] in evenements or v["t"] in EVT_CONNUS
    normaliser_cycle(v)
    m = methodes(v, evt)
    v["pot"] = round(float(np.median(list(m.values()))), 1) if m else None
    v["rates"] = rates(v, evt)
    v["avis"] = commenter(v, evt)
