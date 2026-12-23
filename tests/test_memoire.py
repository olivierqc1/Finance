import numpy as np
import pandas as pd

from memoire import COLONNES, photo, qualite, rang_corr


def test_photo_ignore_les_evaluations_perimees():
    x = photo([{"t": "A", "pot": 10, "ctrl": {"pot": 5, "pot_recent": 7}}, {"t": "B", "du": "2026-12-01"}], {"A": [1.0, 2.0, None]}, "2026-12-23")
    assert list(x["t"]) == ["A"] and x["prix"][0] == 2.0 and x["ctrl_recent"][0] == 7


def test_rang_corr_trop_peu():
    assert rang_corr(pd.Series(range(5)), pd.Series(range(5))) is None


def test_qualite_retrouve_une_methode_qui_marche():
    g = np.random.default_rng(3)
    dates = [d.strftime("%Y-%m-%d") for d in pd.date_range("2026-01-05", periods=70, freq="W-MON")]
    noms = [f"T{i}" for i in range(80)]
    force = {t: g.normal() for t in noms}                       # « bon » potentiel = tendance réelle ; analystes = bruit
    cours = {t: list(100 * np.exp(np.cumsum(0.004 * force[t] + g.normal(0, 0.01, 70)))) for t in noms}
    arch = [pd.DataFrame({"date": dates[i], "t": noms, "pot": [force[t] for t in noms], "analystes": g.normal(size=80)}).reindex(columns=COLONNES) for i in range(50)]
    q = qualite(arch, dates, cours)
    assert q["13"]["pot"]["ic"] > 0.6 and q["13"]["pot"]["t"] > 2
    assert abs(q["13"]["analystes"]["ic"]) < 0.1
    assert "ddm" not in q["13"]


def test_qualite_sans_recul():
    d = pd.DataFrame({"date": "2026-12-23", "t": ["A"], "pot": [1.0]}).reindex(columns=COLONNES)
    assert qualite([d], ["2026-12-21"], {"A": [1.0]}) == {}
