"""
Option ESG : activité controversée et note de gouvernance (appelé par valorisation.py, aucune requête de plus). Ne s'exécute pas seul.

Ce qui est gratuit et vérifiable (testé le 31 déc. 2026) : l'industrie Yahoo et la note de gouvernance ISS (1 = peu de risque, 10 = le plus).
Yahoo ne publie plus de notes environnement ni social : on n'en invente pas. E et S = exclusion d'activités, G = note ISS.
"""

import re

ACTIVITES = [
    ("fossile", re.compile(r"oil & gas|coal", re.I)),
    ("tabac", re.compile(r"tobacco", re.I)),
    ("armes", re.compile(r"aerospace & defense", re.I)),
    ("jeux", re.compile(r"gambling|casinos", re.I)),
    ("alcool", re.compile(r"brewers|wineries|distiller", re.I)),
]


def activite(industrie) -> str | None:
    """Activité exclue, None si aucune, « inc » si l'industrie est inconnue."""
    if not isinstance(industrie, str) or not industrie.strip():
        return "inc"
    return next((c for c, rx in ACTIVITES if rx.search(industrie)), None)


def profil(industrie, gouvernance) -> list:
    """[activité exclue, note de gouvernance 1-10] pour valeur_univers.json."""
    ok = isinstance(gouvernance, (int, float)) and gouvernance == gouvernance and 1 <= gouvernance <= 10
    return [activite(industrie), int(gouvernance) if ok else None]
