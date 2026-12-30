import numpy as np
import pandas as pd

import actus
from signaux import etudier, nw


def test_pire_seance():
    j = pd.bdate_range("2026-01-01", periods=100)
    c = pd.Series(100.0, index=j)
    c.iloc[60:] = 88.0
    d, v = actus.pire_seance(c)
    assert d == j[60] and round(v, 2) == -0.12
    assert actus.pire_seance(pd.Series(100.0, index=j)) is None


def test_evenement_doit_nommer_l_entreprise():
    assert actus.evenement([{"titre": "Acme agrees to be acquired by Bigco"}], "Acme")["type"] == "fusion"
    assert actus.evenement([{"titre": "Rival agrees to be acquired by Bigco"}], "Acme") is None
    for x in ("Acme to break up $117 billion business, separating pharmacies from insurance; shares fall", "Acme to split into two companies", "Acme will spin off its unit"):
        assert actus.evenement([{"titre": x}], "Acme")["type"] == "scission", x
    assert actus.evenement([{"titre": "Acme announces 2-for-1 stock split"}], "Acme") is None
    assert actus.evenement([{"titre": "Why Acme may spin off its African assets"}], "Acme") is None
    assert actus.evenement([{"titre": "Acme completes spinoff of its chemicals unit"}], "Acme")["type"] == "scission"
    assert actus.evenement([{"titre": "Acme completes acquisition of a small supplier"}], "Acme") is None


def test_fiche(monkeypatch):
    j = pd.bdate_range("2026-01-01", periods=120)
    c = pd.Series(100.0, index=j)
    c.iloc[60:] = 80.0
    monkeypatch.setattr(actus, "dates_resultats", lambda t: [pd.Timestamp("2027-02-01"), j[60]])
    monkeypatch.setattr(actus, "google_news", lambda q, d: [{"titre": "Acme cuts guidance after weak quarter", "lien": "x", "source": "R", "date": ""}])
    f = actus.fiche("ACM", "Acme Inc", c, None, "2026-12-23")
    assert f["res"] == "2027-02-01" and f["chute"] == -20.0 and f["cause"] == "previsions" and f["art"]["lien"] == "x" and f["sommet"] == -20.0


def test_mot_cle_sans_baisse(monkeypatch):
    c = pd.Series(100.0, index=pd.bdate_range("2026-01-01", periods=120))
    c.iloc[60:] = 80.0
    monkeypatch.setattr(actus, "dates_resultats", lambda t: [])
    monkeypatch.setattr(actus, "google_news", lambda q, d: [{"titre": "Acme stock undervalued after AI financing win", "lien": "x", "date": ""}])
    f = actus.fiche("ACM", "Acme Inc", c, "2027-01-01", "2026-12-23")
    assert f["cause"] == "inconnue" and f["art"]["lien"] == "x"


def test_completer_garde_ce_qui_est_connu():
    vieux = {"jour": "2026-11-04", "cause": "resultats", "art": {"titre": "x"}, "evt": {"type": "scission", "titre": "Acme to break up", "date": "2026-11-04"}}
    f = actus.completer({"jour": "2026-11-04", "cause": "inconnue"}, vieux, "2026-12-23")
    assert f["art"]["titre"] == "x" and f["cause"] == "resultats" and f["evt"]["type"] == "scission"
    f = actus.completer({"jour": "2026-12-01", "cause": "inconnue"}, vieux, "2026-12-23")
    assert "art" not in f and "evt" in f
    assert "evt" not in actus.completer({}, vieux, "2028-01-01")


def test_nw_sans_autocorrelation():
    x = np.random.default_rng(1).normal(0.5, 1, 400)
    m, t = nw(x, 0)
    assert abs(t - m / (x.std() / 20)) < 1e-9


def test_etudier_retrouve_un_elan_plante():
    g = np.random.default_rng(2)
    n, k = 300, 40
    derive = np.linspace(-0.004, 0.004, k)                  # les gagnantes continuent de gagner
    p = pd.DataFrame(100 * np.cumprod(1 + derive + g.normal(0, 0.01, (n, k)), axis=0), columns=[f"A{i}" for i in range(k)])
    r = etudier(p, pd.Series("US", index=p.columns), pd.Series("S", index=p.columns))
    assert r["elan"]["26"]["t"] > 3 and r["secteur"]["26"]["t"] < -3


def test_les_etoiles_sont_traitees(tmp_path, monkeypatch):
    """Régression : rates = [] (★) était lu comme « absent » et aucune ★ n'avait d'actualité."""
    import json
    import sys
    j = pd.bdate_range("2026-01-01", periods=120)
    (tmp_path / "valeur_univers.json").write_text(json.dumps({"titres": [{"t": "ETOILE", "rates": []}, {"t": "PRESQUE", "rates": ["pot"]}, {"t": "NON", "rates": ["pot", "cher"]}, {"t": "VIEUX"}]}))
    monkeypatch.setattr(actus, "telecharger_robuste", lambda l, **k: {"Close": pd.DataFrame({t: np.linspace(100, 90, 120) for t in l}, index=j)})
    monkeypatch.setattr(actus, "dates_resultats", lambda t: [])
    monkeypatch.setattr(sys, "argv", ["actus.py", "--dossier", str(tmp_path)])
    actus.main()
    assert set(json.loads((tmp_path / "actus.json").read_text())["t"]) == {"ETOILE", "PRESQUE"}


def test_baisse_de_production_reconnue():
    """Kinross, 24 sept. 2026 : ces titres étaient classés « cause inconnue »."""
    from synthese import cause
    for t in ("Kinross shares down more than 10% after lowering gold production forecast", "Kinross Gold cuts output, boosts shareholder payout",
              "Kinross Gold shares tumble on weaker La Coipa, Round Mountain outlook"):
        assert cause({"articles": [{"titre": t}]})[0] == "previsions", t
    assert cause({"articles": [{"titre": "Acme shares fall despite lowering production costs"}]})[0] == "inconnue"


def test_choc_recent_suspend_l_etoile():
    """Trisura, 6 nov. 2026 : −30 % en une séance, faillite d'un partenaire pas encore dans les comptes."""
    from actus import choc
    import verdict
    assert choc({"chute": -29.9, "jour": "2026-11-06"}, "2026-12-30")
    assert not choc({"chute": -29.9, "jour": "2026-11-06"}, "2027-04-01") and not choc({"chute": -17.0, "jour": "2026-12-01"}, "2026-12-30") and not choc({}, "2026-12-30")
    bon = {"decote": -20.0, "pe": 12.0, "fcfe": 30.0, "comp": 25.0, "ddm": 20.0, "analystes": 15.0, "ctrl": {"pot": 20.0, "pot_recent": 25.0}, "inverse": 10.0, "an_n": 8}
    assert verdict.rates(bon) == [] and verdict.rates({**bon, "choc": True}) == ["choc"]
