from radar import analyser


def test_chute_isolee_detectee(prix_simules, univers_simule):
    df, groupes, ref = analyser(prix_simules, univers_simule, "SPY", 365, -10)
    aaa = df.set_index("ticker").loc["AAA"]
    assert aaa["baisse"] < -20
    assert aaa["categorie"] == "isolee"          # le groupe monte, une séance à -25 %
    assert aaa["pire_seance"] <= -10
    assert df.set_index("ticker").loc["BBB"]["categorie"] == "autre"
    assert ref > 0 and groupes.iloc[0]["etat"] == "fort"


def test_ticker_sans_prix_ignore(prix_simules, univers_simule):
    prix = prix_simules.copy()
    prix["BBB"] = float("nan")
    df, _, _ = analyser(prix, univers_simule, "SPY", 365, -10)
    assert list(df["ticker"]) == ["AAA"]
