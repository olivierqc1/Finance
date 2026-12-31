# Journal des corrections

Les erreurs trouvées dans les calculs ou les recommandations, pourquoi elles se sont produites et ce qui a été changé.
Claude : lis ce fichier avant de modifier la valorisation, l'économétrie ou les recommandations, et ajoute une entrée à chaque correction de ce type (la plus récente en haut).

Format : date · ce qui était faux · pourquoi · correction · où dans le code.

## 2026-12-31

**L'accueil disait « rien à vendre » pour un titre à 40 % du portefeuille ou plus**
- Pourquoi : l'argent de la vente devait rentrer dans deux achats, plafonnés à 10 % chacun. S'il en restait, `replacer()` échouait et la vente disparaissait sans explication.
- Correction : jusqu'à six titres si les plafonds l'exigent, et un repli si aucun trio ne convient. Test ajouté avec un titre à 70 %.

**Les frais de change étaient ignorés (remarqué par Olivier)**
- Ce qui était faux : un titre détenu en USD portait la pastille « CDR · CAD » et l'app proposait de tout racheter en CAD, sans compter la conversion de 1,5 %.
- Correction : `docs/devises.js`, montants en USD, rachats à New York avec les dollars de la vente, frais affichés.

**Les facteurs semblaient baisser grâce aux achats (remarqué par Olivier)**
- Ce qui était trompeur : « Expositions qui baissent » mélangeait la vente et les achats. Presque tout venait de la vente du titre le plus risqué. Même problème sur chaque bouton (« risque −5,6 »).
- Correction : vente et achats séparés partout (`simFacteurs()`, `o.seul`), et achats comparés au même argent dans XEQT.

**Le simulateur mettait le même montant dans chaque titre coché (remarqué par Olivier)**
- Ce qui était faux : 10 % du portefeuille par titre, par défaut, présenté comme un résultat. Deux pétrolières recevaient deux places entières. Rien ne disait qu'un achat répétait un autre, ni qu'un facteur augmentait. Surtout, toute la baisse du risque semblait venir des achats alors qu'elle venait de la vente.
- Correction : `PLANS.doses()` (moins pour un titre agité, une place par secteur, pénalité si un facteur grandit), `PLANS.apports()` et `simFacteurs()`, bloc « Est-ce que ça diversifie vraiment ? » sous le graphique.

**Baytex proposée sans DCF ni ★**
- Pourquoi : elle entrait par la liste des couvertures, et son potentiel (comparables et analystes seulement) gonflait le rendement attendu. Elle a vendu Eagle Ford en décembre 2025 : ses comptes passés ne décrivent plus l'entreprise.
- Correction : `sansValeur()` (`econometrie.js`) : ni DCF ni dividende = jamais proposée, potentiel compté à 0.

## 2026-12-30

**Trisura avait une ★ et l'optimiseur la proposait, 8 semaines après une chute de 30 %**
- Pourquoi : la faillite de DryStone, liée à un réassureur de Trisura, n'est pas encore dans les comptes ; tous les modèles la voyaient donc bon marché. Coût du capital faible aussi (7,4 %) : à 9,5 %, le potentiel passe de +46 % à +9 %.
- Première correction incomplète : sans ★, Trisura restait proposée comme « presque ★ » (vu par Olivier). `choc` est maintenant exclu dans `proposable()`.
- Correction : `choc()` dans `actus.py`, pas de ★ après une chute de 20 % ou plus en une séance depuis moins de 120 jours.

**« Pas de DCF pour une banque » (remarqué par Olivier)**
- Ce qui était faux : les banques et assureurs recevaient une ★ sur deux méthodes seulement (comparables et analystes), sans aucun calcul de valeur propre. Elles ont pourtant des bénéfices.
- Correction : DCF sur les bénéfices versables (`banque.py`), obligatoire pour une ★ comme pour les autres titres.

**Seulement 95 des ≈ 215 titres du S&P/TSX étaient évalués (question d'Olivier)**
- Pourquoi : `univers_canada.py` était une liste de grandes capitalisations faite à la main.
- Correction : tout l'indice, FPI comprises. En relisant les nouvelles ★ : H&R (dividende +3 % seulement) et Richelieu (2 analystes) n'auraient pas dû en avoir. Deux garde-fous dans `verdict.py` : 4 analystes au moins, et pour une foncière le dividende et le cours / cash doivent confirmer.

**« Face à l'or » concluait sans preuve (remarqué par Olivier)**
- Ce qui était faux : le panneau affichait « prix normal » alors que le lien entre le cours et l'or n'est pas significatif (cointégration rejetée). L'évaluation ignorait aussi les réserves.
- Correction : sans lien prouvé, le panneau dit qu'on ne peut pas conclure (`orHtml()`) ; nouvelle évaluation par les réserves, les coûts et le prix de l'or (`docs/reserves.js`).

**Cause d'une chute « inconnue » alors que les titres la donnaient**
- Pourquoi : `CAUSES` (`synthese.py`) ne reconnaissait ni « lowering … forecast », ni « cuts output », ni « weaker … outlook » (Kinross, 24 septembre).
- Correction : motif élargi à la production et aux formes en -ing, testé sur les vrais titres ; `actus.py` VERSION 5.

**Kinross avait une ★ qui ne tenait pas (vérification demandée par Olivier)**
- Arithmétique du DCF : refaite à la main, juste (≈ +40 % contre +42 % affiché).
- Ce qui était faux : (1) le contrôle « indépendant » utilisait un β de 0,8 contre les actions mondiales, donc un coût de 7,6 % ; le risque propre à l'or n'y est pas. À 9,7 %, le flux moyen sur 3 ans donne −15 %, pas +22 %. (2) Les comparables prenaient le P/E de tout le secteur Matériaux (13,3) ; les mines et métaux sont autour de 11, donc environ +40 % et non +70 %. (3) Le cash-flow de départ (2,5 G$ US) est un haut de cycle : le T3 2026 ajusté donne 1,6 G$ par an.
- Correction : `controler()` garde le coût du capital le plus élevé pour les secteurs cycliques ; `industrie.py` compare mines et marchés financiers à leur propre métier (Goldman contre d'autres courtiers, pas contre Visa).
- Première version de la correction fausse : le groupe « Gold » de Yahoo inclut Franco-Nevada et Wheaton (P/E ≈ 30), ce qui donnait +100 % à Kinross. Repéré en relisant le résultat ; groupe = toutes les mines et métaux.
- Puis, à la demande d'Olivier : comparer l'or à l'or, pas à tous les métaux. Redevances exclues (`REDEVANCES`), six producteurs d'or ajoutés à `univers_canada.py` pour avoir assez de pairs.
- Garde-fous codés : `normaliser_cycle()` (DCF sur la moyenne de 3 ans au sommet du cycle) et deuxième recherche de la cause d'une chute (`actus.py`), car la baisse du 24 septembre (prévisions de production réduites) n'avait pas été expliquée.

**Un titre détenu plus cher que son secteur ne déclenchait rien**
- Pourquoi : la règle « jamais plus cher que son secteur » filtrait seulement les achats. Pour un titre détenu, l'app regardait le potentiel médian (≤ −10 %), qu'une cible d'analystes très optimiste suffit à faire remonter.
- Correction : section « À vendre ou alléger » de l'accueil (`docs/ventes.js`), avec montant, compte, impôt et effet chiffré.
- Repéré en testant : le premier essai proposait de racheter une action de Londres et une minière d'or dans des comptes canadiens. Le rachat est limité au Canada et aux CDR.
- Deuxième correction le même jour : le rachat visait seulement le Sharpe, donc le plan baissait le risque mais aussi le rendement. Il cherche maintenant d'abord moins de risque à rendement au moins égal, impôt déduit.

## 2026-12-24

**Une saisie de positions passait pour un changement de risque**
- Pourquoi : « ton risque est passé de … à … » comparait à un point de repère pris avant l'ajout de titres.
- Correction : le point de repère repart dès que les titres ou les quantités changent.

**« CGI » pouvait désigner deux titres**
- Pourquoi : l'app affichait « CGI » pour GIB-A.TO (services informatiques), alors que le symbole CGI à Toronto est Canadian General Investments, un fonds.
- Correction : le nom affiché est « CGI Inc. (symbole GIB.A) », et l'import vérifie que le prix payé correspond au cours du titre.

## 2026-12-23

**Le simulateur proposait d'acheter pour plus que l'argent disponible**
- Pourquoi : quand aucune liquidité n'était saisie, le mode « vendre » s'activait et restait enregistré, même après l'ajout d'argent. L'interrupteur était tout en bas, et les ventes nécessaires n'étaient pas dites (« au prorata »).
- Correction : le mode par défaut est « avec mon argent » à chaque fois, choix visible au-dessus du graphique. En mode vente, `ECO.financer()` utilise l'argent d'abord, puis désigne le titre à vendre et le montant.
- Aussi : « Recalibrer » pouvait vendre en entier un FNB mondial pour un gain qui dépend surtout de rendements estimés. Il vend maintenant au plus la moitié d'un titre.

**FNB large signalé comme une position trop concentrée**
- Pourquoi : l'alerte de concentration traitait un FNB comme une seule action.
- Correction : elle ne vise plus que les actions ; l'alerte sur le nombre de positions se tait quand les FNB font plus de la moitié.

**Graphique du portefeuille pris pour une projection, argent disponible invisible**
- Pourquoi : titre « sur 10 ans » alors que la série s'arrête au titre le plus récent, mois sans année sur l'axe, et l'argent disponible n'était ni dans le tableau ni dans le total.
- Correction : titre avec la vraie date de départ et une phrase d'explication, années sur l'axe, total du compte = titres + hors analyse + argent disponible, comparable à celui du courtier.

**CDR détenu traité comme une action en USD**
- Pourquoi : un titre détenu gardait sa devise d'origine ; un CDR est couvert contre le change, et 1 CDR n'est pas 1 action.
- Correction : bouton « C'est un CDR ? » et saisie par la valeur affichée. Le champ `cdr` de la position enlève l'effet de change.

**CVS proposée alors qu'elle venait d'annoncer sa scission**
- Pourquoi : la détection cherchait « spin-off » et « scission », pas « to break up » ni « separating ». Repérée en relisant l'accueil avant de livrer.
- Aussi : quand Google News refusait la recherche, l'événement déjà connu était oublié et l'étoile revenait. Il est maintenant gardé un an, et `EVT_CONNUS` (`verdict.py`) sert de filet.
- Correction : expressions ajoutées dans `actus.py`, avec un test. Un simple « stock split » ou une rumeur ne compte pas.

**Comparables jugés avec le mauvais ratio selon le métier**
- Pourquoi : le P/E d'une foncière est faussé par l'amortissement des immeubles, une banque se compare à ROE égal, un logiciel à croissance et marge égales.
- Correction : `industrie.py` choisit le multiple selon le métier.

**« Une baisse est une occasion » n'était pas vérifié**
- `signaux.py` : sur 10 ans, à risque de marché égal, acheter ce qui a beaucoup baissé n'a pas rapporté de façon significative. L'app le dit maintenant dans « Peut-on faire confiance aux prédictions ? ».

**Vue « Tous les comptes » : actions européennes proposées même sans compte qui y donne accès**
- Correction : l'Europe n'est permise dans cette vue que s'il existe un compte non enregistré (`regles()`).

**Presque aucune action jugée sous-évaluée (signalé par Olivier : « c'est sûr qu'il y en a »)**
- Constat : sur 797 actions, le potentiel médian du DCF était de −33 % et celui du DDM de −40 %, contre +15 % pour les analystes. Un modèle qui trouve presque tout surévalué est mal calibré.
- Pourquoi : prime de risque de 5 %, plus haute que la prime implicite de Damodaran (4,4 %) ; croissance finale de 2,5 % face à un taux sans risque de 5 % ; taux américain appliqué aux actions canadiennes et européennes ; DDM appliqué à des entreprises qui rendent l'argent surtout par des rachats. Ensuite, les tests empilés comptaient deux ou trois fois le même pessimisme (DCF, DCF inversé à 20 %, contrôle, DCF prudent), et le test « α passé négatif » refusait les titres justement parce qu'ils avaient baissé.
- Correction : hypothèses sourcées et par devise, DDM réservé aux entreprises qui distribuent au moins la moitié de leurs bénéfices, méthode des comparables ajoutée, règles ★ regroupées dans `verdict.py`. Garde-fous dans l'autre sens : β ajusté d'au moins 0,8, pas de croissance au-dessus du long terme pour l'énergie et les matériaux, DCF de plus de 150 % jamais utilisé.
- À surveiller : ces règles donnent plus de ★, ce qui ne prouve pas qu'elles sont meilleures. `memoire.py` le mesurera (première mesure à 13 semaines).

**« Risque » sans dire de quoi**
- Correction : axe, boutons et définition disent « variation de ton portefeuille par an ».

**L'optimiseur vendait l'international pour acheter du S&P 500**
- Pourquoi : le « marché » du MEDAF était le S&P 500. Un FNB mondial ou émergent avait donc un β plus bas, et un rendement attendu sous-estimé.
- Correction : référence = actions mondiales (XAW.TO). Le portefeuille simulé (surtout XEQT) passe de 6,7 à 7,4 % de rendement attendu et se retrouve presque sur la frontière.

**Page recalculée à chaque défilement sur téléphone**
- Pourquoi : la barre du navigateur change la hauteur de l'écran, ce qui relançait tous les calculs.
- Correction : recalcul seulement si la largeur change, et un seul calcul quand plusieurs fichiers arrivent.

**« Optimisé » sans dire combien acheter**
- Pourquoi : la liste des achats était tout en bas de la page, sans la part du portefeuille, et pouvait contenir des lignes minuscules (0,5 part).
- Correction : liste juste sous le graphique, avec montant, parts et % avant → après ; un nouveau titre pèse au moins 2 %.

**Kinross proposé alors qu'il ajoute du risque sans rendement**
- Pourquoi : le simulateur affichait tous les « presque ★ » sans regarder leur effet sur le portefeuille.
- Correction : `simPrep()` retire tout titre qui augmente le risque sans améliorer le Sharpe.

**Simulateur : presque que des FNB**
- Pourquoi : seules les ★ et 4 « presque » étaient montrées, et leur effet n'apparaissait qu'après les avoir cochées.
- Correction : groupe ○ (au moins deux tests ratés, affichés) et un point par titre sur le graphique, avec la droite « même Sharpe ».

**CGI et 57 autres actions canadiennes disparues des idées pendant la nuit**
- Pourquoi : Yahoo a limité les requêtes (429) pendant `valorisation.py` ; les titres sans réponse étaient supprimés en silence.
- Correction : `lire_tous()` redemande plus lentement les titres manquants (3 passages), puis `reprendre_anciens()` garde la dernière évaluation, datée, pendant 7 jours au plus.

**Plusieurs optimiseurs sur la même page**
- Pourquoi : « Proposition », « Placer tes liquidités » et « Tes trois leviers » utilisaient des règles différentes et pouvaient se contredire.
- Correction : un seul outil, le simulateur (`simOptimiser()`).

## 2026-12-22

**Pfizer présenté comme la seule ★ alors que son cash-flow est surestimé**
- Pourquoi : le `freeCashflow` résumé de Yahoo (13,0 G$) ne correspond pas aux comptes publiés (9,1 G$ en 2025). Le DCF de l'app partait de ce chiffre, sans vérification.
- Correction : contrôle avec les comptes annuels et les 4 derniers trimestres (`verification.py`) ; pas de ★ sans confirmation des deux.

**DCF rapide : rémunération en actions non déduite (Intuit et surtout les titres techno)**
- Pourquoi : `valeur_rapide()` prenait le FCF de Yahoo tel quel, alors que la fiche déduit la rémunération en actions. Ce coût est réel (dilution) : le DCF et le DCF inversé étaient gonflés. Trouvé en rendant le calcul visible, à la demande d'Olivier.
- Correction : `verification.py` la déduit (`deduire_sbc()`) pour les titres contrôlés, et refait tout le DCF à partir des comptes déposés à la SEC. Contrôle sous +10 % = pas de ★.

**Test « méthodes qui se contredisent » trop sévère (Intuit)**
- Pourquoi : un écart de plus de 50 points faisait perdre la ★ même quand toutes les méthodes étaient nettement positives (Intuit : DCF +93 %, analystes +29 %). C'est un désaccord sur l'ampleur, pas sur le sens. Remarque d'Olivier.
- Correction : `coherent()` retiré. La méthode la plus basse, avec un DCF prudent, doit rester à +10 % ou plus (`potPrudent()`) : Charter (analystes −4 %) et Imperial Brands (+5 %) restent refusés.
- Ajout : nombre d'analystes, fourchette de leurs cibles et cabinets (`detail_analystes()`, `cabinets()`).

**Deux panneaux se contredisaient**
- « Rejoindre la frontière » donnait des poids sans garde-fous (21 % dans une seule action) alors que la « Proposition » plafonne à 10 % : panneau retiré.
- « Pistes pour diversifier » affichait le rendement passé (11 %) comme « espéré », à côté d'un rendement attendu de 7 % ailleurs : renommé « rendement passé ».

**« Meilleures idées » montrait des titres qui rataient les tests**
- Exemples : Alphabet (plus cher que son secteur), Celestica (+91 %) et Oracle (+75 %) sur la seule cible des analystes, présentée comme « DCF, dividendes, analystes ».
- Pourquoi : la liste était triée par gain de Sharpe, et le filtre ★ ne servait qu'à changer le verdict. Un potentiel fondé sur une seule méthode entrait aussi dans le rendement attendu (+18 pts par an pour Celestica).
- Correction : `proposable()` filtre toutes les listes ; le panneau ne montre que les ★, puis les « presque ★ » avec le test raté ; `potCalcul()` vaut 0 avec une seule méthode ; les méthodes utilisées sont nommées.

**Sociétés canadiennes qui publient en dollars US : pas de DCF**
- Exemples : Barrick, Kinross, Celestica, TFI, Couche-Tard, Nutrien.
- Pourquoi : le FCF (USD) n'était pas comparé à une capitalisation en CAD, donc ces titres n'avaient qu'une méthode.
- Correction : `taux_change()` convertit le FCF ; la décote de ces titres n'utilise que les P/E, car Yahoo mélange les devises dans les autres ratios. Vaut aussi pour l'Europe.

**CDR traités comme des actions en dollars US**
- Exemple : TJX (CDR) proposé pour réduire l'exposition au dollar canadien. Un CDR est couvert contre le change : il ne peut pas jouer ce rôle.
- Pourquoi : les rendements venaient de l'action américaine convertie en CAD, donc avec l'effet du dollar US. Volatilité, corrélations et β de change des CDR étaient faux (Pfizer compris).
- Correction : `deviseA()` : une action proposée en CDR est traitée comme un titre en CAD (rendement local). Le coût de la couverture n'est pas modélisé.

**Couvertures de facteur trop chères ou fragiles**
- Exemple : Telus proposé contre le risque de marché (β −0,25 dans la régression à 15 facteurs, −1 pt de rendement attendu).
- Correction : contre le marché, FNB seulement ; ailleurs, pas d'action jugée surévaluée ; au plus 0,6 pt de rendement attendu perdu. Repris dans « Tes trois leviers ».

**Plus aucune idée pour monter le rendement après avoir écarté New York**
- Pourquoi : (1) l'app n'évaluait aucune action canadienne ; (2) les ★ étaient cherchées parmi les 8 premières idées seulement, avant le filtre : une ★ achetable (Pfizer, CDR) restait cachée derrière des titres non ★.
- Correction : `univers_canada.py` (≈ 80 actions du TSX, évaluées et avec cours) ; ★ cherchées dans toute la liste (`toutes` dans `pistes()`) ; bloc « Tes deux leviers » (`leviers()`).
- Résultat du 22 décembre, relu à la main : aucune action canadienne n'a la ★. Les plus proches : CGI (DCF +86 %, analystes +6,5 % : méthodes en désaccord), BCE (DDM −1 %), Linamar (DCF +152 %, écarté), WSP (DCF inversé trop faible).

**Un titre ajouté au portefeuille était encore proposé à l'achat**
- Pourquoi : l'onglet Économétrie gardait sa liste de titres enregistrée (`opt.t`) et ne relisait le portefeuille qu'au changement de compte. Le nouveau titre restait une « idée » à 0 %, et tous les calculs partaient de l'ancien portefeuille.
- Correction : `rendu()` compare les titres détenus à la dernière liste vue (`opt.detenus[compte]`) : achats ajoutés, ventes retirées.

**Salesforce (CRM) ★ avec un rendement attendu de 25 % par an**
- Pourquoi : le DCF projetait 13,4 % de croissance (`g0` = dernière croissance trimestrielle des revenus chez Yahoo, acquisitions comprises) alors que les flux venaient d'être révisés à la baisse. Le potentiel central (+76 %) entrait tel quel dans le rendement attendu (+15 pts par an).
- Correction (`docs/econometrie.js`) : `potPrudent()` = la plus basse des méthodes, avec le DCF refait en croissance ÷ 2 (5 % au plus) et Ke + 1 pt (`ECO.dcfPrudent()`, testé contre `facteur()` de `valorisation.py`). `potCalcul()` l'utilise dans tous les rendements attendus. ★ seulement si le potentiel prudent est ≥ 10 % et si la base du DCF n'est pas « revision » (flux passés et prévisions en désaccord de plus de 25 %).
- Effet : CRM (DCF +94 % → +25 %), Orange, Vinci, Gartner, Mapfre, BNP, Hormel, Edison, LyondellBasell et Pernod Ricard perdent la ★. Restent avant la validation économétrique : ELV, DVA, MBG.DE, ZBH, ACA.PA, SAN.PA, PFE.

**Actions européennes proposées dans le CELIAPP**
- Pourquoi : les idées ne tenaient pas compte du courtier ; Wealthsimple ne donne pas accès aux bourses européennes.
- Correction : `achetable()` : dans les comptes CELIAPP, CELI et REER, seulement les titres cotés au Canada ou aux États-Unis.

**« Choisis ton β marché » : β du portefeuille et β des titres calculés différemment**
- Pourquoi : le β de départ venait de la régression à plusieurs facteurs (0,97 sur le portefeuille de test) alors que celui des titres venait de la régression simple (MEDAF). Le vrai β simple était 0,78 : les parts proposées étaient trop élevées (ex. HYG 56 % pour viser 0,6).
- Correction : régression simple des deux côtés dans `sensibilites()`.
- Leçon : ne jamais combiner un coefficient d'APT et un β MEDAF dans la même formule.

**« β » mesuré contre le portefeuille au lieu du marché (graphiques 2D et 3D « Où chaque idée t'emmène »)**
- Pourquoi : le graphique utilisait covariance(titre, portefeuille) ÷ variance du portefeuille. Le calcul était juste, mais ce n'est pas ce qu'on appelle le β (MEDAF : contre le marché), et il contredisait les autres panneaux.
- Correction : β marché (`ECO.mco` contre l'indice de référence) partout ; corrélation affichée = corrélation avec le marché.
- Leçon : « β » sans précision = β marché. L'effet d'un titre sur le risque du portefeuille se lit sur la flèche (Δ volatilité), pas avec un second β.

## 2026-12-21 (revue titre par titre des ★)

Revue à la main des 37 titres qui passaient les filtres ★ (données du relevé du 21 décembre). Quatre défauts systématiques :

**DDM calculé pour des sociétés qui versent un dividende symbolique**
- Exemples : Salesforce −83 %, General Motors −92 %, Elevance −63 %, Intuit −71 %, Zimmer −81 %.
- Pourquoi : une société qui rend son cash par des rachats d'actions a une valeur DDM très basse. Ce « −80 % » comptait comme une voix et faussait la médiane (ou la rendait aléatoire avec deux voix).
- Correction : DDM seulement si le rendement du dividende atteint 2 % (`DDM_RDT_MIN`, `modeles_valeur()`). Test dans `test_modeles_fcff_fcfe_ddm`.

**FCFE « rapide » supérieur à +100 % pris au sérieux**
- Exemples : Charter +122 %, CVS +118 %, T-Mobile +118 %, Fidelity National +321 %, LyondellBasell +204 %, Sanofi +156 %.
- Pourquoi : le FCF Yahoo d'un seul exercice, projeté avec la croissance du BPA, explose quand l'exercice est exceptionnel (cession, fonds de roulement, investissements reportés) ou quand la dette est forte.
- Correction : les valeurs au-delà de +100 % sont écartées (au lieu de +150 %) dans `valeur_rapide()` et `potRobuste()`.

**Méthodes qui se contredisent**
- Exemples : Charter (DCF +122 %, analystes −4 %), Imperial Brands (DDM +54 %, analystes +5 %).
- Correction : `coherent()` dans `docs/econometrie.js` : pas de ★ si les méthodes retenues s'écartent de plus de 50 points.

Résultat après le relevé recalculé : 19 titres passent les filtres (contre 37). Ils sont tous relus à la main dans la conversation du 21 décembre. Charter, SanDisk, CVS, T-Mobile, Fidelity National et Imperial Brands sortent. Edison International (risque juridique lié aux incendies) et Pernod Ricard (une méthode négative) passent les filtres mais restent à surveiller.

**P/E anormalement bas**
- Exemples : SanDisk 2,6× (sommet du cycle de la mémoire), Charter 3,9×, Fidelity National 4,6× (plus-value de cession).
- Pourquoi : un P/E sous 5 vient presque toujours d'un bénéfice exceptionnel, qui ne se répétera pas.
- Correction : `peNormal()` : pas de ★ si le P/E est inférieur à 5.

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
