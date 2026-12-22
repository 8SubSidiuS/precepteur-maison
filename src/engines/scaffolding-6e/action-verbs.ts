/**
 * Les verbes de consigne d'un énoncé de 6e, partagés par le découpeur de devoirs (une étape par consigne) et par l'indice
 * de charge du support (TCLI) : les deux comptent les mêmes consignes, l'aperçu parent ne contredit plus le découpage.
 * Aucun import d'autre moteur que les outils d'expressions de `regexp-at` (eux-mêmes sans import) : ce module est une donnée, il peut être chargé de partout sans cycle.
 */

import { lazily, nextIndex, stickyMatchAt, stickyTestAt } from './regexp-at';
import { compileVerbWords } from './verb-words';

/**
 * Les consignes des autres matières que les maths (français, anglais, histoire-géo, SVT) : « Conjugue… », « Traduis… »,
 * « Observe… ». Chaque verbe est écrit avec ses seules formes de consigne (impératif, infinitif, « vous »), jamais en radical
 * ouvert : « traduction », « observation » ou « accord » ne sont pas des consignes.
 */
const CONSIGNES_DES_AUTRES_MATIERES =
  'exprime|exprimer|exprimez|conjugue|conjuguer|conjuguez|transforme|transformer|transformez|réécris|reecris|réécrivez|reecrivez' +
  '|traduis|traduisez|observe|observer|observez|nomme|nommer|nommez|localise|localiser|localisez|situe|situer|situez' +
  '|repère|repere|repérer|reperer|repérez|reperez|représente|represente|représenter|representer|représentez|representez' +
  '|ajoute|ajouter|ajoutez|écoute|ecoute|écouter|ecouter|écoutez|ecoutez|raconte|raconter|racontez|mets|mettez' +
  '|accorde|accorder|accordez|remplace|remplacer|remplacez|utilise|utiliser|utilisez|effectue|effectuer|effectuez' +
  '|multiplie|multiplier|multipliez|divise|diviser|divisez|applique|appliquer|appliquez|prouve|prouver|prouvez' +
  '|reformule|reformuler|reformulez|résume|resume|résumer|resumer|résumez|resumez|imagine|imaginer|imaginez' +
  '|invente|inventer|inventez|colorie|colorier|coloriez|encadre|encadrer|encadrez|reproduis|reproduisez' +
  '|décompose|decompose|décomposer|decomposer|décomposez|decomposez' +
  '|schématise|schematise|schématiser|schematiser|schématisez|schematisez|légende|legende|légender|legender|légendez|legendez' +
  '|annote|annoter|annotez|relis|relisez|barre|barrer|barrez|regarde|regarder|regardez|emploie|employer|employez' +
  '|retrouve|retrouver|retrouvez|corrige|corriger|corrigez|analys(?:e(?!\\s+(?:(?:de\\s+la|du)(?![\\p{L}])|de\\s+l[’\']|d[’\']))|er|ez)|commente|commenter|commentez';

/** Les verbes de consigne (impératif, infinitif, « vous »), sans bornes : à entourer de `(?<![\p{L}])(…)(?![\p{L}])`. */
export const ACTION_VERB_SOURCE =
  // Chaque verbe n'est écrit qu'avec ses formes de consigne (impératif, infinitif, « vous »), jamais en radical ouvert : « conclusion »,
  // « justification », « rédigé », « expliqué », « calculette » ou « traces » ne sont pas des consignes.
  'calcul(?:e|er|ez)|d[ée]duis(?:ez)?|justifi(?:e|er|ez)|expliqu(?:e|er|ez)|(?:relèv|relev)(?:e|er|ez)|cit(?:e|er|ez)|compar(?:e|er|ez)' +
  '|convert(?:is|ir|issez)|trouv(?:e|er|ez)|identifi(?:e|er|ez)|r[ée]dig(?:e|er|ez)|compl[èe]te|trac(?:e|er|ez)|mesur(?:e(?!\\s+(?:(?:de\\s+la|du|des)(?![\\p{L}])|de\\s+l[’\']|d[’\']))|er|ez)' +
  '|conclu(?:s|re|ez)|pr[ée]cis(?:e|er|ez)' +
  '|simplifie|résous|resous|additionne|soustrais|arrondis|ordonne|vérifie|verifie|détermine|determine|construis|dessine|décris|decris|définis|definis|démontre|demontre|écris|ecris|' +
  CONSIGNES_DES_AUTRES_MATIERES;

/**
 * Ce qui suit un verbe qui est aussi un nom (« Plante un haricot », « Porte ton cahier », « Lance deux dés » contre « Plante verte », « Porte ouverte », « Date limite ») :
 * le verbe n'est une consigne que devant son complément (ou avec son pronom : « Mélange-les »).
 */
const COMPLEMENT_MOTS =
  "le|la|les|un|une|des|ton|ta|tes|mon|ma|mes|ce|cet|cette|ces|chaque|tous|toutes|tout|toute|ses|son|sa|leur|leurs|y|en|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|plusieurs|quelques";
/**
 * Le complément d'un verbe qui est aussi un nom : un mot (« le », « chaque »…) ou l'article élidé devant une voyelle (« l'autorisation », « l'exercice » : le « l' » colle son nom,
 * il n'est pas suivi d'une frontière de mot comme « le »). Sans cela « Signe l'autorisation », « Continue l'exercice » ou « Porte l'équerre » n'étaient pas des consignes.
 */
const COMPLEMENT_COMMUN = `(?:${COMPLEMENT_MOTS})(?![\\p{L}\\d])|l[’'](?=\\p{L})`;
/** Les verbes qui se prennent aussi pour des noms, avec un « du » ou un « de la » derrière (« Verse du sel », « Mange de la soupe », « Lave le linge »). */
// (« Mélange avec une cuillère », « Nage pendant dix minutes », « Remue doucement » : un verbe suivi de sa manière ou de sa durée est une consigne comme devant un complément.)
const AVEC_SON_COMPLEMENT = `(?=\\s+(?:${COMPLEMENT_COMMUN}|\\d+(?![\\p{L}\\d])|(?:du|de\\s+la|avec|bien|doucement|lentement|rapidement|fort|ensemble|pendant|jusqu[’']?[àa]u?)(?![\\p{L}\\d])|de\\s+l[’'](?=\\p{L}))|-(?:les?|la|y|en|toi)(?![\\p{L}]))`;
/** Les noms plus fréquents que le verbe en tête de phrase : « Programme de la semaine », « Cours de maths », « Date du contrôle » ne sont pas des consignes. */
const AVEC_UN_VRAI_COMPLEMENT = `(?=\\s+(?:${COMPLEMENT_COMMUN})|-(?:les?|la|y|en|toi)(?![\\p{L}]))`;
/** Les consignes de la maison, des arts, de la musique, de l'EPS, de la technologie et des sciences que les listes ne connaissaient pas. */
const CONSIGNES_DU_QUOTIDIEN_AU_TU =
  'm[ée]morise|r[ée]cite|r[ée]p[èe]te|trie|num[ée]rote|surligne|gradue|ponctue|cartographie|exp[ée]rimente|arrose|cultive|ramasse|chronom[èe]tre|d[ée]monte|improvise|accompagne|fredonne' +
  '|attache|enfile|envoie|transmets|t[ée]l[ée]charge|imprime|scanne|d[ée]pose|emprunte|oublie|raye|biffe|planifie|interviewe|r[ée]pare|[ée]teins|dissous|encercle|entra[îi]ne-toi|exerce-toi|munis-toi|procure-toi|sors(?=\\s+(?:l[’\']|(?:le|la|les|ton|ta|tes|un|une|ses|ce|cet|cette|ces|ta)(?![\\p{L}])))|am[èe]ne|emm[èe]ne|viens(?=\\s+(?:avec|en|[àa]\\s|muni|[ée]quip[ée]|habill[ée]|accompagn[ée])(?![\\p{L}]))|quadrille|chauffe|sculpte|t[eé]ins' +
  `|(?:monte|verse|tape|m[ée]lange|frappe|lance|saute|ferme|lave|mange|nage|dors|allume|croque|s[èe]me)${AVEC_SON_COMPLEMENT}` +
  // Les gestes d'un TP de sciences ou de technologie, d'un atelier d'arts ou de musique : « Réalise le circuit puis dévisse une lampe », « Agite le tube », « Installe le logiciel ».
  // (Les noms qui s'écrivent pareil — la pousse, la tire, la scie, la soude, le câble, la clique — ne comptent que devant leur complément ; « clique » et « appuie » devant « sur ».)
  '|d[ée]visse|visse|d[ée]branche|refroidis|agite|plonge|immerge|perce|modifie|d[ée]sactive|installe|simule|confronte|fa[çc]onne|rejoue|r[ée]{1,2}coute|visionne|recommence|mouille|go[ûu]te|[ée]crase|allonge|soul[èe]ve|imite|varie|saisis' +
  `|(?:pousse|tire|active|sauvegarde|ponce|scie|soude|c[âa]ble|l[âa]che)${AVEC_SON_COMPLEMENT}` +
  '|(?:clique|appuie)(?=\\s+sur(?![\\p{L}]))' +
  // Les gestes d'un atelier ou d'un TP que les listes ne connaissaient pas : « Retourne le haut de la bouteille dans le bas », « Tourne la page », « Attends 5 minutes », « Mène la perpendiculaire »,
  // « Aligne les points ». (Les mots qui sont aussi des noms — la règle, le titre, la passe, la touche, la serre, la marche — ne comptent que devant leur complément.)
  // (Tous ne comptent que devant leur complément : « le robot avance puis tourne de 90 degrés », « la balle monte puis arrête sa course » décrivent, ils ne donnent pas d'ordre.)
  `|(?:retourne|tourne|pivote|secoue|d[ée]chire|froisse|noue|attrape|grimpe|siffle|inspire|respire|[ée]tire|l[èe]ve|ajuste|d[ée]marre|arr[êe]te|renomme|superpose|juxtapose|estompe|d[ée]core|dore|garnis|compile|attends|dispose|aligne|empile|croise|tends|m[èe]ne|[ée]claire|introduis|desserre|vise|hume|scotche|cloue|dribble|shoote` +
  `|tiens|souffle|calibre|relance|passe|vide|fixe|glisse|serre|r[èe]gle|titre|touche|marche|baisse|rampe|p[ée]dale|claque|roule|rature|punaise|rame|lime)${AVEC_SON_COMPLEMENT}` +
  '|attends(?=\\s+qu(?:e|[’\'])(?![\\p{L}]))' +
  // La cuisine et le bricolage d'un atelier : « Épluche les pommes », « Laisse reposer la pâte », « Fais cuire 10 minutes ». (« râpe », « hache », « rince », « sers » ne comptent que devant leur complément.)
  '|[ée]pluche|[ée]tale|p[ée]tris|fouette|enfourne|saupoudre|remue|malaxe|[ée]mince|[ée]goutte|p[èe]le' +
  `|(?:r[âa]pe|hache|rince|sers)${AVEC_SON_COMPLEMENT}` +
  '|laisse(?=\\s+(?:reposer|s[ée]cher|refroidir|cuire|mijoter|bouillir|tremper|infuser|agir|d[ée]canter|gonfler|lever|durcir)(?![\\p{L}]))|fais(?=\\s+(?:cuire|bouillir|chauffer|fondre|griller|revenir|mijoter|dorer|reposer|s[ée]cher|refroidir)(?![\\p{L}]))' +
  // « Cours 15 minutes sans t'arrêter » (courir) : « cours » est aussi la leçon (« Cours 3 : les fractions »), il ne compte que devant une durée ou une distance.
  '|cours(?=\\s+\\d+\\s*(?:min(?:utes?)?|h|heures?|km|m|m[èe]tres?|tours?|fois)(?![\\p{L}]))' +
  `|(?:date|plante|porte|programme|branche|filtre|gomme|cours|bois|cadre|ombre|mod[èe]le|esquisse|r[ée]colte|photographie|agrafe|photocopie|cerne)${AVEC_UN_VRAI_COMPLEMENT}`;
const CONSIGNES_DU_QUOTIDIEN_A_L_INFINITIF =
  'm[ée]moriser|r[ée]citer|r[ée]p[ée]ter|trier|num[ée]roter|surligner|graduer|quadriller|ponctuer|dater|cartographier|exp[ée]rimenter|semer|arroser|planter|cultiver|ramasser|r[ée]colter' +
  '|photographier|chronom[ée]trer|monter|d[ée]monter|programmer|brancher|esquisser|verser|m[ée]langer|chauffer|filtrer|croquer|sculpter|modeler|ombrer|cadrer|gommer|frapper|taper|improviser' +
  '|accompagner|fredonner|attacher|boire|manger|dormir|laver|porter|enfiler|nager|courir|sauter|lancer|envoyer|transmettre|t[ée]l[ée]charger|imprimer|scanner|d[ée]poser|photocopier|agrafer' +
  '|emprunter|oublier|rayer|biffer|planifier|interviewer|coller|d[ée]couper|partager|entra[îi]ner|r[ée]parer|[ée]teindre|allumer|fermer|encercler|cerner|grouper|teindre|r[ée]fl[ée]chir' +
  // (« s entrainer » : un parent qui tape vite oublie l'apostrophe.)
  "|s(?:['’]\\s*|\\s+)entra[îi]ner|s(?:['’]\\s*|\\s+)exercer|s(?:['’]\\s*|\\s+)organiser|s(?:['’]\\s*|\\s+)[ée]chauffer|se\\s+pr[ée]parer|se\\s+renseigner|se\\s+documenter|se\\s+rappeler|se\\s+relire|se\\s+r[ée]p[ée]ter|se\\s+munir|se\\s+procurer|se\\s+mettre(?=\\s+(?:d['’]accord|en|au|par)(?![\\p{L}]))|se\\s+retrouver|se\\s+r[ée]partir|se\\s+connecter|se\\s+rendre|se\\s+concerter|se\\s+coordonner|se\\s+contacter|s(?:['’]\\s*|\\s+)(?:inscrire|assurer|informer)|amener|emmener|s['’]habiller|se\\s+changer|sortir(?=\\s+(?:l[’']|(?:le|la|les|son|sa|ses|ton|ta|tes|un|une)(?![\\p{L}])))" +
  // « Venir avec sa tenue de sport », « Venir en tenue de rechange » : « venir » n'est une consigne que devant sa précision (« Venir de Paris » n'en est pas une).
  "|venir(?=\\s+(?:avec|en|[àa]\\s|muni|[ée]quip[ée]|habill[ée]|accompagn[ée])(?![\\p{L}]))" +
  // « La poésie, il faut la savoir par cœur » : « savoir » n'est une consigne que suivi de « par cœur ».
  "|savoir(?=\\s+(?:[\\p{L}'’-]+\\s+){0,3}par\\s+c(?:œ|oe)ur)";
const CONSIGNES_DU_QUOTIDIEN_AU_VOUS =
  'm[ée]morisez|r[ée]citez|r[ée]p[ée]tez|triez|num[ée]rotez|surlignez|graduez|quadrillez|ponctuez|datez|cartographiez|exp[ée]rimentez|semez|arrosez|plantez|cultivez|ramassez|r[ée]coltez' +
  '|photographiez|chronom[ée]trez|montez|d[ée]montez|programmez|branchez|esquissez|versez|m[ée]langez|chauffez|filtrez|croquez|sculptez|modelez|ombrez|cadrez|gommez|frappez|tapez|improvisez' +
  '|accompagnez|fredonnez|attachez|buvez|mangez|dormez|lavez|portez|enfilez|nagez|courez|sautez|lancez|envoyez|transmettez|t[ée]l[ée]chargez|imprimez|scannez|d[ée]posez|photocopiez|agrafez' +
  '|amenez|emmenez|venez(?=\\s+(?:avec|en|[àa]\\s|muni|[ée]quip[ée]|habill[ée]|accompagn[ée])(?![\\p{L}]))|sortez(?=\\s+(?:l[’\']|(?:le|la|les|votre|vos|un|une|ses|ce|cet|cette|ces)(?![\\p{L}])))|empruntez|oubliez|rayez|biffez|planifiez|interviewez|entra[îi]nez|r[ée]parez|[ée]teignez|allumez|fermez|encerclez|cernez|groupez|teignez|exercez|r[ée]fl[ée]chissez|partagez|collez|d[ée]coupez';

/**
 * Les consignes d'un exercice de 6e que les listes ci-dessous ne connaissaient pas (« Calque la figure », « Reconnais les figures »,
 * « Répartis les élèves », « Dresse la liste », « Esquisse »…) : une phrase dont le verbe n'était pas connu passait pour une introduction,
 * et disparaissait dès qu'une autre phrase avait un verbe de consigne. Chaque forme n'est écrite qu'avec ce qui la distingue d'un nom :
 * « coupe » (la coupe du monde) et « danse » (« Danse : chorégraphie à apprendre ») ne comptent que devant leur complément.
 */
const CONSIGNES_AU_TU_EN_PLUS =
  `${CONSIGNES_DU_QUOTIDIEN_AU_TU}|` +
  'calque(?=\\s+(?:l[’\'](?=\\p{L})|(?:le|la|les|ton|ta|tes|ce|cette|ces|chaque)(?![\\p{L}])))|d[ée]plie|ins[èe]re|recompose|agrandis|assemble|mod[ée]lise|d[ée]limite|expose' +
  '|consulte|explore|manipule|[ée]labore|con[çc]ois|anticipe|pr[ée]vois|suppose|devine|am[ée]liore|enrichis|efface|fusionne|r[ée]unis|rassemble' +
  '|r[ée]partis|distribue|isole|pr[ée]l[èe]ve|transpose|questionne|d[ée]chiffre|filme|enregistre|s[ée]pare|p[èe]se|oriente|d[ée]fends|feuillette' +
  '|survole|repasse|dresse|ach[èe]ve|poursuis|raccourcis|mime|dicte|reconnais|rapproche|intercale|danse(?!\\s*:)' +
  '|coupe(?=\\s+(?:l[’\'](?=\\p{L})|(?:le|la|les|ton|ta|tes|ce|cette|ces|chaque|en|suivant)(?![\\p{L}])))' +
  // Le matériel et les rendus du cahier de textes : « Rendre le DM lundi », « Apporter le compas », « Signer le carnet », « Penser à apporter l'équerre »,
  // « Ne pas oublier le cahier ». Sans eux, la ligne disparaissait dès qu'une autre ligne avait un verbe de consigne. « signe » et « pense » ne comptent
  // que devant leur complément : le signe d'une opération, « il pense que… ».
  '|apporte|emporte|rapporte|ram[èe]ne|rends|n(?:[’\']\\s*|\\s+)oublie\\s+pas' +
  '|signe(?=\\s+(?:l[’\'](?=\\p{L})|(?:le|la|les|ton|ta|tes|ce|cette|ces|chaque)(?![\\p{L}])))|pense(?=\\s+[àa](?![\\p{L}]))';
const CONSIGNES_A_L_INFINITIF_EN_PLUS =
  `${CONSIGNES_DU_QUOTIDIEN_A_L_INFINITIF}|` +
  'calquer|déplier|deplier|insérer|inserer|recomposer|agrandir|assembler|modéliser|modeliser|délimiter|delimiter|exposer|consulter|explorer|manipuler' +
  '|élaborer|elaborer|concevoir|anticiper|prévoir|prevoir|deviner|améliorer|ameliorer|enrichir|effacer|fusionner|réunir|reunir|rassembler|répartir' +
  '|repartir|distribuer|isoler|prélever|prelever|transposer|questionner|déchiffrer|dechiffrer|enregistrer|séparer|separer|peser|orienter|défendre' +
  '|defendre|feuilleter|survoler|repasser|dresser|achever|poursuivre|raccourcir|mimer|danser|dicter|reconnaître|reconnaitre|rapprocher|intercaler' +
  '|apporter|emporter|rapporter|ramener|rendre|signer|ne\\s+pas\\s+oublier|penser(?=\\s+[àa](?![\\p{L}]))';
const CONSIGNES_AU_VOUS_EN_PLUS =
  `${CONSIGNES_DU_QUOTIDIEN_AU_VOUS}|` +
  'calquez|dépliez|depliez|insérez|inserez|recomposez|agrandissez|assemblez|modélisez|modelisez|délimitez|delimitez|exposez|consultez|explorez|manipulez' +
  '|élaborez|elaborez|concevez|anticipez|prévoyez|prevoyez|devinez|améliorez|ameliorez|enrichissez|effacez|fusionnez|réunissez|reunissez|rassemblez' +
  '|répartissez|repartissez|distribuez|isolez|prélevez|prelevez|transposez|questionnez|déchiffrez|dechiffrez|enregistrez|séparez|separez|pesez|orientez' +
  '|défendez|defendez|feuilletez|survolez|repassez|dressez|achevez|poursuivez|raccourcissez|mimez|dansez|dictez|reconnaissez|rapprochez|intercalez' +
  '|apportez|emportez|rapportez|ramenez|rendez|signez|n(?:[’\']\\s*|\\s+)oubliez\\s+pas|pensez(?=\\s+[àa](?![\\p{L}]))';

/**
 * Les consignes d'anglais écrites en anglais, telles que les manuels les donnent. Un mot qui est aussi un nom ou un adjectif courant
 * (« Number 5 is… », « The present tense », « Record du monde ») ne compte que devant son complément : « Number the pictures », « Present your project ».
 */
const EN_COMPLEMENT = '(?:the|your|my|his|her|their|our|this|that|these|those|each|every|all|some|it|them|him|us|me|one)';
/** Les mots qui prennent aussi « a » ou « an » (« Design a poster »). Les autres ne les prennent pas : « Plan A », « Point A » sont des étiquettes de géométrie ou de plan. */
const EN_COMPLEMENT_WITH_ARTICLE = `(?:${EN_COMPLEMENT}|a|an)`;
const CONSIGNES_D_ANGLAIS_EN_PLUS =
  // « Review unit 2 », « Send me your work » : ces mots sont aussi des noms, ils ne comptent que devant leur complément.
  'review(?=\\s+(?:the|your|unit|lesson|chapter|page|these|this))|download(?=\\s+the)|print(?=\\s+(?:the|your|a|this))|send(?=\\s+(?:the|your|an?|me|it))|email(?=\\s+(?:the|your|me|it|a))' +
  '|go(?=\\s+(?:to|on|back))|stand(?=\\s+up)|sit(?=\\s+(?:down|in|with))|stop(?=\\s+(?:the|and|at))|wait(?=\\s+for)|' +
  'revise|prepare|compare|improve|spell|sing|make|give|explain|think|talk|discuss|invent|create|predict|guess|pronounce|highlight|classify|rewrite|reorder|unscramble|glue|paste' +
  '|subtract|try|bring|visit|research|connect|mime|perform|rehearse|memori[sz]e|remember|recall|retell|summari[sz]e|select|pick|identify|rank' +
  '|evaluate|decide|justify|finish|begin|start|share|swap|exchange|introduce|convert|calculate|measure|solve|simplify|replace|insert|delete|remove' +
  '|transform|organi[sz]e|collect|gather|study|open|show|take|watch|search|join|add|count|dance|play|rearrange|skim|brainstorm|name(?!\\s*[:.])' +
  `|(?:present|record|report|design|sketch|paint|decorate|interview|survey|build|expand)(?=\\s+(?:${EN_COMPLEMENT_WITH_ARTICLE}|out|to|of|about|into|on)(?![\\p{L}]))` +
  `|(?:number|order|mark|plan|close|cut|stick|sort|spot|link|turn|change|continue|point|cross|act|group|scan|fold|pair|send)(?=\\s+(?:${EN_COMPLEMENT}|out|to|of|about|into|on)(?![\\p{L}]))`;

/**
 * Les consignes à l'infinitif (« Compléter le tableau », « Faire l'exercice 5 », « Apprendre la leçon » : la forme des manuels
 * et de Pronote) ou au « vous » (« Complétez… »). Elles ne comptent qu'en tête de proposition : « Il aime ranger ses livres »
 * n'est pas une consigne.
 */
const CONSIGNES_A_L_INFINITIF =
  'compléter|completer|écrire|ecrire|lire|relire|répondre|repondre|faire|refaire|donner|indiquer|souligner|entourer|recopier|copier|cocher' +
  '|relier|associer|ranger|placer|construire|résoudre|resoudre|décrire|decrire|choisir|classer|déduire|deduire|vérifier|verifier' +
  '|arrondir|additionner|soustraire|simplifier|ordonner|dessiner|apprendre|réviser|reviser|revoir|terminer|finir|chercher|montrer' +
  '|évaluer|evaluer|remplir|reporter|compter|poser|proposer|prendre|dire|mettre|préparer|preparer|noter|déterminer|determiner' +
  '|démontrer|demontrer|définir|definir|traduire' +
  '|marquer|réaliser|realiser|formuler|émettre|emettre|présenter|presenter|rechercher|retirer|enlever|créer|creer|regrouper|dénombrer|denombrer|joindre|hachurer|sélectionner|selectionner|tester' +
  // Les consignes des autres matières qui manquaient (« Remettre dans l'ordre les étapes », « Étudier le document 2 », « Mentionner la source »).
  '|remettre|rappeler|mentionner|supprimer|reclasser|positionner|illustrer|argumenter|développer|developper|interpréter|interpreter' +
  '|étudier|etudier|extraire|établir|etablir|exécuter|executer|organiser|synthétiser|synthetiser|enchaîner|enchainer|déplacer|deplacer' +
  '|discuter|caractériser|caracteriser|visualiser|énumérer|enumerer|découvrir|decouvrir|ouvrir|retenir|inscrire|produire|travailler' +
  '|chanter|jouer|composer|plier|peindre|remarquer|continuer|interroger|fabriquer|prononcer|épeler|epeler|former' +
  `|${CONSIGNES_A_L_INFINITIF_EN_PLUS}`;

const CONSIGNES_AU_VOUS =
  'complétez|completez|écrivez|ecrivez|lisez|répondez|repondez|faites|refaites|donnez|indiquez|soulignez|entourez|recopiez|copiez|cochez' +
  '|reliez|associez|rangez|placez|construisez|résolvez|resolvez|décrivez|decrivez|choisissez|classez|déduisez|deduisez|vérifiez' +
  '|verifiez|arrondissez|additionnez|soustrayez|simplifiez|ordonnez|dessinez|apprenez|révisez|revisez|terminez|finissez|cherchez' +
  '|montrez|évaluez|evaluez|remplissez|reportez|comptez|posez|proposez|prenez|dites|préparez|preparez|notez|déterminez|determinez' +
  '|démontrez|demontrez|définissez|definissez' +
  '|marquez|réalisez|realisez|formulez|émettez|emettez|présentez|presentez|recherchez|retirez|enlevez|créez|creez|regroupez|dénombrez|denombrez|joignez|hachurez|sélectionnez|selectionnez|testez' +
  '|remettez|rappelez|mentionnez|supprimez|reclassez|positionnez|illustrez|argumentez|développez|developpez|interprétez|interpretez' +
  '|étudiez|etudiez|extrayez|établissez|etablissez|exécutez|executez|organisez|synthétisez|synthetisez|enchaînez|enchainez|déplacez|deplacez' +
  '|discutez|caractérisez|caracterisez|visualisez|énumérez|enumerez|découvrez|decouvrez|ouvrez|retenez|inscrivez|produisez|travaillez' +
  '|chantez|jouez|composez|pliez|peignez|remarquez|continuez|interrogez|fabriquez|prononcez|épelez|epelez|formez' +
  `|${CONSIGNES_AU_VOUS_EN_PLUS}`;

/**
 * Verbes de consigne qui ne comptent qu'en tête de proposition (« Donne… », « Entoure… », « Montre… ») : « le graphique
 * montre » ou « en donne un tiers » ne sont pas des consignes.
 */
export const CLAUSE_START_VERB_SOURCE =
  'donne|indique|entoure|souligne|recopie|coche|associe|relie|choisis|réponds|reponds|range|place|classe|cherche|lis|montre|évalue|evalue' +
  // Autres consignes courantes d'un exercice de 6e : « Pose ensuite les opérations », « Propose une expérience », « Prends ta règle ».
  '|pose|compte|propose|copie|partage|découpe|decoupe|colle|fais|prends|dis|remplis|réduis|reduis|reporte|distingue|estime|prolonge|numérote|numerote|surligne' +
  // Les consignes de travail à la maison, au « tu » (« Apprends la leçon », « Révise le cours », « Termine l'exercice 4 ») : la plus
  // courante du cahier de textes ne devait pas disparaître derrière la consigne suivante. « Note : » en tête de ligne est une
  // étiquette (« Note : contrôle mardi »), pas une consigne ; « Notes » ou « Notre » ne passent pas non plus (frontière de mot).
  '|apprends|révise|revise|revois|termine|finis|prépare|prepare|refais|reprends|mémorise|memorise|répète|repete|retrouve|réfléchis|reflechis|essaie|entraîne|entraine|exerce|note(?!\\s*:)' +
  // Les consignes de géométrie, de SVT et d'histoire-géo qui manquaient (« Marque le milieu M », « Formule une hypothèse », « Réalise un schéma », « Recherche des informations »).
  '|marque|réalise|realise|formule|émets|emets|présente|presente|recherche(?!\\s*:)|retire|enlève|enleve|crée|cree|regroupe|dénombre|denombre|joins|hachure|sélectionne|selectionne|teste' +
  // Les consignes d'autres matières (SVT, histoire-géo, arts, musique, technologie) que la liste ne connaissait pas : « Remets les étapes dans l'ordre »,
  // « Rappelle la définition », « Mentionne la source », « Supprime les parenthèses », « Étudie le document 2 », « Peins une affiche ».
  // « Remarque : … » et « Rappel : … » en tête de ligne sont des étiquettes ; « continue », « forme » et « change » sont aussi des noms ou des adjectifs
  // (« une courbe continue », « la forme du triangle »), ils ne comptent que devant leur complément.
  '|remets|rappelle|mentionne|supprime|reclasse|positionne|illustre|argumente|d[ée]veloppe|interpr[èe]te|[ée]tudie|extrais|[ée]tablis' +
  '|ex[ée]cute|organise|synth[ée]tise|encha[îi]ne|d[ée]place|discute|caract[ée]rise|visualise|[ée]num[èe]re|d[ée]couvre|ouvre|retiens|inscris' +
  '|produis|travaille|chante|joue|compose|plie|peins|interroge|fabrique|prononce|[ée]pelle|remarque(?!\\s*:)' +
  '|(?:continue|forme|change)(?=\\s+(?:l[’\'](?=\\p{L})|(?:le|la|les|des|un|une|ton|ta|tes|ce|cet|cette|ces|chaque|tous|toutes)(?![\\p{L}])))' +
  '|voir(?=\\s+(?:l[’\'](?=\\p{L})|(?:la|le|les|une?|des|cette|ce|ces)(?![\\p{L}])))|demander(?=\\s+(?:[àa]|aux?)\\s)' +
  // Les consignes d'anglais écrites en anglais, telles que le manuel les donne (« Read… », « Complete… »). Jamais « anywhere » :
  // « your answer » n'est pas une consigne.
  '|write|read|listen|answer|translate|complete|describe|draw|circle|tick|underline|choose|fill|look|say|ask|repeat|speak|copy|tell|find|use' +
  // La consigne d'anglais la plus fréquente du cahier de textes (« Learn the vocabulary of unit 2 ») et ses voisines. Celles qui sont aussi
  // des mots courants ne comptent que devant leur complément (« Match the words », « Do exercise 3 », « Correct your answers »).
  '|learn|practi[sc]e|label' +
  '|match(?=\\s+(?:the|each|these|words?|sentences?|pictures?))|correct(?=\\s+(?:your|the|these|each|all|it|them|with|together)(?![\\p{L}]))' +
  '|do(?=\\s+(?:exercises?|ex\\b|the\\s+\\p{L}|your\\s+\\p{L}|these|those|this\\s+\\p{L}|activit(?:y|ies)|pages?|part|task|worksheet|quiz|test|n°|\\d))' +
  '|colou?r(?=\\s+(?:the|each|in|your))|put(?=\\s+(?:the|these|each))|check(?=\\s+(?:your|the|these))' +
  // « Code la figure » (géométrie de 6e) : « code » seul est aussi un nom (« code secret »), il compte devant son complément.
  '|code(?=(?:\\s+|-)(?:l[’\'](?=\\p{L})|(?:la|le|les|cette|ces|ton|ta|tes|chaque|tous|toutes)(?![\\p{L}])))' +
  `|${CONSIGNES_AU_TU_EN_PLUS}|${CONSIGNES_D_ANGLAIS_EN_PLUS}` +
  `|${CONSIGNES_A_L_INFINITIF}|${CONSIGNES_AU_VOUS}`;

/**
 * Ces deux listes (2 Ko et 14 Ko) étaient recopiées dans une vingtaine d'expressions, au fond de regards en avant « (?=(?:verbes)(?![\p{L}])) » : V8 les compilait
 * toutes au premier devoir, près d'une seconde. La liste courte se compile ici UNE fois, en expression collante (`y`), qui voit le texte entier comme un regard en avant ; la longue
 * se lit mot par mot (`verb-words`). « Un verbe de consigne commence-t-il à `index` ? » a la même réponse que l'ancien regard en avant, sans recopier la liste
 * (voir `regexp-at` et le découpage de `statement-seeds`).
 */
const ACTION_VERB_AT = lazily(() => new RegExp(`(?:${ACTION_VERB_SOURCE})(?![\\p{L}])`, 'iuy'));
// La liste des verbes de tête de proposition (14 Ko) se lit mot par mot (`verb-words`) : sa compilation pesait à elle seule près de 35 ms au premier devoir.
const CLAUSE_START_VERB_WORDS = lazily(() => compileVerbWords(CLAUSE_START_VERB_SOURCE));
/** L'expression collante de la liste complète des verbes de tête de proposition, construite à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const clauseStartVerbReference = lazily(() => new RegExp(`(?:${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])`, 'iuy'));
/** `(?=(?:ACTION_VERB_SOURCE)(?![\p{L}]))` lu à `index`. */
export const actionVerbAt = (text: string, index: number): boolean => stickyTestAt(ACTION_VERB_AT(), text, index);
/** `(?=(?:CLAUSE_START_VERB_SOURCE)(?![\p{L}]))` lu à `index`. */
export const clauseStartVerbAt = (text: string, index: number): boolean => CLAUSE_START_VERB_WORDS().matchesAt(text, index);
/** `(?=(?:ACTION_VERB_SOURCE|CLAUSE_START_VERB_SOURCE)(?![\p{L}]))` lu à `index`. */
export const consigneVerbAt = (text: string, index: number): boolean => actionVerbAt(text, index) || clauseStartVerbAt(text, index);
/**
 * La première lecture d'un verbe de consigne à `index` (liste des verbes de tout l'énoncé, puis liste des verbes de tête de proposition), avec sa fin : ce que
 * garde `(A|C)(?![\p{L}])` quand on en prend le texte. `null` quand aucun verbe ne commence là.
 */
export function consigneVerbMatchAt(text: string, index: number): { end: number } | null {
  const action = stickyMatchAt(ACTION_VERB_AT(), text, index);
  if (action) return { end: index + action[0].length };
  const clauseEnd = clauseStartVerbEnd(text, index);
  return clauseEnd >= 0 ? { end: clauseEnd } : null;
}
/** La fin du verbe de tête de proposition qui commence à `index` (le texte du verbe est `text.slice(index, fin)`), ou -1. */
export function clauseStartVerbEnd(text: string, index: number): number {
  return CLAUSE_START_VERB_WORDS().endAt(text, index);
}

/**
 * Un mot entre parenthèses (« Nous (finir) nos devoirs », « Tu (prendre) le bus ») est le verbe à conjuguer, pas une consigne :
 * ni l'étape, ni l'aperçu parent ne le comptent. Plusieurs mots séparés par des virgules (« (finir, prendre) ») de même.
 */
export const PARENTHESIZED_WORDS = /\(\s*[\p{L}'’-]+(?:\s*[,;/]\s*[\p{L}'’-]+)*\s*\)/gu;

/**
 * Le travail du cahier de textes écrit sans verbe conjugué : « Leçon 4 à apprendre », « Poésie à réciter mardi », « Exercice 5 p 45 à finir »,
 * « Exercices 12 et 13 page 85 à terminer ». C'est du travail pour l'enfant : sans cette règle, la phrase passait pour une introduction et
 * disparaissait dès qu'une autre phrase avait un verbe de consigne, ou perdait sa référence derrière l'étiquette « Exercice 5 ».
 * Il faut un nom du cahier de textes en tête et aucun verbe conjugué entre lui et « à » (« Paul a 24 exercices à faire », « Les exercices à faire
 * demain sont notés au tableau » et « 24 pages à lire » sont des énoncés, pas du travail).
 */
export const TO_DO_INFINITIVES =
  'apprendre|réviser|reviser|revoir|terminer|finir|faire|refaire|compléter|completer|corriger|préparer|preparer|relire|lire|réciter|reciter' +
  '|rendre|continuer|reprendre|rédiger|rediger|recopier|mémoriser|memoriser|chercher|écrire|ecrire|réaliser|realiser|répondre|repondre|signer' +
  '|apporter|prévoir|prevoir|emporter|ramener|rapporter|imprimer|vérifier|verifier|conna[îi]tre|retenir|[ée]tudier';
/** Les verbes d'un « X à + infinitif » du cahier de textes : ceux de la maison, et ceux du matériel de l'école (« carte à compléter », « affiche à coller », « figure à tracer »). */
export const ENTRY_INFINITIVES = `${TO_DO_INFINITIVES}|remplir|annoter|surligner|colorier|dessiner|l[ée]gender|coller|d[ée]couper|copier|tracer|construire|calculer|conjuguer|souligner|traduire|chanter|jouer|r[ée]p[ée]ter|[ée]couter|regarder`;
export const HOMEWORK_ENTRY_NOUNS =
  'leçons?|lecons?|poésies?|poesies?|vocabulaire|exercices?|exos?|ex|fiches?|cahier|dm|dictées?|dictees?|textes?|lectures?|rédactions?|redactions?' +
  '|exposés?|exposes?|résumés?|resumes?|définitions?|definitions?|tables?|verbes?|conjugaisons?|règles?|regles?|cours|chapitres?|schémas?|schemas?' +
  '|cartes?|frises?|dossiers?|affiches?|questions?|problèmes?|problemes?|activités?|activites?|projet|n°' +
  '|autorisations?|carnets?|bulletins?|coupons?|r[ée]dacs?|feuilles?|copies?|livres?|romans?' +
  '|cartables?|sacs?|trousses?|affaires?|tenues?|mat[ée]riel|compas|[ée]querres?|calculatrices?|classeurs?|dictionnaires?|atlas|gourdes?|maillots?|bonnets?|serviettes?|mots?|po[èe]mes?|dessins?|figures?|phrases?|tableaux?|calculs?' +
  // Les travaux de langue, d'arts et de musique : « dialogue à apprendre par cœur », « refrain à chanter + paroles à apprendre », « dates à retenir », « scène à jouer ».
  '|dialogues?|refrains?|paroles?|couplets?|dates?|sc[èe]nes?|sayn[èe]tes?|chansons?|formules?|listes?';
/** Le nom du cahier de textes (avec son article ; ni « Travail » ni « Devoirs » : « Travail à faire : » est un en-tête) et ce qui le suit jusqu'à « à » : le début commun des deux expressions ci-dessous. */
const HOMEWORK_ENTRY_HEAD = `(?:(?:l[ae]s?|l['’]|mes|ma|tes|ta|des|du|de\\s+la|une?)\\s*)?(?:(?:ptit|petit|gros|grand)e?s?\\s+)?(?:${HOMEWORK_ENTRY_NOUNS})(?![\\p{L}])(?:(?!(?<![\\p{L}])(?:est|sont|a|ont|reste|restent|sera|seront|fait|font|doit|doivent|faut)(?![\\p{L}]))[^.?!;\\n]){0,70}?(?:(?<![\\p{L}])(?:est|sont)\\s+)?(?<![\\p{L}])[àa]\\s+`;
/** Sans groupe capturant : il entre dans l'expression qui découpe l'énoncé (un groupe y serait renvoyé par `split`). */
export const HOMEWORK_ENTRY_BODY = `${HOMEWORK_ENTRY_HEAD}(?:${ENTRY_INFINITIVES})(?![\\p{L}])`;
export const HOMEWORK_ENTRY = new RegExp(`^${HOMEWORK_ENTRY_HEAD}(${ENTRY_INFINITIVES})(?![\\p{L}])`, 'iu');

/** Ce qui reste d'une phrase quand son étiquette « Exercice 5 » et sa page sont retirées : « à finir ». */
export const TO_DO_TAIL_START = new RegExp(`^[àa]\\s+(?:${TO_DO_INFINITIVES})(?![\\p{L}])`, 'iu');

/**
 * « Conjugue au futur : écouter, répondre, finir. » : les verbes derrière le « : » sont à CONJUGUER, ce ne sont pas trois consignes
 * (« Répondre », « Finir » sont aussi des verbes de consigne à l'infinitif). Une consigne qui finit par « : » et une suite d'infinitifs seuls,
 * séparés par des virgules ou « et », devient une consigne par verbe, chacune avec sa phrase d'introduction : « Conjugue au futur : écouter. »,
 * « Conjugue au futur : répondre. »… L'enfant conjugue un verbe à la fois, et ne lit jamais « Finir » tout seul.
 */
const BARE_INFINITIVE = '(?:\\p{L}{2,}(?:er|ir|re|oir)|voir|boire)';
/** La consigne commence la phrase, la ligne, un élément numéroté (« 2) ») ou suit une étiquette (« Exercice 3 p. 102 : »). */
const LIST_HEAD_START = '(?<=^|[.?!]\\s+|\\n\\s*|[1-9]\\s*[).]\\s*|[a-d]\\s*\\)\\s*|:\\s+)';
const LIST_HEAD = `((?:${ACTION_VERB_SOURCE}|${CLAUSE_START_VERB_SOURCE})(?![\\p{L}])[^:.?!\\n]*:)`;
// La consigne : un verbe de consigne, ce qui le suit jusqu'au « : ». Le verbe est lu à part par `consigneVerbAt` (les expressions d'origine recopiaient ses deux listes) ; ce qui reste
// est `[^:.?!\n]*:`, comme avant. Un verbe en plusieurs mots (« ne pas oublier », « s'entraîner ») peut contenir un retour à la ligne, que l'ancien `[^:.?!\n]*:` laissait passer
// parce que le verbe le recouvrait : la deuxième forme les attend (au plus 60 signes de lettres et de blancs, jusqu'au dernier retour à la ligne), le texte retenu les écarte
// (voir `replaceAfterAHead`). Aucune des deux ne parcourt plus d'une ligne (ou 60 signes de blancs) : un texte de milliers de lignes se lit en temps linéaire.
const LIST_HEAD_ANY_VERB = "((?=\\p{L})(?:[^:.?!\\n]*|(?=(?:ne|se|n['’]|s['’]))[\\p{L}'’\\s]{0,60}\\n[^:.?!\\n]*):)";
const INFINITIVE_LIST_BODY =
  // La liste suit sa consigne sur la même ligne ou sur la ligne d'après, avec ou sans son titre (« verbes : chanter, finir, prendre »).
  `(?:[^\\S\\n]*|\\s*\\n\\s*(?:(?:les\\s+)?(?:verbes?|mots?)\\s*:\\s*)?)` +
  `(${BARE_INFINITIVE}(?:\\s*[,;]\\s*${BARE_INFINITIVE}|\\s+et\\s+${BARE_INFINITIVE})+)[^\\S\\n]*(?:[.!]|(?=[^\\S\\n]*(?:$|\\n)))`;
/** La même liste, un verbe par ligne (« - finir », « 2. prendre »). */
const INFINITIVE_LINES_BODY =
  `[^\\S\\n]*` +
  `((?:\\n[^\\S\\n]*(?:[-–—•*▪◦]\\s+|[1-9]\\s*[.)]\\s*|[a-d]\\s*\\)\\s*)?${BARE_INFINITIVE}[^\\S\\n]*[.;,]?[^\\S\\n]*(?=\\n|$))+)`;
/** Les expressions d'origine (elles recopiaient les deux listes de verbes), construites à la demande : la référence de `devoir-decoupage-identique.test.ts`. */
export const infinitiveListAfterHeadReference = lazily(() => new RegExp(`${LIST_HEAD_START}${LIST_HEAD}${INFINITIVE_LIST_BODY}`, 'giu'));
export const infinitiveLinesAfterHeadReference = lazily(() => new RegExp(`${LIST_HEAD_START}${LIST_HEAD}${INFINITIVE_LINES_BODY}`, 'giu'));
const INFINITIVE_LIST_AFTER_ANY_HEAD = lazily(() => new RegExp(`${LIST_HEAD_START}${LIST_HEAD_ANY_VERB}${INFINITIVE_LIST_BODY}`, 'giu'));
const INFINITIVE_LINES_AFTER_ANY_HEAD = lazily(() => new RegExp(`${LIST_HEAD_START}${LIST_HEAD_ANY_VERB}${INFINITIVE_LINES_BODY}`, 'giu'));
const INFINITIVE_LIST_AFTER_HEAD_AT = lazily(() => new RegExp(`${LIST_HEAD_START}${LIST_HEAD}${INFINITIVE_LIST_BODY}`, 'iuy'));
const INFINITIVE_LINES_AFTER_HEAD_AT = lazily(() => new RegExp(`${LIST_HEAD_START}${LIST_HEAD}${INFINITIVE_LINES_BODY}`, 'iuy'));
/**
 * `text.replace(expression d'origine, remplacement)` pour une expression « consigne + deux-points, puis la suite » : `anyHead` trouve les têtes de n'importe quel mot, le verbe de
 * consigne est vérifié à part, et la recherche reprend un cran plus loin quand il manque (une tête qui n'en est pas une ne cache pas celle qui commence dedans). Une tête qui contient
 * un retour à la ligne ne peut être lue que par un verbe en plusieurs mots : l'expression d'origine, construite à ce moment-là, tranche.
 */
function replaceAfterAHead(
  text: string,
  anyHead: RegExp,
  original: () => RegExp,
  replacement: (match: string, head: string, body: string) => string
): string {
  let out = '';
  let copiedTo = 0;
  anyHead.lastIndex = 0;
  for (let found = anyHead.exec(text); found !== null; found = anyHead.exec(text)) {
    const start = found.index;
    let match: RegExpExecArray | null = found;
    if (!consigneVerbAt(text, start)) match = null;
    else if (found[1].includes('\n')) match = stickyMatchAt(original(), text, start);
    if (match === null) {
      anyHead.lastIndex = nextIndex(text, start);
      continue;
    }
    anyHead.lastIndex = start + match[0].length;
    out += text.slice(copiedTo, start) + replacement(match[0], match[1], match[2]);
    copiedTo = start + match[0].length;
  }
  return out + text.slice(copiedTo);
}
/** Les suites d'infinitifs (et les lignes d'infinitifs) que `expandInfinitiveLists` lit : `[texte lu, consigne, suite]`, dans l'ordre du texte. La référence des tests est l'expression d'origine. */
export function infinitiveListMatches(text: string): { lists: string[][]; lines: string[][] } {
  const read = (anyHead: RegExp, original: () => RegExp): string[][] => {
    const found: string[][] = [];
    replaceAfterAHead(text, anyHead, original, (match, head, body) => {
      found.push([match, head, body]);
      return match;
    });
    return found;
  };
  return {
    lists: read(INFINITIVE_LIST_AFTER_ANY_HEAD(), INFINITIVE_LIST_AFTER_HEAD_AT),
    lines: read(INFINITIVE_LINES_AFTER_ANY_HEAD(), INFINITIVE_LINES_AFTER_HEAD_AT),
  };
}
/**
 * Les verbes de la liste sont à TRAITER un par un seulement quand la consigne parle de verbes ou de temps (« Conjugue… », « Écris à l'imparfait… »,
 * « Cherche le sens de ces verbes… »). « Complète avec le bon auxiliaire : être, avoir », « Trouve l'intrus : manger, boire, finir » sont des choix
 * ou des réponses possibles : leurs infinitifs restent dans la consigne, ils ne deviennent pas des étapes.
 */
const LIST_HEAD_ABOUT_VERBS = /conjugu|(?<![\p{L}])verbes?(?![\p{L}])|pr[ée]sent|futur|imparfait|pass[ée](?![\p{L}])|conditionnel|imp[ée]ratif|infinitif|participe/iu;
const LIST_HEAD_WITH_CHOICE =
  /intrus|auxiliaire|choisi|(?<![\p{L}])bonne?s?(?![\p{L}])|erreur|(?<![\p{L}])(?:relie|associe|entoure|souligne|coche|barre|classe|trie|range|colorie)(?![\p{L}])/iu;
/** Au-delà de quatre verbes, les derniers restent ensemble dans une seule étape : le découpage s'arrête à cinq étapes et fusionnerait la dernière avec la suite. */
const MAX_VERB_STEPS = 4;
/**
 * `withoutColon` : l'aperçu du parent coupe ses phrases après chaque « : » (« Compétence : lis le texte »). Pour qu'il compte les mêmes
 * consignes que le découpage, la consigne ne garde pas son « : » (« Conjugue au présent manger. ») : une seule phrase, un seul verbe d'action.
 */
export function expandInfinitiveLists(text: string, withoutColon = false): string {
  const oneEach = (match: string, headWithColon: string, verbs: string[]): string => {
    if (!LIST_HEAD_ABOUT_VERBS.test(headWithColon) || LIST_HEAD_WITH_CHOICE.test(headWithColon)) return match;
    const head = withoutColon ? headWithColon.replace(/\s*:$/u, '') : headWithColon;
    const steps =
      verbs.length > MAX_VERB_STEPS
        ? [...verbs.slice(0, MAX_VERB_STEPS - 1), verbs.slice(MAX_VERB_STEPS - 1).join(', ')]
        : verbs;
    return steps.map((step) => `${head} ${step}.`).join(' ');
  };
  const oneVerbPerStep = replaceAfterAHead(text, INFINITIVE_LIST_AFTER_ANY_HEAD(), INFINITIVE_LIST_AFTER_HEAD_AT, (match: string, head: string, list: string) =>
    oneEach(match, head, list.split(/\s*[,;]\s*|\s+et\s+/iu))
  );
  return replaceAfterAHead(oneVerbPerStep, INFINITIVE_LINES_AFTER_ANY_HEAD(), INFINITIVE_LINES_AFTER_HEAD_AT, (match: string, head: string, lines: string) =>
    oneEach(
      match,
      head,
      lines
        .split('\n')
        .map((line) => line.replace(/^[^\S\n]*(?:[-–—•*▪◦]\s+|[1-9]\s*[.)]\s*|[a-d]\s*\)\s*)?/u, '').replace(/[\s.;,]+$/u, ''))
        .filter((verb) => verb.length > 0)
    )
  );
}

/**
 * « 1- Lis le texte 2- Écris un résumé » : une numérotation par tiret collée sur une seule ligne. Le « 2- » ne se distingue de la référence d'une phrase
 * (« Apprendre la leçon 3 – faire l'exercice 4 ») que parce que la ligne commence par « 1- » et que les numéros se suivent : chaque numéro attendu
 * (2, puis 3…) ouvre alors une nouvelle ligne.
 */
export function breakFlatDashNumbering(text: string): string {
  if (!/(?:^|\n)[^\S\n]*1\s*[-–—]\s+\p{L}{2}/u.test(text)) return text;
  return text
    .split('\n')
    .map((line) => {
      if (!/^\s*1\s*[-–—]\s+\p{L}{2}/u.test(line)) return line;
      let out = line;
      for (let expected = 2; expected <= 9; expected += 1) {
        const next = new RegExp(`(?<=\\S)[^\\S\\n]+(${expected}\\s*[-–—]\\s+\\p{L}{2})`, 'u').exec(out);
        if (!next) break;
        out = `${out.slice(0, next.index)}\n${out.slice(next.index + next[0].length - next[1].length)}`;
      }
      return out;
    })
    .join('\n');
}
