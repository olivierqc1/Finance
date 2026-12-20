import numpy as np
import pandas as pd

import suivi


def test_lire_liste(tmp_path):
    f = tmp_path / "l.txt"
    f.write_text("# commentaire\naapl\nSAN.MC  # banque\n\nAAPL\n", encoding="utf-8")
    assert suivi.lire_liste(str(f)) == ["AAPL", "SAN.MC"]
    assert suivi.lire_liste(str(tmp_path / "absent.txt")) == []


def test_survente_et_forte_baisse():
    c = np.concatenate([np.linspace(100, 120, 220), np.linspace(120, 80, 30), [74.0]])
    ind, al = suivi.alertes_titre(c)
    assert ind["rsi"] < 30
    assert any("survente" in x for x in al)
    assert any("Séance" in x for x in al)


def test_rien_sur_tendance_calme():
    rng = np.random.default_rng(0)
    c = 100 * np.exp(np.cumsum(rng.normal(0.0003, 0.002, 260)))
    ind, al = suivi.alertes_titre(c)
    assert not any("Séance" in x or "survente" in x for x in al)
    assert suivi.alertes_titre(np.ones(10)) == ({}, [])


def test_resultats():
    j = pd.Timestamp("2026-12-21")
    assert suivi.alerte_resultats([pd.Timestamp("2026-12-23")], j, 3) == "Résultats dans 2 j (23/12)"
    assert suivi.alerte_resultats([pd.Timestamp("2026-12-30")], j, 3) is None


def test_message():
    m = suivi.message([{"ticker": "AAPL", "indicateurs": {"cours": 1.0, "seance": -6.0, "rsi": 25.0},
                        "alertes": ["RSI 25 : survente"]},
                       {"ticker": "MSFT", "indicateurs": {}, "alertes": []}])
    assert "AAPL" in m and "MSFT" not in m
