"""Alertes du portefeuille : titres inventés, aucun appel réseau."""
import sys
from datetime import date
from types import SimpleNamespace

import numpy as np
import pandas as pd
import pytest

import alerte_portefeuille as ap

OPT = SimpleNamespace(z=2.5, min=2, fort=5, jours_resultats=3)
VIDE = {"actus": {}, "calendrier": {}, "evenements": {}, "memoire": {}}


def cours(dernier, marche_dernier=0.0, n=260, fin="2026-12-30"):
    idx = pd.bdate_range(end=fin, periods=n)
    rng = np.random.default_rng(1)
    m = rng.normal(0, 0.008, n)
    t = 1.5 * m + rng.normal(0, 0.004, n)
    m[-1], t[-1] = marche_dernier, dernier
    return pd.DataFrame({"ZZZ.TO": 100 * np.cumprod(1 + t), ap.MARCHE: 30 * np.cumprod(1 + m)}, index=idx)


def test_lire_tickers():
    assert ap.lire_tickers("aaa.to, BBB\nccc;AAA.TO  ETH-USD ETHH.TO") == ["AAA.TO", "BBB", "CCC"]
    assert ap.lire_tickers("") == []


def test_seance_separe_marche_et_titre():
    p = cours(-0.06, -0.02)
    t = ap.alerte_seance(p["ZZZ.TO"], p[ap.MARCHE], date(2026, 12, 30))
    assert "−6,0 %" in t and "Marché : −3," in t and "propre au titre : −" in t
    assert ap.alerte_seance(p["ZZZ.TO"], None, date(2026, 12, 31)) is None       # jour férié : pas de répétition
    p = cours(0.01)
    assert ap.alerte_seance(p["ZZZ.TO"], p[ap.MARCHE], date(2026, 12, 30)) is None


def test_resultats_une_seule_fois():
    soirs = [d.date() for d in pd.bdate_range("2027-01-01", "2027-01-15")]
    for res in ("2027-01-11", "2027-01-13", "2027-01-15"):
        assert sum(ap.alerte_resultats(res, j) is not None for j in soirs) == 1
    assert ap.alerte_resultats(None, soirs[0]) is None


def test_evenement_recent():
    e = {"type": "scission", "date": "2026-12-29", "titre": "A <b> & B"}
    assert "&lt;b&gt;" in ap.alerte_evenement(e, date(2026, 12, 30))
    assert ap.alerte_evenement(e, date(2027, 1, 5)) is None


def test_evaluation():
    m = {"champs": ["prix", "pot", "analystes"], "t": {"ZZZ": [[100, 5, 20], [100, -12, 10]], "YYY": [[100, None, None]]}}
    a = ap.alertes_evaluation(m, "ZZZ")
    assert len(a) == 2 and "−8,3 %" in a[0] and "−12,0 %" in a[1]
    assert ap.alertes_evaluation(m, "YYY") == [] and ap.alertes_evaluation({}, "ZZZ") == []


def test_analyse_et_message():
    al, absents = ap.analyser(["ZZZ.TO", "ABSENT"], cours(-0.08), VIDE, date(2026, 12, 30), OPT)
    assert list(al) == ["ZZZ.TO"] and absents == ["ABSENT"]
    assert "ZZZ.TO" in ap.message(al, absents, date(2026, 12, 30), 2)
    assert "Rien d'inhabituel" in ap.message({}, [], date(2026, 12, 30), 2)


@pytest.mark.parametrize("panne", [False, True])
def test_journal_public_sans_ticker(monkeypatch, capfd, tmp_path, panne):
    """Les journaux d'Actions sont publics : aucun ticker dans la sortie, même en cas d'échec."""
    import radar
    import yahoo

    def telecharger(tickers, **_):
        print("Failed download:", tickers)
        print("Failed download:", tickers, file=sys.stderr)
        if panne:
            raise RuntimeError(f"échec {tickers}")
        return {"Close": cours(-0.08)}

    envoyes = []
    monkeypatch.setattr(yahoo, "telecharger_robuste", telecharger)
    monkeypatch.setattr(radar, "envoyer_telegram", envoyes.append)
    monkeypatch.setattr(ap, "synchroniser", lambda: ["ZZZ.TO"])
    monkeypatch.setattr(sys, "argv", ["x", "--donnees", str(tmp_path), "--toujours"])
    if panne:
        with pytest.raises(SystemExit):
            ap.main()
    else:
        ap.main()
    sortie = capfd.readouterr()
    assert "ZZZ" not in sortie.out + sortie.err
    assert len(envoyes) == 1 and ("ZZZ.TO" in envoyes[0]) is not panne


def test_commandes():
    assert ap.appliquer("Titres AAA.TO bbb", ["X"]) == ["AAA.TO", "BBB"]
    assert ap.appliquer("+ ccc", ["AAA"]) == ["AAA", "CCC"]
    assert ap.appliquer("−AAA", ["AAA", "CCC"]) == ["CCC"]
    assert ap.appliquer("liste", ["AAA"]) == ["AAA"]
    for rien in ("bonjour", "titres", "/start", "", None):
        assert ap.appliquer(rien, ["AAA"]) is None


def test_synchroniser(monkeypatch):
    """Faux Telegram : la liste survit d'un passage à l'autre, et seul Olivier est écouté."""
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "7")
    etat, appels = {"epingle": None, "recus": []}, []

    def faux(methode, **p):
        appels.append(methode)
        if methode == "getChat":
            return {"pinned_message": etat["epingle"]} if etat["epingle"] else {}
        if methode == "getUpdates":
            etat["recus"] = [u for u in etat["recus"] if u["update_id"] >= p.get("offset", 0)]
            return etat["recus"]
        if methode == "sendMessage":
            etat["envoye"] = {"message_id": len(appels), "text": p["text"]}
            return etat["envoye"]
        if methode == "pinChatMessage":
            etat["epingle"] = etat["envoye"]

    monkeypatch.setattr(ap, "telegram", faux)
    recu = lambda i, chat, texte: {"update_id": i, "message": {"chat": {"id": chat}, "text": texte}}
    assert ap.synchroniser() == []
    etat["recus"] = [recu(1, 7, "titres AAA.TO BBB"), recu(2, 99, "titres PIRATE"), recu(3, 7, "+ CCC")]
    assert ap.synchroniser() == ["AAA.TO", "BBB", "CCC"]
    assert etat["recus"] == []
    appels.clear()
    assert ap.synchroniser() == ["AAA.TO", "BBB", "CCC"] and "sendMessage" not in appels
    etat["recus"] = [recu(4, 7, "- BBB")]
    assert ap.synchroniser() == ["AAA.TO", "CCC"] and "unpinChatMessage" in appels


def test_reessayer(monkeypatch):
    import requests
    monkeypatch.setattr(ap.time, "sleep", lambda s: None)
    essais = []

    def f(echecs):
        essais.append(1)
        if len(essais) <= echecs:
            raise requests.ConnectionError("https://api.telegram.org/botSECRET")
        return "ok"

    assert ap.reessayer(lambda: f(2)) == "ok" and len(essais) == 3
    essais.clear()
    with pytest.raises(requests.ConnectionError):
        ap.reessayer(lambda: f(99))
    assert len(essais) == 4
