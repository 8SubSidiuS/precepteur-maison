/**
 * Données du Studio d’idées : ateliers, mondes de l’étincelle, brief et questions du double tamis.
 * Les contenus des ateliers (esquisses, crash-tests) restent dans `studio-director`.
 */

import type { StudioCreationPostcard, StudioWorkshopId, StudioWorkshopPreset } from '@/engines/daily-life/studio-director';
import type { DivergentNuggetEntry } from '@/engines/critical-ai/double-sieve-eval';
import type { AgeBand } from '@/stores/useProfileStore';
import type { ResolvedUnivers } from '@/ui/univers';

/* -------------------------------------------------------------------------- */
/* Studio                                                                      */
/* -------------------------------------------------------------------------- */

export interface AtelierMeta {
  id: StudioWorkshopId;
  slug: string;
  titre: string;
  /** Une phrase courte, lisible en entier à 11 ans (la carte de l'atelier ne la coupe jamais). */
  description: string;
  /** Univers dont c’est l’atelier « maison » (affiché en premier, avec une pastille). */
  univers: ResolvedUnivers | null;
  /** Proposé aux 6-8 ans. */
  explorateur: boolean;
  teinte: 'cap' | 'kelp' | 'wax' | 'lilac';
}

export const ATELIERS: AtelierMeta[] = [
  {
    id: 'WORKSHOP_SHIP_ENGINEERING',
    slug: 'navire',
    titre: 'Navire du futur',
    description: 'Invente un ferry du futur qui traverse les tempêtes sans secouer personne.',
    univers: 'traversee',
    explorateur: true,
    teinte: 'cap',
  },
  {
    id: 'WORKSHOP_CLIMBING_TOPO_ADVENTURE',
    slug: 'grande-voie',
    titre: 'Grande voie',
    description: 'Invente une grande voie d’escalade, avec son passage le plus dur.',
    univers: 'falaise',
    explorateur: true,
    teinte: 'kelp',
  },
  {
    id: 'WORKSHOP_FREE_CURIOSITY_LAB',
    slug: 'et-si',
    titre: 'Et si… ?',
    description: 'Pose une question folle et cherche ce qui se passerait vraiment.',
    univers: 'orbite',
    explorateur: true,
    teinte: 'lilac',
  },
  {
    id: 'WORKSHOP_CHALLENGE_MINIGAME_CREATOR',
    slug: 'defis',
    titre: 'Défis et mini-jeux',
    description: 'Crée une énigme ou un mini-jeu pour piéger tes amis.',
    // Pas d'univers « maison » : les dés et le cadenas de sa vignette ne montrent ni piste ni virage, et « Ton univers » ne se pose que sur
    // un atelier dont le dessin montre cet univers (le ferry, la falaise, le télescope ; Tome 14, C-19).
    univers: null,
    explorateur: false,
    teinte: 'wax',
  },
];

export function atelierParSlug(slug: string): AtelierMeta | undefined {
  return ATELIERS.find((a) => a.slug === slug);
}

export function atelierParId(id: string): AtelierMeta | undefined {
  return ATELIERS.find((a) => a.id === id);
}

/** Ateliers visibles pour un palier, l’atelier de l’univers de l’enfant en premier. */
export function ateliersPourAge(band: AgeBand, univers: ResolvedUnivers): AtelierMeta[] {
  const liste = band === 'explorateur' ? ATELIERS.filter((a) => a.explorateur) : ATELIERS;
  return [...liste].sort((a, b) => Number(b.univers === univers) - Number(a.univers === univers));
}

/** Quand le projet est trop flou, le Studio pose ces deux questions (il ne répond jamais à ta place). */
export const QUESTIONS_ARCHITECTE: Record<StudioWorkshopId, [string, string]> = {
  WORKSHOP_SHIP_ENGINEERING: ['Combien de ponts ?', 'Quel problème doit-il résoudre (tempête, poids, vitesse…) ?'],
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: ['Combien de longueurs ?', 'Quel est le passage le plus dur, et pourquoi ?'],
  WORKSHOP_FREE_CURIOSITY_LAB: ['Quelle idée folle veux-tu tester ?', 'Quel chiffre veux-tu comparer ?'],
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: ['Combien d’énigmes ?', 'Quel piège le joueur doit-il éviter ?'],
};

/* -------------------------------------------------------------------------- */
/* Les mots de l'enfant : projet, choix, test du réel                         */
/* -------------------------------------------------------------------------- */
/*
 * Le moteur du Studio parle un langage d'ingénieur (« mer de force 9 », « ailerons stabilisateurs », « centre de
 * gravité », « mouflage »). L'enfant de 11 ans, lui, lit ce qui suit. Rien n'est changé dans le moteur : les
 * identifiants (atelier, option de test) restent ceux du moteur, seul le TEXTE AFFICHÉ est reformulé.
 * Les brouillons et les cartes déjà enregistrés gardent les mots d'origine (retrouvés par leur texte).
 */

/** Un exemple de projet « précis » et un exemple « trop flou » par atelier. */
export const MODELES_PROJET: Record<StudioWorkshopId, { precis: string; flou: string }> = {
  WORKSHOP_SHIP_ENGINEERING: {
    precis:
      'Je veux un ferry qui traverse une grosse tempête sans que personne ne soit malade, avec un garage lourd tout en bas, deux grandes ailes sous l’eau pour le tenir droit et une salle vitrée suspendue.',
    flou: 'Fais un bateau',
  },
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: {
    precis:
      'Je veux une voie d’escalade de 3 longueurs sur une grande falaise, avec un passage dans une fissure où il faut coincer les pieds et un endroit à l’abri du vent pour se reposer.',
    flou: 'Invente une histoire d’escalade',
  },
  WORKSHOP_FREE_CURIOSITY_LAB: {
    precis:
      'Et si on vidait toute l’eau entre le continent et la Corse : quelle serait la profondeur du canyon au fond de la mer, et combien de jours faudrait-il pour le traverser à pied, à 4 km par heure ?',
    flou: 'Explique la mer',
  },
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: {
    precis:
      'Je crée une enquête dans un vieux musée, la nuit, où mes amis doivent ouvrir 3 portes en évitant un piège entre les mètres et les décimètres, avec un faux indice donné par un gardien distrait.',
    flou: 'Fais un quiz de maths',
  },
};

/** Les choix du projet, reformulés (la clé est le texte d'origine du moteur, qui reste ce qu'on enregistre). */
const CHOIX_SIMPLES: Record<string, string> = {
  'Ailerons stabilisateurs gyroscopiques sous la coque': 'De grandes ailes sous l’eau pour garder le bateau droit',
  'Pont panoramique anti-houle suspendu par câbles': 'Une grande salle vitrée suspendue, qui ne bouge pas avec les vagues',
  'Propulsion hybride hydrogène + voiles rigides rétractables': 'Un moteur propre, avec de grandes voiles qui se replient',
  'Garage central à ballast automatique ultra-bas': 'Un garage lourd tout en bas pour garder l’équilibre',
  'Départ depuis une barge amarrée au pied des falaises de Bonifacio': 'Un départ en bateau, au pied de la falaise',
  'Crux en dévers au-dessus de l’écume à 45 mètres de haut': 'Le passage le plus dur : un surplomb au-dessus des vagues, à 45 mètres de haut',
  'Relais sécurisé dans une grotte marine abritée du vent': 'Une pause à l’abri du vent, dans une grotte de la falaise',
  'Système de poulie de hissage pour le sac de bivouac': 'Une poulie pour hisser le sac de camping',
  'Hypothèse physique audacieuse (« Et si la Méditerranée... »)': 'Une idée folle à tester (« Et si la mer disparaissait… »)',
  'Comparaison chiffrée concrète (taille, vitesse, pression)': 'Une comparaison avec des chiffres (taille, vitesse…)',
  'Piège logique à éviter dans l’explication': 'Un piège à éviter dans ton explication',
  'Un indice caché dans les unités (mètres vs décimètres)': 'Un indice caché dans les unités (mètres ou décimètres ?)',
  'Un faux témoin sur le pont du ferry qui inverse l’ordre de grandeur': 'Un faux témoin qui annonce un chiffre beaucoup trop grand ou trop petit',
  'Trois portes verrouillées par un code de géométrie 6e': 'Trois portes fermées par un code de maths',
  'Un joker « Appel au Capitaine » si le joueur tombe dans le piège': 'Un joker « Appel à un ami » si le joueur tombe dans le piège',
};

/** Le choix tel que l'enfant le lit ; inconnu du dictionnaire, il reste tel quel. */
export function libelleChoix(texteMoteur: string): string {
  return CHOIX_SIMPLES[texteMoteur] ?? texteMoteur;
}

/** Les anciennes cartes encodent leurs choix à la fin du projet. */
export function choixDeLaCarte(carte: Pick<StudioCreationPostcard, 'reviewedChoicesFr'>, contraintes: string[]) {
  const relus = carte.reviewedChoicesFr;
  if (Array.isArray(relus)) {
    const lisibles = relus.filter((texte) => typeof texte === 'string' && texte.trim() !== '');
    if (lisibles.length > 0 || relus.length === 0) return { choix: lisibles, relue: true };
  }
  return { choix: contraintes.map(libelleChoix), relue: false };
}

/** Ce que la nature « dit » dans chaque test du réel, en une phrase (clé : le nom de la loi dans le moteur). */
const LOIS_SIMPLES: Record<string, string> = {
  'Centre de gravité & Poussée d’Archimède': 'Un poids placé haut fait pencher le bateau',
  'Poulie mobile & Démultiplication des forces (Mouflage)': 'La poulie, qui aide à tirer moins fort',
  'Pression hydrostatique (+1 bar tous les 10 mètres)': 'Plus on descend, plus l’eau appuie fort',
  'Règle d’équité ludique (Indice visible mais camouflé)': 'Un bon piège reste toujours juste',
};

export function nettoyerTitreEsquisse(titre: string): string {
  return titre.replace(/^Esquisse [AB]\s*—\s*/u, '');
}

export function nomLoiSimple(nomMoteur: string): string {
  return LOIS_SIMPLES[nomMoteur] ?? nomMoteur;
}

export interface TestReelSimple {
  question: string;
  /** Texte et résultat de chaque essai, associés aux identifiants du moteur. */
  options: Record<string, { texte: string; explication: string }>;
  adaptations: [string, string];
}

export const CONSIGNE_ADAPTATION_REEL = 'À ton tour. Choisis ce que tu veux changer dans ta création, ou écris ton idée.';
export const LIMITE_ADAPTATION_REEL = 240;

export function lectureEssaisReel(test: TestReelSimple) {
  return [test.question, ...Object.values(test.options).map(option => option.texte + '.')].join(' ');
}

export function lectureAdaptationsReel(test: TestReelSimple) {
  return [CONSIGNE_ADAPTATION_REEL, ...test.adaptations].join(' ');
}

/** Des essais guidés sur un modèle simple, puis un choix de création pour l’enfant. */
export const TESTS_REEL: Record<StudioWorkshopId, TestReelSimple> = {
  WORKSHOP_SHIP_ENGINEERING: {
    question: 'Sur ce ferry, essaie de déplacer les machines. Regarde ce qui se passe quand la mer le fait pencher.',
    options: {
      'opt-gravity-low': {
        texte: 'Mettre les machines en bas du ferry',
        explication: 'Quand les machines sont en bas, le ferry de l’essai penche moins.',
      },
      'opt-gravity-wind': {
        texte: 'Mettre les machines en haut du ferry',
        explication: 'Quand les machines sont en haut, le ferry de l’essai penche davantage.',
      },
    },
    adaptations: [
      'Je garde le cinéma en haut et je descends les machines.',
      'Je réserve le haut aux passagers et je range les charges lourdes en bas.',
    ],
  },
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: {
    question: 'Sur une maquette au sol, essaie deux idées pour soulever un sac avec moins d’effort.',
    options: {
      'opt-pulley-mouflage': {
        texte: 'Faire monter une poulie avec le sac',
        explication: 'Deux brins portent le sac. Sur la maquette, tu tires moins fort, mais tu tires plus de corde.',
      },
      'opt-pulley-knot': {
        texte: 'Ajouter des nœuds à la corde',
        explication: 'Le sac pèse toujours autant. Les nœuds seuls ne réduisent pas l’effort pour le soulever.',
      },
    },
    adaptations: [
      'Je prévois deux sacs plus légers à hisser chacun à son tour.',
      'Je dessine un monte-sac et je prévois de la place pour la corde.',
    ],
  },
  WORKSHOP_FREE_CURIOSITY_LAB: {
    question: 'Au fond de l’eau, la poussée est forte. Compare deux formes de hublot pour un sous-marin.',
    options: {
      'opt-pressure-depth': {
        texte: 'Essayer une vitre épaisse et bombée',
        explication: 'La forme bombée répartit mieux la poussée de l’eau sur la vitre de l’essai.',
      },
      'opt-pressure-cold': {
        texte: 'Essayer une vitre fine et plate',
        explication: 'Dans cet essai, l’eau appuie trop fort sur cette vitre, qui se déforme.',
      },
    },
    adaptations: [
      'Je garde ma grande fenêtre et j’explore moins profond.',
      'Je dessine un petit hublot épais et bombé pour regarder les poissons.',
    ],
  },
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: {
    question: 'Imagine un ami qui joue à ton énigme. Qu’est-ce qui peut l’aider à éviter le piège ?',
    options: {
      'opt-fair-clue': {
        texte: 'Montrer un indice dès le départ',
        explication: 'Avec l’indice sous les yeux, ton ami peut comprendre le piège et faire un choix.',
      },
      'opt-impossible-clue': {
        texte: 'Garder secrète la règle du piège',
        explication: 'Ton ami ne voit aucun indice. Il ne peut pas savoir comment éviter le piège.',
      },
    },
    adaptations: [
      'Je montre un dessin qui donne un indice au départ.',
      'Je mets une phrase courte avec l’indice près du premier choix.',
    ],
  },
};

export interface Monde {
  id: string;
  /** Texte affiché sur la carte. */
  label: string;
  /** Morceau de phrase : « Et si {phrase} rencontrait … ? ». */
  phrase: string;
}

/** Premier monde : propre à l’atelier. */
export const MONDES_ATELIER: Record<StudioWorkshopId, Monde[]> = {
  WORKSHOP_SHIP_ENGINEERING: [
    { id: 'ferry', label: 'Un ferry', phrase: 'un ferry' },
    { id: 'voilier', label: 'Un voilier', phrase: 'un voilier' },
    { id: 'sous-marin', label: 'Un sous-marin', phrase: 'un sous-marin' },
    { id: 'station', label: 'Une station flottante', phrase: 'une station flottante' },
  ],
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: [
    { id: 'falaise', label: 'Une falaise', phrase: 'une falaise' },
    { id: 'phare', label: 'Un phare', phrase: 'un phare' },
    { id: 'grotte', label: 'Une grotte marine', phrase: 'une grotte marine' },
    { id: 'refuge', label: 'Un refuge de montagne', phrase: 'un refuge de montagne' },
  ],
  WORKSHOP_FREE_CURIOSITY_LAB: [
    { id: 'volcan', label: 'Un volcan', phrase: 'un volcan' },
    { id: 'espace', label: 'L’espace', phrase: 'l’espace' },
    { id: 'abysses', label: 'Le fond de la mer', phrase: 'le fond de la mer' },
    { id: 'orage', label: 'Un orage', phrase: 'un orage' },
  ],
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: [
    { id: 'enquete', label: 'Une enquête', phrase: 'une enquête' },
    { id: 'escape', label: 'Un escape game', phrase: 'un escape game' },
    { id: 'labyrinthe', label: 'Un labyrinthe', phrase: 'un labyrinthe' },
    { id: 'piste', label: 'Un jeu de piste', phrase: 'un jeu de piste' },
  ],
};

const MONDES_SURPRISE: Monde[] = [
  { id: 'cirque', label: 'Un cirque', phrase: 'un cirque' },
  { id: 'cuisine', label: 'Une cuisine', phrase: 'une cuisine' },
  { id: 'orchestre', label: 'Un orchestre', phrase: 'un orchestre' },
  { id: 'jardin', label: 'Un jardin', phrase: 'un jardin' },
];

/** « Escalade (Voie & Bloc) » → « Escalade » ; « Ferries & Grands Navires » → « Ferries » (court et lisible). */
export function nomCourtPassion(label: string): string {
  const court = label.replace(/\s*\([^)]*\)/g, '').split('&')[0].trim();
  return court || label.trim();
}

/** Second monde : les passions de l’enfant d’abord, puis des mondes surprises. */
export function mondesSurprise(passions: Array<{ id: string; label: string }>, max: number): Monde[] {
  const siennes: Monde[] = passions.slice(0, 2).map((p) => ({
    id: `passion-${p.id}`,
    label: `Le monde « ${nomCourtPassion(p.label)} »`,
    phrase: `le monde « ${nomCourtPassion(p.label)} »`,
  }));
  return [...siennes, ...MONDES_SURPRISE].slice(0, max);
}

/** Phrase d’étincelle : « Et si un ferry rencontrait un cirque ? » */
export function phraseEtincelle(a: Monde, b: Monde): string {
  return `Et si ${a.phrase} rencontrait ${b.phrase} ?`;
}

/**
 * Brief écrit à la place de l’enfant pour les 6-8 ans (qui dessinent au lieu d’écrire) :
 * il reprend exactement ses trois décisions, que le Studio vérifie comme les autres.
 */
export function briefDepuisDecisions(etincelle: string, decisions: string[]): string {
  const liste = decisions.map((d) => d.charAt(0).toLocaleLowerCase('fr-FR') + d.slice(1)).join(' ; ');
  return `${etincelle} Mon projet, mes décisions : ${liste}.`;
}

/** Texte de départ du brief (jamais de page blanche). */
export function amorceBrief(etincelle: string): string {
  return `${etincelle} Je veux `;
}

export function trouverEsquisse(atelier: StudioWorkshopPreset, id: 'A' | 'B') {
  return atelier.sketches.find((s) => s.sketchId === id) ?? atelier.sketches[0];
}

/* -------------------------------------------------------------------------- */
/* Double tamis : questions proposées                                         */
/* -------------------------------------------------------------------------- */

export interface QuestionTamis {
  id: string;
  matiere: DivergentNuggetEntry['subject'];
  enonce: string;
  exemple: string;
  motsCoeur: string[];
  motsProf: string[];
}

/** « Physique-Logique » est la valeur enregistrée avec les pépites ; à l’écran, la matière porte son nom du collège. */
export const nomMatiere = (matiere: string) => (matiere === 'Physique-Logique' ? 'Physique-chimie' : matiere);

export const QUESTIONS_TAMIS: QuestionTamis[] = [
  {
    id: 'ulysse',
    matiere: 'Français',
    enonce: 'Pourquoi Ulysse dit-il au Cyclope qu’il s’appelle « Personne » ?',
    exemple: 'Ulysse donne « Personne » comme nom. Quand le Cyclope appelle au secours, ses voisins comprennent que personne ne l’attaque. Ils repartent.',
    motsCoeur: ['personne', 'cyclope', 'secourir', 'piège', 'ruse'],
    motsProf: ['ruse', 'jeu de mots', 'calembour', 'secourir'],
  },
  {
    id: 'portail',
    matiere: 'Maths',
    enonce:
      'Un terrain mesure 48 m sur 25 m. Il faut du grillage tout autour, sauf pour un portail de 3,5 m. Comment trouver la longueur de grillage ?',
    exemple: 'Le rectangle a deux côtés de 48 mètres et deux de 25 mètres. Son tour mesure 146 mètres. On retire les 3,5 mètres du portail. Il faut donc 142,5 mètres de grillage.',
    motsCoeur: ['périmètre', 'portail', 'soustrai', '142,5', '146', 'tour'],
    motsProf: ['périmètre', 'parenthèses', '146', '142,5'],
  },
  {
    id: 'flotter',
    matiere: 'Physique-Logique',
    enonce: 'Comment un navire très lourd, en acier, peut-il flotter et rester stable dans la houle ?',
    exemple: 'La coque déplace de l’eau. L’eau pousse le navire vers le haut. Placer les charges lourdes en bas abaisse le centre de gravité et aide le navire à rester stable.',
    motsCoeur: ['archimède', 'poussée', 'air', 'creux', 'volume', 'eau', 'lest', 'ballast', 'gravité'],
    motsProf: ['poussée', 'archimède', 'volume', 'gravité'],
  },
];

export const CONSIGNE_COMPARAISON_TAMIS = 'Quel détail de ton idée veux-tu garder ou préciser ?';

export const AMORCE_TAMIS = 'Écris comme ça te vient : une image, une comparaison, un dessin avec des mots…';
