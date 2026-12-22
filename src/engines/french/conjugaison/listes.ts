/**
 * Listes de verbes connus du moteur de conjugaison.
 * - les verbes du 1er groupe courants à l'école (les autres verbes en -er sont conjugués d'après leur seule
 *   terminaison, avec la mention « non vérifié ») ;
 * - les mots en -er qui ne sont pas des verbes (« cahier », « hiver »).
 */

const FIRST_GROUP_RAW: readonly string[] = [
  // Verbes de tous les jours
  'aimer', 'parler', 'chanter', 'danser', 'jouer', 'regarder', 'écouter', 'travailler', 'marcher', 'porter',
  'donner', 'trouver', 'penser', 'demander', 'arriver', 'entrer', 'rentrer', 'rester', 'tomber', 'retomber',
  'monter', 'remonter', 'passer', 'retourner', 'laver', 'habiller', 'cuisiner', 'dessiner', 'colorier',
  'calculer', 'compter', 'ajouter', 'retirer', 'tirer', 'tourner', 'tracer', 'mesurer', 'diviser', 'multiplier',
  'additionner', 'noter', 'copier', 'étudier', 'réviser', 'expliquer', 'utiliser', 'chercher', 'imaginer',
  'inventer', 'raconter', 'présenter', 'préparer', 'organiser', 'observer', 'fermer', 'pousser', 'sauter',
  'grimper', 'nager', 'voler', 'glisser', 'cacher', 'attraper', 'rattraper', 'attacher', 'accrocher', 'brosser',
  'coiffer', 'déjeuner', 'dîner', 'goûter', 'siffler', 'crier', 'pleurer', 'aider', 'adorer', 'détester',
  'oublier', 'rêver', 'rencontrer', 'inviter', 'téléphoner', 'réparer', 'ramasser', 'casser', 'couper',
  'coller', 'découper', 'photographier', 'filmer', 'visiter', 'traverser', 'quitter', 'laisser', 'garder',
  'gagner', 'tenter', 'échouer', 'avouer', 'bavarder', 'bricoler', 'briller', 'caresser', 'chauffer', 'cliquer',
  'composer', 'continuer', 'créer', 'déposer', 'dépenser', 'douter', 'éclater', 'éviter', 'fabriquer',
  'féliciter', 'former', 'fouiller', 'frapper', 'griffonner', 'griller', 'hésiter', 'identifier', 'installer',
  'jurer', 'maquiller', 'nommer', 'ordonner', 'piquer', 'plier', 'poser', 'prier', 'protester', 'refuser',
  'regretter', 'remarquer', 'remercier', 'respirer', 'risquer', 'saluer', 'secouer', 'serrer', 'signer',
  'soigner', 'sonner', 'souhaiter', 'supporter', 'taper', 'terminer', 'tuer', 'vérifier', 'écraser', 'embrasser',
  'emprunter', 'frotter', 'hurler', 'jongler', 'masser', 'peigner', 'raser', 'ronfler', 'sembler', 'tricoter',
  'trembler', 'user', 'valider', 'visser', 'bâiller', 'cirer',
  // La météo (voir `IMPERSONAL_ER`) : « il vente », « il grêle ».
  'venter', 'grêler', 'bruiner',
  // h aspiré (voir `H_ASPIRE`) : « se hâter », « huer ». Pas « haler » : il se confondrait avec « hâler » (le moteur ignore les accents).
  'hâter', 'huer',
  // -ger
  'manger', 'ranger', 'changer', 'plonger', 'partager', 'voyager', 'déménager', 'déranger', 'bouger', 'mélanger',
  'corriger', 'protéger', 'obliger', 'juger', 'échanger', 'neiger', 'loger', 'encourager', 'engager', 'arranger',
  'interroger', 'songer', 'allonger', 'venger', 'siéger',
  // -cer
  'commencer', 'lancer', 'placer', 'avancer', 'effacer', 'prononcer', 'remplacer', 'annoncer', 'renoncer',
  'menacer', 'percer', 'forcer', 'balancer', 'grincer', 'financer', 'influencer', 'dénoncer', 'enfoncer',
  'relancer', 'agencer', 'dépecer',
  // -eler, -eter (consonne doublée ou accent)
  'appeler', 'rappeler', 'jeter', 'rejeter', 'projeter', 'épeler', 'étiqueter', 'feuilleter', 'renouveler',
  'acheter', 'racheter', 'geler', 'peler', 'modeler', 'harceler', 'marteler', 'haleter',
  // e + consonne + er
  'lever', 'élever', 'enlever', 'soulever', 'relever', 'achever', 'mener', 'amener', 'emmener', 'ramener',
  'promener', 'peser', 'semer', 'crever',
  // é + consonne + er
  'céder', 'espérer', 'répéter', 'préférer', 'célébrer', 'compléter', 'posséder', 'révéler', 'accélérer',
  'exagérer', 'considérer', 'inquiéter', 'sécher', 'régler', 'gérer', 'opérer', 'tolérer', 'désespérer',
  'pénétrer', 'régner', 'léguer', 'altérer', 'générer',
  // -yer
  'envoyer', 'renvoyer', 'nettoyer', 'payer', 'essayer', 'employer', 'ennuyer', 'appuyer', 'tutoyer',
  'vouvoyer', 'déployer', 'aboyer', 'noyer', 'broyer', 'balayer', 'effrayer',
];

/** Les verbes du 1er groupe connus, sans doublon. */
export const FIRST_GROUP_VERBS: readonly string[] = [...new Set(FIRST_GROUP_RAW)];

/** Mots en -er qui ne sont pas des verbes : on ne les conjugue pas « par terminaison ». */
export const NOT_VERBS_ER: ReadonlySet<string> = new Set([
  'cahier', 'papier', 'escalier', 'panier', 'métier', 'ouvrier', 'boulanger', 'berger', 'danger', 'étranger',
  'fermier', 'janvier', 'février', 'hiver', 'hier', 'cher', 'premier', 'dernier', 'léger', 'rocher', 'clocher',
  'cuisinier', 'pompier', 'infirmier', 'jardinier', 'boucher', 'plancher', 'sorcier', 'chevalier', 'pâtissier',
  'épicier', 'banquier', 'quartier', 'sentier', 'charpentier', 'laurier', 'cerisier', 'pommier', 'poirier',
  'olivier', 'fraisier', 'bananier', 'foyer', 'loyer', 'oreiller', 'collier', 'verger', 'bûcher', 'archer',
  'fumier', 'dossier', 'calendrier', 'cavalier', 'écolier', 'routier', 'policier', 'sanglier', 'pilier',
  'atelier', 'étrier', 'tablier', 'soulier', 'fer', 'mer', 'ver', 'amer', 'enfer', 'hamster', 'cancer', 'laser',
  'poker',
].filter((word) => !FIRST_GROUP_RAW.includes(word)));
