"""Tests sur des données simulées (aucun appel réseau). Lancer : pytest -q"""
import os
import sys

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture
def prix_simules():
    """400 séances : le groupe XLK monte, AAA s'effondre d'un coup (-25 %), BBB suit le groupe."""
    idx = pd.bdate_range("2025-01-01", periods=400)
    rng = np.random.default_rng(0)
    grp = 100 * np.exp(np.cumsum(np.full(400, 0.001)))
    aaa = grp * np.exp(np.cumsum(rng.normal(-0.002, 0.01, 400)))
    aaa[300:] *= 0.75
    bbb = grp * np.exp(rng.normal(0, 0.005, 400))
    spy = 100 * np.exp(np.cumsum(np.full(400, 0.0004)))
    return pd.DataFrame({"AAA": aaa, "BBB": bbb, "XLK": grp, "SPY": spy}, index=idx)


@pytest.fixture
def univers_simule():
    return pd.DataFrame({"ticker": ["AAA", "BBB"], "nom": ["Aaa Inc", "Bbb Corp"],
                         "groupe": ["Techno", "Techno"], "etf_groupe": ["XLK", "XLK"]})
