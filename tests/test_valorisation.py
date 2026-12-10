import math

from valorisation import dcf, pb_justifie


def test_dcf_positif_et_borne():
    val, pot = dcf(1e9, 10e9, 10, 1.0, 0.043, 0.05, 0.025)
    assert val > 0 and pot > 0


def test_dcf_donnees_manquantes():
    assert dcf(float("nan"), 10e9, 5, 1, 0.04, 0.05, 0.025) == (None, None)
    assert dcf(-1e8, 10e9, 5, 1, 0.04, 0.05, 0.025) == (None, None)
    val, _ = dcf(1e9, 10e9, float("nan"), float("nan"), 0.04, 0.05, 0.025)
    assert val is not None and not math.isnan(val)


def test_pb_justifie():
    juste, pot = pb_justifie(1.0, 15.0, 1.0, 0.04, 0.05, 0.025)   # ROE 15 %, k 9 %
    assert juste > 1 and pot > 0
    assert pb_justifie(None, 15, 1, 0.04, 0.05, 0.025) == (None, None)
    juste, pot = pb_justifie(1.0, 1.0, 1.0, 0.04, 0.05, 0.025)     # ROE sous la croissance : valeur nulle
    assert juste == 0 and pot == -100
