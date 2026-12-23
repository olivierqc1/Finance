# Finance

Mes outils d'investissement. Les consignes de travail pour Claude sont dans [`CLAUDE.md`](CLAUDE.md) (mes règles permanentes sont en haut), et les erreurs corrigées dans [`CORRECTIONS.md`](CORRECTIONS.md).

## Radar des baisses

Chaque soir de semaine, GitHub lance `radar.py` gratuitement. Le script :

1. télécharge les prix sur 12 mois (Yahoo Finance) du S&P 500, de grandes actions européennes et d'une liste d'actions asiatiques cotées à New York ;
2. compare chaque action à son groupe : son secteur pour le S&P 500, son pays pour l'Europe et l'Asie ;
3. t'envoie le résultat sur Telegram ;
4. garde un fichier CSV par jour dans le dossier `historique/`.

Le script classe chaque action dans une catégorie :

- **Chute isolée** : le groupe monte, mais l'action a plongé, avec au moins une séance à −10 % ou pire. C'est souvent le signe d'une annonce.
- **Groupe délaissé** : le secteur ou le pays fait au moins 5 points de moins que son indice de référence (SPY pour le S&P 500, AAXJ pour l'Asie).

## Le site

https://olivierqc1.github.io/Finance/ (français et espagnol). Mes positions et mon argent disponible restent dans mon navigateur, jamais ici.

- **Portefeuille** : positions par compte, argent disponible, risque.
- **Économétrie → Simulateur** : chaque titre est un point (● action, ◆ FNB) qui montre l'effet de l'ajouter. On coche des options, puis « Optimiser » répartit l'argent disponible selon un but : meilleur équilibre, moins de risque ou plus de rendement. Le résultat donne, pour chaque titre, le montant, le nombre de parts et sa part du portefeuille avant → après.
  - **Risque** = volatilité annuelle totale, mesurée sur le passé.
  - **Rendement attendu** = taux sans risque + β × 5 % + potentiel prudent ÷ 5 ans. C'est un rendement total et une hypothèse, pas une prévision.
  - **Sharpe** = (rendement − taux sans risque) ÷ risque.
  - **★** : tous les tests passés. **≈** : un seul raté. **○** : au moins deux ratés.
- **Économétrie → Calcul DCF** : chaque chiffre avec sa source, puis un contrôle refait par `verification.py` avec les comptes détaillés.
- **Actions → Contrôle des DCF** : refait la valorisation et le contrôle sans attendre le relevé du soir.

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
