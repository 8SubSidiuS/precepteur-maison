/** Référentiel partagé du Tome 12. IDs internes, sans équivalence de certification. */
export type CompetencyId = `COMP-${'01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20'}`;
export interface Competency {
  id: CompetencyId;
  version: 1;
  label: string;
  childDescription: string;
  evidenceExamples: readonly string[];
  prerequisites: readonly CompetencyId[];
  tools: readonly string[];
  schoolReferences: readonly { status: 'unverified'; label: string }[];
}

const entries: readonly [CompetencyId, string, string, string, readonly CompetencyId[], readonly string[]][] = [
  ['COMP-01', 'Reformuler le but d’une tâche', 'Je dis ce que je cherche à obtenir.', 'Reformulation personnelle du but, à l’oral ou par écrit.', [], []],
  ['COMP-02', 'Distinguer données, hypothèses et informations manquantes', 'Je repère ce que je sais et ce qui reste à vérifier.', 'Une donnée utile sélectionnée et une information manquante expliquée.', ['COMP-01'], []],
  ['COMP-03', 'Décomposer et ordonner des actions', 'Je prépare des étapes et j’explique leur ordre.', 'Deux étapes indépendantes permutées ; une dépendance expliquée.', ['COMP-01'], []],
  ['COMP-04', 'Définir une contrainte et un critère de réussite', 'Je choisis une règle à respecter et comment vérifier le résultat.', 'Une contrainte accompagnée d’un test observable.', ['COMP-01'], []],
  ['COMP-05', 'Estimer une grandeur et choisir une unité', 'Je choisis une unité et un ordre de grandeur.', 'Une estimation argumentée puis comparée à une mesure.', [], ['/outils?outil=conversions']],
  ['COMP-06', 'Utiliser position, orientation et angle', 'Je repère où je suis et de quel côté aller.', 'Un trajet prédit puis corrigé avec ses directions.', [], ['/outils?outil=geometrie']],
  ['COMP-07', 'Lire une mesure ou un graphique et reconnaître une incertitude', 'Je lis une mesure et j’explique ce qu’elle ne dit pas.', 'Une lecture de mesure avec son unité et une limite.', ['COMP-05'], []],
  ['COMP-08', 'Construire une séquence d’instructions', 'Je place des instructions dans un ordre utile.', 'Un programme personnel et une explication de son ordre.', ['COMP-03'], []],
  ['COMP-09', 'Répéter une action un nombre choisi de fois', 'Je répète une action un nombre choisi de fois.', 'Remplacement d’actions répétées par une boucle et prédiction du résultat.', ['COMP-08'], []],
  ['COMP-10', 'Utiliser une condition et une variable simple', 'Je choisis une action selon une situation et je garde un nombre en mémoire.', 'Deux essais montrant les deux branches d’une condition.', ['COMP-08'], []],
  ['COMP-11', 'Prévoir et suivre un programme pas à pas', 'Je prévois ce qui va se passer puis je compare.', 'Prédiction conservée avant un essai et comparaison avec la trace.', ['COMP-08'], []],
  ['COMP-12', 'Reproduire une erreur et tester une correction', 'Je cherche où ça change et je teste ma réparation.', 'Un essai qui reproduit l’erreur puis un nouvel essai après modification.', ['COMP-11'], []],
  ['COMP-13', 'Formuler une hypothèse et changer une seule chose pour la tester', 'Je change une seule chose pour essayer mon idée.', 'Hypothèse, paramètre modifié et comparaison des résultats.', ['COMP-04'], []],
  ['COMP-14', 'Séparer les exemples pour apprendre et les exemples pour tester', 'Je garde des exemples nouveaux pour vérifier.', 'Séparation expliquée de deux ensembles d’exemples.', ['COMP-02'], []],
  ['COMP-15', 'Repérer quand et pourquoi la machine se trompe', 'Je montre quand la machine se trompe.', 'Un contre-exemple et une condition où le modèle est limité.', ['COMP-14'], []],
  ['COMP-16', 'Comparer en disant ce qui compte', 'Je choisis ce qui compte et j’explique ma préférence.', 'Comparaison de deux solutions sur le même critère.', ['COMP-04'], []],
  ['COMP-17', 'Donner les informations utiles et demander ce qui manque', 'Je donne les informations utiles et je demande ce qui manque.', 'Une demande de précision liée au résultat recherché.', ['COMP-02'], []],
  ['COMP-18', 'Choisir ce que l’on confie et vérifier le résultat', 'Je choisis ce que je confie et ce que je vérifierai.', 'Contribution déléguée nommée et vérification indépendante.', ['COMP-04', 'COMP-17'], []],
  ['COMP-19', 'Écouter un avis et améliorer son projet', 'J’écoute un avis et j’essaie une amélioration.', 'Une nouvelle version reliée à un retour précis.', ['COMP-04'], []],
  ['COMP-20', 'Expliquer ses choix, les aides reçues et ce qui reste à faire', 'Je raconte mes choix, mes aides et ce qui reste à essayer.', 'Explication personnelle, aide reçue et limite de la production.', [], []],
];

export const COMPETENCIES: readonly Competency[] = entries.map(([id, label, childDescription, evidence, prerequisites, tools]) => ({
  id, version: 1, label, childDescription, evidenceExamples: [evidence], prerequisites, tools,
  schoolReferences: [{ status: 'unverified', label: 'Correspondance scolaire à vérifier ; code interne à Précepteur.' }],
}));

export function getCompetency(id: string): Competency | undefined {
  return COMPETENCIES.find((competency) => competency.id === id);
}

export function isCompetencyId(id: unknown): id is CompetencyId {
  return typeof id === 'string' && getCompetency(id) !== undefined;
}
