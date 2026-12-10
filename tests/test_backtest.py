import backtest


def test_signaux_et_courbe(prix_simules, univers_simule, monkeypatch):
    monkeypatch.setitem(backtest.SEUILS, "S&P 500", -5)
    import pandas as pd
    suite = pd.bdate_range(prix_simules.index[-1] + pd.Timedelta(days=1), periods=200)
    prix = pd.concat([prix_simules, prix_simules.iloc[[-1] * 200].set_axis(suite)])
    sig = backtest.signaux(prix, univers_simule, "SPY", "S&P 500", 21, -10)
    assert not sig.empty and {"r_m1", "ex_ref_m1", "ex_grp_m1"} <= set(sig.columns)
    stats = backtest.statistiques(sig, "S&P 500")
    assert any(s["categorie"] == "toutes" for s in stats)
    c = backtest.courbe(sig, prix, "SPY", 21)
    assert len(c["dates"]) == len(c["indice"]) and c["indice"][0] == 100
