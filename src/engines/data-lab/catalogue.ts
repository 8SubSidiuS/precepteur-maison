import { DATA_LAB_ACTIVITY_ID, DATA_LAB_ENGINE_VERSION, DATA_LAB_LIMITS, type DataCard, type DataLabDraft, type Dataset } from './types';
import { oracleQuay } from './learning';

const card = (id: string, length: number, mass: number, split: DataCard['split']): DataCard => ({ id, features: { length, mass }, label: split === 'test' ? oracleQuay({ length, mass }) : null, split, source: 'provided' });
export const INITIAL_DATASET: Dataset = { version: 1, cards: [
  card('train-1', 1, 1, 'train'), card('train-2', 3, 3, 'train'), card('train-3', 5, 5, 'train'),
  card('train-4', 6, 6, 'train'), card('train-5', 8, 8, 'train'), card('train-6', 10, 10, 'train'),
  card('test-1', 4, 10, 'test'), card('test-2', 7, 1, 'test'), card('test-3', 2, 4, 'test'), card('test-4', 9, 7, 'test'),
] };

export const DATA_LAB_ACTIVITY = {
  id: DATA_LAB_ACTIVITY_ID,
  contentVersion: '1',
  engineVersion: DATA_LAB_ENGINE_VERSION,
  title: 'La machine qui trie les colis',
  instruction: 'La règle du port : un colis de 1 à 5 cm va au quai A, un colis de 6 à 10 cm va au quai B. La masse ne compte pas. Choisis un quai pour chaque colis. Ensuite, compare la machine et ta règle.',
  objectives: ['Séparer les exemples pour apprendre et pour tester', 'Comparer une méthode apprise à une règle', 'Expliquer une erreur à partir des exemples'],
  competencies: ['COMP-02', 'COMP-14', 'COMP-15', 'COMP-13'],
  prerequisites: ['Lire un entier de 1 à 10', 'Distinguer longueur en cm et masse en g'],
  initialDataset: INITIAL_DATASET,
  allowedCommands: ['Ajouter, modifier, étiqueter ou supprimer une carte', 'Choisir explicitement entraînement ou test', 'Choisir 1 ou 3 voisins', 'Écrire une règle de seuil', 'Entraîner puis évaluer', 'Demander un nouveau jeu de test'],
  constraints: ['80 cartes maximum', 'Aucune paire longueur–masse identique', 'Une carte réservée au test ne devient jamais une carte d’entraînement', '20 évaluations maximum dans un atelier'],
  successCriteria: ['Deux ensembles distincts', 'Comparer la règle et le modèle sur les mêmes cartes', 'Repérer une erreur et expliquer une correction possible ou une limite'],
  testRefs: ['data-lab.test.ts: reference rule outperforms both k values', 'data-lab.test.ts: exact duplicate leakage', 'data-lab.test.ts: immutable reproducible evaluation'],
  hints: ['La règle du port utilise seulement la longueur.', 'Dans les exemples initiaux, un colis long est aussi lourd. Est-ce toujours vrai dans le test ?', 'Un voisin ressemble selon les deux nombres ; cette ressemblance peut tromper.'],
  errorExplanations: ['Une étiquette manque : le modèle ne sait pas quelle réponse apprendre.', 'Un doublon avec un autre nom reste le même exemple.', 'Des cartes d’entraînement modifiées demandent un nouvel entraînement.', 'Un score est comparé aux étiquettes choisies ; une étiquette de test incorrecte est signalée.'],
  expressionModes: ['Boutons et champs au clavier ou par clic', 'Explication en texte ou démonstration à un proche, puis quelques mots conservés dans le projet'],
  availableAids: ['Consigne lisible', 'Étiquettes de l’activité remplies sur demande', 'Exemples voisins du modèle consultables après le test'],
  modificationVariant: 'Corrige une étiquette d’entraînement ou ajoute un exemple moins corrélé, puis réentraîne et compare.',
  delayedVariant: 'Après avoir utilisé deux fois le même test, demande des cartes dont les couples longueur–masse n’ont pas encore été rencontrés.',
  dataRules: ['Cartes fictives traitées sur cet appareil', 'Aucun compte ou fournisseur IA', 'Aucun enregistrement de voix, de visage ou de frappe', 'Export de projet séparé du coffre de profil'],
  networkRequired: false,
  hardwareRequired: false,
  modelLimits: ['Ce modèle mémorise des exemples et cherche leurs voisins : il ne représente pas toutes les IA.', 'Les deux grandeurs sont normalisées par leur même plage de neuf unités ; le modèle donne autant de poids à la masse qu’à la longueur.', 'À distance égale, la plus petite longueur puis la plus petite masse départagent les voisins ; ce choix fixe n’est pas une preuve de justesse.', 'La détection des doublons ne détecte que des valeurs exactement identiques, pas tous les exemples trop semblables.', 'La grille ne contient que 100 couples possibles : les tests inédits finissent par être épuisés.', 'Une réussite du programme ne mesure pas la compréhension de l’enfant.'],
  limits: DATA_LAB_LIMITS,
  reviewStatus: 'software-verified-human-review-pending',
} as const;

export function createInitialDataLabDraft(): DataLabDraft {
  return { dataset: JSON.parse(JSON.stringify(INITIAL_DATASET)) as Dataset, k: 1, rule: { feature: 'length', threshold: 5 }, model: null, evaluations: [], seenFeatureKeys: [], generation: 0 };
}
