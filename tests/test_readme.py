"""Le README décrit toutes les logiques et n'en perd aucune (demande d'Olivier, 31 déc. 2026)."""

import re
from pathlib import Path

RACINE = Path(__file__).parent.parent
README = (RACINE / "README.md").read_text(encoding="utf-8")
DERNIERE = 63      # numéro de la dernière logique : à augmenter à chaque ajout, jamais à baisser


def test_aucune_logique_supprimee():
    numeros = [int(n) for n in re.findall(r"^- \*\*L(\d+)\. ", README, re.M)]
    assert numeros == list(range(1, DERNIERE + 1))


def test_chaque_test_etoile_est_decrit():
    source = (RACINE / "verdict.py").read_text(encoding="utf-8")
    corps = source[source.index("def rates("):source.index("def commenter(")]
    codes = set(re.findall(r'r\.append\("(\w+)"\)', corps)) | set(re.findall(r'return \["(\w+)"\]', corps))
    assert len(codes) >= 14
    assert not {c for c in codes if f"| `{c}` |" not in README}


def test_chaque_fichier_est_nomme():
    fichiers = [f.name for f in RACINE.glob("*.py")] + [f"docs/{f.name}" for f in (RACINE / "docs").glob("*.js")]
    assert not [f for f in fichiers if f not in README]


def test_sections_gardees():
    for titre in ("Règle : toutes les logiques sont écrites ici", "Toutes les logiques", "Logiques remplacées", "Garde-fous de l'évaluation"):
        assert f"## {titre}" in README
