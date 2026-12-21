"""
Téléchargement robuste des cours Yahoo (module partagé, ne s'exécute pas seul).

Yahoo limite le nombre de requêtes (YFRateLimitError) : un gros yf.download renvoie alors des colonnes
vides pour une partie des titres, sans lever d'erreur. Ici on télécharge par paquets, puis on
redemande les titres manquants après une pause croissante (30 s, 60 s, 120 s).
"""

import time

import pandas as pd
import yfinance as yf


def telecharger_robuste(tickers, champs=("Close",), paquet: int = 150, essais: int = 3, **options) -> dict:
    """
    Renvoie {champ: DataFrame dates × tickers}. Les titres toujours introuvables après les essais
    sont simplement absents (ticker radié) : le relevé ne plante pas pour autant.
    """
    tickers = sorted(set(t for t in tickers if t))
    options = {"auto_adjust": True, "progress": False, "threads": True, **options}
    morceaux = {c: [] for c in champs}

    def lot(liste):
        for i in range(0, len(liste), paquet):
            part = liste[i:i + paquet]
            try:
                d = yf.download(part, group_by="column", **options)
            except Exception as e:                  # réseau, limite de requêtes
                print(f"  paquet {i // paquet + 1} échoué : {e}")
                continue
            if d is None or d.empty:
                continue
            for c in champs:
                if isinstance(d.columns, pd.MultiIndex):
                    if c in d.columns.get_level_values(0):
                        morceaux[c].append(d[c])
                elif c in d.columns and len(part) == 1:
                    morceaux[c].append(d[[c]].rename(columns={c: part[0]}))
            time.sleep(2)

    lot(tickers)
    for essai in range(essais):
        recus = set()
        if morceaux[champs[0]]:
            recus = {t for t, s in pd.concat(morceaux[champs[0]], axis=1).items() if s.notna().any()}
        manquants = [t for t in tickers if t not in recus]
        if not manquants:
            break
        pause = 30 * 2 ** essai
        print(f"  {len(manquants)} titres sans cours : nouvel essai dans {pause} s")
        time.sleep(pause)
        lot(manquants)

    out = {}
    for c in champs:
        if not morceaux[c]:
            out[c] = pd.DataFrame()
            continue
        df = pd.concat(morceaux[c], axis=1)
        df = df.T.groupby(level=0).last().T          # garde une colonne par ticker (le dernier essai gagne)
        out[c] = df.dropna(how="all").sort_index()
    if out[champs[0]].empty:
        raise RuntimeError("Téléchargement des cours impossible (Yahoo injoignable ou limite de requêtes)")
    return out


def rendement_dividende(i: dict) -> float | None:
    """
    Rendement du dividende en %, robuste aux versions de yfinance. « dividendYield » est en % depuis 2025
    (0,66 = 0,66 %), mais était une fraction avant : le deviner faisait passer 0,66 % pour 66 %.
    On le calcule donc d'abord par dividende annuel / cours, puis par trailingAnnualDividendYield (fraction).
    """
    taux, prix = i.get("dividendRate"), i.get("currentPrice") or i.get("regularMarketPrice")
    if isinstance(prix, (int, float)) and i.get("currency") == "GBp":
        prix = prix / 100                  # Londres : cours en pence, dividende en livres (sinon DDM ≈ −99 %)
    if isinstance(taux, (int, float)) and isinstance(prix, (int, float)) and prix > 0:
        return taux / prix * 100 if taux > 0 else None
    tr = i.get("trailingAnnualDividendYield")
    if isinstance(tr, (int, float)) and 0 < tr < 0.5:
        return tr * 100
    dy = i.get("dividendYield")
    return dy if isinstance(dy, (int, float)) and 0 < dy < 30 else None
