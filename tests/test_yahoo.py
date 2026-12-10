import numpy as np
import pandas as pd

import yahoo


def test_reessaie_les_titres_manquants(monkeypatch):
    appels = []

    def faux_download(tickers, **k):
        appels.append(list(tickers))
        idx = pd.bdate_range("2026-01-01", periods=5)
        cols = {}
        for t in tickers:
            # premier passage : « limite de requêtes » pour BBB (colonne vide)
            vide = t == "BBB" and len(appels) == 1
            cols[("Close", t)] = np.full(5, np.nan) if vide else np.arange(5.0) + 1
            cols[("Open", t)] = np.arange(5.0)
        return pd.DataFrame(cols, index=idx)

    monkeypatch.setattr(yahoo.yf, "download", faux_download)
    monkeypatch.setattr(yahoo.time, "sleep", lambda s: None)
    d = yahoo.telecharger_robuste(["AAA", "BBB", "CCC"], champs=("Close", "Open"), paquet=2)
    assert set(d["Close"].columns) == {"AAA", "BBB", "CCC"}
    assert d["Close"]["BBB"].notna().all()
    assert ["BBB"] in appels                      # redemandé seul
