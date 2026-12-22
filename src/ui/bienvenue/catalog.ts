/**
 * Données de la rencontre (« Bienvenue ») et de « Mon espace » : les 12 bulles de passions de chaque palier
 * d'âge, les couleurs, les noms du compagnon, les classes. Fichier sans React ni store (testable).
 * Contenus repris de l'ancienne modale de calibration (Tome 3 §1.2), réécrits pour l'enfant et pour son âge.
 */

import { translateAzertyTopRowToDigit } from '@/engines/hardware-ergonomics/azerty-copilot';
import { AGE_MAX, AGE_MIN, clampAge } from '@/stores/ageBands';
import type { AccentId, AgeBand } from '@/stores/useProfileStore';
import { GRADES, gradeForAge } from '@/ui/grade';
import { deLabel } from '@/ui/text';

export interface PassionBubble {
  id: string;
  /** Libellé enregistré dans le profil : reconnu par les moteurs (escalad, ferr, patiss, astro…). */
  label: string;
  icon: string;
  /** Trois nuances : ce qu'on aime vraiment dans cette passion. */
  nuances: [string, string, string];
}

/**
 * Les 12 bulles du palier Aventurier (9-12 ans). C'est aussi la liste « de référence » : un identifiant
 * (`escalade`, `animaux`…) désigne le même sujet à tous les âges, seuls le libellé et les nuances changent.
 */
const BUBBLES_AVENTURIER: PassionBubble[] = [
  {
    id: 'escalade',
    label: 'Escalade',
    icon: '🧗‍♀️',
    nuances: [
      'Chercher comment passer un bloc dur (le crux) et grimper en tête',
      'Lire la voie depuis le sol et repérer les prises de pied',
      'L’assurage en cordée et la confiance dans le matériel',
    ],
  },
  {
    id: 'ferries',
    label: 'Ferries & grands navires',
    icon: '⛴️',
    nuances: [
      'L’embarquement des voitures, les phares et les bateaux géants',
      'La passerelle du commandant, le radar et le cap au compas',
      'Les stabilisateurs anti-roulis et l’organisation des cabines',
    ],
  },
  {
    id: 'patisserie',
    label: 'Pâtisserie & cuisine',
    icon: '🥐',
    nuances: [
      'Peser au gramme près et réussir la chimie des gâteaux',
      'Décorer et inventer de nouvelles recettes',
      'Préparer tous les bols avant d’allumer le four',
    ],
  },
  {
    id: 'astronomie',
    label: 'Espace & astronomie',
    icon: '🔭',
    nuances: [
      'Les fusées, la station spatiale ISS et les orbites',
      'Les exoplanètes et les trous noirs',
      'Les constellations et l’observation du ciel',
    ],
  },
  {
    id: 'mangas',
    label: 'Mangas, BD & dessin',
    icon: '🎨',
    nuances: [
      'Inventer des personnages et leurs pouvoirs',
      'Dessiner des scènes d’action, case par case',
      'Les grands récits d’aventure et d’équipe',
    ],
  },
  {
    id: 'animaux',
    label: 'Animaux & nature',
    icon: '🐾',
    nuances: [
      'Comprendre comment les animaux communiquent et s’adaptent',
      'Les chevaux, chiens ou félins',
      'La faune sauvage et la protection de la nature',
    ],
  },
  {
    id: 'construction',
    label: 'Architecture & constructions',
    icon: '🏗️',
    nuances: [
      'Construire des bases, des ponts ou des mécanismes complexes',
      'Gérer l’énergie et les ressources d’une ville',
      'Tester si une structure résiste aux tempêtes',
    ],
  },
  {
    id: 'musique',
    label: 'Musique, danse & rythme',
    icon: '🎸',
    nuances: [
      'Retenir un rythme ou une chorégraphie à l’oreille',
      'Jouer d’un instrument ou chanter',
      'Créer des playlists selon l’énergie du moment',
    ],
  },
  {
    id: 'mythologie',
    label: 'Mythologie & enquêtes',
    icon: '🏛️',
    nuances: [
      'Les ruses d’Ulysse, d’Athéna et les monstres antiques',
      'Résoudre des énigmes policières avec des indices cachés',
      'Les cités disparues et les trésors archéologiques',
    ],
  },
  {
    id: 'volcans',
    label: 'Volcans & forces de la Terre',
    icon: '🌋',
    nuances: [
      'Les éruptions, la tectonique des plaques et les séismes',
      'Les minéraux, cristaux et fossiles',
      'Les phénomènes météo extrêmes (orages, cyclones)',
    ],
  },
  {
    id: 'robots',
    label: 'Robots & inventions',
    icon: '🤖',
    nuances: [
      'Comprendre ce qu’il y a sous le capot des machines et de l’IA',
      'Inventer des outils qui simplifient la vie',
      'Programmer des défis ou des mini-jeux',
    ],
  },
  {
    id: 'sport-equipe',
    label: 'Sports & défis',
    icon: '⚡',
    nuances: [
      'L’équilibre, la vitesse et la précision du geste',
      'La tactique collective sur le terrain',
      'Se dépasser sur un parcours chronométré',
    ],
  },
];

/**
 * Les 12 bulles du palier Explorateur (6-8 ans) : des mots simples et concrets, des questions plutôt
 * que des notions, rien d'abstrait. Les plus populaires sont sur la première page (6 bulles).
 */
const BUBBLES_EXPLORATEUR: PassionBubble[] = [
  {
    id: 'animaux',
    label: 'Les animaux',
    icon: '🐾',
    nuances: [
      'Comment parlent les animaux ?',
      'Les chevaux, les chiens et les chats',
      'Les animaux sauvages et la nature',
    ],
  },
  {
    id: 'dinosaures',
    label: 'Les dinosaures',
    icon: '🦖',
    nuances: [
      'Les gros dinosaures qui mangent de la viande',
      'Les fossiles qu’on trouve dans la terre',
      'Pourquoi les dinosaures ont disparu ?',
    ],
  },
  {
    id: 'astronomie',
    label: 'L’espace',
    icon: '🚀',
    nuances: ['Les fusées et les astronautes', 'Les planètes et les étoiles', 'La Lune et le Soleil'],
  },
  {
    id: 'mangas',
    label: 'Les dessins et les BD',
    icon: '🎨',
    nuances: [
      'Inventer des personnages avec des pouvoirs',
      'Dessiner une histoire case par case',
      'Les héros qui vivent des aventures',
    ],
  },
  {
    id: 'patisserie',
    label: 'Les gâteaux et la cuisine',
    icon: '🧁',
    nuances: ['Peser la farine et le sucre', 'Décorer des gâteaux', 'Inventer ma propre recette'],
  },
  {
    id: 'construction',
    label: 'Construire',
    icon: '🏗️',
    nuances: ['Construire des tours et des ponts', 'Inventer une ville', 'Voir si ma tour tient debout'],
  },
  {
    id: 'robots',
    label: 'Les robots',
    icon: '🤖',
    nuances: [
      'Les robots qui bougent et qui parlent',
      'Inventer une machine qui aide',
      'Faire un petit jeu avec l’ordinateur',
    ],
  },
  {
    id: 'volcans',
    label: 'Les volcans',
    icon: '🌋',
    nuances: [
      'Quand un volcan se réveille',
      'Les cristaux et les pierres brillantes',
      'Les orages et les tempêtes',
    ],
  },
  {
    id: 'musique',
    label: 'La musique et la danse',
    icon: '🎸',
    nuances: [
      'Retenir un rythme avec les mains',
      'Jouer d’un instrument ou chanter',
      'Danser sur ma chanson préférée',
    ],
  },
  {
    id: 'sport-equipe',
    label: 'Courir et jouer au ballon',
    icon: '⚽',
    nuances: ['Courir très vite', 'Jouer en équipe', 'Battre mon record'],
  },
  {
    id: 'ferries',
    label: 'Les bateaux',
    icon: '⛴️',
    nuances: [
      'Les gros bateaux qui transportent des voitures',
      'Le capitaine et la grande vitre du bateau',
      'Les phares et les vagues',
    ],
  },
  {
    id: 'escalade',
    label: 'Grimper',
    icon: '🧗‍♀️',
    nuances: [
      'Grimper tout en haut du mur',
      'Choisir où poser ses mains et ses pieds',
      'Être attaché avec une corde, bien en sécurité',
    ],
  },
];

/**
 * Les 12 bulles du palier Pilote (13 ans et plus) : ce qui parle à un ado (jeux vidéo, musique, sport,
 * création, code, mode, mécanique…), avec un vocabulaire plus mûr et rien de « mignon ».
 */
const BUBBLES_PILOTE: PassionBubble[] = [
  {
    id: 'jeux-video',
    label: 'Jeux vidéo',
    icon: '🎮',
    nuances: [
      'Maîtriser un jeu à fond : les mécaniques, les builds, l’optimisation',
      'Comprendre comment on conçoit un niveau, un boss ou un univers',
      'La compétition en équipe et la stratégie',
    ],
  },
  {
    id: 'musique',
    label: 'Musique & production',
    icon: '🎧',
    nuances: [
      'Composer ou mixer sur ordinateur : beats, samples, effets',
      'Jouer d’un instrument, chanter ou monter un groupe',
      'Comprendre pourquoi un morceau marche : structure, rythme, harmonie',
    ],
  },
  {
    id: 'sport-equipe',
    label: 'Sport & performance',
    icon: '🏀',
    nuances: [
      'L’entraînement, la progression et les records personnels',
      'La tactique d’équipe et la lecture du jeu',
      'La préparation physique et mentale',
    ],
  },
  {
    id: 'cinema',
    label: 'Cinéma & vidéo',
    icon: '🎬',
    nuances: [
      'Réaliser, cadrer et monter ses propres vidéos',
      'Analyser comment un film crée une émotion',
      'Les séries, les effets spéciaux et les coulisses',
    ],
  },
  {
    id: 'mangas',
    label: 'Manga, dessin & BD',
    icon: '✏️',
    nuances: [
      'Créer ses personnages et son propre univers',
      'Le storyboard, la mise en page et le découpage des scènes',
      'Les grands récits, de l’aventure au thriller',
    ],
  },
  {
    id: 'robots',
    label: 'Code, IA & électronique',
    icon: '💻',
    nuances: [
      'Coder ses propres projets : jeux, applis, sites',
      'Comprendre comment fonctionnent l’IA et les algorithmes',
      'Bricoler des circuits, des capteurs et des robots',
    ],
  },
  {
    id: 'astronomie',
    label: 'Espace & astrophysique',
    icon: '🔭',
    nuances: [
      'Les missions spatiales, la conquête de Mars et les lanceurs',
      'Les trous noirs, les exoplanètes et la relativité',
      'Observer le ciel : constellations, télescopes, astrophotographie',
    ],
  },
  {
    id: 'design',
    label: 'Mode, design & style',
    icon: '👟',
    nuances: [
      'Créer sa propre tenue, du croquis au résultat final',
      'Le design d’objets, d’intérieurs ou d’interfaces',
      'Les tendances, les marques et l’histoire du style',
    ],
  },
  {
    id: 'patisserie',
    label: 'Cuisine & pâtisserie',
    icon: '🥐',
    nuances: [
      'Maîtriser les techniques : pesées, cuissons, températures',
      'Inventer ses propres recettes et les associations de saveurs',
      'Les desserts de précision : macarons, entremets, feuilletage',
    ],
  },
  {
    id: 'mecanique',
    label: 'Motos, voitures & mécanique',
    icon: '🏍️',
    nuances: [
      'Comprendre un moteur, une boîte de vitesses, des freins',
      'La Formule 1 : stratégie, aérodynamisme, pneus',
      'Customiser, réparer ou restaurer un engin',
    ],
  },
  {
    id: 'escalade',
    label: 'Escalade & outdoor',
    icon: '🧗‍♀️',
    nuances: [
      'Lire la voie et trouver comment passer le bloc dur (le crux)',
      'La technique : prises de pied, équilibre, placements',
      'Le matériel, l’assurage et les sorties en falaise',
    ],
  },
  {
    id: 'animaux',
    label: 'Nature, animaux & écologie',
    icon: '🌿',
    nuances: [
      'Comment les animaux communiquent, chassent et s’adaptent',
      'La biodiversité et la protection des milieux naturels',
      'Le climat, l’énergie et ce qu’on peut faire concrètement',
    ],
  },
];

export const PASSION_BUBBLES_BY_BAND: Record<AgeBand, PassionBubble[]> = {
  explorateur: BUBBLES_EXPLORATEUR,
  aventurier: BUBBLES_AVENTURIER,
  pilote: BUBBLES_PILOTE,
};

/** Les 12 bulles de référence (palier Aventurier). Pour l'écran d'un enfant, voir `passionBubblesFor()`. */
export const PASSION_BUBBLES: PassionBubble[] = BUBBLES_AVENTURIER;

/** Les bulles proposées à un palier d'âge : 12 à chaque palier, formulées pour l'âge. */
export function passionBubblesFor(band: AgeBand): PassionBubble[] {
  return PASSION_BUBBLES_BY_BAND[band] ?? BUBBLES_AVENTURIER;
}

/** Nuance par défaut quand l'enfant ne précise pas (« Un peu de tout »). */
export function broadNuance(label: string): string {
  return `Tout ce qui touche à « ${label} »`;
}

/** Nuance par défaut d'une passion inventée sans détail (formulation neutre, sans genre). */
export function customNuance(name: string): string {
  return `Fan ${deLabel(name)}`;
}

export const CUSTOM_PASSION_ICON = '✨';

/** Compare deux libellés de passion sans tenir compte de la casse ni des espaces. */
export function sameLabel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * La bulle du catalogue correspondant à une passion du profil (par identifiant ou libellé), quel que soit le palier
 * pour lequel elle a été choisie : « Les animaux » (7 ans) et « Animaux & nature » (11 ans) sont la même bulle.
 */
export function bubbleFor(passion: { id: string; label: string }): PassionBubble | undefined {
  const bands: AgeBand[] = ['aventurier', 'explorateur', 'pilote'];
  for (const band of bands) {
    const found = PASSION_BUBBLES_BY_BAND[band].find((b) => b.id === passion.id || sameLabel(b.label, passion.label));
    if (found) return found;
  }
  return undefined;
}

/** Identifiants des bulles qui correspondent à des passions du profil. */
export function bubbleIdsFor(passions: Array<{ id: string; label: string }>): string[] {
  const ids: string[] = [];
  for (const passion of passions) {
    const bubble = bubbleFor(passion);
    if (bubble && !ids.includes(bubble.id)) ids.push(bubble.id);
  }
  return ids;
}

/* ---------- Compagnon et couleurs ---------- */

export const DEFAULT_COMPANION_NAME = 'Cap';
export const COMPANION_NAME_SUGGESTIONS = ['Nova', 'Pixel', 'Bulle'] as const;
export const COMPANION_NAME_MAX = 16;

/**
 * Les noms proposés à l'enfant : ce sont les seuls que les voix enregistrées savent dire (« Moi, c'est Nova. »).
 * Un nom tapé à la main reste libre : l'énoncé audio omet alors la phrase qui le prononce.
 */
export const COMPANION_NAME_CHOICES: readonly string[] = [DEFAULT_COMPANION_NAME, ...COMPANION_NAME_SUGGESTIONS];

export function isCatalogCompanionName(name: string): boolean {
  return COMPANION_NAME_CHOICES.includes(name.trim());
}

export const ACCENT_CHOICES: Array<{ id: AccentId; label: string; swatch: string }> = [
  { id: 'lagon', label: 'Lagon', swatch: 'bg-cap' },
  { id: 'corail', label: 'Corail', swatch: 'bg-buoy' },
  { id: 'menthe', label: 'Menthe', swatch: 'bg-kelp' },
  { id: 'lilas', label: 'Lilas', swatch: 'bg-lilac' },
  { id: 'soleil', label: 'Soleil', swatch: 'bg-wax' },
];

export function accentLabel(id: AccentId): string {
  return ACCENT_CHOICES.find((a) => a.id === id)?.label ?? id;
}

/* ---------- Classes et âge ---------- */

// La liste des classes et la classe probable d'un âge vivent dans `@/ui/grade` (avec la reconnaissance
// d'une classe écrite librement) ; elles restent importables d'ici pour la rencontre.
export { GRADES, gradeForAge };
// Les bornes de l'âge (5 à 18 ans) sont celles du profil : une seule définition, dans `@/stores/ageBands`.
export { AGE_MIN, AGE_MAX, clampAge };

/** Ne garde que 4 chiffres ; accepte la rangée du haut AZERTY sans Maj (règle d'interaction A.5). */
export function sanitizePin(raw: string): string {
  let out = '';
  for (const char of raw) {
    const { translatedChar } = translateAzertyTopRowToDigit(char);
    if (/^[0-9]$/.test(translatedChar)) out += translatedChar;
  }
  return out.slice(0, 4);
}

export function isValidPin(pin: string): boolean {
  return /^[0-9]{4}$/.test(pin);
}
