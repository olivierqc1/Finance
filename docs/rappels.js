// Rappels d'économétrie de la page « Modèle » : une définition courte, puis la lecture du chiffre affiché.
// RAPPELS(x) reçoit les valeurs déjà mises en forme par modele.js et rend [{ g: groupe, l: [[titre, définition, lecture]] }].
const RAPPELS = (x, es) => es ? [
  { g: 'La tabla, columna por columna', l: [
    ['Coeficiente (coef.)', 'Cuánto cambia el rendimiento de la semana cuando el factor sube un punto y los demás no se mueven.', `Tu coeficiente de «marche» es ${x.bm}: si el mercado sube un 1 %, con los demás factores quietos, se mueve alrededor de un ${x.bm} %.`],
    ['Error típico (err.típ.)', 'La incertidumbre del coeficiente. El valor verdadero está, con un 95 % de confianza, a unos dos errores típicos.', `Para «marche»: entre ${x.icb} y ${x.ich}.`],
    ['Estadístico t', 'Coeficiente dividido por su error típico: a cuántos errores típicos de cero está. Por encima de 2 en valor absoluto, el efecto es significativo al 5 %.', `Aquí «marche» tiene un t de ${x.tm}.`],
    ['Valor p y estrellas', 'Si el efecto verdadero fuera cero, la probabilidad de ver un t al menos así de grande. No es la probabilidad de que el modelo sea falso.', x.nf ? `Con ${x.nf} factores probados al 5 %, se esperan unos ${x.faux} falsos positivos por puro azar. ${x.solides ? `Resisten una corrección estricta (Bonferroni): ${x.solides}.` : 'Aparte del mercado, ninguno resiste una corrección estricta (Bonferroni).'}${x.fragiles ? ` Frágiles: ${x.fragiles}.` : ''}` : ''],
    ['Constante (const) o α', 'Lo que gana de media por semana sin que lo explique ningún factor. Es el «alfa».', `Aquí ${x.a} al año, p = ${x.pa}: ${x.asig ? 'significativo.' : 'no se distingue de cero.'}`],
    ['HAC (Newey-West)', 'Corrige los errores típicos cuando la volatilidad cambia o las semanas están relacionadas. Los coeficientes no cambian, solo su precisión.', 'Es la opción prudente en finanzas; por eso sale por defecto.']] },
  { g: 'La calidad del modelo', l: [
    ['R² y R² ajustado', 'Parte de los movimientos que explica el modelo. El ajustado penaliza los factores inútiles: úsalo para comparar modelos.', `El modelo explica el ${x.r2} % de los movimientos (${x.r2a} % ajustado). El resto es propio.`],
    ['F y su valor p', 'Prueba todos los factores a la vez. H₀: ninguno sirve.', `p ${x.pF}: ${x.Fsig ? 'al menos un factor cuenta.' : 'nada prueba que los factores sirvan.'}`],
    ['Desviación típica de la regresión', 'Tamaño habitual del error del modelo en una semana. La suma de cuadrados de los residuos mide lo mismo, sin dividir.', `Se equivoca normalmente en ± ${x.ser} por semana, frente a ± ${x.sy} de variación total.`],
    ['Log-L, Akaike, Schwarz, Hannan-Quinn', 'Sirven solo para comparar dos modelos con los mismos datos. Más bajo es mejor (al revés para Log-L). Schwarz es el que más castiga los factores de más.', `Schwarz: ${x.bic1} solo con el mercado, ${x.bicT} con todos los factores. Prefiere ${x.bicMieux ? 'el modelo completo' : 'el modelo simple'}.`],
    ['rho y Durbin-Watson', '¿El error de una semana anuncia el de la siguiente? DW cerca de 2 y rho cerca de 0: no. Muy por debajo de 2: autocorrelación positiva.', `DW = ${x.dw}, rho = ${x.rho}: ${x.dwok ? 'nada preocupante.' : 'hay señales; conserva HAC y mira Breusch-Godfrey.'}`]] },
  { g: 'Las pruebas', l: [
    ['Cómo leer cualquier prueba', 'Cada una parte de una H₀ «todo va bien». p por debajo del 5 %: se rechaza y sale ⚠. Por encima: no se ha encontrado ningún problema, lo que no prueba que no exista.', ''],
    ['Jarque-Bera', 'Compara la asimetría y las colas de los errores con las de una ley normal.', 'Casi siempre falla en bolsa: los grandes choques son más frecuentes. Con muchas semanas, los t siguen siendo utilizables.'],
    ['Breusch-Pagan', '¿El tamaño de los errores depende de los factores? Es la heterocedasticidad.', 'Si falla, los errores típicos clásicos engañan: usa HAC.'],
    ['Breusch-Godfrey', 'Como Durbin-Watson, pero mira cuatro semanas atrás en vez de una.', 'Si falla: usa HAC.'],
    ['ARCH', '¿Las semanas agitadas vienen juntas?', 'Si falla, tu riesgo de hoy puede ser mayor o menor que la media mostrada.'],
    ['RESET', 'Añade el cuadrado y el cubo de lo previsto. Si ayudan, una recta no basta.', 'Si falla, las β son una aproximación.'],
    ['Chow', 'Estima el modelo en cada mitad del periodo y compara.', 'Si falla, los coeficientes han cambiado: mira la β móvil de 52 semanas.'],
    ['VIF', 'Mide cuánto se parecen los factores entre sí.', 'Por encima de 10, el modelo no sabe a cuál atribuir el efecto: errores típicos grandes y signos inestables.']] },
  ...(x.or ? [{ g: 'La prueba frente al oro', l: [
    ['Puntuación z', 'La diferencia de hoy dividida por su tamaño habitual. Entre −1 y 1: normal. Más allá de 2: raro.', `Aquí z = ${x.or.z}.`],
    ['Cointegración (Engle-Granger)', 'Dos precios pueden alejarse al azar para siempre, o estar unidos por una goma elástica. H₀: no hay goma. Ojo, es al revés que las otras pruebas: hace falta un t muy negativo para concluir que hay relación.', `t = ${x.or.t}, umbral ${x.or.c}: ${x.or.lie ? 'hay una goma.' : 'ninguna goma demostrada, así que un descuento no basta para comprar.'}`]] }] : []),
] : [
  { g: 'Le tableau, colonne par colonne', l: [
    ['Coefficient (coef.)', 'De combien bouge le rendement de la semaine quand le facteur monte d’un point et que les autres ne bougent pas.', `Ton coefficient « marche » est ${x.bm} : si le marché monte de 1 %, les autres facteurs restant fixes, ça bouge d’environ ${x.bm} %.`],
    ['Écart-type (éc.-type)', 'L’incertitude du coefficient. La vraie valeur se trouve, avec 95 % de confiance, à environ deux écarts-types.', `Pour « marche » : entre ${x.icb} et ${x.ich}.`],
    ['Statistique t', 'Le coefficient divisé par son écart-type : à combien d’écarts-types de zéro il se trouve. Au-delà de 2 en valeur absolue, l’effet est significatif à 5 %.', `Ici, « marche » a un t de ${x.tm}.`],
    ['Valeur p et étoiles', 'Si le vrai effet était nul, la probabilité de voir un t au moins aussi grand. Ce n’est pas la probabilité que le modèle soit faux.', x.nf ? `Avec ${x.nf} facteurs testés à 5 %, on attend environ ${x.faux} faux positif par pur hasard. ${x.solides ? `Résistent à une correction stricte (Bonferroni) : ${x.solides}.` : 'À part le marché, aucun ne résiste à une correction stricte (Bonferroni).'}${x.fragiles ? ` Fragiles : ${x.fragiles}.` : ''}` : ''],
    ['Constante (const), ou α', 'Ce qui est gagné en moyenne chaque semaine sans être expliqué par un facteur. C’est l’« alpha ».', `Ici ${x.a} par an, p = ${x.pa} : ${x.asig ? 'significatif.' : 'impossible à distinguer de zéro.'}`],
    ['HAC (Newey-West)', 'Corrige les écarts-types quand la volatilité change ou que les semaines sont liées entre elles. Les coefficients ne changent pas, seulement leur précision.', 'C’est le choix prudent en finance, donc celui par défaut.']] },
  { g: 'La qualité du modèle', l: [
    ['R² et R² ajusté', 'La part des mouvements que le modèle explique. L’ajusté pénalise les facteurs inutiles : c’est lui qu’on compare entre deux modèles.', `Le modèle explique ${x.r2} % des mouvements (${x.r2a} % ajusté). Le reste est propre au titre ou au portefeuille.`],
    ['F et sa valeur p', 'Teste tous les facteurs ensemble. H₀ : aucun ne sert.', `p ${x.pF} : ${x.Fsig ? 'au moins un facteur compte.' : 'rien ne prouve que les facteurs servent.'}`],
    ['Écart-type de la régression', 'La taille habituelle de l’erreur du modèle en une semaine. La somme des carrés des résidus mesure la même chose, sans diviser.', `Il se trompe en général de ± ${x.ser} par semaine, contre ± ${x.sy} de variation totale.`],
    ['Log-L, Akaike, Schwarz, Hannan-Quinn', 'Ils servent seulement à comparer deux modèles sur les mêmes données. Plus bas = mieux (l’inverse pour Log-L). Schwarz punit le plus les facteurs en trop.', `Schwarz : ${x.bic1} avec le marché seul, ${x.bicT} avec tous les facteurs. Il préfère ${x.bicMieux ? 'le modèle complet' : 'le modèle simple'}.`],
    ['rho et Durbin-Watson', 'L’erreur d’une semaine annonce-t-elle la suivante ? DW près de 2 et rho près de 0 : non. DW nettement sous 2 : autocorrélation positive.', `DW = ${x.dw}, rho = ${x.rho} : ${x.dwok ? 'rien d’inquiétant.' : 'il y a des signes ; garde HAC et regarde Breusch-Godfrey.'}`]] },
  { g: 'Les tests', l: [
    ['Lire n’importe quel test', 'Chacun part d’une H₀ « tout va bien ». p sous 5 % : on la rejette, et tu vois ⚠. Au-dessus : aucun problème détecté, ce qui ne prouve pas qu’il n’y en a pas.', ''],
    ['Jarque-Bera', 'Compare l’asymétrie et les queues des erreurs à celles d’une loi normale.', 'Il échoue presque toujours en bourse, car les gros chocs y sont plus fréquents. Avec beaucoup de semaines, les t restent utilisables.'],
    ['Breusch-Pagan', 'La taille des erreurs dépend-elle des facteurs ? C’est l’hétéroscédasticité.', 'S’il échoue, les écarts-types classiques trompent : utilise HAC.'],
    ['Breusch-Godfrey', 'Comme Durbin-Watson, mais il regarde quatre semaines en arrière au lieu d’une.', 'S’il échoue : utilise HAC.'],
    ['ARCH', 'Les semaines agitées arrivent-elles groupées ?', 'S’il échoue, ton risque d’aujourd’hui peut être plus haut ou plus bas que la moyenne affichée.'],
    ['RESET', 'Ajoute le carré et le cube de la prévision. S’ils aident, une droite ne suffit pas.', 'S’il échoue, les β sont une approximation.'],
    ['Chow', 'Estime le modèle sur chaque moitié de la période, puis compare.', 'S’il échoue, les coefficients ont changé : regarde le β glissant sur 52 semaines.'],
    ['VIF', 'Mesure à quel point les facteurs se ressemblent.', 'Au-delà de 10, le modèle ne sait plus auquel attribuer l’effet : gros écarts-types et signes instables.']] },
  ...(x.or ? [{ g: 'Le test face à l’or', l: [
    ['Score z', 'L’écart d’aujourd’hui divisé par sa taille habituelle. Entre −1 et 1 : banal. Au-delà de 2 : rare.', `Ici z = ${x.or.z}.`],
    ['Cointégration (Engle-Granger)', 'Deux cours peuvent s’éloigner au hasard pour toujours, ou être tenus par un élastique. H₀ : pas d’élastique. Attention, ici c’est l’inverse des autres tests : il faut un t très négatif pour conclure à un lien.', `t = ${x.or.t}, seuil ${x.or.c} : ${x.or.lie ? 'il y a un élastique.' : 'aucun élastique prouvé, donc un rabais ne suffit pas pour acheter.'}`]] }] : []),
];
