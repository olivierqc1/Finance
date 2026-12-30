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


def test_banque_comme_les_autres():
    """Une banque a un DCF elle aussi (bénéfices versables) : sans lui, ou s'il ne confirme pas, pas de ★."""
    assert rates(titre(fin=True, inverse=None)) == [] and "fcfe" in methodes(titre(fin=True))
    assert rates(titre(fin=True, fcfe=None, ctrl=None, inverse=None)) == ["sans_dcf"]
    assert "controle" in rates(titre(fin=True, inverse=None, ctrl={"pot": -8.0, "pot_recent": 4.0}))


def test_scission():
    v = titre()
    ajouter(v, {"X": {}})
    assert v["rates"] == ["evt"] and v["avis"]["contre"][0] == ["evt"]


def test_commentaires():
    a = commenter(titre(analystes=5.0, corr_s=0.7, ctrl={"pot": -5.0, "pot_recent": 40.0, "alertes": ["instable"]}))
    assert ["decote", 20] in a["pour"] and ["corr", 0.7] in a["pour"]
    assert {x[0] for x in a["contre"]} == {"ctrl", "instable", "tiedes"}


def test_haut_de_cycle_part_de_la_moyenne():
    import verdict
    v = {"t": "MINE", "cyclique": True, "fcfe": 44.0, "comp": 40.0, "analystes": 80.0, "decote": -40.0, "pe": 8.0, "calc": {"fcf": 170},
         "ctrl": {"flux": 100, "pot": -14.0, "pot_recent": 54.0, "alertes": []}}
    for _ in range(2):                                     # deux passages : même résultat
        verdict.ajouter(v, {})
        assert v["fcfe"] == -14.0 and v["fcfe_haut"] == 44.0 and v["cycle"] == 70 and v["rates"]
        assert ["haut_cycle", 70.0] in [[x[0], float(x[1])] for x in v["avis"]["contre"] if len(x) > 1]
    v["ctrl"]["flux"] = 160                                # cycle normal : le DCF d'origine revient
    verdict.ajouter(v, {})
    assert v["fcfe"] == 44.0 and "cycle" not in v and "fcfe_haut" not in v


def test_garde_fou_ne_donne_jamais_une_etoile():
    import verdict
    v = {"t": "PETROLE", "cyclique": True, "fcfe": 195.0, "comp": 40.0, "analystes": 30.0, "decote": -40.0, "pe": 8.0, "calc": {"fcf": 200},
         "ctrl": {"flux": 100, "pot": 15.0, "pot_recent": 60.0, "alertes": []}}
    verdict.ajouter(v, {})
    assert v["fcfe"] == 15.0 and "douteux" in v["rates"]


def test_petites_societes_et_foncieres():
    """Un garde-fou retire des ★, il n'en donne jamais."""
    import verdict
    bon = {"decote": -20.0, "pe": 12.0, "fcfe": 30.0, "comp": 25.0, "ddm": 20.0, "analystes": 15.0, "ctrl": {"pot": 20.0, "pot_recent": 25.0}, "inverse": 10.0, "an_n": 8}
    assert verdict.rates(bon) == []
    assert verdict.rates({**bon, "an_n": 2}) == ["suivi"]
    assert verdict.rates({**bon, "an_n": None}) == []
    assert verdict.rates({**bon, "indus": {"f": "fonciere"}}) == []
    assert verdict.rates({**bon, "ddm": 3.0, "indus": {"f": "fonciere"}}) == ["fonciere"]
    assert verdict.rates({**bon, "ddm": None, "indus": {"f": "fonciere"}}) == ["fonciere"]
