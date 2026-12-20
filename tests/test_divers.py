import pandas as pd

import bilan
import fiches
from donnees_portefeuille import devise


def test_devises():
    assert devise("SAN.MC") == "EUR" and devise("AZN.L") == "GBp" and devise("VFV.TO") == "CAD"
    assert devise("AAPL") == "USD"


def test_bilan_echecs():
    assert bilan.echecs("Relevé=success;Fiches=failure;Marché=skipped") == ["Fiches"]
    assert bilan.echecs("") == []


def test_nom_court():
    assert fiches.nom_court("Intuit Inc.", "INTU") == "Intuit"
    assert fiches.nom_court("Banco Santander, S.A.", "SAN.MC") == "Banco Santander"
    assert fiches.nom_court("", "SAN.MC") == "SAN"


def test_google_news_rss(monkeypatch):
    class Rep:
        content = (b"<rss><channel><item><title>Stock plunges - Reuters</title><link>https://x/1</link>"
                   b"<pubDate>Tue, 04 Aug 2026 13:00:00 GMT</pubDate><source url='u'>Reuters</source></item></channel></rss>")

        def raise_for_status(self):
            pass
    monkeypatch.setattr(fiches.requests, "get", lambda *a, **k: Rep())
    art = fiches.google_news('"Intuit" stock', pd.Timestamp("2026-08-04"))
    assert art == [{"titre": "Stock plunges", "lien": "https://x/1", "source": "Reuters", "date": "2026-08-04T13:00:00"}]


def test_google_news_erreur(monkeypatch):
    def boom(*a, **k):
        raise OSError("réseau")
    monkeypatch.setattr(fiches.requests, "get", boom)
    assert fiches.google_news("x", pd.Timestamp("2026-08-04")) == []


def test_sans_pics_change():
    from donnees_portefeuille import sans_pics
    assert sans_pics([0.70, 0.91, 0.69, 0.70]) == [0.70, None, 0.69, 0.70]
    assert sans_pics([1.0, 1.1, 1.2, 1.3]) == [1.0, 1.1, 1.2, 1.3]   # vraie tendance gardée


def test_ajout_rapide(tmp_path, monkeypatch):
    import json
    import donnees_portefeuille as dp
    f = tmp_path / "prix.json"
    dates = [d.date().isoformat() for d in pd.date_range("2024-01-01", periods=30, freq="W-MON")]
    f.write_text(json.dumps({"dates": dates, "titres": [], "cours": {"SPY": [1.0] * 30}, "reperes": {}, "change_usd": {}}))
    idx = pd.to_datetime(dates)
    monkeypatch.setattr(dp, "telecharger", lambda t, a: pd.DataFrame({"VA.TO": range(1, 31)}, index=idx, dtype=float))
    monkeypatch.setattr(dp, "completer_extras", lambda titres: [x.pop("extra") for x in titres])
    ok, ko = dp.ajouter(["va.to", "ZZZZ", "SPY"], str(f))
    d = json.loads(f.read_text())
    assert ok == ["VA.TO"] and ko == ["ZZZZ"] and d["cours"]["VA.TO"][-1] == 30.0 and d["titres"][0]["d"] == "CAD"


def test_fiches_liens_et_surprises(monkeypatch):
    import numpy as np
    import fiches
    idx = pd.bdate_range("2025-06-01", periods=300)
    rng = np.random.default_rng(1)
    sect = pd.Series(100 * np.cumprod(1 + rng.normal(0, 0.01, 300)), index=idx)
    titre = pd.Series(100 * np.cumprod(1 + 1.5 * sect.pct_change().fillna(0).values + rng.normal(0, 0.005, 300)), index=idx)
    L = fiches.liens(titre, sect, None)
    assert L["corr_secteur"] > 0.8 and 1.3 < L["beta_secteur"] < 1.7 and "corr_secteur_3m" in L
    e = pd.DataFrame({"EPS Estimate": [1.0, 2.0], "Reported EPS": [0.8, np.nan]},
                     index=pd.DatetimeIndex([idx[200], idx[299] + pd.Timedelta(days=30)]).tz_localize("America/New_York"))
    monkeypatch.setitem(fiches._RES, "ZZZ", e)
    s = fiches.surprises("ZZZ", titre)
    assert len(s) == 1 and s[0]["surprise"] == -20.0 and s[0]["reaction"] is not None


def test_evenement_scission():
    import fiches
    s = [{"articles": [{"titre": "Aptiv PLC (APTV) Completes Spin-Off of Versigent Limited", "date": "2026-04-01T07:00:00", "lien": "x"}]}]
    e = fiches.evenement(s, [{"titre": "Aptiv beats estimates", "date": "2026-08-04"}])
    assert e and e["type"] == "scission" and e["date"] == "2026-04-01"
    assert fiches.evenement([], [{"titre": "Stock rallies after earnings", "date": "2026-01-01"}]) is None
