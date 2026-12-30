import numpy as np
import pandas as pd

from industrie import appliquer, attendu, famille


def test_familles():
    assert famille("Banks - Regional", "Financières") == "banque"
    assert famille("REIT - Retail", "Immobilier") == "fonciere"
    assert famille("Software - Application", "Techno") == "logiciel"
    assert famille("Oil & Gas Integrated", "Énergie") == "energie"
    assert famille("Drug Manufacturers - General", "Santé") == "pharma"
    assert famille("Information Technology Services", "Techno") == "services_ti"
    assert famille("Grocery Stores", "Conso. de base") == "commerce"
    assert famille("Healthcare Plans", "Santé") == "soins"
    assert famille("Gold", "Matériaux") == "mines"
    assert famille(None, "Industrie") == "industrie"


def banques(n=30):
    roe = np.linspace(5, 20, n)
    return pd.DataFrame({"ticker": [f"B{i}" for i in range(n)], "industrie": "Banks - Regional", "groupe": "Financières", "devise": "USD", "devise_fin": "USD",
                         "cap": 100.0, "dette": 10.0, "tresorerie": 0.0, "roe": roe, "roa": roe / 10, "croissance": 5.0, "p_b": np.exp(-1 + 0.1 * roe)})


def test_attendu_retrouve_la_droite():
    b = banques()
    a = attendu(b["p_b"], b["roe"], pd.Series("US", index=b.index))
    assert np.allclose(a.iloc[2:-2], b["p_b"].iloc[2:-2], rtol=0.02)
    assert attendu(b["p_b"], -b["roe"], pd.Series("US", index=b.index)).empty          # pente négative : pas de multiple attendu


def test_banque_sous_la_droite():
    b = banques()
    b.loc[15, "p_b"] /= 2                                  # deux fois moins chère que son ROE ne le justifie
    t = [{"t": "B15", "pe": 10.0, "pe_sect": 10.0, "comp": 0.0}, {"t": "INCONNU"}]
    appliquer(t, b)
    assert t[0]["indus"]["f"] == "banque" and t[0]["indus"]["mult"][0] == "pb"
    assert 40 < t[0]["comp"] < 55                          # moyenne de +100 % (P/B) et 0 % (P/E)
    assert "indus" not in t[1]
    roe = next(x for x in t[0]["indus"]["l"] if x[0] == "roe")
    assert 45 <= roe[3] <= 60


def test_fonciere_sans_pe():
    n = 12
    b = pd.DataFrame({"ticker": [f"R{i}" for i in range(n)], "industrie": "REIT - Office", "groupe": "Immobilier", "devise": "USD", "devise_fin": "USD",
                      "cap": [150.0] * 11 + [100.0], "cfo": 10.0, "dette": 50.0, "tresorerie": 0.0, "ebitda": 12.0, "rdt_div": 4.0, "croissance": 3.0})
    t = [{"t": "R11", "pe": 40.0, "pe_sect": 20.0, "comp": -50.0}]
    appliquer(t, b)
    assert t[0]["comp"] == 50.0 and t[0]["indus"]["mult"] == ["pcfo", 10.0, 15.0]


def test_mine_comparee_aux_mines():
    n = 7
    b = pd.DataFrame({"ticker": [f"OR{k}" for k in range(n)], "industrie": "Gold", "groupe": "Matériaux", "devise": "CAD", "devise_fin": "USD", "cap": 100.0})
    t = [{"t": f"OR{k}", "pe": 8.0 if k == 0 else 10.0, "pe_sect": 16.0, "comp": 100.0} for k in range(n)]
    appliquer(t, b)
    assert t[0]["comp"] == 25.0 and t[0]["indus"]["mult"] == ["pe", 8.0, 10.0]


def test_or_compare_a_l_or_sans_les_redevances():
    noms = ["K.TO", "ABX.TO", "AEM.TO", "NEM", "AGI.TO", "LUG.TO", "FNV.TO", "WPM.TO"]
    pe = [8.0, 9.0, 10.0, 10.0, 11.0, 12.0, 30.0, 28.0]
    b = pd.DataFrame({"ticker": noms + ["ACIER"], "industrie": ["Gold"] * 8 + ["Steel"], "groupe": "Matériaux", "devise": "CAD", "devise_fin": "USD", "cap": 100.0})
    t = [{"t": n, "pe": p, "pe_sect": 13.0, "comp": 5.0} for n, p in zip(noms + ["ACIER"], pe + [40.0])]
    appliquer(t, b)
    assert t[0]["indus"]["mult"] == ["pe", 8.0, 10.0] and t[0]["comp"] == 25.0
    assert "mult" not in t[6]["indus"] and t[6]["comp"] == 5.0
