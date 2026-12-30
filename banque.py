"""
DCF des banques, courtiers et assureurs (appelé par verification.py). Ne s'exécute pas seul.

Leur cash-flow d'exploitation mélange les bénéfices avec les dépôts, les prêts et les primes des clients : « exploitation −
investissements » n'y veut rien dire. Mais elles gagnent bien de l'argent. Ce qu'elles peuvent verser aux actionnaires =
bénéfice − part gardée pour que les fonds propres suivent la croissance (exigence des régulateurs).
  bénéfice de l'année = ROE × fonds propres du début d'année ; versable = bénéfice − croissance × fonds propres.
Hypothèses (les mêmes pour toutes, jamais réglées pour obtenir des ★) :
  - ROE de départ : moyenne des 3 derniers exercices, ou 12 derniers mois (deux scénarios, `pot` et `pot_recent`) ; `fcfe` = leur moyenne ;
  - la concurrence efface la moitié de l'écart entre le ROE et le coût du capital en 10 ans ; un ROE plus bas que ce coût n'est pas relevé ;
  - croissance : 40 % du ROE, 8 % au plus, puis elle rejoint la croissance finale ;
  - coût du capital : le plus élevé entre celui de l'app et celui de la régression.
`bas` = scénario dur : tout l'écart est effacé.
"""

import numpy as np
import pandas as pd
import yfinance as yf

from valorisation import BETA_MIN, ligne_etat

ANS, GARDE, G_MAX, ROE_MAX = 10, 0.40, 0.08, 0.35


def projeter(fp: float, roe: float, ke: float, gt: float, garde: float = 0.5) -> dict:
    """Valeur des fonds propres et détail par année [croissance, ROE, bénéfice, versable, valeur actuelle]."""
    roe = min(roe, ROE_MAX)
    long = ke + garde * (roe - ke) if roe > ke else roe
    g0, b, va, l = float(np.clip(GARDE * roe, 0.0, G_MAX)), fp, 0.0, []
    for t in range(1, ANS + 1):
        r, g = roe + (long - roe) * t / ANS, g0 + (gt - g0) * (t - 1) / (ANS - 1)
        x = (r - g) * b
        a = x / (1 + ke) ** t
        l.append([g, r, r * b, x, a])
        va, b = va + a, b * (1 + g)
    vt = max(0.0, (long - gt) * b / (ke - gt)) / (1 + ke) ** ANS
    return {"va": va, "vt": vt, "total": va + vt, "roe_long": long, "l": l}


def roes(ans: list[dict]) -> list[float]:
    """ROE par exercice (récent d'abord) sur la moyenne des fonds propres de début et de fin d'année."""
    out = []
    for i, a in enumerate(ans):
        avant = ans[i + 1]["fp"] if i + 1 < len(ans) else a["fp"]
        m = (a["fp"] + avant) / 2
        if m > 0:
            out.append(a["ni"] / m)
    return out


def comptes(tk: str) -> dict | None:
    """Bénéfice et fonds propres des actionnaires ordinaires (Yahoo) : 4 exercices et 12 derniers mois."""
    NI, FP = ("Net Income Common Stockholders", "Net Income"), ("Common Stock Equity", "Stockholders Equity")
    try:
        t = yf.Ticker(tk)
        ni, fp, act = ligne_etat(t.income_stmt, *NI), ligne_etat(t.balance_sheet, *FP), ligne_etat(t.balance_sheet, "Ordinary Shares Number", "Share Issued")
    except Exception:
        return None
    if ni is None or fp is None:
        return None
    c = {"ans": [{"a": str(d)[:10], "ni": float(ni[d]), "fp": float(fp[d])} for d in ni.index if d in fp.index][:4],
         "actions": float(act.iloc[0]) if act is not None and len(act) else None}
    try:
        nq, fq = ligne_etat(t.quarterly_income_stmt, *NI), ligne_etat(t.quarterly_balance_sheet, *FP)
        if nq is not None and fq is not None and len(nq) >= 4 and 250 <= (nq.index[0] - nq.index[3]).days <= 290 and nq.index[0] == fq.index[0]:
            c["ttm"] = {"a": str(nq.index[0])[:10], "ni": float(nq.iloc[:4].sum()), "fp": float(fq.iloc[0])}
    except Exception:
        pass
    return c if c["ans"] else None


def evaluer(v: dict, c: dict, beta: float | None, cap: float | None = None, jour=None) -> None:
    """Pose `fcfe`, `ctrl` et `bq` sur la ligne `v` (dont `bq0` vient de valorisation.py). Rien si les comptes sont vieux ou les fonds propres négatifs."""
    k, ans = v["bq0"], c["ans"]
    cap = cap or k.get("cap")
    jour = pd.Timestamp(jour) if jour else pd.Timestamp.now()
    r = roes(ans)
    dernier = c.get("ttm") or (ans[0] if ans else None)
    if not dernier or not cap or cap <= 0 or not k.get("tx") or not r or dernier["fp"] <= 0 or (jour - pd.Timestamp(ans[0]["a"])).days > 550:
        return
    ref = [a["fp"] for a in ans[:2]]
    roe3, roer = float(np.mean(r[:3])), (dernier["ni"] / ((dernier["fp"] + ref[0]) / 2) if c.get("ttm") else r[0])
    if min(roe3, roer) <= 0:
        return
    b = max(0.67 * beta + 0.33, BETA_MIN) if beta is not None and beta > 0 else None
    ke = max(v["ke"] / 100, float(np.clip(k["rf"] / 100 + b * k["prime"] / 100, 0.07, 0.14)) if b else 0)
    fp, gt = dernier["fp"] * k["tx"], k["gt"] / 100
    pot = lambda x, garde=0.5: round((projeter(fp, x, ke, gt, garde)["total"] / cap - 1) * 100, 1)
    roe = (roe3 + roer) / 2
    p = projeter(fp, roe, ke, gt)
    v["fcfe"] = round((p["total"] / cap - 1) * 100, 1)
    v["ctrl"] = {"src": "Yahoo", "url": f"https://finance.yahoo.com/quote/{v['t']}/balance-sheet/", "ans": ans, "ttm": c.get("ttm"), "beta": None if beta is None else round(beta, 2),
                 "ke": round(ke * 100, 1), "pot": pot(roe3), "pot_recent": pot(roer), "alertes": ["roe"] if min(r[:4]) < 0.5 * max(r[:4]) else []}
    v["bq"] = {"cap": round(cap), "fp": round(fp), "pb": round(cap / fp, 2), "roe3": round(roe3 * 100, 1), "roer": round(roer * 100, 1), "roe": round(min(roe, ROE_MAX) * 100, 1), "roe_long": round(p["roe_long"] * 100, 1),
               "ke": round(ke * 100, 1), "bas": pot(roe, 0.0), "va": round(p["va"]), "vt": round(p["vt"]), "l": [[round(x[0] * 100, 1), round(x[1] * 100, 1), *[round(y / 1e9, 3) for y in x[2:]]] for x in p["l"]]}
