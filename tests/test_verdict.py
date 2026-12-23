import pytest

from verdict import ajouter, commenter, methodes, rates


def titre(**k):
    return {"t": "X", "fin": False, "decote": -20.0, "pe": 10.0, "fcfe": 50.0, "comp": 40.0, "ddm": None, "analystes": 20.0, "an_n": 12,
            "inverse": 30.0, "ctrl": {"pot": 25.0, "pot_recent": 40.0, "alertes": []}, "base": "historique", **k}


def test_etoile():
    assert rates(titre()) == []


@pytest.mark.parametrize("k, attendu", [
    ({"decote": 5.0}, ["cher"]), ({"decote": None}, ["cher"]), ({"pe": 3.0}, ["pe"]), ({"fcfe": None}, ["sans_dcf"]),
    ({"fcfe": 300.0}, ["douteux"]), ({"analystes": -15.0}, ["contredit"]), ({"comp": 5.0, "analystes": 2.0, "fcfe": 60.0}, ["pot"]),
    ({"ctrl": None}, ["ctrl_absent"]), ({"ctrl": {"pot": -30.0, "pot_recent": 90.0}}, ["controle"]), ({"inverse": -5.0}, ["inverse"])])
def test_un_seul_refus(k, attendu):
    assert rates(titre(**k)) == attendu


def test_banque_sans_dcf():
    assert rates(titre(fin=True, fcfe=None, ctrl=None, inverse=None)) == []
    assert "fcfe" not in methodes(titre(fin=True))


def test_scission():
    v = titre()
    ajouter(v, {"X": {}})
    assert v["rates"] == ["evt"] and v["avis"]["contre"][0] == ["evt"]


def test_commentaires():
    a = commenter(titre(analystes=5.0, corr_s=0.7, ctrl={"pot": -5.0, "pot_recent": 40.0, "alertes": ["instable"]}))
    assert ["decote", 20] in a["pour"] and ["corr", 0.7] in a["pour"]
    assert {x[0] for x in a["contre"]} == {"ctrl", "instable", "tiedes"}
