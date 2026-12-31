# Finance

**Entre ton portefeuille, comprends tes risques, et vois ce que chaque achat changerait avant de le faire.**

Site : https://olivierqc1.github.io/Finance/ (français et espagnol, gratuit, sans compte).

## La vision

Pour l'instant, c'est **mon outil personnel**. Il doit quand même rester assez simple pour qu'une personne qui n'a jamais fait d'économétrie puisse :

1. **Entrer son portefeuille** : captures d’écran du courtier lues dans le téléphone (ou saisie à la main), compte, argent disponible. Les cours se mettent à jour pendant la journée.
2. **Voir ses risques**, mesurés par l'économétrie mais dits simplement : combien elle peut perdre, quel titre apporte le plus de risque, à quoi son portefeuille est sensible.
3. **Savoir ce qui a changé** pour ses titres et ses indicateurs, et quand un recalibrage devient utile.
4. **Recevoir des actions sous-évaluées** qui augmentent son rendement attendu ou réduisent son risque, avec la preuve : calcul vérifiable, sources, contrôle indépendant.
5. **Voir la frontière de Markowitz et sa place dessus** : « avec 760 $ de CGI, ton risque passe de 12,9 à 12,4 % », puis laisser l'app chercher la meilleure répartition.

Trois principes :

- **Honnête** : une recommandation dit ce qu'elle ne sait pas. S'il n'y a rien de bon, l'app le dit.
- **Privé** : les positions restent dans le navigateur. Rien n'est envoyé, rien n'est écrit dans ce dépôt public.
- **Mesuré** : l'app garde ses prédictions et les compare à la réalité.

## Ce que fait le site aujourd'hui

| Onglet | Ce qu'on y fait |
|---|---|
| **Accueil** | Les 5 étapes ci-dessus, en langage simple |
| **Portefeuille** | Saisir ses titres et son argent disponible, par compte |
| **Économétrie** | Un bouton « Trouver le mieux diversifié », l'optimiseur sur mesure (nombre de fonds et d'actions, risques à baisser, part à changer), trois plans prêts, le simulateur (montants calculés, et ce que chaque achat apporte vraiment : diversification, rendement ou presque rien), les risques détaillés, le calcul DCF. « Toutes les analyses (expert) » ouvre le reste |
| **Marché, Radar, Valorisation, Nouvelles…** | Le contexte, mis à jour chaque soir de semaine |

Définitions :

- **Risque** : volatilité annuelle totale, mesurée sur le passé.
- **Rendement attendu** : taux sans risque + β × 5 % + potentiel prudent ÷ 5 ans. C'est un rendement total et une hypothèse, pas une prévision.
- **β** : sensibilité aux actions mondiales (XAW).
- **Sharpe** : (rendement − taux sans risque) ÷ risque.
- **Frontière de Markowitz** : les répartitions qui donnent le plus de rendement attendu pour chaque niveau de risque.
- **★** : tous les tests passés (`verdict.py`). **≈** : un seul raté. **○** : autres titres utiles, avec leurs tests ratés.
- L'accueil commence par le risque du portefeuille, puis celui de chaque titre. Chaque titre mène à sa régression complète, façon Gretl, exportable (CSV et script).
- Un journal compare chaque achat ou vente à XEQT. Il reste dans le navigateur et fait partie de l'export.
- Une page par titre : évaluation, indicateurs de son métier, raison de la baisse, prochains résultats, régression.
- Pour chaque action : DCF, comparables, dividendes et analystes côte à côte, corrélation avec son secteur, note des analystes, points pour et contre. Le tout est archivé chaque semaine.

## Garde-fous de l'évaluation

Pour éviter qu'une action paraisse sous-évaluée à tort, l'app applique ces règles toute seule :

- **Comparer ce qui se compare** : une mine d'or avec d'autres producteurs d'or, pas avec tous les métaux ni avec les sociétés de redevances.
- **Pas d'année record** : si une entreprise cyclique gagne beaucoup plus que d'habitude, le DCF part de sa moyenne de 3 ans.
- **Taux prudent** : pour une cyclique, le DCF de contrôle garde le coût du capital le plus élevé.
- **Deux DCF** : pas de ★ si le contrôle ne confirme pas.
- **Chercher la mauvaise nouvelle** : après une forte chute, l'app cherche deux fois la cause (prévisions réduites, procès…) et dit quand elle ne la trouve pas.
- **Mines d'or : test économétrique « Face à l'or »** sur la page du titre. Il compare le cours à l'or et aux autres producteurs, puis vérifie si ce genre d'écart se referme vraiment. C'est un prix relatif : il ne donne jamais d'étoile.
- **Mines d'or : réserves et prix de l'or** : onces en réserve × marge par once, selon plusieurs prix de l'or, et le prix de l'or que le cours suppose. Disponible pour Kinross, Agnico Eagle et Newmont.

Limite : ces règles réduisent les erreurs, elles ne les éliminent pas. Un potentiel de plus de 30 % se vérifie toujours avant d'acheter.

## Où vivent les données

| Quoi | Où | Pourquoi |
|---|---|---|
| Évaluation du jour de ~800 actions | `valeur_univers.json` (branche `donnees`) | Lue par le site |
| **Mémoire par titre** : une évaluation par semaine | `historique/predictions/AAAA-Sxx.csv` (branche `main`) | Jamais écrasée : sert à vérifier les prédictions |
| Ce qui a changé et fiabilité des méthodes | `memoire.json` (branche `donnees`) | Alertes de l'accueil |
| Cours hebdomadaires sur 10 ans | `prix.json` (branche `donnees`) | Risques, β, frontière |
| Portefeuille de l'utilisateur | Son navigateur | Privé |

## Feuille de route

**Fait** : ventes proposées par compte, avec l'effet sur l'impôt (gain compensé par un titre perdant), accueil guidé, frontière nommée, phrases chiffrées, alertes sur les titres détenus (site et Telegram), mémoire par titre, référence mondiale, « Mes règles » par compte (bourses, maximum par action, objectif, taux sans risque).

**Ensuite**
1. **Pondérer les méthodes par leur fiabilité mesurée** (DCF, analystes, contrôle), quand il y aura assez de recul : pas avant fin mars 2027, et seulement si c'est statistiquement significatif.

**Plus tard, si je l'ouvre à d'autres** : le site lui-même tient la charge, car tous les calculs se font dans le navigateur. Ce qui bloque, c'est la source : Yahoo Finance limite les requêtes et n'est pas prévu pour une redistribution commerciale. Il faudrait une source de données sous licence, une base de données à la place des fichiers JSON, des comptes pour synchroniser les appareils, et un avis juridique avant de recommander des titres au public.

## Alertes sur tes titres (Telegram)

Chaque soir de semaine, `alerte_portefeuille.py` t'écrit **seulement s'il se passe quelque chose** : séance inhabituelle (avec la part du marché et la part propre au titre), résultats dans 3 jours ou moins, scission ou fusion. Le vendredi s'ajoutent les baisses de cible des analystes et les titres devenus surévalués.

Aucune clé à gérer : dans l'onglet **Portefeuille**, touche **Envoyer mes titres au bot**, puis envoie le message déjà rédigé dans Telegram. Il contient seulement les tickers. Quand ton portefeuille change, le site te le signale et le même bouton remplace la liste. Tu peux aussi écrire au bot `+ XXX.TO`, `- XXX.TO` ou `liste`. Il lit ses messages trois fois par jour en semaine (deux le week-end), toujours juste avant le contrôle du soir.

## Le relevé du soir (Radar des baisses)

Chaque soir de semaine, GitHub lance `radar.py` gratuitement. Le script :

1. télécharge les prix sur 12 mois (Yahoo Finance) du S&P 500, de grandes actions européennes et d'une liste d'actions asiatiques cotées à New York ;
2. compare chaque action à son groupe : son secteur pour le S&P 500, son pays pour l'Europe et l'Asie ;
3. t'envoie le résultat sur Telegram ;
4. garde un fichier CSV par jour dans le dossier `historique/`.

Le script classe chaque action dans une catégorie :

- **Chute isolée** : le groupe monte, mais l'action a plongé, avec au moins une séance à −10 % ou pire. C'est souvent le signe d'une annonce.
- **Groupe délaissé** : le secteur ou le pays fait au moins 5 points de moins que son indice de référence (SPY pour le S&P 500, AAXJ pour l'Asie).

## Installation (une seule fois, environ 10 minutes)

### 1. Créer le bot Telegram

1. Dans Telegram, écris à **@BotFather**, envoie `/newbot` et choisis un nom. BotFather te donne un **token**, qui ressemble à `123456:ABC-...`.
2. Écris n'importe quel message à ton nouveau bot.
3. Ouvre `https://api.telegram.org/bot<TON_TOKEN>/getUpdates` dans un navigateur. Dans la réponse, le nombre qui suit `"chat":{"id":` est ton **chat ID**.

### 2. Configurer le dépôt GitHub

Les fichiers sont déjà dans ce dépôt. Il reste deux réglages :

1. Dans **Settings → Secrets and variables → Actions → New repository secret**, ajoute deux secrets :
   - `TELEGRAM_TOKEN` : ton token ;
   - `TELEGRAM_CHAT_ID` : ton chat ID.
2. Dans **Settings → Actions → General → Workflow permissions**, coche **Read and write permissions**. C'est nécessaire pour que le script puisse enregistrer l'historique.

### 3. Activer la page web

Dans **Settings → Pages**, sous « Build and deployment », choisis **GitHub Actions**. Après le prochain relevé, la page est en ligne à l'adresse https://olivierqc1.github.io/Finance/. Elle affiche le dernier relevé et l'historique, pour le S&P 500, l'Europe et l'Asie.

### 4. Tester

Va dans l'onglet **Actions**, puis **Radar des baisses → Run workflow**. Le relevé prend 2 à 4 minutes, puis le message arrive sur Telegram.

Ensuite, le script tourne tout seul du lundi au vendredi à 21 h 37 UTC, soit 22 h 37 à Barcelone en hiver et 23 h 37 en été.

## Réglages

Dans `.github/workflows/radar.yml`, tu peux changer la commande `python radar.py`, par exemple :

```
python radar.py --jours 180 --baisse-min-sp500 -25 --baisse-min-asie -15 --seance-min -12
```

- **Liste des actions asiatiques** : modifie le dictionnaire `PAYS_ASIE` dans `radar.py`.
- **Tickers en Y ou F** (TCEHY, BYDDY) : ils sont hors cote (OTC). Wealthsimple n'en offre qu'une partie, donc vérifie avant d'acheter.
- **Lancer le script sur ton ordinateur** : `pip install -r requirements.txt` puis `python radar.py --sans-telegram`.

## À savoir

- Wealthsimple donne accès seulement aux bourses canadiennes et américaines. C'est pour ça que l'Asie passe par des actions cotées à New York (ADR) et des FNB pays, et non par les bourses de Shanghai ou de Hong Kong.
- Les ADR chinois comportent un risque propre : leur structure juridique (VIE) et un risque de radiation de la cote aux États-Unis.
- Yahoo Finance est gratuit mais limite parfois le nombre de requêtes. Si un relevé échoue, Telegram t'envoie un avertissement, et le relevé du lendemain repart normalement.
- Ce script est un filtre pour trouver des idées à analyser. Ce n'est pas un conseil financier.
