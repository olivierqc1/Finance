"""DCF des banques et assureurs (comptes inventés)."""
import pytest

import banque


def ligne(**x):
    return {"t": "BQ", "ke": 10.0, "bq0": {"cap": 100e9, "dev": "USD", "tx": 1.0, "beta": 1.0, "rf": 5.0, "prime": 5.0, "gt": 3.0}, **x}


def comptes(roe=0.10, fp=100e9, n=4):
    return {"ans": [{"a": f"{2025 - i}-12-31", "ni": roe * fp, "fp": fp} for i in range(n)], "actions": 1e9}


def test_roe_egal_au_cout_vaut_les_fonds_propres():
    """Identité classique : si ROE = coût du capital, la valeur est exactement celle des fonds propres, quelle que soit la croissance."""
    assert banque.projeter(100.0, 0.10, 0.10, 0.03)["total"] == pytest.approx(100.0, rel=1e-9)
    assert banque.projeter(100.0, 0.10, 0.10, 0.02, 0.0)["total"] == pytest.approx(100.0, rel=1e-9)


def test_sens_du_calcul():
    v = lambda roe, garde=0.5: banque.projeter(100.0, roe, 0.10, 0.03, garde)["total"]
    assert v(0.06) < 100 < v(0.14) < v(0.18)
    assert v(0.18, 0.0) < v(0.18)                                   # avantage entièrement effacé : moins de valeur
    assert banque.projeter(100.0, 0.06, 0.10, 0.03)["roe_long"] == 0.06   # une mauvaise banque n'est pas améliorée


def test_evaluer():
    v = ligne()
    banque.evaluer(v, comptes(), None, jour="2026-06-01")
    assert v["fcfe"] == 0.0 and v["ctrl"]["pot"] == 0.0 and v["bq"]["pb"] == 1.0 and len(v["bq"]["l"]) == 10
    v = ligne()                                                     # année record : le scénario moyen est plus bas
    c = comptes()
    c["ttm"] = {"a": "2026-03-31", "ni": 20e9, "fp": 100e9}
    banque.evaluer(v, c, 2.0, jour="2026-06-01")
    assert v["ctrl"]["pot"] < v["fcfe"] < v["ctrl"]["pot_recent"] and v["ctrl"]["ke"] > 10   # coût le plus élevé des deux


def test_refus():
    for c in ({**comptes(), "ans": []}, comptes(roe=-0.05), comptes(fp=-1e9)):
        v = ligne()
        banque.evaluer(v, c, None, jour="2026-06-01")
        assert "fcfe" not in v
    v = ligne()
    banque.evaluer(v, comptes(), None, jour="2029-01-01")
    assert "fcfe" not in v
