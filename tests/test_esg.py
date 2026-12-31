from esg import activite, profil


def test_activites():
    for ind, code in (("Oil & Gas Midstream", "fossile"), ("Thermal Coal", "fossile"), ("Coking Coal", "fossile"), ("Tobacco", "tabac"), ("Aerospace & Defense", "armes"),
                      ("Gambling", "jeux"), ("Resorts & Casinos", "jeux"), ("Beverages - Brewers", "alcool"), ("Beverages - Wineries & Distilleries", "alcool"),
                      ("Software - Application", None), ("Beverages - Non-Alcoholic", None), ("", "inc"), (None, "inc"), (float("nan"), "inc")):
        assert activite(ind) == code, ind


def test_profil():
    assert profil("Telecom Services", 3.0) == [None, 3]
    assert profil("Telecom Services", float("nan")) == [None, None] and profil("Tobacco", None) == ["tabac", None]
