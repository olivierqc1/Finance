import math

from valorisation import dcf, pb_justifie


def test_dcf_positif_et_borne():
    val, pot = dcf(1e9, 10e9, 10, 1.0, 0.043, 0.05, 0.025)
    assert val > 0 and pot > 0


def test_dcf_donnees_manquantes():
    assert dcf(float("nan"), 10e9, 5, 1, 0.04, 0.05, 0.025) == (None, None)
    assert dcf(-1e8, 10e9, 5, 1, 0.04, 0.05, 0.025) == (None, None)
    val, _ = dcf(1e9, 10e9, float("nan"), float("nan"), 0.04, 0.05, 0.025)
    assert val is not None and not math.isnan(val)


def test_pb_justifie():
    juste, pot = pb_justifie(1.0, 15.0, 1.0, 0.04, 0.05, 0.025)   # ROE 15 %, k 9 %
    assert juste > 1 and pot > 0
    assert pb_justifie(None, 15, 1, 0.04, 0.05, 0.025) == (None, None)
    juste, pot = pb_justifie(1.0, 1.0, 1.0, 0.04, 0.05, 0.025)     # ROE sous la croissance : valeur nulle
    assert juste == 0 and pot == -100


def test_facteur_gordon():
    from valorisation import facteur
    # croissance constante = g terminal : la somme doit valoir 1 × (1 + g) / (k − g)
    assert abs(facteur(0.03, 0.09, 0.03) - 1.03 / 0.06) < 1e-6


def test_modeles_fcff_fcfe_ddm():
    from valorisation import modeles_valeur
    d = {"cap": 100e9, "beta": 1.0, "croissance": 5.0, "devise": "USD", "devise_fin": "USD",
         "dette": 20e9, "tresorerie": 5e9, "rdt_div": 2.0, "roe": 20.0, "distribution": 0.6}
    et = {"fcff": 7e9, "fcfe": 6e9, "interets": 1e9, "impot": 0.21}
    m = modeles_valeur(d, et, 0.043, 0.05, 0.025)
    assert {"fcff", "fcfe", "ddm", "wacc", "ke"} <= set(m)
    assert m["wacc"] < m["ke"]                      # la dette coûte moins cher que les fonds propres
    m2 = modeles_valeur({**d, "devise": "GBp", "devise_fin": "GBP"}, et, 0.043, 0.05, 0.025)
    assert "fcff" not in m2 and "ddm" in m2         # Londres : pas de comparaison pence / livres
    m3 = modeles_valeur({**d, "rdt_div": 0.6}, et, 0.043, 0.05, 0.025)
    assert "ddm" not in m3                          # petit dividende : le DDM ne dit rien de la valeur
    m4 = modeles_valeur({**d, "distribution": 0.3}, et, 0.043, 0.05, 0.025)
    assert "ddm" not in m4                          # 30 % distribués : les rachats d'actions manqueraient
    m5 = modeles_valeur({**d, "groupe": "Énergie", "croissance": 15.0}, et, 0.043, 0.05, 0.025)
    assert m5["g0"] == 2.5                          # cyclique : pas de croissance au-dessus du long terme


def test_hypotheses_par_devise():
    import valorisation as v
    v.TAUX.clear()
    v.TAUX.update({"USD": 5.0, "CAD": 3.4, "EUR": 2.8})
    try:
        assert v.hypotheses("USD", 0.05, 0.035) == (0.05, 0.035)
        for dev, rf in (("CAD", 0.034), ("EUR", 0.028)):       # croissance perpétuelle : 1 point au moins sous le taux
            r, g = v.hypotheses(dev, 0.05, 0.035)
            assert abs(r - rf) < 1e-9 and abs(g - (rf - 0.01)) < 1e-9
        assert v.hypotheses("GBp", 0.05, 0.035)[0] == 0.05     # devise sans source : taux américain
    finally:
        v.TAUX.clear()


def test_potentiel_comparables():
    from valorisation import potentiel_comparables
    d = {"pe": 12.0, "pe_prevu": 10.0, "ve_ebitda": 5.0, "cap": 100.0, "dette": 50.0, "tresorerie": 0.0, "devise": "USD", "devise_fin": "USD"}
    # P/E : +50 % ; VE/EBITDA : VE 150 → 300, moins 50 de dette = 250, soit +150 % → moyenne +100 %
    assert potentiel_comparables(d, {"pe_prevu": 15.0, "ve_ebitda": 10.0}) == 100.0
    assert potentiel_comparables({**d, "devise_fin": "EUR"}, {"pe_prevu": 15.0, "ve_ebitda": 10.0}) == 50.0   # devises mélangées : P/E seulement
    assert potentiel_comparables(d, {}) is None


def test_etats_financiers(monkeypatch):
    import pandas as pd
    import valorisation as v

    cols = pd.to_datetime(["2025-12-31", "2024-12-31", "2023-12-31"])
    cf = pd.DataFrame({c: [10.0, -3.0, 1.0, -2.0] for c in cols},
                      index=["Operating Cash Flow", "Capital Expenditure", "Stock Based Compensation",
                             "Net Issuance Payments Of Debt"])
    res = pd.DataFrame({c: [1.0, 0.2] for c in cols}, index=["Interest Expense", "Tax Rate For Calcs"])

    class T:
        def __init__(self, tk):
            self.cashflow, self.income_stmt = cf, res
    monkeypatch.setattr(v.yf, "Ticker", T)
    et = v.etats_financiers("X")
    assert et["fcfe"] == 4.0                        # 10 − 3 − 1 − 2
    assert abs(et["fcff"] - 6.8) < 1e-9             # 10 − 3 − 1 + 1 × (1 − 0,2)


def test_etats_financiers_ifrs_interets_en_financement(monkeypatch):
    import pandas as pd
    import valorisation as v

    cols = pd.to_datetime(["2025-12-31", "2024-12-31", "2023-12-31"])
    cf = pd.DataFrame({c: [10.0, -3.0, 1.0, -2.0, -1.0] for c in cols},
                      index=["Operating Cash Flow", "Capital Expenditure", "Stock Based Compensation",
                             "Net Issuance Payments Of Debt", "Interest Paid Cff"])
    res = pd.DataFrame({c: [1.0, 0.2] for c in cols}, index=["Interest Expense", "Tax Rate For Calcs"])

    class T:
        def __init__(self, tk):
            self.cashflow, self.income_stmt = cf, res
    monkeypatch.setattr(v.yf, "Ticker", T)
    et = v.etats_financiers("X")
    assert et["interets_en_financement"]
    assert abs(et["fcff"] - 5.8) < 1e-9             # 10 − 3 − 1 − 1 × 0,2
    assert et["fcfe"] == 3.0                        # 10 − 3 − 1 − 1 − 2


def test_valeur_rapide():
    import pandas as pd
    import valorisation as v
    tous = pd.DataFrame([
        {"ticker": "AAA", "groupe": "Santé", "cap": 100e9, "fcf": 8e9, "beta": 1.0, "croissance": 5.0, "devise": "USD", "devise_fin": "USD",
         "pe": 10.0, "pe_prevu": 9.0, "ve_ebitda": 7.0, "p_ventes": 2.0, "p_b": 2.0, "rdt_div": 3.0, "roe": 20.0, "distribution": 0.6,
         "cible": 120.0, "prix": 100.0},
        {"ticker": "BBB", "groupe": "Santé", "cap": 100e9, "fcf": -1e9, "beta": 1.0, "croissance": 5.0, "devise": "USD", "devise_fin": "USD",
         "pe": 30.0, "pe_prevu": 27.0, "ve_ebitda": 21.0, "p_ventes": 6.0, "p_b": 6.0, "rdt_div": None, "roe": None, "distribution": None,
         "cible": None, "prix": 50.0}])
    med = tous.groupby("groupe")[["pe", "pe_prevu", "ve_ebitda", "p_ventes", "p_b"]].median()
    r = {x["t"]: x for x in v.valeur_rapide(tous, med, 0.04, 0.05, 0.025)}
    assert r["AAA"]["decote"] < 0 < r["BBB"]["decote"]          # AAA moins cher que la médiane du secteur
    assert r["AAA"]["fcfe"] > 0 and r["AAA"]["ddm"] is not None and r["AAA"]["analystes"] == 20.0
    assert r["BBB"]["fcfe"] is None and r["BBB"]["pot"] == r["BBB"]["comp"] < 0   # FCF négatif : pas de DCF, comparables seulement


def test_perimetre_scission(monkeypatch):
    import pandas as pd
    import valorisation as v
    cols = pd.to_datetime(["2025-12-31", "2024-12-31", "2023-12-31"])
    cf = pd.DataFrame({c: [] for c in cols})
    cf.loc["Operating Cash Flow"] = [1.0e9, 3.0e9, 3.0e9]
    cf.loc["Capital Expenditure"] = [-0.3e9, -0.8e9, -0.8e9]
    res = pd.DataFrame({c: [] for c in cols})
    res.loc["Total Revenue"] = [12e9, 20e9, 20e9]
    class T:
        cashflow, income_stmt = cf, res
    monkeypatch.setattr(v.yf, "Ticker", lambda tk: T())
    et = v.etats_financiers("ZZZ")
    assert et["perimetre"] and abs(et["fcff"] - 0.7e9) < 0.2e9     # seul le dernier exercice


def test_reevaluation_previsions():
    import valorisation as v
    # prévisions nettement plus basses que l'historique → on les prend (prévisions abaissées)
    assert v.reevaluer(1.5e9, 0.7e9, False, False) == (0.7e9, "revision")
    # scission : toujours les prévisions, même plus hautes
    assert v.reevaluer(1.5e9, 1.6e9, True, False) == (1.5e9, "evenement")
    assert v.reevaluer(1.5e9, 0.6e9, True, False) == (0.6e9, "evenement")
    # cas normal : historique gardé
    assert v.reevaluer(1.0e9, 0.9e9, False, False) == (1.0e9, None)
    assert v.reevaluer(1.0e9, None, True, False) == (1.0e9, None)
    f = v.flux_prospectif({"bpa_prevu": 5.0, "actions": 200e6, "fcf": 1.5e9, "ni": 1.0e9})
    assert abs(f - 5.0 * 200e6 * 1.0) < 1
    m = v.modeles_valeur({"ticker": "AAA", "cap": 10e9, "beta": 1.0, "croissance": 3.0, "devise": "USD", "devise_fin": "USD",
                          "dette": 2e9, "tresorerie": 0.5e9, "bpa_prevu": 2.0, "actions": 200e6, "fcf": 0.3e9, "ni": 0.4e9},
                         {"fcff": 1.2e9, "fcfe": 1.0e9, "interets": 0.1e9, "impot": 0.21}, 0.04, 0.05, 0.025)
    assert m["base"] == "revision" and abs(m["fcfe_base"] - 2.0 * 200e6 * 0.75) < 1 and m["fcff_base"] < 1.2e9


def test_marge_inverse():
    import valorisation as v
    imp = 10e9 / v.facteur(0.025, 0.08, 0.025)          # flux que suppose une capitalisation de 10 G$
    assert abs(v.marge_inverse(10e9, imp * 1.3, imp * 1.5, 0.08, 0.025) - 30) < 0.2   # plus bas des deux flux
    assert v.marge_inverse(10e9, None, None, 0.08, 0.025) is None
    assert v.marge_inverse(10e9, -1e9, imp * 0.5, 0.08, 0.025) < 0


def test_dividende_prudent_acompte():
    import pandas as pd
    from valorisation import dividende_prudent
    # Crédit Agricole : 1,10 € en mai 2025, solde 1,13 € en mai 2026 + acompte 0,57 € en octobre 2026
    divs = pd.Series([1.10, 1.13, 0.57], index=pd.to_datetime(["2025-05-26", "2026-05-26", "2026-10-15"]))
    assert abs(dividende_prudent(divs, "2026-12-21") - 1.10) < 1e-9
    # payeur trimestriel régulier : les 4 derniers versements
    q = pd.Series([0.5] * 8, index=pd.to_datetime(["2025-01-15", "2025-04-15", "2025-07-15", "2025-10-15", "2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]))
    assert abs(dividende_prudent(q, "2026-12-21") - 2.0) < 1e-9
    assert dividende_prudent(pd.Series(dtype=float)) is None


def test_comparables_banques_assureurs():
    from valorisation import groupe_comparables
    assert groupe_comparables("Financières", "Banks - Regional") == "Financières – banques"
    assert groupe_comparables("Financières", "Insurance - Diversified") == "Financières – assurances"
    assert groupe_comparables("Financières", "Credit Services") == "Financières"
    assert groupe_comparables("Techno", "Software") == "Techno"


def test_cdr_js_identique():
    import json
    from pathlib import Path
    from valorisation import CDR_CAD
    js = (Path(__file__).parent.parent / "docs" / "cdr.js").read_text(encoding="utf-8")
    assert json.loads(js[js.index("= {") + 2:].rstrip().rstrip(";")) == CDR_CAD


def test_univers_canada():
    from univers_canada import univers_canada
    from valorisation import SECTEURS_YAHOO
    u = univers_canada()
    assert u["ticker"].is_unique and u["ticker"].str.endswith(".TO").all() and len(u) >= 70
    assert set(u["groupe"]) <= set(SECTEURS_YAHOO.values())
    assert u.groupby("groupe").size().min() >= 4          # assez de comparables par secteur


def test_comptes_autre_devise(monkeypatch):
    """Comptes en USD, cours en CAD : FCF converti, et seulement les P/E dans la décote."""
    import pandas as pd
    import valorisation as V
    monkeypatch.setattr(V, "taux_change", lambda de, vers: 1.0 if de == vers else 1.4)
    base = {"ticker": "A.TO", "cap": 1000.0, "prix": 10.0, "beta": 1.0, "fcf": 50.0, "croissance": 3.0, "marge_op": 10.0, "rdt_fcf": 5.0,
            "cible": 12.0, "recommandation": "buy", "devise": "CAD", "secteur_yahoo": "Matériaux", "nom_yahoo": "A", "industrie": "Gold",
            "dette": 0.0, "tresorerie": 0.0, "devise_fin": "CAD", "distribution": None, "roe": 10.0, "rdt_div": None, "bpa_prevu": None,
            "actions": 100.0, "ni": 50.0, "groupe": "Matériaux", "comparables": "Matériaux"}
    base.update({k: 10.0 for k in V.RATIOS})
    tous = pd.DataFrame([base, {**base, "ticker": "B.TO", "devise_fin": "USD", "p_ventes": 30.0}])
    med = pd.DataFrame({k: [10.0] for k in V.RATIOS}, index=["Matériaux"])
    a, b = V.valeur_rapide(tous, med, 0.04, 0.05, 0.025)
    assert abs((1 + b["fcfe"] / 100) / (1 + a["fcfe"] / 100) - 1.4) < 0.01
    assert b["decote"] == 0


def test_detail_analystes():
    from valorisation import detail_analystes
    d = detail_analystes({"prix": 100.0, "cible_bas": 90.0, "cible_haut": 150.0, "n_analystes": 12.0})
    assert d == {"an_n": 12, "an_bas": -10.0, "an_haut": 50.0}
    assert detail_analystes({"prix": 100.0, "cible_bas": None, "cible_haut": float("nan"), "n_analystes": None}) == {"an_n": None, "an_bas": None, "an_haut": None}


def test_lire_tous_redemande_les_manquants(monkeypatch):
    import valorisation as v
    vus = {}
    def faux(tk):
        vus[tk] = vus.get(tk, 0) + 1
        return {"marketCap": 1} if vus[tk] > 1 or tk == "A" else {}
    monkeypatch.setattr(v, "lire_info", faux)
    monkeypatch.setattr(v.time, "sleep", lambda s: None)
    r = v.lire_tous(list("ABCDEFGH"))
    assert all(r.values()) and vus["A"] == 1 and vus["B"] == 2


def test_reprendre_anciens():
    from valorisation import reprendre_anciens
    r = [{"t": "A"}]
    anciens = {"maj": "2026-12-22 21:00 UTC", "titres": [{"t": "A"}, {"t": "B"}, {"t": "C", "du": "2026-12-01"}, {"t": "Z"}]}
    assert reprendre_anciens(r, anciens, {"A", "B", "C"}, "2026-12-23") == 1
    assert r == [{"t": "A"}, {"t": "B", "du": "2026-12-22"}]
