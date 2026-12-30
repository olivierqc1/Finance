"""
Synthèse du soir : classe les actions en forte baisse et explique pour chacune POURQUOI elle a chuté
et si elle vaut la peine d'être creusée. C'est le message Telegram envoyé chaque soir.

Croise tout ce que le workflow a produit :
  - le relevé (docs/data.json) : baisse, groupe, catégorie ;
  - la valorisation (docs/valo.json) : décote vs secteur, DCF ou P/B justifié, cible des analystes,
    croissance, marge, ROE ;
  - les fiches (docs/fiches/*.json) : jour de la pire séance, résultats publiés ce jour-là, titres
    des articles (classés par cause : prévisions abaissées, dégradation, enquête…), cours quotidiens
    pour le RSI, le MACD, la moyenne 200 jours et l'élan sur 1 mois ;
  - le calendrier des résultats (docs/calendrier.json).
Valeur = médiane des modèles FCFF, FCFE et DDM (P/B justifié pour les banques).
Score sur 100 = valorisation (45) + qualité (15) + cause identifiée (10) + technique (15)
+ analystes (10), moins 8 points par signal de piège (croissance négative, marge sous le secteur,
analystes sous le cours, chute qui continue, potentiel négatif).

Sorties : docs/synthese.json (onglet Marché) et le message Telegram.
Utilisation :  python synthese.py
               python synthese.py --top 5 --sans-telegram
Pas un conseil financier.
"""

import argparse
import datetime as dt
import html
import json
import re

import numpy as np

from radar import envoyer_telegram

SITE = "https://olivierqc1.github.io/Finance/"
MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]
MESES = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."]

# Mots-clés des titres d'articles -> cause probable (anglais, espagnol, français, allemand, italien)
CAUSES = [
    ("previsions", r"(guidance|outlook|forecast|previsi\w*|prévision\w*|perspectives|prognose)\W+(\w+\W+){0,4}?(cut|lower|weak|slash|below|disappoint|rebaj|abaiss|recort|senk)"
                   r"|(cuts?|lowers?|slash\w*|trims?|reduces?|rebaja\w*|abaisse\w*|recorta\w*|senkt)\W+(\w+\W+){0,3}?(guidance|outlook|forecast|previsi|prévision|prognose)"
                   r"|(cuts?|cutting|lower(s|ed|ing)|slash\w*|trim\w*|reduc(es?|ed|ing)|weak\w*|soft\w*)\W+(\w+\W+){0,5}?(guidance|outlook|forecast|(production|output)(?!\W+costs?))"
                   r"|profit warning|revenue warning|avertissement sur résultats|gewinnwarnung"),
    ("resultats", r"earnings|results|quarter|\bq[1-4]\b|revenue miss|misses|resultados|résultats|beneficio|quartal|trimestr"),
    ("degradation", r"downgrade|rebaja|abaiss|cut to (sell|neutral|underperform|hold)|herabgestuft|price target cut"),
    ("justice", r"probe|investigat|lawsuit|sec |doj|fraud|antitrust|charged|indict|arrest|smuggl|investigaci|enquête|demanda|klage|class action"),
    ("dirigeant", r"\bceo\b|\bcfo\b|resign|steps down|ousted|dimite|démission|consejero delegado|chief executive"),
    ("reglementation", r"\bfda\b|recall|tariff|arancel|droits de douane|zölle|ban\b|regulat|sanction"),
    ("ia", r"\bai\b|artificial intelligence|openai|chatgpt|disrupt|inteligencia artificial|\bia\b"),
    ("operation", r"acquisition|acquire|merger|takeover|\bdeal\b|adquisici|rachat|fusion|opa\b|übernahme"),
    ("dilution", r"offering|dilut|ampliaci|augmentation de capital|kapitalerhöhung|share sale"),
    ("concurrence", r"competition|competitor|rival|price war|market share|competencia|concurrence"),
]
LIB_CAUSE = {
    "fr": {"previsions": "prévisions abaissées", "resultats": "résultats décevants", "degradation": "dégradation d'analystes",
           "justice": "enquête ou procès", "dirigeant": "départ d'un dirigeant", "reglementation": "réglementation ou droits de douane",
           "ia": "crainte de la concurrence de l'IA", "operation": "acquisition ou fusion", "dilution": "émission d'actions (dilution)",
           "concurrence": "pression de la concurrence", "inconnue": "cause non identifiée"},
    "es": {"previsions": "previsiones rebajadas", "resultats": "resultados decepcionantes", "degradation": "rebaja de analistas",
           "justice": "investigación o juicio", "dirigeant": "salida de un directivo", "reglementation": "regulación o aranceles",
           "ia": "temor a la competencia de la IA", "operation": "adquisición o fusión", "dilution": "ampliación de capital (dilución)",
           "concurrence": "presión de la competencia", "inconnue": "causa no identificada"},
}


# ------------------------------------------------------------------ calculs
def ema(x: np.ndarray, n: int) -> np.ndarray:
    k, out = 2 / (n + 1), np.empty(len(x))
    out[0] = x[0]
    for i in range(1, len(x)):
        out[i] = x[i] * k + out[i - 1] * (1 - k)
    return out


def rsi(x: np.ndarray, n: int = 14) -> float | None:
    if len(x) <= n:
        return None
    d = np.diff(x)
    g, p = np.clip(d, 0, None), np.clip(-d, 0, None)
    mg, mp = g[:n].mean(), p[:n].mean()
    for i in range(n, len(d)):
        mg, mp = (mg * (n - 1) + g[i]) / n, (mp * (n - 1) + p[i]) / n
    return float(100 - 100 / (1 + mg / mp)) if mp else 100.0


def technique(cours: dict) -> dict:
    """RSI, MACD (et date du dernier croisement), écart à la MME 200, élan sur 1 mois."""
    c = np.array([v for v in cours.get("c", []) if v is not None], dtype=float)
    t = [d for d, v in zip(cours.get("t", []), cours.get("c", [])) if v is not None]
    if len(c) < 60:
        return {}
    m = ema(c, 12) - ema(c, 26)
    s = ema(m, 9)
    haut = m > s
    jours = next((i for i in range(1, len(haut)) if haut[-i] != haut[-i - 1]), None)
    out = {"rsi": round(rsi(c), 1), "macd_haussier": bool(haut[-1]),
           "macd_croise": t[-jours] if jours else None, "macd_jours": jours,
           "elan_1m": round((c[-1] / c[-22] - 1) * 100, 1) if len(c) > 22 else None,
           "plus_bas_12m": round((c[-1] / c[-252:].min() - 1) * 100, 1)}
    if len(c) >= 200:
        out["vs_mme200"] = round((c[-1] / ema(c, 200)[-1] - 1) * 100, 1)
    return out


def cause(seance: dict) -> tuple[str, dict | None]:
    """Cause probable de la pire séance, d'après la date des résultats et les titres des articles."""
    titres = [a for a in seance.get("articles", []) if a.get("titre")]
    compte = {}
    for a in titres:
        for cle, motif in CAUSES:
            if re.search(motif, a["titre"], re.I):
                compte[cle] = compte.get(cle, 0) + 1
    if compte:
        cle = max(compte, key=lambda k: (compte[k], -[c for c, _ in CAUSES].index(k)))
        if cle == "resultats" and "previsions" in compte:
            cle = "previsions"
        exemple = next((a for a in titres if re.search(dict(CAUSES)[cle], a["titre"], re.I)), titres[0])
    else:
        cle, exemple = ("resultats" if seance.get("resultats") else "inconnue"), (titres[0] if titres else None)
    return cle, exemple


def drapeaux(v: dict, tech: dict, evt: dict | None = None) -> list[str]:
    """Signaux de piège (« value trap ») : clés traduites dans texte()."""
    d = ["evenement"] if evt else []
    if v.get("croissance") is not None and v["croissance"] < 0:
        d.append("croissance_negative")
    if v.get("marge_op") is not None and v.get("marge_op_sect") is not None and v["marge_op"] < v["marge_op_sect"] - 5:
        d.append("marge_faible")
    if v.get("cible_analystes") is not None and v["cible_analystes"] < 0:
        d.append("analystes_sous_cours")
    if tech.get("elan_1m") is not None and tech["elan_1m"] < -10:
        d.append("chute_continue")
    if v.get("potentiel_dcf") is not None and v["potentiel_dcf"] < 0:
        d.append("potentiel_negatif")
    return d


def borne(x, lo, hi):
    return lo if x is None else max(lo, min(hi, x))


def score(v: dict, tech: dict, cle_cause: str, flags: list[str]) -> float:
    s = borne(-(v.get("decote") or 0), -30, 60) / 60 * 25            # décote vs secteur
    if "evenement" not in flags or (v.get("modeles") or {}).get("base") == "evenement":   # DCF réévalué sur les prévisions
        s += borne(v.get("potentiel_dcf"), -50, 100) / 100 * 20      # DCF ou P/B justifié
    qual = [v.get("croissance") is not None and v["croissance"] > 0,
            v.get("marge_op") is not None and v.get("marge_op_sect") is not None and v["marge_op"] >= v["marge_op_sect"],
            v.get("roe") is not None and v.get("roe_sect") is not None and v["roe"] >= v["roe_sect"],
            v.get("rdt_fcf") is not None and v["rdt_fcf"] > 0]
    s += 15 * sum(qual) / len(qual)
    if cle_cause != "inconnue":
        s += 10 if v.get("categorie") == "isolee" else 5
    if tech.get("rsi") is not None and tech["rsi"] < 35:
        s += 8
    if tech.get("macd_haussier") and (tech.get("macd_jours") or 99) <= 20:
        s += 7
    s += borne(v.get("cible_analystes"), -20, 40) / 40 * 10
    s -= 8 * len(flags)
    return round(max(0, min(100, s)), 0)


# ------------------------------------------------------------------ textes (FR / ES)
def jour(d: str | None, langue: str) -> str:
    if not d:
        return ""
    a, m, j = (int(x) for x in d[:10].split("-"))
    return f"{j} {(MOIS if langue == 'fr' else MESES)[m - 1]}" + (f" {a}" if a != dt.date.today().year else "")


def pc(x, signe=True) -> str:
    if x is None:
        return "—"
    if signe and x > 150:
        return "> +150 %"                     # modèle très sensible aux hypothèses au-delà
    v = x if signe else abs(x)
    s = f"{v:+.1f}" if abs(v) < 10 and signe else f"{v:.1f}" if abs(v) < 10 else (f"{v:+.0f}" if signe else f"{v:.0f}")
    return s.replace("-", "−").replace(".", ",") + " %"


def phrase(s: str) -> str:
    return s if s.endswith(".") else s + "."


GROUPE_ES = {"Techno": "Tecnología", "Santé": "Salud", "Financières": "Financieras", "Conso. discr.": "Consumo discr.",
             "Conso. de base": "Consumo básico", "Énergie": "Energía", "Industrie": "Industria", "Matériaux": "Materiales",
             "Serv. publics": "Servicios públicos", "Immobilier": "Inmobiliario", "Communication": "Comunicación",
             "Espagne": "España", "Allemagne": "Alemania", "France": "Francia", "Italie": "Italia",
             "Pays-Bas et Belgique": "Países Bajos y Bélgica", "Suisse": "Suiza", "Royaume-Uni": "Reino Unido",
             "Pays nordiques": "Países nórdicos"}


def texte(e: dict, langue: str) -> dict:
    """Phrases de la fiche « à creuser » dans une langue."""
    fr = langue == "fr"
    g = e["groupe"] if fr else GROUPE_ES.get(e["groupe"], e["groupe"])
    v, t = e["valo"], e["tech"]
    l = {}
    l["chute"] = (f"{pc(e['baisse'])} en 1 an, alors que son groupe ({g}) a fait {pc(e['groupe_perf'])}." if fr else
                  f"{pc(e['baisse'])} en 1 año, mientras que su grupo ({g}) ha hecho {pc(e['groupe_perf'])}.")
    if e.get("pire"):
        p = e["pire"]
        res = (", au moment de ses résultats" if fr else ", coincidiendo con sus resultados") if p.get("resultats") else ""
        cause_txt = LIB_CAUSE[langue][e["cause"]]
        l["pourquoi"] = (phrase(f"Pire séance {pc(p['variation'])} le {jour(p['date'], langue)}{res}") + f" Cause probable : {cause_txt}." if fr else
                         phrase(f"Peor sesión {pc(p['variation'])} el {jour(p['date'], langue)}{res}") + f" Causa probable: {cause_txt}.")
    morceaux = []
    if v.get("decote") is not None:
        moins = v["decote"] < 0
        morceaux.append((f"{pc(v['decote'], False)} {'moins cher' if moins else 'plus cher'} que son secteur" if fr else
                         f"un {pc(v['decote'], False)} {'más barata' if moins else 'más cara'} que su sector")
                        + (f" (P/E prévu {v['pe_prevu']:.0f}× contre {v['pe_prevu_sect']:.0f}×)" if fr and v.get("pe_prevu") and v.get("pe_prevu_sect") else
                           f" (PER previsto {v['pe_prevu']:.0f}× frente a {v['pe_prevu_sect']:.0f}×)" if v.get("pe_prevu") and v.get("pe_prevu_sect") else ""))
    mods = v.get("modeles") or {}
    detail = [f"{n} {pc(mods[k])}" for k, n in (("fcff", "FCFF"), ("fcfe", "FCFE"), ("ddm", "DDM"), ("pb", "P/B")) if mods.get(k) is not None]
    if detail and v.get("potentiel_dcf") is not None:
        morceaux.append(", ".join(detail) + (f" → médiane {pc(v['potentiel_dcf'])}" if fr else f" → mediana {pc(v['potentiel_dcf'])}"))
    elif v.get("potentiel_dcf") is not None:
        m = ("P/B justifié par le ROE" if fr else "P/VC justificado por el ROE") if v.get("methode") == "pb" else \
            ("DCF après rémunération en actions" if fr else "DCF tras la remuneración en acciones")
        morceaux.append(f"{m} {pc(v['potentiel_dcf'])}")
    if v.get("cible_analystes") is not None:
        morceaux.append(f"{'cible des analystes' if fr else 'objetivo de los analistas'} {pc(v['cible_analystes'])}")
    if morceaux:
        l["valo"] = ("Valorisation : " if fr else "Valoración: ") + " ; ".join(morceaux) + "."
    q = []
    if v.get("croissance") is not None:
        q.append(f"{'croissance' if fr else 'crecimiento'} {pc(v['croissance'])}" +
                 (f" ({'secteur' if fr else 'sector'} {pc(v['croissance_sect'])})" if v.get("croissance_sect") is not None else ""))
    if v.get("marge_op") is not None:
        q.append(f"{'marge' if fr else 'margen'} {pc(v['marge_op'], False)}" +
                 (f" ({'secteur' if fr else 'sector'} {pc(v['marge_op_sect'], False)})" if v.get("marge_op_sect") is not None else ""))
    if v.get("roe") is not None and v.get("methode") == "pb":
        q.append(f"ROE {pc(v['roe'], False)}")
    if q:
        l["qualite"] = ("Qualité : " if fr else "Calidad: ") + ", ".join(q) + "."
    te = []
    if t.get("rsi") is not None:
        zone = (" (survendu)" if fr else " (sobrevendida)") if t["rsi"] < 30 else ""
        te.append(f"RSI {t['rsi']:.0f}{zone}")
    if t.get("macd_croise"):
        te.append((f"MACD {'haussier' if t['macd_haussier'] else 'baissier'} depuis le {jour(t['macd_croise'], langue)}" if fr else
                   f"MACD {'alcista' if t['macd_haussier'] else 'bajista'} desde el {jour(t['macd_croise'], langue)}"))
    if t.get("elan_1m") is not None:
        te.append(f"{'1 mois' if fr else '1 mes'} {pc(t['elan_1m'])}")
    if te:
        l["technique"] = ("Technique : " if fr else "Técnico: ") + ", ".join(te) + "."
    lib = {"fr": {"croissance_negative": "ventes en baisse", "marge_faible": "marge bien sous le secteur",
                  "analystes_sous_cours": "analystes sous le cours actuel", "chute_continue": "la chute continue (> 10 % en 1 mois)",
                  "potentiel_negatif": "le modèle de valeur ne voit pas de hausse",
                  "evenement": "scission, fusion ou cession récente : les comptes passés (donc le DCF) ne sont pas comparables"},
           "es": {"croissance_negative": "ventas a la baja", "marge_faible": "margen muy por debajo del sector",
                  "analystes_sous_cours": "analistas por debajo de la cotización", "chute_continue": "la caída continúa (> 10 % en 1 mes)",
                  "potentiel_negatif": "el modelo de valor no ve subida",
                  "evenement": "escisión, fusión o venta reciente: las cuentas pasadas (y el DCF) no son comparables"}}[langue]
    risques = [lib[f] for f in e["drapeaux"]]
    if e.get("prochains_resultats"):
        risques.append((f"résultats le {jour(e['prochains_resultats'], langue)}" if fr else
                        f"resultados el {jour(e['prochains_resultats'], langue)}"))
    if risques:
        l["risques"] = phrase(("À surveiller : " if fr else "A vigilar: ") + ", ".join(risques))
    return l


# ------------------------------------------------------------------ assemblage
def lire(chemin, defaut=None):
    try:
        with open(chemin, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return defaut


def analyser(dossier="docs") -> list[dict]:
    valo = {a["ticker"]: a for a in (lire(f"{dossier}/valo.json", {}) or {}).get("actions", [])}
    cal = {x["ticker"]: x["date"] for x in (lire(f"{dossier}/calendrier.json", {}) or {}).get("resultats", [])}
    sortie = []
    for tk, v in valo.items():
        f = lire(f"{dossier}/fiches/{tk}.json", {}) or {}
        tech = technique(f.get("cours", {}))
        seances = sorted(f.get("seances", []), key=lambda s: s["variation"])
        pire = seances[0] if seances else None
        cle, exemple = cause(pire) if pire else ("inconnue", None)
        flags = drapeaux(v, tech, f.get("evenement"))
        e = {"ticker": tk, "nom": v.get("nom") or tk, "marche": v.get("marche"), "groupe": v.get("secteur") if v.get("marche") == "S&P 500" else (v.get("pays") or v.get("secteur")),
             "baisse": v.get("baisse"), "groupe_perf": None, "categorie": v.get("categorie"),
             "cdr": v.get("cdr"), "devise": v.get("devise"), "indices": v.get("indices"),
             "pire": {k: pire[k] for k in ("date", "variation", "resultats")} if pire else None,
             "cause": cle, "article": exemple, "valo": v, "tech": tech, "drapeaux": flags,
             "prochains_resultats": cal.get(tk) or f.get("prochains_resultats"), "fiche": bool(f)}
        e["groupe_perf"] = f.get("groupe_perf") if f else None
        if e["groupe_perf"] is None and v.get("ecart_groupe") is not None and v.get("baisse") is not None:
            e["groupe_perf"] = v["baisse"] - v["ecart_groupe"]
        e["score"] = score(v, tech, cle, flags)
        sortie.append(e)
    return sorted(sortie, key=lambda e: -e["score"])


def sources(tk: str) -> list[tuple[str, str]]:
    """Liens vérifiables pour chaque chiffre : Yahoo (cours, ratios, flux) et rapport officiel."""
    y = f"https://finance.yahoo.com/quote/{tk}/"
    l = [("cours", y), ("ratios", y + "key-statistics/"), ("flux de trésorerie", y + "cash-flow/")]
    if "." not in tk:
        l.append(("10-K", f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&type=10-K&CIK={tk}"))
    return l


def message(classes: list[dict], data: dict, top: int) -> str:
    esc = lambda x: html.escape(str(x), quote=False)
    r = data["releves"][0] if data and data.get("releves") else {"date": "", "groupes": []}
    lignes = [f"📉 <b>Radar des baisses — {esc(jour(r['date'], 'fr'))}</b>"]
    for mk, nom in (("S&P 500", "S&P 500"), ("Europe", "Europe"), ("Asie", "Asie")):
        gs = [g for g in r["groupes"] if g["marche"] == mk and g.get("perf") is not None]
        ref = next((g for g in gs if g["etat"] == "référence"), None)
        faibles = sorted([g for g in gs if g["etat"] != "référence"], key=lambda g: g["perf"])[:2]
        if ref:
            lignes.append(f"<b>{nom}</b> {pc(ref['perf'])} sur 1 an · plus faibles : "
                          + ", ".join(f"{esc(g['groupe'])} {pc(g['perf'])}" for g in faibles))
    lignes.append(f"\n🎯 <b>À creuser — top {top} sur {len(classes)} actions analysées</b>")
    for i, e in enumerate(classes[:top], 1):
        t = texte(e, "fr")
        acces = f"CDR {e['cdr']} en CAD" if e.get("cdr") else (e.get("devise") or "")
        lignes.append(f"\n<b>{i}. <a href=\"{SITE}#fiche/{esc(e['ticker'])}\">{esc(e['ticker'])}</a> {esc(e['nom'])}</b>"
                      f" — {e['score']:.0f}/100 · {esc(acces)}")
        for k in ("chute", "pourquoi"):
            if t.get(k):
                lignes.append(esc(t[k]))
        if e.get("article"):
            lignes.append(f"📰 <a href=\"{html.escape(e['article']['lien'])}\">{esc(e['article']['titre'][:110])}</a>")
        for k in ("valo", "qualite", "technique"):
            if t.get(k):
                lignes.append(esc(t[k]))
        if t.get("risques"):
            lignes.append("⚠️ " + esc(t["risques"][len("À surveiller : "):]))
        lignes.append("🔗 " + " · ".join(f'<a href="{u}">{n}</a>' for n, u in sources(e["ticker"])))
    pieges = [e for e in classes if len(e["drapeaux"]) >= 3][:4]
    if pieges:
        lignes.append("\n🚩 <b>Pièges probables</b> (grosse baisse, mais les chiffres continuent de se dégrader)")
        lignes.append(" · ".join(f"<a href=\"{SITE}#fiche/{esc(e['ticker'])}\">{esc(e['ticker'])}</a> {pc(e['baisse'])}" for e in pieges))
    h = (lire("docs/valo.json", {}) or {}).get("hypotheses", {})
    if h:
        lignes.append(f"\n<i>Hypothèses : taux sans risque {h.get('taux_sans_risque')} % ({esc(h.get('source_rf', 'Yahoo'))}), "
                      f"prime de risque {h.get('prime')} %, croissance terminale {h.get('g_terminal')} %. Données : Yahoo Finance.</i>")
    lignes.append(f"\nTout le détail, les graphiques et ton portefeuille : {SITE}")
    lignes.append("<i>Pas un conseil financier.</i>")
    return "\n".join(lignes)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--top", type=int, default=5, help="actions détaillées dans le message")
    p.add_argument("--dossier", default="docs")
    p.add_argument("--sans-telegram", action="store_true")
    a = p.parse_args()

    classes = analyser(a.dossier)
    if not classes:
        raise RuntimeError("Pas de valorisation disponible : synthèse impossible")
    for e in classes:
        e["textes"] = {"fr": texte(e, "fr"), "es": texte(e, "es")}
    with open(f"{a.dossier}/synthese.json", "w", encoding="utf-8") as fh:
        json.dump({"maj": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                   "actions": [{k: e[k] for k in ("ticker", "nom", "marche", "groupe", "baisse", "score", "cdr", "devise",
                                                   "indices", "cause", "article", "drapeaux", "fiche", "textes")}
                               for e in classes[:12]]},
                  fh, ensure_ascii=False, separators=(",", ":"))
    msg = message(classes, lire(f"{a.dossier}/data.json", {}), a.top)
    print(re.sub(r"<[^>]+>", "", msg))
    if not a.sans_telegram:
        envoyer_telegram(msg)


if __name__ == "__main__":
    main()
