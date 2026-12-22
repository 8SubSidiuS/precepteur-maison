/**
 * Le catalogue de « Ma boîte à outils » : un seul endroit qui dit quels outils existent, dans quel tiroir
 * ils sont rangés, pour quels âges et à partir de quelle classe. L'écran d'accueil et le Dojo lisent ce
 * catalogue ; chaque outil vit dans son propre composant (voir `OutilsContent.tsx`).
 *
 * Règles de l'enfant : peu de choix à la fois (un tiroir ouvert, pas dix cartes), des noms d'objets
 * réels (« équerre », « tableau de conversion »), et un outil qui aide sans faire à la place.
 */

import type { AgeBand } from '@/stores/useProfileStore';
import { GRADES, resolveGrade, type GradeId } from '@/ui/grade';
import type { ToolId } from '@/ui/dojo/curriculum';

export type DrawerId = 'maths' | 'francais' | 'anglais' | 'geographie' | 'inventions';

export interface DrawerMeta {
  id: DrawerId;
  label: string;
}

export const DRAWERS: DrawerMeta[] = [
  { id: 'maths', label: 'Maths' },
  { id: 'francais', label: 'Français' },
  { id: 'anglais', label: 'Anglais' },
  { id: 'geographie', label: 'Géographie' },
  { id: 'inventions', label: 'Mes inventions' },
];

type ByBand = { explorateur: string; aventurier: string; pilote: string };

export interface ToolMeta {
  id: ToolId;
  title: string;
  drawer: DrawerId;
  /** Première classe où l'outil a du sens (null : dès le CP). */
  fromGrade: GradeId | null;
  /** Phrase de la carte d'accueil, adaptée à l'âge. */
  description: ByBand;
  /** Phrase sous le titre, dans l'outil ouvert. */
  lead: ByBand;
  /** Compétence du Permis PC que l'outil peut valider. */
  skill?: { id: string; code: string };
}

export const TOOLS: ToolMeta[] = [
  {
    id: 'operations',
    title: 'Opérations posées',
    drawer: 'maths',
    fromGrade: null,
    description: {
      explorateur: 'Pose tes calculs bien droits.',
      aventurier: 'Pose ton calcul et vérifie chaque colonne.',
      pilote: 'Les quatre opérations posées, colonne par colonne.',
    },
    lead: {
      explorateur: 'Écris ton calcul : chaque chiffre a sa case.',
      aventurier: 'Calcule une colonne à la fois, comme sur ton cahier.',
      pilote: 'Saisis l’opération, calcule case par case, vérifie quand tu veux.',
    },
    skill: { id: 'dojo-4-1', code: '4.1' },
  },
  {
    id: 'tables',
    title: 'Tables de multiplication',
    drawer: 'maths',
    fromGrade: 'CE1',
    description: {
      explorateur: 'Toutes les tables, sous les yeux.',
      aventurier: 'Retrouve un résultat ou joue à cache-cache.',
      pilote: 'Tableau de Pythagore et entraînement.',
    },
    lead: {
      explorateur: 'Retrouve un résultat, ou joue à cache-cache avec les tables.',
      aventurier: 'Explore les tables à ton rythme, sans chrono.',
      pilote: 'Consulte ou entraîne-toi, sans chrono.',
    },
  },
  {
    id: 'conversions',
    title: 'Tableau de conversion',
    drawer: 'maths',
    fromGrade: 'CE2',
    description: {
      explorateur: 'Passe d’une unité à une autre.',
      aventurier: 'Passe des cm aux m, des g aux kg ou des minutes aux heures.',
      pilote: 'Tableau de conversion et problèmes en 3 étapes.',
    },
    lead: {
      explorateur: 'Pose ton nombre dans le tableau.',
      aventurier: 'Choisis tes unités et suis la virgule dans le tableau.',
      pilote: 'Pose, déplace la virgule, complète par des zéros.',
    },
    skill: { id: 'dojo-4-2', code: '4.2' },
  },
  {
    id: 'geometrie',
    title: 'Trousse de géométrie',
    drawer: 'maths',
    fromGrade: 'CE2',
    description: {
      explorateur: 'Règle, équerre et compas, sans rien faire tomber.',
      aventurier: 'Trace et mesure avec la règle, le compas ou le rapporteur.',
      pilote: 'Feuille de construction : les instruments s’accrochent aux points.',
    },
    lead: {
      explorateur: 'Choisis un instrument, puis clique sur la feuille.',
      aventurier: 'Tu peux changer d’instrument sans effacer ton dessin.',
      pilote: 'Retrouve les étapes de ta construction sous le dessin.',
    },
    skill: { id: 'dojo-4-3', code: '4.3' },
  },
  {
    id: 'fractions',
    title: 'Fractions',
    drawer: 'maths',
    fromGrade: 'CM1',
    description: {
      explorateur: 'Des parts de gâteau pour voir les fractions.',
      aventurier: 'Colorie des parts et compare les fractions.',
      pilote: 'Fractions en bandes, comparaison et égalités.',
    },
    lead: {
      explorateur: 'Choisis en combien de parts couper.',
      aventurier: 'Colorie des parts pour voir la fraction s’écrire.',
      pilote: 'Visualise, compare, simplifie.',
    },
  },
  {
    id: 'droite',
    title: 'Droite graduée',
    drawer: 'maths',
    fromGrade: 'CE2',
    description: {
      explorateur: 'Une ligne pour ranger les nombres.',
      aventurier: 'Place les nombres et zoome entre deux graduations.',
      pilote: 'Placer, lire, zoomer sur les décimaux.',
    },
    lead: {
      explorateur: 'Clique sur la ligne pour placer ton nombre.',
      aventurier: 'Place ton nombre, puis zoome entre deux graduations pour être précis.',
      pilote: 'Choisis l’échelle, place un nombre ou lis une abscisse.',
    },
  },
  {
    id: 'lecteur',
    title: 'Lecteur',
    drawer: 'francais',
    fromGrade: null,
    description: {
      explorateur: 'Lis une ligne à la fois.',
      aventurier: 'Lis ton texte en grand avec une règle pour suivre les lignes.',
      pilote: 'Règle de lecture, espacement et repères de lettres.',
    },
    lead: {
      explorateur: 'Colle ton texte, puis avance ligne par ligne.',
      aventurier: 'Lis plus facilement : avance ligne par ligne ou mets les syllabes en couleur.',
      pilote: 'Choisis une règle, des couleurs ou des repères de lettres.',
    },
  },
  {
    id: 'conjugaison',
    title: 'Conjugaison',
    drawer: 'francais',
    fromGrade: 'CE1',
    description: {
      explorateur: 'Écris un verbe, regarde-le se conjuguer.',
      aventurier: 'Trouve le bon temps et repère les terminaisons.',
      pilote: 'Tableaux de conjugaison, terminaisons surlignées.',
    },
    lead: {
      explorateur: 'Écris un verbe à l’infinitif.',
      aventurier: 'Écris un verbe ou choisis un exemple.',
      pilote: 'Écris un verbe ou choisis un exemple.',
    },
  },
  {
    id: 'anglais',
    title: 'Écoute en anglais',
    drawer: 'anglais',
    fromGrade: null,
    description: {
      explorateur: 'Écoute un mot anglais, répète-le.',
      aventurier: 'Écoute les mots enregistrés et crée ta liste de révision.',
      pilote: 'Prononciation à vitesse réglable, liste de mots.',
    },
    lead: {
      explorateur: 'Choisis un mot, écoute et répète.',
      aventurier: 'Écoute un mot, répète-le puis réécoute au ralenti.',
      pilote: 'Écoute les exemples ou enrichis ta liste de mots.',
    },
  },
  {
    id: 'globe',
    title: 'Globe terrestre',
    drawer: 'geographie',
    fromGrade: null,
    description: {
      explorateur: 'Fais tourner la Terre avec ton doigt.',
      aventurier: 'Tourne le globe et zoome sur les continents, les océans et les pays.',
      pilote: 'Explore le monde, situe un pays et lis ses coordonnées sur le globe.',
    },
    lead: {
      explorateur: 'Touche la Terre et fais-la tourner.',
      aventurier: 'Choisis un pays ou fais glisser la Terre pour voyager.',
      pilote: 'Explore les continents, puis rapproche-toi pour voir les frontières.',
    },
  },
  {
    id: 'micro',
    title: 'Mes petits outils',
    drawer: 'inventions',
    fromGrade: null,
    description: {
      explorateur: 'De petits outils à essayer.',
      aventurier: 'De petits outils visuels pour mieux comprendre une leçon. Tu peux en inventer un.',
      pilote: 'Des outils visuels courts. Tu peux aussi en proposer.',
    },
    lead: {
      explorateur: 'De petits outils pour comprendre.',
      aventurier: 'Imagine un outil qui pourrait t’aider dans tes devoirs.',
      pilote: 'Outils visuels courts, et tu peux en proposer de nouveaux.',
    },
  },
];

export function toolMeta(id: string | null | undefined): ToolMeta | undefined {
  return TOOLS.find((t) => t.id === id);
}

/** Vrai si l'outil a du sens pour cette classe (une classe inconnue montre tout). */
export function toolFitsGrade(tool: ToolMeta, gradeRaw: string | null | undefined, age?: number | null): boolean {
  if (!tool.fromGrade) return true;
  const grade = resolveGrade(gradeRaw, age);
  if (!grade) return true;
  const at = GRADES.indexOf(grade as (typeof GRADES)[number]);
  const from = GRADES.indexOf(tool.fromGrade as (typeof GRADES)[number]);
  // Une classe hors de la liste (impossible aujourd'hui, la Terminale en fait partie) ouvrirait tout.
  return at === -1 || from === -1 || at >= from;
}

/** Les outils visibles d'un tiroir pour cet enfant. */
export function toolsInDrawer(drawer: DrawerId, gradeRaw: string | null | undefined, age?: number | null): ToolMeta[] {
  return TOOLS.filter((t) => t.drawer === drawer && toolFitsGrade(t, gradeRaw, age));
}

/** Le tiroir est-il utile à cet enfant (au moins un outil) ? Le tiroir des inventions est toujours là. */
export function drawersFor(gradeRaw: string | null | undefined, age?: number | null): DrawerMeta[] {
  return DRAWERS.filter((d) => d.id === 'inventions' || toolsInDrawer(d.id, gradeRaw, age).length > 0);
}

export type { AgeBand };
