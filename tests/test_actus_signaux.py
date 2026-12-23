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
    assert actus.evenement([{"titre": "Acme completes acquisition of a small supplier"}], "Acme") is None


def test_fiche(monkeypatch):
    j = pd.bdate_range("2026-01-01", periods=120)
    c = pd.Series(100.0, index=j)
    c.iloc[60:] = 80.0
    monkeypatch.setattr(actus, "dates_resultats", lambda t: [pd.Timestamp("2027-02-01"), j[60]])
    monkeypatch.setattr(actus, "google_news", lambda q, d: [{"titre": "Acme cuts guidance after weak quarter", "lien": "x", "source": "R", "date": ""}])
    f = actus.fiche("ACM", "Acme Inc", c, None, "2026-12-23")
    assert f["res"] == "2027-02-01" and f["chute"] == -20.0 and f["cause"] == "previsions" and f["art"]["lien"] == "x" and f["sommet"] == -20.0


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
