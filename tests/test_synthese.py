import numpy as np

import synthese as s


def test_cause_previsions_et_justice():
    seance = {"resultats": None, "articles": [{"titre": "Aptiv Cuts Full-Year Outlook by $300M", "lien": "x"}]}
    assert s.cause(seance)[0] == "previsions"
    seance = {"resultats": None, "articles": [{"titre": "Co-Founder Charged With Smuggling", "lien": "x"}]}
    assert s.cause(seance)[0] == "justice"
    assert s.cause({"resultats": "2026-05-20", "articles": []})[0] == "resultats"
    assert s.cause({"resultats": None, "articles": []})[0] == "inconnue"


def test_perspective_positive_non_comptee():
    seance = {"resultats": None, "articles": [{"titre": "Albemarle's Demand Outlook Rises", "lien": "x"}]}
    assert s.cause(seance)[0] != "previsions"


def test_technique_et_score():
    c = list(100 * np.exp(np.cumsum(np.full(300, -0.006))))
    t = s.technique({"t": [f"2026-01-{i:02d}" for i in range(300)], "c": c})
    assert t["rsi"] < 30 and t["vs_mme200"] < 0
    v = {"decote": -40, "potentiel_dcf": 50, "croissance": 10, "marge_op": 20, "marge_op_sect": 15,
         "cible_analystes": 30, "categorie": "isolee", "rdt_fcf": 5}
    flags = s.drapeaux(v, t)
    assert "chute_continue" in flags
    assert 0 <= s.score(v, t, "previsions", flags) <= 100


def test_textes_fr_es_sans_erreur():
    e = {"groupe": "Techno", "baisse": -50, "groupe_perf": 8, "pire": {"date": "2026-05-21", "variation": -20, "resultats": "2026-05-20"},
         "cause": "resultats", "valo": {"decote": -30, "potentiel_dcf": 200, "methode": "dcf"}, "tech": {"rsi": 25},
         "drapeaux": ["croissance_negative"], "prochains_resultats": "2027-02-25"}
    fr, es = s.texte(e, "fr"), s.texte(e, "es")
    assert "> +150 %" in fr["valo"] and "Tecnología" in es["chute"] and fr["risques"].endswith(".")


def test_texte_modeles():
    e = {"groupe": "Techno", "baisse": -50, "groupe_perf": 8, "pire": None, "cause": "inconnue",
         "valo": {"decote": -30, "potentiel_dcf": 40, "methode": "multi", "modeles": {"fcff": 50, "fcfe": 40, "ddm": -10}},
         "tech": {}, "drapeaux": [], "prochains_resultats": None}
    assert "FCFF +50 %, FCFE +40 %, DDM −10 % → médiane +40 %" in s.texte(e, "fr")["valo"]
