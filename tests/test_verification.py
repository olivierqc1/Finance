import numpy as np
import pandas as pd
import pytest

from valorisation import facteur
from verification import annuels, beta_regression, comptes_sec, controler, deduire_sbc, somme_trimestres


def fait(fin, val, form="10-K", debut=None, depose="2026-08-30", accn="0001-26-000001"):
    return {"start": debut or f"{int(fin[:4]) - 1}{fin[4:]}", "end": fin, "val": val, "form": form, "filed": depose, "accn": accn}


def faits(**k):
    return {"facts": {"us-gaap": {e: {"units": {"USD": l}} for e, l in k.items()}}}


def titre(**k):
    calc = {"fcf": 100.0, "hist": 100.0, "prosp": 120.0, "cap": 1000.0, "beta": 1.0, "rf": 4.0, "prime": 5.0, "gt": 2.5, "tx": 1.0}
    v = {"t": "X", "base": "historique", "ke": 9.0, "g0": 5.0, "analystes": 20.0, "ddm": None, "calc": calc}
    v["fcfe"] = (100 * facteur(0.05, 0.09, 0.025) / 1000 - 1) * 100
    v["inverse"] = 50.0
    return {**v, **k}


def test_annuels_ignore_trimestres_et_garde_le_dernier_depot():
    f = faits(A=[fait("2026-07-31", 10), fait("2026-07-31", 12, depose="2026-10-01"), fait("2026-07-31", 3, debut="2026-05-01"),
                 fait("2025-07-31", 9, form="10-Q")], B=[fait("2026-07-31", 99), fait("2025-07-31", 8)])
    assert {k: v[0] for k, v in annuels(f, ["A", "B"]).items()} == {"2026-07-31": 12, "2025-07-31": 8}


def test_comptes_sec_sans_capex():
    assert comptes_sec(faits(NetCashProvidedByUsedInOperatingActivities=[fait("2026-07-31", 10)]), 1) is None


def test_deduire_sbc_une_seule_fois():
    v = titre()
    avant = v["fcfe"]
    deduire_sbc(v, 20.0)
    assert v["fcfe"] == pytest.approx(((1 + avant / 100) * 0.8 - 1) * 100, abs=0.06)
    assert v["inverse"] == pytest.approx(20.0)
    w = v["fcfe"]
    deduire_sbc(v, 20.0)
    assert v["fcfe"] == w


def test_controler_retrouve_le_dcf_et_signale_les_ecarts():
    ans = [{"a": "2026-06-30", "cfo": 120, "capex": 20, "sbc": 0, "rev": 121.0}, {"a": "2025-06-30", "cfo": 120, "capex": 20, "sbc": 0, "rev": 110.0},
           {"a": "2024-06-30", "cfo": 120, "capex": 20, "sbc": 0, "rev": 100.0}]
    v = titre()
    r = controler(v, {"src": "SEC", "url": "", "ans": ans}, 1.0, "2026-12-22")
    assert r["pot"] == pytest.approx(v["fcfe"], abs=0.06) and r["alertes"] == [] and r["tcam"] == 10.0 and r["pot_recent"] == r["pot"]
    ans[0].update(cfo=60, sbc=10)
    r = controler(v, {"src": "SEC", "url": "", "ans": ans}, 2.5, "2026-12-22")
    assert set(r["alertes"]) == {"flux", "sbc", "ke", "instable"}
    assert controler(v, {"src": "SEC", "url": "", "ans": ans}, 1.0, "2029-01-01") is None


def test_somme_trimestres():
    d = pd.to_datetime(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31", "2025-09-30"])
    q = pd.DataFrame([[4.0, 3, 2, 1, 9], [-1.0, -1, -1, -1, -9]], index=["Operating Cash Flow", "Capital Expenditure"], columns=d)
    assert somme_trimestres(q) == {"a": "2026-09-30", "cfo": 10.0, "capex": 4.0, "sbc": 0.0}
    assert somme_trimestres(q.drop(columns=d[1])) is None      # trimestre manquant


def test_beta_regression():
    x = np.random.default_rng(1).normal(0, 0.02, 300)
    assert beta_regression(list(np.cumprod(1 + 1.5 * x)), list(np.cumprod(1 + x))) == pytest.approx(1.5, abs=0.01)
    assert beta_regression([1.0] * 20, [1.0] * 20) is None


def test_liens_secteur():
    import numpy as np
    from verification import liens_secteur
    g = np.random.default_rng(0)
    m = g.normal(0, 0.02, 200)
    prix = lambda r: list(100 * np.cumprod(1 + r))
    cours = {f"A{i}": prix(m + g.normal(0, 0.01, 200)) for i in range(6)} | {"Z": prix(g.normal(0, 0.03, 200))}
    t = [{"t": k, "comparables": "Santé"} for k in cours] + [{"t": "SEUL", "comparables": "Autre"}]
    liens_secteur(t, cours)
    d = {v["t"]: v for v in t}
    assert d["A0"]["corr_s"] > 0.75 and abs(d["Z"]["corr_s"]) < 0.3 and d["A0"]["n_pairs"] == 6
    assert "corr_s" not in d["SEUL"]


def test_controler_cyclique_garde_le_cout_le_plus_eleve():
    ans = [{"a": f"{a}-06-30", "cfo": 120, "capex": 20, "sbc": 0, "rev": 100.0} for a in (2026, 2025, 2024)]
    c, v = {"src": "SEC", "url": "", "ans": ans}, titre()
    v["ke"] = 12.0
    normal = controler(v, c, 0.5, "2026-12-22")
    cyclique = controler({**v, "cyclique": True}, c, 0.5, "2026-12-22")
    assert normal["ke"] < 12 and cyclique["ke"] == 12.0 and cyclique["pot"] < normal["pot"]
