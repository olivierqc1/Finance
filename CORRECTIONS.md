# Journal des corrections

Les erreurs trouvées dans les calculs ou les recommandations, pourquoi elles se sont produites et ce qui a été changé.
Claude : lis ce fichier avant de modifier la valorisation, l'économétrie ou les recommandations, et ajoute une entrée à chaque correction de ce type (la plus récente en haut).

Format : date · ce qui était faux · pourquoi · correction · où dans le code.

## 2026-12-21

**Kraft Heinz (KHC) pouvait être ★ malgré sa scission annoncée**
- Pourquoi : les événements viennent seulement des titres d'articles des fiches ; KHC n'avait pas de fiche.
- Correction : `EVT_MANUELS` dans `docs/econometrie.js` (KHC, KDP) : pas de ★ tant que la séparation n'est pas faite et digérée.

**★ accordées sur une seule méthode (SMCI, UAL, Solaria, Fiserv…)**
- Pourquoi : quand ni le DCF ni le DDM ne sont calculables, le « potentiel » n'était que la cible des analystes, et suffisait pour une ★.
- Correction : `voix()` dans `docs/econometrie.js` : une ★ exige au moins deux méthodes (DCF/FCFE, DDM, analystes).
- Vérification après correction du dividende : Crédit Agricole passe de +59 % à +25 % (DDM +16 %, analystes +35 %), P/E 6,3× contre 8,6× pour les banques.

**DDM de Crédit Agricole gonflé (+82 % au lieu d'environ +12 %)**
- Pourquoi : le rendement du dividende vient de Yahoo, qui additionne les versements des 12 derniers mois. En 2026, Crédit Agricole est passé à un acompte (0,57 € en octobre) en plus du solde annuel (1,13 € en mai) : deux exercices comptés ensemble, environ 1,70 € au lieu de 1,13 €. Avec un rendement de 6,5 %, une erreur de 50 % sur le dividende change complètement le DDM. Cela gonflait aussi le potentiel affiché (+59 %) et la ★.
- Correction : `dividende_prudent()` = le plus bas entre les versements des 12 derniers mois et ceux des 12 mois d'avant ; `rdt_div_prudent()` plafonne le rendement Yahoo avec ce montant (`valorisation.py`). Test : `test_dividende_prudent_acompte`.
- Leçon : un potentiel élevé qui ne repose que sur deux méthodes (banque : pas de DCF) doit être vérifié à la main avant d'être présenté comme une aubaine.

**Comparables des banques mélangés avec les assureurs**
- Pourquoi : les multiples étaient comparés à la médiane du secteur Yahoo « Financières », banques et assureurs confondus. Les assureurs se paient plus cher (P/E ≈ 11 à 15×) que les banques (≈ 7 à 9×) : Crédit Agricole paraissait « 43 % moins cher » au lieu d'environ 27 %.
- Correction : `groupe_comparables()` sépare « Financières – banques » et « Financières – assurances » pour les médianes ; champ `comparables` dans `valeur_univers.json`. Test : `test_comparables_banques_assureurs`.

**DDM des actions de Londres à −99 % (Barclays, HSBC, Lloyds, NatWest, Prudential)**
- Pourquoi : à Londres, le cours est en pence (GBp) et le dividende en livres : le rendement était divisé par 100.
- Correction : cours ramené en livres dans `rendement_dividende()` (`yahoo.py`). Test dans `test_rendement_dividende`.

**Régression de HYG absurde (R² = 100 %, t = 410)**
- Pourquoi : le facteur « crédit » est construit comme HYG − IEF et le facteur « taux » comme IEF. HYG était donc expliqué par lui-même : identité comptable, aucune information.
- Correction : `aptDe()` (`docs/econometrie.js`) retire d'une régression les facteurs fabriqués avec le titre lui-même (champs `a`, `b` de `FACTEURS`), avec une note dans le panneau.

**NOW présenté comme « bon marché »**
- Pourquoi : le verdict des « Meilleures idées » regardait seulement le potentiel estimé, pas le reste des tests ★ (P/E plus cher que son secteur, DCF inversé raté).
- Correction : le verdict dit « Potentiel estimé, mais pas ★, prudence » si le titre ne passe pas `sousEvalG()` ; la ★ s'affiche à côté du ticker seulement si elle est méritée.

**Aptiv encore proposé dans « Meilleures idées »**
- Pourquoi : le filtre « événement d'entreprise » (scission) était appliqué aux ★ mais pas à cette liste.
- Correction : `!EVT[d.tk]` dans la sélection des idées.

## Avant le 21 décembre 2026 (résumé)

- **Aptiv (scission)** : le DCF partait d'un périmètre qui n'existait plus, puis d'un BPA ajusté (+95 %). Correction : `reevaluer()` prend le plus bas entre historique et prévisions, conversion BPA → FCF ≤ 1 ; un titre avec événement n'est jamais ★ ; `valide()` (pas de rupture de Chow ni d'α MEDAF négatif significatif).
- **Potentiels gonflés par un coût des fonds propres trop bas (BMY +88 %)** : bêta ajusté de Blume (0,67 β + 0,33) et plancher de Ke à 7 %.
- **CHTR ★ malgré des analystes négatifs** : la ★ exige maintenant le DCF inversé (marge ≥ 20 %) ; les analystes restent une voix sur trois, pas un plafond.
- **Obligations affichées à ≈ 20 % de volatilité** : le rétrécissement de la covariance visait μI et gonflait les petites variances. Correction : cible diagonale (variances gardées).
- **Frontière écrasée par la crypto** : la crypto est hors analyse par défaut (`exclu()`), et le graphique est zoomé sur la frontière.
- **Signal « baisse excessive » non validé** : l'étude d'événements sur tout l'univers donne −0,5 % (t ≈ −0,4) : ce signal n'a pas de valeur prédictive démontrée.
