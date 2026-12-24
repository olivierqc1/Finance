import pandas as pd

from cours import assembler, derniers


def test_derniers_et_change():
    d = derniers(pd.DataFrame({"A.TO": [10, 11, None], "B": [None, None, None], "EURUSD=X": [1.1, 1.1, 1.2], "CAD=X": [1.4, 1.4, 1.25]}))
    assert d["A.TO"] == 11 and "B" not in d
    o = assembler(d, ["A.TO", "B"], "2026-01-01 10:00 UTC")
    assert o["cours"] == {"A.TO": 11}
