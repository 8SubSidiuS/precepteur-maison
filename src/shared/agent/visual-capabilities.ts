import { collegeSubjects, subjectLabels, type LessonSubject } from './college-subjects';

const language = [
  'Décrire un lieu à partir de deux détails visibles.',
  'Remettre les scènes d’un récit en ordre et les raconter.',
  'Comparer les points de vue de deux affiches.',
  'Argumenter sur le destinataire et l’effet recherché avec deux indices.',
];
const options = [
  'Repérer un élément et expliquer un mot du document.',
  'Comparer deux documents portant sur la même question.',
  'Construire une représentation à partir des données.',
  'Défendre un choix avec une preuve et en indiquer la limite.',
];
const evidence: Record<LessonSubject | 'autre', string[]> = {
  maths: [
    'Placer des points dans un repère gradué.',
    'Construire un triangle avec les longueurs données.',
    'Comparer deux transformations en suivant les sommets.',
    'Tester un patron puis justifier deux faces opposées.',
  ],
  francais: [
    'Distinguer ce que montre une affiche et ce qu’elle demande.',
    'Reconstituer le point de vue d’un récit illustré.',
    'Relier un cadrage à une interprétation et citer une ligne.',
    'Comparer deux procédés de persuasion sur deux documents.',
  ],
  histoire_geo: [
    'Situer deux lieux en suivant l’orientation et la légende.',
    'Relier un itinéraire sur la carte à deux dates sur la frise.',
    'Interpréter un flux et rédiger sa légende.',
    'Comparer deux découpages du territoire et en justifier les limites.',
  ],
  svt: [
    'Délimiter des cellules sur une micrographie.',
    'Comparer deux observations à la même échelle.',
    'Relier un graphique de mesures à un phénomène observé.',
    'Distinguer ce que permet une observation et ce que propose un modèle.',
  ],
  physique_chimie: [
    'Associer une mesure à sa grandeur et à son unité.',
    'Construire deux séries à partir du tableau d’une expérience.',
    'Prévoir puis tester l’effet d’une modification du circuit.',
    'Confronter une prévision aux relevés et préciser une limite.',
  ],
  technologie: [
    'Repérer sur une photo les parties d’un objet.',
    'Relier un capteur, un traitement et un actionneur.',
    'Suivre les deux branches d’un algorithme.',
    'Expliquer un écart entre le comportement simulé et attendu.',
  ],
  emc: [
    'Distinguer une information d’un avis dans une affiche.',
    'Identifier le public visé et deux indices.',
    'Comparer deux répartitions sur un même thème.',
    'Justifier une interprétation en précisant une limite de la source.',
  ],
  arts_plastiques: [
    'Repérer le premier plan puis décrire un détail.',
    'Comparer deux cadrages d’une œuvre.',
    'Annoter deux lignes de composition et leur effet.',
    'Défendre une interprétation face à une autre composition.',
  ],
  histoire_des_arts: [
    'Identifier une œuvre, son auteur et sa date.',
    'Situer l’œuvre dans un contexte fourni.',
    'Comparer deux choix de composition sur des œuvres différentes.',
    'Relier une observation précise à une interprétation contextualisée.',
  ],
  education_musicale: [
    'Suivre une pulsation puis réécouter un motif.',
    'Repérer un silence et la reprise d’une voix.',
    'Isoler deux voix et comparer leurs entrées.',
    'Justifier l’effet de la superposition avec un repère temporel.',
  ],
  chant_choral: [
    'Repérer le départ d’une syllabe.',
    'Suivre une voix en gardant la pulsation.',
    'Retrouver la deuxième entrée après une pause.',
    'Comparer la voix isolée et le passage à plusieurs voix.',
  ],
  eps: [
    'Repérer les appuis sur une image fixe.',
    'Remettre en ordre les phases d’un geste décrit.',
    'Comparer deux positions au ralenti.',
    'Justifier un choix tactique sur une séquence inédite.',
  ],
  anglais: language,
  espagnol: language,
  allemand: language,
  italien: language,
  portugais: language,
  langue_vivante: language,
  langue_regionale: language,
  latin: [
    'Situer un lieu du récit antique.',
    'Décrire l’usage d’un objet d’après une image et sa notice.',
    'Relier une inscription à sa traduction fournie.',
    'Comparer une œuvre antique et une reprise moderne.',
  ],
  grec: [
    'Repérer un lieu du monde grec.',
    'Lire un motif sur un vase avec le lexique fourni.',
    'Associer une scène à un passage traduit.',
    'Comparer deux représentations d’un même récit.',
  ],
  cultures_europeennes: language,
  education_aux_medias: [
    'Repérer qui publie une image et quand.',
    'Comparer une légende à ce que montre la photographie.',
    'Expliquer l’effet de deux recadrages.',
    'Confronter deux sources et justifier ce que chacune permet d’affirmer.',
  ],
  enseignement_complementaire: options,
  autre: options,
};
export const visualLevels = ['6e', '5e', '4e', '3e'] as const;
export function visualMatrix(subject?: LessonSubject | 'autre', level?: (typeof visualLevels)[number]) {
  return (subject ? [subject] : [...collegeSubjects, 'autre' as const]).map((key) => ({
    subject: key,
    label: subjectLabels[key],
    exercises: Object.fromEntries(
      visualLevels.flatMap((grade, i) => (!level || level === grade ? [[grade, evidence[key][i]]] : []))
    ),
  }));
}
export const visualCapabilities = [
  {
    format: 'visual_cards',
    inputs: 'De 2 à 6 fiches. Phrase, fragment à souligner ou dessin paramétré, étiquette et explication. Essayer compose_visual_activity avec subject.',
    student: 'Repérer un indice, comparer et classer une fiche à la fois. Fraction, heure, angle, rythme, parcours ou cadrage.',
    limits: 'Deux étiquettes distinctes au minimum. La fiche de cours contient les solutions. Utiliser le visual seul pour l’exercice autonome.',
  },
  {
    format: 'model',
    inputs: 'Un modèle et ses paramètres avec les unités et la convention choisies.',
    student:
      'Manipuler des transformations du plan, la réflexion de la lumière, des forces, les particules ou les sections orthogonales du pavé.',
    limits: 'Ces modèles sont simplifiés. Pour une observation réelle, associer une photo ou des mesures.',
  },
  {
    format: 'image',
    inputs: 'Image, page PDF ou identifiant de collection, provenance et description des indices.',
    student: 'Agrandir, pointer, entourer, relier, étiqueter, rédiger et photographier la feuille.',
    limits:
      'Les coordonnées sont des pourcentages de l’image entière. Une mesure réelle exige une échelle fournie.',
  },
  {
    format: 'data_display',
    inputs: 'Abscisses, unités, valeurs et nom de chaque série, type de représentation.',
    student:
      'Comparer les séries, choisir une représentation et placer les mesures avec une tolérance annoncée.',
    limits: 'Quatre séries, douze abscisses. Le disque représente un seul total.',
  },
  {
    format: 'map',
    inputs: 'Globe interactif dans support.content ou visual.activity. Donner type map, base world, places avec label, lon et lat. Symboles, légende, contours et trajets possibles sur le support.',
    student: 'Faire tourner la Terre, zoomer, rejoindre un repère, comparer sur la carte à plat ou placer les noms. Lire un flux ou une surface, tracer sa flèche et rédiger sa légende.',
    limits: 'Un à huit lieux, deux au minimum pour le placement ou le croquis. Fonds world, france, europe et mediterranean. Pour un plan de rue, importer une image sourcée.',
  },
  {
    format: 'timeline',
    inputs: 'Événements datés et périodes facultatives.',
    student: 'Ordonner, mesurer un intervalle et comparer les durées.',
    limits: 'Précision à l’année. Fournir le calendrier et le contexte.',
  },
  {
    format: 'score',
    inputs: 'Tempo, noms des voix, hauteurs, durées en pulsations et paroles éventuelles.',
    student: 'Isoler une voix, ralentir, suivre puis réécouter le passage.',
    limits: 'Une octave diatonique, trois voix synthétiques, trente-deux pulsations.',
  },
  {
    format: 'frame_sequence',
    inputs:
      'Vidéo MP4 ou WebM avec des instants choisis, ou images privées préparées, instants en secondes, légende et description de chaque phase.',
    student: 'Lire au ralenti, arrêter, avancer image par image et annoter une position.',
    limits: 'Deux à douze vues datées. Le mouvement entre elles reste à interpréter.',
  },
  {
    format: 'cube_net',
    inputs: 'Six carrés nommés et la face de départ.',
    student: 'Identifier une face opposée et vérifier en repliant mathématiquement le patron.',
    limits: 'Le calcul porte sur le cube.',
  },
  {
    format: 'network',
    inputs: 'Nœuds, liaisons orientées et leur signification, point de départ.',
    student: 'Suivre un embranchement ou un cycle puis expliquer son trajet.',
    limits: 'Dix nœuds et seize liaisons. Les positions sont choisies par l’auteur.',
  },
  {
    format: 'atelier',
    inputs: 'Recette visual issue de preview_lesson_visual, consigne explicite et résultat attendu.',
    student: 'Manipuler le même moteur en leçon ou en devoir.',
    limits:
      'La vérification dépend de la recette. Pour une interprétation ouverte, fournir des critères de relecture et garder la décision parentale.',
  },
];
