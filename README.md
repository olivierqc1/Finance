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

## Règle : toutes les logiques sont écrites ici, et rien n'est supprimé

- **Chaque nouvelle logique** (calcul, seuil, filtre, garde-fou, choix de l'optimiseur) est ajoutée ci-dessous dans le même commit que le code, avec le numéro suivant et le fichier concerné.
- **Une logique ne s'efface jamais.** Si elle change, on corrige sa ligne et on note l'ancienne version, la date et la raison dans « Logiques remplacées ».
- **Un numéro ne se réutilise pas.**
- `tests/test_readme.py` vérifie tout cela à chaque envoi : il échoue si un numéro manque, si un test ★ n'est pas décrit ou si un fichier de code n'est pas nommé.

Où trouver le reste : consignes de travail pour Claude et détail technique dans [`CLAUDE.md`](CLAUDE.md), erreurs trouvées et leurs causes dans [`CORRECTIONS.md`](CORRECTIONS.md).

## Toutes les logiques

### Évaluer une action

- **L1. Quatre méthodes** : DCF, comparables, dividendes (DDM) et analystes. Le potentiel central est leur **médiane**. Une valeur au-dessus de 150 % est écartée comme douteuse. (`valorisation.py`, `verdict.py`)
- **L2. DCF sur 10 ans** : flux moyens des exercices disponibles (4 au plus), moins la rémunération en actions. La croissance de départ est celle des revenus (−5 à +15 %) et rejoint la croissance finale. (`modeles_valeur()`, `deduire_sbc()`)
- **L3. Coût du capital** : taux à 10 ans de la devise + β ajusté × 4,4 %, entre 7 et 14 %. β ajusté = 0,67 β + 0,33, au moins 0,8. (`valorisation.py`)
- **L4. Croissance finale** : 3,5 % au plus, et toujours au moins 1 point sous le taux à 10 ans. (`valorisation.py`)
- **L5. Cycliques** : énergie et matériaux sans croissance au-dessus du long terme. Si le cash-flow dépasse de 40 % sa moyenne de 3 ans, le DCF part de cette moyenne. (`normaliser_cycle()`)
- **L6. Comptes qui ne représentent plus l'entreprise** (scission, fusion, vente d'une division, prévisions plus de 25 % sous l'historique) : le DCF part des prévisions des analystes, ou du plus bas des deux flux. (`reevaluer()`)
- **L7. DCF inversé** : quel cash-flow le cours actuel suppose-t-il ? S'il en faut plus que l'entreprise n'en produit, pas de ★. (`marge_inverse()`)
- **L8. Contrôle indépendant** : le DCF est refait avec les comptes de la SEC ou les comptes annuels, un β calculé à part et deux flux (moyenne de 3 ans, 12 derniers mois). Chaque chiffre a sa source. (`verification.py`)
- **L9. Comparables** : P/E prévu et valeur d'entreprise ÷ EBITDA médians, dette déduite, avec de vrais pairs (au moins 5, sinon la famille). L'or se compare à l'or, sans les sociétés de redevances. (`industrie.py`)
- **L10. Métiers particuliers** : foncières sur le cours ÷ cash, logiciels sur les ventes et la règle des 40, banques et assureurs sur la valeur comptable et le ROE. (`industrie.py`)
- **L11. Banques, courtiers et assureurs** : DCF sur les bénéfices qu'ils peuvent verser = (ROE − croissance) × fonds propres. La moitié de leur avantage disparaît en 10 ans. (`banque.py`)
- **L12. Dividendes** : modèle utilisé seulement si le rendement est d'au moins 2 % et si la moitié des bénéfices est distribuée. Croissance limitée à ce que l'entreprise peut soutenir. (`valorisation.py`)
- **L13. Analystes** : une voix parmi d'autres. L'app montre leur nombre, leur note, la fourchette des cibles et les cabinets. (`verdict.py`)
- **L14. Mines d'or, réserves** : onces × marge par once, selon plusieurs prix de l'or, et prix de l'or que le cours suppose. (`docs/reserves.js`)
- **L15. Mines d'or, face à l'or** : écart avec ce que l'or et les autres producteurs expliquent. Sans lien prouvé, le test « ne permet pas de conclure ». (`docs/or.js`)

### Donner une étoile (`verdict.py`)

- **L16. ★ = tous les tests réussis.** Un seul raté = ≈. Les autres titres utiles = ○. Tests, avec leur code :

| Code | L'action rate le test si… |
|---|---|
| `evt` | scission ou fusion en cours, ou évaluation pas encore faite |
| `cher` | elle est plus chère que son secteur |
| `pe` | son P/E est sous 5 (bénéfice exceptionnel probable) |
| `sans_dcf` | aucun DCF n'est possible |
| `douteux` | son DCF dépasse 150 % |
| `voix` | moins de deux méthodes sont disponibles |
| `pot` | son potentiel médian est sous 10 % |
| `contredit` | une méthode est sous −10 %, ou la moitié ou moins atteignent 10 % |
| `ctrl_absent` | le contrôle indépendant n'a pas pu être fait |
| `controle` | le contrôle donne moins de 10 % en moyenne, ou un scénario sous −10 % |
| `inverse` | le cours suppose plus de cash-flow que l'entreprise n'en produit |
| `choc` | elle a perdu 20 % ou plus en une séance depuis moins de 120 jours |
| `suivi` | moins de 4 analystes la suivent |
| `fonciere` | c'est une foncière et le dividende ou le cours ÷ cash ne confirme pas |

- **L17. Un garde-fou retire des ★, il n'en donne jamais.** (`verdict.py`)
- **L18. Avertissements, pas des refus** : β instable, rendement passé anormalement faible, sensibilité au pétrole ou à l'or, élan. (`commenter()`)
- **L19. Cause des chutes** : deux recherches de nouvelles, puis « cause inconnue » si rien n'est trouvé. (`actus.py`, `synthese.py`)

### Proposer ou non un titre (`docs/econometrie.js`)

- **L20. Jamais proposé** : plus cher que son secteur, surévalué, jugé sur une seule méthode, en scission ou fusion, en choc récent, P/E sous 5 ou données douteuses. (`proposable()`)
- **L21. Jamais proposé sans DCF ni dividende** (cas de Baytex) : les multiples et les analystes ne suffisent pas. (`sansValeur()`)
- **L22. Jamais un titre qui augmente le risque** sans améliorer le rapport rendement ÷ risque. (`simEffets()`)
- **L23. Où acheter** : Canada d'abord, puis CDR en CAD. New York évité à cause du change (sauf avec des dollars déjà en main : L78). Europe hors comptes canadiens. Réglable par compte dans « Mes règles ». (`achetable()`, `docs/cdr.js`)
- **L24. Titres écartés** : ils ne reviennent pas. La crypto reste affichée, hors de tous les calculs.
- **L25. Graphique** : ● plein = ★, ○ vide = au moins un test raté, ◆ = fonds, orange = choisi.

### Mesurer le risque et le rendement (`docs/econometrie.js`)

- **L26. Rendement attendu** = taux sans risque + β × 5 % + potentiel prudent ÷ 5 ans. Toujours montré avec sa décomposition.
- **L27. Potentiel prudent** : la plus basse des méthodes et du contrôle. Il compte pour 0 avec une seule méthode, après un choc, ou sans DCF ni dividende. (`potCalcul()`)
- **L28. Risque** : volatilité annuelle des rendements hebdomadaires, avec une covariance rétrécie (Ledoit-Wolf) pour limiter le bruit.
- **L29. β** : toujours contre le marché mondial (XAW par défaut), jamais mélangé avec une corrélation.
- **L30. Facteurs** : marché, taille, valeur, momentum, qualité, basse volatilité, taux, crédit, inflation, matières premières, énergie, dollar US, dollar canadien, international, émergents. Une exposition compte si |t| > 1,96 (erreurs de Newey-West).
- **L31. CDR** : traité comme un titre en CAD, car il est couvert contre le change.
- **L32. Pas de preuve, pas de conclusion** : un résultat non significatif est présenté comme tel. Les stratégies sont testées hors échantillon.

### Simulateur et optimiseur (`docs/econometrie.js`, `docs/plans.js`)

- **L33. Chaque titre est un point** qui montre l'effet de l'ajouter. On coche, le point orange bouge, et l'app dit le montant, le nombre de parts et la part du portefeuille avant → après.
- **L34. Argent** : l'argent disponible seulement, ou avec ventes. Jamais plus que ce qu'il y a, et toujours le nom et le montant de ce qu'il faut vendre. (`ECO.financer()`)
- **L35. Limites** : 10 % par nouvelle action, 20 % par nouveau fonds, 40 % de nouveautés dans le simulateur, 30 % d'actions en général. Une action détenue sans ★ n'est jamais renforcée.
- **L36. Montants calculés, jamais égaux par défaut** : plafond × min(1, 25 % ÷ volatilité du titre). Un titre agité reçoit donc moins. (`PLANS.doses()`)
- **L37. Une seule place par secteur** : deux pétrolières se partagent le plafond d'une seule action. (`PLANS.doses()`)
- **L38. Pénalité de facteur** : un titre qui augmente une exposition reçoit moins. (`PLANS.noteDe()`)
- **L39. Curseur** : un montant réglé à la main est gardé jusqu'au prochain titre coché.
- **L40. « Est-ce que ça diversifie vraiment ? », la vente d'abord** : l'app sépare l'effet de la vente seule (argent gardé) de l'effet des achats.
- **L41. Rôle de chaque achat**, à argent égal placé sur les autres titres cochés : il *diversifie* si le risque serait plus haut d'au moins 0,3 point sans lui, il *ajoute du rendement* si le rendement serait plus bas d'au moins 0,2 point, sinon il *n'ajoute presque rien*. (`PLANS.apports()`)
- **L42. Titres qui se ressemblent** : la corrélation est affichée à partir de 0,5.
- **L43. Remplaçant** : proposé pour le titre le moins utile, au même montant ou moins, seulement s'il n'augmente pas le risque et ne baisse pas le rendement. Une ★ d'un autre secteur ou un fonds. (`simApports()`)
- **L44. Facteurs avant → après** : expositions significatives qui montent, et celles qui baissent (origine : L64). (`simFacteurs()`)
- **L45. « Trouver le mieux diversifié »** : Sharpe moins une pénalité si le risque est concentré dans quelques actions. Un fonds large n'est pas pénalisé. Jusqu'à 80 % du portefeuille peut changer. (`PLANS.composer()`)
- **L46. Optimiseur sur mesure** : nombre de fonds et d'actions, risques à baisser, but (diversification, équilibre, moins de risque, plus de rendement), part à changer (20, 40 ou 80 %). Seulement des ★, une action par secteur. Plusieurs départs, puis essai de chaque échange. (`PLANS.composer()`)
- **L47. Trois plans prêts** : fonds larges, actions ★, moitié-moitié. Quatre titres au plus. Un plan qui n'améliore rien n'est pas affiché. (`PLANS.choisir()`)
- **L48. Gain minime** : dit franchement.

### Vendre (`docs/ventes.js`)

- **L49. Vente proposée** seulement si le titre a un défaut (trop cher, surévalué, scission ou fusion, poids trop grand, part du risque d'au moins 1,5 fois son poids) **et** si vendre améliore le rapport rendement ÷ risque.
- **L50. Quantité** : la moitié d'un titre au plus, tout s'il pèse moins de 2 %, quatre titres au plus.
- **L51. Ordre des comptes** : pertes du compte non enregistré, puis CELI, REER et CELIAPP, et en dernier les gains imposables.
- **L52. Impôt canadien** : seulement dans le compte non enregistré. Un gain y est compensé par un titre perdant. Moitié du gain imposable × taux marginal (40 % par défaut, réglable). Perte refusée si le titre est racheté à ± 30 jours.
- **L53. Date limite fiscale** : une vente compte l'année de son règlement, un jour ouvrable plus tard. Cette limite ne concerne ni les achats, ni le CELI, le REER et le CELIAPP. Elle n'empêche pas de négocier.
- **L54. Rachat** dans le même compte : d'abord ce qui baisse le risque et monte le rendement, puis ce qui baisse le risque sans perdre de rendement.

### Suivre, alerter, vérifier

- **L55. Baisses du jour** : chute isolée, groupe délaissé ou autre, par comparaison avec le secteur ou le pays. (`radar.py`, `univers_europe.py`, `univers_canada.py`)
- **L56. Message du soir** : note sur 100 (valorisation, qualité, cause, technique, analystes, moins les signaux de piège). (`synthese.py`)
- **L57. Alertes sur les titres détenus** : séance inhabituelle (part du marché et part propre), résultats proches, scission ou fusion, baisse des cibles, surévaluation. (`alerte_portefeuille.py`, `docs/alertes.js`, `docs/telegram.js`)
- **L58. Baisse n'est pas occasion** : sur 10 ans, avoir beaucoup baissé n'est pas un signal significatif. L'app ne le présente jamais comme une raison d'acheter. (`signaux.py`, `backtest.py`)
- **L59. Mémoire** : une évaluation par semaine, jamais réécrite, comparée ensuite à la réalité. Une méthode n'est dite fiable que si |t| > 2. (`memoire.py`)
- **L60. Journal des décisions** : chaque achat ou vente comparé à XEQT. Aucune conclusion avant 10 décisions et un an en moyenne. (`docs/journal.js`)
- **L61. Vie privée** : positions dans le navigateur, captures lues dans le téléphone. Seuls les tickers partent vers le bot, si tu les envoies. (`docs/capture.js`, `docs/portefeuille.js`)
- **L62. Cours de la journée** posés sur le dernier point des séries hebdomadaires. (`cours.py`, `docs/direct.js`)
- **L63. Régression complète par titre**, avec tests et rappels de cours, exportable. (`docs/modele.js`, `docs/rappels.js`, `docs/cours.js`)

### Séparer la vente et les achats (`docs/econometrie.js`)

- **L64. Facteurs, vente contre achats** : pour chaque facteur, la part du changement qui vient de la vente et celle qui vient des achats. L'app dit si les achats aident eux-mêmes (au moins 30 % du changement). (`simFacteurs()`)
- **L65. Achats jugés sans la vente** : comparés au même argent placé dans XEQT. Mieux ou moins bien si le Sharpe change de plus de 0,01, sinon « presque pareil ».
- **L66. Chaque option** montre l'effet de l'achat seul (contre le même argent gardé en liquide), puis l'effet avec la vente. (`simEffets()`)

### Option ESG (`esg.py`, `esgRate()` dans `docs/econometrie.js`)

- **L67. Environnement et social = activités exclues**, selon l'industrie Yahoo : pétrole, gaz et charbon ; tabac ; défense et aérospatiale ; jeux d'argent ; alcool. Chacune se décoche. Aucune note gratuite n'existe pour ces deux volets, et l'app n'en invente pas.
- **L68. Gouvernance** : note de risque ISS publiée par Yahoo, de 1 (faible) à 10 (élevé). 9 et 10 sont refusés. Une note absente est signalée, pas refusée.
- **L69. Fonds** : seulement ceux qui excluent les énergies fossiles (XCSR, XUSR, XDSR, XSHG) et les obligations d'État. Les fonds « ESG Aware » gardent des pétrolières, donc ils ne sont pas admis.
- **L70. Portée** : l'option se règle par compte et filtre toutes les idées, les plans, l'optimiseur et les rachats. Activité inconnue = pas proposée. Les titres détenus qui ne passent pas sont listés, jamais vendus d'office et jamais renforcés.
- **L71. L'ESG ne donne ni ne retire de ★** : c'est un choix de valeurs, pas une mesure de sous-évaluation.

### Lisibilité du simulateur (`docs/econometrie.js`)

- **L72. En haut de l'écran, une petite barre seulement** : mini-graphique, risque et rendement avant → après, bouton ↑ pour revoir le grand graphique. Le grand graphique, le texte et les boutons défilent avec la page. (`simMini()`)
- **L73. Résultat optimisé** : le graphique ne montre que les titres à acheter. En essai libre, il montre toutes les options.
- **L74. « Évaluer »** : seulement pour les actions. Un fonds n'a pas de DCF.

### Devises et frais de change (`docs/devises.js`)

- **L75. Devise de chaque titre détenu** : une action ou un fonds de New York est en USD, sauf si la position est un CDR. L'app affiche le montant en USD et le nombre de parts à vendre. (`enUSD()`)
- **L76. Frais** : 1,5 % par conversion CAD ↔ USD chez Wealthsimple, 1 % à partir de 10 000. Montrés en argent et en rendement perdu par an, étalés sur 5 ans.
- **L77. Racheter dans la bonne devise** : avec un compte USD, les dollars d'une vente servent d'abord aux achats qui ont une version à New York (même action, ou fonds équivalent). L'app essaie toutes les répartitions et garde la moins chère. (`DEVISES.plan()`)
- **L78. New York** n'est évité qu'à cause du change : avec des dollars déjà en main, il devient le choix sans frais.
- **L79. Sans compte USD** (case à décocher) : chaque vente en dollars est convertie en CAD, avec les frais.
- **L80. Risque de change** : la volatilité d'un titre détenu en USD inclut les variations du dollar. Un CDR est couvert, la version de New York ne l'est pas.

### Titre qui pèse très lourd (`docs/ventes.js`)

- **L81. L'argent d'une grosse vente se répartit** sur autant de titres que les plafonds l'exigent (six au plus). « Rien à vendre » ne veut jamais dire que l'app n'a pas su où placer l'argent.

### Les autres fichiers

`donnees_portefeuille.py` (cours sur 10 ans), `fiches.py` et `docs/fiche.js` (fiche d'un titre), `marche.py` (indicateurs et nouvelles), `suivi.py` (liste de suivi), `bilan.py` (alerte si une étape échoue), `yahoo.py` (téléchargements), `docs/accueil.js` (accueil), `docs/app.js` (onglets), `docs/i18n.js` (textes français et espagnols). Le workflow **Contrôle des DCF** (`controle.yml`) refait l'évaluation sans attendre le soir.

## Logiques remplacées

| Date | Avant | Maintenant | Pourquoi |
|---|---|---|---|
| 31 déc. 2026 | Rachats toujours proposés en CAD, frais de change ignorés | L75 à L80 | Vendre un titre en USD puis racheter en CAD coûte 1,5 % |
| 31 déc. 2026 | Grand graphique, texte et boutons collés en haut de l'écran | L72 | Ils cachaient presque toute la page sur téléphone |
| 31 déc. 2026 | Baisse des facteurs affichée sans dire d'où elle vient | L64 à L66 | Elle venait presque toute de la vente |
| 31 déc. 2026 | 10 % dans chaque titre coché | L36 à L38 | Montants égaux présentés comme un calcul |
| 31 déc. 2026 | Titre sans DCF admis comme couverture | L21 | Baytex proposée sans évaluation solide |
| 30 déc. 2026 | Choc récent : ★ retirée, mais titre encore proposé | L20 | Trisura revenait comme « presque ★ » |
| 30 déc. 2026 | Banques et assureurs sans DCF | L11 | Elles ont des bénéfices à évaluer |
| 30 déc. 2026 | 95 grandes actions canadiennes | Tout le S&P/TSX composé | Univers trop petit |
| 30 déc. 2026 | Mines comparées à tous les métaux | L9 | L'or ne se compare qu'à l'or |
| 30 déc. 2026 | « Prix normal » sans lien prouvé avec l'or | L15 | Conclusion sans preuve |
| 30 déc. 2026 | Alerte « à revoir » sans dire quoi faire | L49 à L54 | Il fallait dire quoi vendre, où et combien |
| 30 déc. 2026 | Tickers du bot dans un secret GitHub | L57 | À refaire à la main à chaque achat |
| 23 déc. 2026 | « Proposition », « Placer tes liquidités », « Tes trois leviers » | Un seul simulateur (L33 à L48) | Réponses contradictoires |
| 23 déc. 2026 | β instable et DCF inversé sous 20 % = refus de la ★ | L7 et L18 | Presque toute action sous-évaluée a baissé |
| 22 déc. 2026 | « Rejoindre la frontière » | Retiré | Poids sans garde-fous |

## Où vivent les données

| Quoi | Où | Pourquoi |
|---|---|---|
| Évaluation du jour de ~900 actions | `valeur_univers.json` (branche `donnees`) | Lue par le site |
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
