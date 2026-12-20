# Finance — notes pour Claude (lis ça en premier)

Outils d'investissement personnels d'Olivier. Il est Québécois, vit à Barcelone, travaille en finance et vise la gestion d'actifs.
Dépôt : `olivierqc1/Finance` (public). Projet principal pour l'instant : le **Radar des baisses** (`radar.py`) et son site (FR/ES), qui sert aussi à gérer son portefeuille.

## Comment travailler avec Olivier
- **Réponds en français**, court. Livre le résultat et dis en une ou deux phrases ce qui a changé. Pas de récapitulatif des étapes, pas de blabla.
- Il travaille **uniquement depuis son téléphone**, avec l'éditeur web de GitHub (collage de 450 lignes au maximum). Il ne peut ni lancer de code ni déboguer.
- **Workflow Git : tu crées une branche, tu fais le commit et le push toi-même, puis tu ouvres la PR.** Olivier n'a plus qu'à fusionner sur GitHub. Ne lui demande pas de copier-coller des fichiers. Quand il dit « push », pousse directement sur `main` (pas de PR à fusionner).
- Si le push est refusé (403), appelle `add_repo` avec `access: "push"`, puis repousse.
- **Vérifie le dépôt avant de livrer** (clone, `git log`, grep) : ne renvoie pas un fichier déjà présent, ne crée pas de doublon, ne parle pas d'un fichier qui n'existe pas.
- Quand il signale un bug, analyse tout le module concerné, pas seulement l'exemple, et corrige tout.
- Ne réexplique pas un contexte déjà écrit ici : il ne veut pas se répéter.

## Économiser les crédits
- Lis ce fichier, puis seulement les fichiers utiles à la tâche. Pas d'exploration de tout le dépôt « pour voir ».
- Modifie par petites éditions ciblées plutôt que de réécrire un fichier entier.
- Ne relis pas un fichier que tu viens d'écrire. Ne recopie pas de longs extraits de code dans ta réponse : le diff de la PR suffit.
- Une recherche web seulement si l'info change avec le temps (prix, règles fiscales, liste des bourses de Wealthsimple). Une ou deux recherches bien ciblées, pas dix.
- Teste le code avec des données simulées (petit DataFrame fabriqué) : Yahoo Finance et Wikipédia sont souvent bloqués dans ton environnement, mais pas sur GitHub Actions.
- Si une demande est floue **et** coûteuse à refaire, pose une seule question avant de coder. Sinon, prends l'option la plus raisonnable et dis-la en une ligne.

## Le Radar des baisses
- `radar.py` : télécharge les prix sur 12 mois (yfinance), puis compare chaque action à son groupe :
  - **S&P 500** : secteur GICS, comparé aux ETF SPDR (XLK, XLV…) ; indice de référence SPY.
  - **Europe** : `univers_europe.py` (IBEX 35 complet, DAX, CAC 40, Euro Stoxx 50 et grosses valeurs du Stoxx 600), regroupées par pays et comparées au FNB du pays (EWP, EWG, EWQ, EWI, EWN, EWL, EWU, EDEN) ; référence VGK ; colonne `indices`.
  - **Asie** : actions asiatiques cotées à New York (ADR), regroupées par pays et comparées au FNB du pays (MCHI, EWJ, EWY, EWT, INDA, EWS, EIDO) ; référence AAXJ.
- Catégories : `isolee` (le groupe monte, l'action plonge avec au moins une séance ≤ −10 % : annonce probable), `delaisse` (le groupe fait au moins 5 points de moins que la référence), `autre`.
- Sorties : `historique/AAAA-MM-JJ.csv` et `historique/AAAA-MM-JJ-groupes.csv` (un fichier par jour, commités par le workflow), plus un message Telegram en HTML (limite de 4 096 caractères, découpé automatiquement).
- `.github/workflows/radar.yml` : lancement du lundi au vendredi à 21 h 37 UTC, avec un bouton manuel. Secrets : `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`. Job `releve` : reprend les données de la veille depuis la branche `donnees`, lance les scripts, `bilan.py` envoie une alerte Telegram si une étape a échoué, commite seulement `historique/` sur main, puis réécrit la branche `donnees` (un seul commit : le dépôt ne grossit pas). Job `publier` : site = `docs/` de main + données de `donnees`, publié par `actions/deploy-pages` (Pages → Source : « GitHub Actions ») ; il tourne aussi à chaque push qui touche `docs/`.
- `.github/workflows/tests.yml` : `pytest` (dossier `tests/`, données simulées, sans réseau) + `node --check docs/*.js` sur chaque PR. Ajoute un test quand tu ajoutes une fonction de calcul.
- Ne jamais écrire de token ni de chat ID dans le code : le dépôt est public.
- Page web : `docs/index.html` (GitHub Pages, https://olivierqc1.github.io/Finance/) lit `docs/data.json`, que `radar.py` régénère à chaque relevé (90 derniers relevés). Le CSV `-groupes` contient aussi une ligne `etat = référence` par marché (SPY, AAXJ).
- `valorisation.py` (étape du workflow après le relevé, `continue-on-error`) : pour les actions du S&P 500 et d'Europe en baisse d'au moins 25 %, ratios Yahoo comparés à la médiane du secteur (GICS pour le S&P 500, secteur Yahoo pour l'Europe), trois modèles de valeur sur 10 ans (`modeles_valeur()`) à partir des flux moyens sur 3 ans diminués de la rémunération en actions : FCFF au CMPC (− dette nette), FCFE et DDM au coût des fonds propres ; valeur centrale = médiane (banques et assureurs, détectés par l'industrie Yahoo, pas les fintech : P/B justifié par le ROE + DDM ; Londres : pas de FCFF/FCFE, comptes en livres et cours en pence) et CDR en CAD disponible (`CDR_CAD`, annuaire cdr.cibc.com à mettre à jour). Écrit `docs/valo.json`, affiché dans l'onglet « Valorisation ».
- `marche.py` (étape suivante, `continue-on-error`) : indicateurs (SPY, RSP, QQQ, VIX, 10 ans, USD/CAD), SPY et RSP sur 12 mois, secteurs sur 1 mois, l'année et 12 mois, nouvelles Yahoo (SPY + actions du relevé et de la valorisation). Écrit `docs/marche.json` pour les onglets « Marché » (par défaut) et « Nouvelles ».
- `donnees_portefeuille.py` (dernière étape) : cours hebdomadaires sur 3 ans de tout l'univers + FNB courants (US, .TO, UCITS européens) + change → `docs/prix.json`. L'onglet « Portefeuille » (`docs/portefeuille.js`) calcule tout dans le navigateur : volatilité, VaR, bêta, corrélations, contribution au risque, alertes, suggestions de diversification. Chaque position a un compte `c` (`celiapp`, `celi`, `reer`, `nonreg`) ; vue « Tous les comptes » ou un compte (`etat.vue`), positions fusionnées par titre via `window.lignesCompte(compte)`, aussi utilisé par l'onglet Économétrie (sélecteur Compte + note fiscale par compte). **Les positions d'Olivier restent dans le localStorage de son navigateur (export/import en JSON) : ne jamais les écrire dans le dépôt, qui est public.**
- `fiches.py` (après le portefeuille) : pour les titres du relevé sous le seuil de leur marché et ceux de la valorisation, cours quotidiens sur 18 mois, 3 pires séances avec date de résultats proche et articles Google News (RSS) autour de chaque séance, nouvelles Yahoo → `docs/fiches/<TICKER>.json` + `index.json`. La fiche (`docs/fiche.js`, route `#fiche/TICKER`) affiche chandelles, MME 20/50/200, Bollinger, MACD et RSI (TradingView Lightweight Charts, copié dans `docs/lib/`, licence Apache 2.0 : garder le logo d'attribution), plus une explication automatique.
- Fiche : section « Des revenus au cash-flow » (`etats` dans la fiche : 4 exercices Yahoo, revenus → EBITDA → EBIT → résultat net → CFO → capex → FCF → FCF après rémunération en actions, emprunts, dividendes, rachats, marges) et « Valorisation FCFF pas à pas » (10 années projetées, valeur terminale, pont VE → fonds propres) à partir de `modeles` dans `valo.json` (`fcff_base`, `wacc`, `g0`, `dette`, `treso`, `cap`).
- `backtest.py` (une fois par semaine, `--forcer` pour le relancer) : refait le relevé toutes les 21 séances sur 3 ans et mesure les rendements à 1, 3 et 6 mois des actions signalées vs indice et groupe, plus une stratégie mensuelle à poids égaux → `docs/backtest.json`, onglet « Test historique ». Biais du survivant (composition actuelle des indices) : toujours le rappeler.
- `fiches.py` écrit aussi `docs/calendrier.json` (résultats des 60 prochains jours : fiches, IBEX 35, Euro Stoxx 50, actions avec CDR, `univers_extra.txt`) et ajoute dividende, capitalisation et description dans chaque fiche.
- `synthese.py` (après les fiches) : **c'est le message Telegram du soir**. Croise relevé, valorisation, fiches (cause de la pire séance classée par mots-clés dans les titres d'articles, RSI, MACD, élan 1 mois) et calendrier ; score sur 100 (valorisation, qualité, cause identifiée, technique, analystes, moins les signaux de piège) ; top 5 détaillé + « pièges probables ». Écrit `docs/synthese.json` (panneau « À creuser aujourd'hui » de l'onglet Marché, textes FR et ES). `radar.py` tourne avec `--sans-telegram --message-fichier` : le relevé brut n'est envoyé qu'en secours si la synthèse échoue. Un message doit apporter de l'analyse (pourquoi, combien ça vaut, risques), pas une liste de chiffres que n'importe quel screener donne.
- `yahoo.py` : `telecharger_robuste()`, à utiliser pour tout téléchargement de cours (paquets de 150 + nouvel essai des titres manquants après 30/60/120 s : Yahoo limite les requêtes et renvoie des colonnes vides sans erreur).
- `suivi.py` (après la synthèse) : liste de suivi `liste_suivi.txt` (public : tickers seulement) ; message Telegram séparé seulement s'il y a une alerte : RSI < 30 ou > 70, croisement MACD, séance ≤ −5 %, cassure de la MME 200, résultats dans 3 jours ou moins → `docs/suivi.json`.
- Onglet « Économétrie » (`docs/econometrie.js`, + APT multifacteur par FNB (IWM, VTV/VUG, MTUM, IEF, HYG, DBC, UUP), lecture automatique par titre, panneau « Rejoindre la frontière » (même risque / même rendement / variance min. : poids cibles, montants et nb d'actions à acheter ou vendre, `ECO.cibles`) et rappels de cours dépliables ; calculs purs dans l'objet `ECO`, testés par `tests/test_econometrie.mjs`) : stats des rendements hebdo (Sharpe, asymétrie, kurtosis, Jarque-Bera, perte max.), MEDAF par MCO avec t de Newey-West vs SPY ou Stoxx 600, covariance de Ledoit-Wolf, frontière de Markowitz (long-only par gradient projeté, ou analytique avec ventes à découvert), variance minimale, tangent et point du portefeuille actuel. Sélection et options dans le localStorage (`radar-eco`).
- `univers_extra.txt` : tickers ajoutés à la main par Olivier pour l'onglet Portefeuille (public : tickers seulement).
- `.github/workflows/ajout.yml` : ajout rapide d'un titre (≈ 3 min) quand Olivier ouvre une issue « Ajouter TICKER » (lien généré par le site, `lienAjout()` dans `docs/portefeuille.js`) ou par Run workflow : ajoute à `univers_extra.txt`, `donnees_portefeuille.py --ajouter` complète `prix.json` sur la branche `donnees`, republie le site, ferme l'issue. Concurrence : groupe `donnees` partagé avec le relevé (les push qui republient le site sont dans le groupe `site`).
- **Sources cliquables** partout (`liensSources()` dans `docs/i18n.js`, `sources()` dans `synthese.py`) : Yahoo (cours, ratios, comptes, flux, bilan, analystes) + 10-K SEC pour les actions américaines, rapport annuel sinon ; fiche : panneau « Méthode et références » (formules, hypothèses, Damodaran, ^TNX). Taux sans risque = ^TNX du jour (`source_rf` dans `valo.json`). FCFF/FCFE tiennent compte des intérêts classés en financement (IFRS, ligne `Interest Paid Cff`).
- Le site charge ses JSON avec `chargerJSON()` (`docs/i18n.js`) : à côté de la page, sinon sur `raw.githubusercontent.com/.../donnees/` (marche même si Pages publie depuis une branche). Quand tu modifies un `docs/*.js`, change le `?v=` des balises `<script>` de `index.html` (sinon le téléphone garde l'ancien fichier en cache).
- Site : `docs/index.html` + `docs/app.js` (onglets) + `docs/portefeuille.js` + `docs/i18n.js` (textes FR/ES : tout nouveau texte va dans les deux langues ; `tg()` traduit secteurs et pays).
- Générés, ne pas modifier à la main : `historique/` (commité sur main par le workflow) ; `docs/*.json` et `docs/fiches/` (dans `.gitignore`, publiés via la branche `donnees`, jamais commités sur main).

## Contraintes d'investissement (à respecter dans les idées et les listes)
- Courtiers : **Wealthsimple** (CELIAPP) et une **banque espagnole** pour les actions européennes et les FNB UCITS.
- Wealthsimple : qui donne accès seulement aux bourses canadiennes et américaines (TSX, TSXV, Cboe Canada, CSE, NYSE, NASDAQ, Cboe) et à quelques ADR hors cote. Les actions de Shanghai, Shenzhen ou Hong Kong ne sont pas achetables : pour l'Asie, passer par des ADR ou des FNB. AKShare ne sert donc à rien ici.
- Les tickers ADR hors cote (finissant en Y ou F, comme TCEHY ou BYDDY) doivent être signalés comme « à vérifier sur Wealthsimple ».
- Compte : CELIAPP (FHSA canadien). Pas de crypto directe, et le day trading fréquent dans un compte enregistré peut être imposé comme un revenu d'entreprise.
- Toujours terminer les analyses par : pas un conseil financier.

## Conventions de code
- Python 3.12, pandas et numpy ; dépendances dans `requirements.txt`, rien d'autre à installer.
- Un script autonome par outil, avec un docstring en tête qui explique l'usage, et des options `argparse` pour les seuils.
- Noms de variables, messages et commentaires en français.
- Gérer les données manquantes : un ticker radié ou sans prix ne doit pas faire planter le relevé. En cas d'échec complet, le script envoie un avertissement sur Telegram.
- Avant de conclure : `python -c "import ast; ast.parse(open('radar.py').read())"` et un test sur des données simulées.

## Liens
- Site « Radar des baisses » (artifact claude.ai) : relevés quotidiens alimentés par une tâche planifiée de Claude, et journal de trades privé. Il est indépendant de ce dépôt.
- Autres projets d'Olivier, avec les mêmes règles de travail : `olivierqc1/musicterra`, `olivierqc1/spanish-sprint`.
