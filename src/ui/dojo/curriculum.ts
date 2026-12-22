/**
 * Permis PC — table de présentation des 5 niveaux et des 17 compétences, côté enfant.
 * Les identifiants, l'ordre et les critères viennent du moteur (`DOJO_5_LEVELS_CURRICULUM`) :
 * ici on n'ajoute que le langage (titres courts, consignes d'une phrase par palier d'âge)
 * et les calculs de progression, purs et testables.
 */

import {
  DOJO_5_LEVELS_CURRICULUM,
  type DojoLevelNumber,
} from '@/engines/hardware-ergonomics/dojo-engine';
import type { AgeBand } from '@/stores/useProfileStore';
import type { CardTone } from '@/ui/kit/Card';
import type { ResolvedUnivers } from '@/ui/univers';

export const TOTAL_SKILLS = DOJO_5_LEVELS_CURRICULUM.reduce((sum, lvl) => sum + lvl.subSkills.length, 0);

type ByAge = { explorateur: string; aventurier: string; pilote: string };

/** Les outils de « Ma boîte à outils » (adresse /outils?outil=<id>). Voir `ui/outils/registry.ts`. */
export type ToolId =
  | 'operations'
  | 'tables'
  | 'conversions'
  | 'geometrie'
  | 'fractions'
  | 'droite'
  | 'lecteur'
  | 'conjugaison'
  | 'anglais'
  | 'globe'
  | 'micro';

export interface SkillText {
  /** Titre court et parlant (pas le titre clinique du curriculum). */
  title: string;
  /** Une seule phrase, adaptée à l'âge. */
  instruction: ByAge;
  /** La même consigne quand le clavier est celui d'un Mac ou d'un iPad : les raccourcis y prennent Commande ou Option, pas Ctrl. */
  instructionMac?: ByAge;
  /** Gestes/touches à afficher en `Kbd`. */
  gesture: string[];
  /** Pour le niveau 4 : l'outil de /outils qui valide la compétence. */
  tool?: ToolId;
}

export const SKILL_TEXTS: Record<string, SkillText> = {
  'dojo-1-1': {
    title: 'Les bouées',
    instruction: {
      explorateur: 'Clique bien au milieu de chaque bouée, sans faire glisser la souris.',
      aventurier: 'Clique sur chaque bouée sans faire glisser la souris, puis descends l’ancre avec la molette (la petite roue de la souris).',
      pilote: 'Clique sur chaque bouée, puis pose l’ancre à 25 m avec la molette (la petite roue de la souris).',
    },
    gesture: ['Clic franc', 'Molette'],
  },
  'dojo-1-2': {
    title: 'Le chargement du ferry',
    instruction: {
      explorateur: 'Un clic prend le véhicule, et un deuxième clic le pose sur le pont.',
      aventurier: 'Un clic prend le véhicule, et un deuxième clic le pose sur le pont.',
      pilote: 'Un clic prend le véhicule, et un deuxième clic le pose sur le pont.',
    },
    // Deux gestes différents : jamais deux fois le même libellé (« Clic · Clic »).
    gesture: ['Clic : prendre', 'Clic : poser'],
  },
  'dojo-1-3': {
    title: 'Le code radio',
    instruction: {
      explorateur: 'Tape le message en suivant la touche qui brille à l’écran.',
      aventurier: 'Tape le message en suivant la touche qui brille à l’écran.',
      pilote: 'Tape le message en suivant la touche qui brille à l’écran.',
    },
    gesture: ['é è à ç', 'Espace ×2'],
  },
  'dojo-1-4': {
    title: 'La vague',
    instruction: {
      explorateur: 'Quand la vague efface ta phrase, maintiens Ctrl et tape Z pour la ramener.',
      aventurier: 'Une vague efface ta phrase : maintiens Ctrl et tape Z pour la faire revenir.',
      pilote: 'Quand le texte disparaît, ramène-le aussitôt avec Ctrl + Z.',
    },
    instructionMac: {
      explorateur: 'Quand la vague efface ta phrase, maintiens la touche Commande, à côté de la barre d’espace, et tape Z pour la ramener.',
      aventurier: 'Une vague efface ta phrase : maintiens la touche Commande, à côté de la barre d’espace, et tape Z pour la faire revenir.',
      pilote: 'Quand le texte disparaît, ramène-le aussitôt avec Commande + Z.',
    },
    gesture: ['Ctrl + Z'],
  },
  'dojo-2-1': {
    title: 'Les repères F et J',
    instruction: {
      explorateur: 'Pose tes index sur les petits traits de F et J, puis tape la lettre demandée.',
      aventurier: 'Pose tes index sur les petits reliefs de F et J et tape sans baisser les yeux.',
      pilote: 'Index posés sur les reliefs F et J : tape les 5 lettres en regardant l’écran.',
    },
    gesture: ['F', 'J'],
  },
  'dojo-2-2': {
    title: 'La rangée du milieu',
    instruction: {
      explorateur: 'Pose tes index sur les petits traits de F et J, puis tape les quatre lettres dans l’ordre.',
      aventurier: 'Pose tes index sur les petits traits de F et J, puis tape les quatre lettres dans l’ordre.',
      pilote: 'Frappe sur la rangée centrale (Q S D F G / H J K L M), yeux à l’écran.',
    },
    gesture: ['Q S D F G', 'H J K L M'],
  },
  'dojo-2-3': {
    title: 'Les petits mots',
    instruction: {
      explorateur: 'Tape ces petits mots très courants : le, la, de, que, pour…',
      aventurier: 'Tape les 10 petits mots qui reviennent dans presque toutes tes phrases.',
      pilote: 'Tape les 10 petits mots les plus fréquents (le, la, de, que, pour…).',
    },
    gesture: ['10 mots'],
  },
  'dojo-2-4': {
    title: 'Zéro souris',
    instruction: {
      explorateur: 'Écris une réponse par case, passe à la suivante avec Tab, puis valide avec Entrée.',
      aventurier: 'Écris une réponse par case, passe à la suivante avec Tab, puis valide avec Entrée.',
      pilote: 'Écris une réponse par case, passe à la suivante avec Tab, puis valide avec Entrée.',
    },
    gesture: ['Tab', 'Maj + Tab', 'Entrée'],
  },
  'dojo-3-1': {
    title: 'Corriger un mot',
    instruction: {
      explorateur: 'Maintiens Ctrl et tape la flèche gauche pour sauter jusqu’au mot à réparer.',
      aventurier: 'Saute de mot en mot avec Ctrl + flèche pour corriger « verifi » sans effacer la fin.',
      pilote: 'Déplace le curseur par mot (Ctrl + flèches) et corrige sans toucher à la fin.',
    },
    instructionMac: {
      explorateur: 'Maintiens la touche Option et tape la flèche gauche pour sauter jusqu’au mot à réparer.',
      aventurier: 'Saute de mot en mot avec Option + flèche pour corriger « verifi » sans effacer la fin.',
      pilote: 'Déplace le curseur par mot (Option + flèches) et corrige sans toucher à la fin.',
    },
    gesture: ['Ctrl + ←', 'Ctrl + →'],
  },
  'dojo-3-2': {
    title: 'Trouver les verbes',
    instruction: {
      explorateur: 'Cherche les 4 mots qui disent une action et fais deux clics rapides dessus.',
      aventurier: 'Repère les 4 verbes d’action et double-clique dessus pour les sélectionner d’un coup.',
      pilote: 'Sélectionne d’un double-clic net les 4 verbes d’action de la phrase.',
    },
    gesture: ['Double-clic'],
  },
  'dojo-3-3': {
    title: 'Copier-coller',
    instruction: {
      explorateur: 'Copie les deux phrases jaunes une par une avec Ctrl + C, puis colle-les avec Ctrl + V.',
      aventurier: 'Copie les deux phrases jaunes une par une avec Ctrl + C, puis colle-les avec Ctrl + V.',
      pilote: 'Copie les deux phrases surlignées (Ctrl + C) et colle-les dans tes citations (Ctrl + V).',
    },
    instructionMac: {
      explorateur: 'Copie les deux phrases jaunes une par une avec Commande + C, puis colle-les avec Commande + V.',
      aventurier: 'Copie les deux phrases jaunes une par une avec Commande + C, puis colle-les avec Commande + V.',
      pilote: 'Copie les deux phrases surlignées (Commande + C) et colle-les dans tes citations (Commande + V).',
    },
    gesture: ['Ctrl + C', 'Ctrl + V'],
  },
  'dojo-4-1': {
    title: 'Opérations posées',
    instruction: {
      explorateur: 'Pose ton calcul dans les colonnes et trouve le résultat case par case.',
      aventurier: 'Pose ton calcul dans la grille alignée et résous-le case par case, sans la solution.',
      pilote: 'Pose et résous une opération (+ − × ÷) en colonnes, sans afficher la solution.',
    },
    gesture: ['↑ retenue'],
    tool: 'operations',
  },
  'dojo-4-2': {
    title: 'Conversions',
    instruction: {
      explorateur: 'Change d’unité trois fois dans le tableau, puis résous le problème étape par étape.',
      aventurier: 'Réussis trois conversions dans le tableau, puis résous un problème jusqu’à la phrase-réponse.',
      pilote: 'Trois conversions au tableau, puis un problème mené jusqu’à la phrase-réponse.',
    },
    gesture: ['3 conversions', '1 problème'],
    tool: 'conversions',
  },
  'dojo-4-3': {
    title: 'Trousse de géométrie',
    instruction: {
      explorateur: 'Trace un angle droit avec l’équerre, puis un triangle avec le compas.',
      aventurier: 'Trace une droite perpendiculaire à l’équerre, puis un triangle isocèle au compas.',
      pilote: 'Construis une perpendiculaire à l’équerre et un triangle isocèle au compas.',
    },
    gesture: ['Clic, puis clic'],
    tool: 'geometrie',
  },
  'dojo-5-1': {
    title: 'Une couleur par matière',
    instruction: {
      explorateur: 'Clique sur la chemise de la bonne matière pour ranger chaque fiche.',
      aventurier: 'Associe chaque fiche à la chemise de sa matière (au clic ou avec les touches 1 à 6).',
      pilote: 'Range les 5 fiches dans le dossier de leur matière (clic ou touches 1 à 6).',
    },
    gesture: ['1 clic'],
  },
  'dojo-5-2': {
    title: 'Un bon nom de fichier',
    instruction: {
      explorateur: 'Tape juste 1 mot pour décrire ta fiche : la date et la matière y sont déjà.',
      aventurier: 'Tape seulement 1 mot-clé : la date, la matière et l’exercice s’ajoutent tout seuls.',
      pilote: 'Ajoute 1 mot-clé : date, matière et numéro d’exercice sont déjà préremplis.',
    },
    gesture: ['Mot-clé'],
  },
  'dojo-5-3': {
    title: 'La fiche redressée',
    instruction: {
      explorateur: 'Remets d’abord la photo bien droite en 1 clic : l’écran te guide ensuite.',
      aventurier: 'Remets d’abord la photo bien droite en 1 clic : l’écran te guide ensuite.',
      pilote: 'Redresse la fiche, écris dans la zone blanche, range-la puis retrouve-la.',
    },
    gesture: ['Redresser'],
  },
};

export const TOOL_HREF: Record<ToolId, string> = {
  operations: '/outils?outil=operations',
  tables: '/outils?outil=tables',
  conversions: '/outils?outil=conversions',
  geometrie: '/outils?outil=geometrie',
  fractions: '/outils?outil=fractions',
  droite: '/outils?outil=droite',
  lecteur: '/outils?outil=lecteur',
  conjugaison: '/outils?outil=conjugaison',
  anglais: '/outils?outil=anglais',
  globe: '/outils?outil=globe',
  micro: '/outils?outil=micro',
};

/**
 * Combien de compétences se gagnent dans la boîte à outils (les trois du niveau 4) et combien sont de petits jeux : la page du Permis les
 * annonce telles quelles (K10 : un nombre écrit est ce qui est montré ; « chaque compétence est un petit jeu » était faux pour trois sur 17).
 */
export const TOOL_SKILLS = Object.values(SKILL_TEXTS).filter((skill) => skill.tool).length;
export const GAME_SKILLS = TOTAL_SKILLS - TOOL_SKILLS;

/* ------------------------------ Niveaux ------------------------------ */

/**
 * Les noms des cinq niveaux : les mêmes pour tous les enfants, quel que soit leur univers (Tome 14, K1). Le Permis PC est le monde commun :
 * sa carte est une mer peinte, ses jeux sont marins, ses médaillons sont des objets (pointeur, clavier, éclair, règle, classeur). Un nom
 * pris à un univers (« Éclaireur des Prises » en Falaise, « Cadet de la Station » en Orbite) contredisait la mer sous le titre ; « … au
 * Radar » donnait au mot « radar » un second sens (K5 : le radar est celui des contrôles). Ces noms disent ce qu'on apprend, comme l'objet
 * peint sur le médaillon. Mes exploits (`ui/moi`) lit aussi ces noms.
 */
const LEVEL_NAMES: readonly string[] = ['Gestes sûrs', 'Clavier sans regarder', 'Raccourcis malins', 'Outils de maths', 'Cartable bien rangé'];

/** Ce que l'enfant apprend à ce niveau, en une phrase. */
export const LEVEL_GOALS: Record<DojoLevelNumber, ByAge> = {
  1: {
    explorateur: 'Cliquer juste et rattraper les erreurs.',
    aventurier: 'Cliquer juste, écrire avec les accents, rattraper une erreur.',
    pilote: 'Cliquer avec précision, taper les accents et les chiffres, annuler une erreur.',
  },
  2: {
    explorateur: 'Trouver les touches avec les doigts.',
    aventurier: 'Trouver les touches sans regarder le clavier.',
    pilote: 'Frappe au toucher et navigation sans souris.',
  },
  3: {
    explorateur: 'Corriger et copier sans tout refaire.',
    aventurier: 'Corriger, choisir et copier vite, sans tout effacer.',
    pilote: 'Corriger, sélectionner et copier au clavier.',
  },
  4: {
    explorateur: 'Des outils pour les maths.',
    aventurier: 'Poser un calcul, convertir et tracer une figure.',
    pilote: 'Opérations posées, conversions et géométrie assistée.',
  },
  5: {
    explorateur: 'Ranger ses fichiers.',
    aventurier: 'Bien nommer et ranger ses fichiers pour les retrouver.',
    pilote: 'Classer, nommer et retrouver ses documents.',
  },
};

/**
 * Le nom d'un niveau. Le second paramètre (l'univers de l'enfant) est gardé pour les appelants existants (Mes exploits) et ignoré : le nom
 * ne dépend plus de l'univers (K1).
 */
export function levelName(level: DojoLevelNumber, _univers?: ResolvedUnivers): string {
  return LEVEL_NAMES[level - 1];
}

/** Teinte de chaque niveau (jetons nommés uniquement). */
export const LEVEL_TONES = ['cap', 'kelp', 'lilac', 'wax', 'buoy'] as const;
export type LevelTone = (typeof LEVEL_TONES)[number];
export function levelTone(level: DojoLevelNumber): LevelTone {
  return LEVEL_TONES[level - 1];
}
/** Ton de carte du kit pour un niveau (le bleu s'appelle `sea` côté Card). */
export function levelCardTone(level: DojoLevelNumber): CardTone {
  const tone = levelTone(level);
  return tone === 'cap' ? 'sea' : tone;
}

/* ------------------------------ Progression ------------------------------ */

export interface SkillView {
  skillId: string;
  level: DojoLevelNumber;
  /** Position dans le niveau (1, 2, 3…). */
  index: number;
  code: string;
  text: SkillText;
  done: boolean;
  /** Le niveau est ouvert : on peut jouer. */
  playable: boolean;
  /** C'est la prochaine compétence à faire. */
  isNext: boolean;
}

export interface LevelView {
  level: DojoLevelNumber;
  unlocked: boolean;
  done: number;
  total: number;
  complete: boolean;
  skills: SkillView[];
}

export interface DojoProgress {
  total: number;
  done: number;
  levels: LevelView[];
  next: SkillView | null;
  /** Niveau de la prochaine compétence (ou le dernier si tout est fait). */
  currentLevel: DojoLevelNumber;
  /** Premier niveau pas encore ouvert : « le prochain niveau » de la carte. */
  nextDestination: DojoLevelNumber | null;
  allDone: boolean;
}

export function computeDojoProgress(
  completed: Record<string, boolean>,
  unlocked: readonly number[]
): DojoProgress {
  const unlockedSet = new Set<number>(unlocked);
  // Le niveau 1 est toujours ouvert.
  unlockedSet.add(1);
  // Un niveau entièrement acquis ouvre le suivant, comme le fait le store à chaque réussite (`completeDojoSubSkill`).
  // La liste enregistrée peut en être restée en arrière (sauvegarde d'un autre appareil ou d'une autre version,
  // fichier modifié) : sans cette règle, « Permis complet » s'affichait avec un niveau 1 fini et un niveau 2 fermé,
  // et la carte plaçait le compagnon sur le dernier niveau.
  for (const lvl of DOJO_5_LEVELS_CURRICULUM) {
    if (lvl.level < 5 && unlockedSet.has(lvl.level) && lvl.subSkills.every((sk) => Boolean(completed[sk.skillId]))) {
      unlockedSet.add(lvl.level + 1);
    }
  }

  let next: SkillView | null = null;
  const levels: LevelView[] = DOJO_5_LEVELS_CURRICULUM.map((lvl) => {
    const isUnlocked = unlockedSet.has(lvl.level);
    const skills: SkillView[] = lvl.subSkills.map((sk, i) => {
      const done = Boolean(completed[sk.skillId]);
      const view: SkillView = {
        skillId: sk.skillId,
        level: lvl.level,
        index: i + 1,
        code: sk.code,
        text: SKILL_TEXTS[sk.skillId] ?? {
          title: sk.exerciseName,
          instruction: { explorateur: sk.exerciseName, aventurier: sk.exerciseName, pilote: sk.exerciseName },
          gesture: [sk.shortcutOrGesture],
        },
        done,
        playable: isUnlocked,
        isNext: false,
      };
      if (!done && isUnlocked && !next) next = view;
      return view;
    });
    const doneCount = skills.filter((s) => s.done).length;
    return {
      level: lvl.level,
      unlocked: isUnlocked,
      done: doneCount,
      total: skills.length,
      complete: doneCount === skills.length,
      skills,
    };
  });

  const nextView = next as SkillView | null;
  if (nextView) nextView.isNext = true;

  const done = levels.reduce((sum, l) => sum + l.done, 0);
  const firstClosed = levels.find((l) => !l.unlocked);
  return {
    total: TOTAL_SKILLS,
    done,
    levels,
    next: nextView,
    currentLevel: nextView ? nextView.level : 5,
    nextDestination: firstClosed ? firstClosed.level : null,
    allDone: done >= TOTAL_SKILLS,
  };
}

/** Retrouve une compétence par son identifiant. */
export function findSkill(skillId: string): { level: DojoLevelNumber; index: number; total: number } | null {
  for (const lvl of DOJO_5_LEVELS_CURRICULUM) {
    const i = lvl.subSkills.findIndex((s) => s.skillId === skillId);
    if (i >= 0) return { level: lvl.level, index: i + 1, total: lvl.subSkills.length };
  }
  return null;
}

/** Choisit la phrase d'un palier d'âge. */
export function pickByAge(texts: ByAge, band: AgeBand): string {
  return texts[band] ?? texts.aventurier;
}

/** Les touches d'un raccourci sur un clavier Apple : « Ctrl + Flèche » y saute de mot en mot avec Option, les autres prennent ⌘. */
export function appleKeys(keys: string): string {
  return keys.replace(/^Ctrl(?= \+ Flèche)/u, 'Option').replace(/^Ctrl(?= \+)/u, '⌘');
}

/**
 * Découpe un texte du moteur contenant des `codes` entre accents graves :
 * renvoie des segments texte / touche, sans emoji de tête ni préfixe technique,
 * et remplace le jargon interne (« Clavier-Radar », « repères tactiles ») par des mots concrets.
 */
export function splitReminder(raw: string): Array<{ kind: 'text' | 'key'; value: string }> {
  // Retire l'emoji de tête et le préfixe « Défi … : » (vocabulaire interne).
  let text = raw.replace(/^[^\p{L}\p{N}`]+/u, '').trim();
  const colon = text.indexOf(' : ');
  if (colon > -1 && colon < 48) text = text.slice(colon + 3);
  text = text
    .replace(/avec le Clavier-Radar/giu, 'avec le clavier affiché à l’écran')
    .replace(/les repères tactiles/giu, 'les petits traits en relief de');
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return text
    .split('`')
    .map((value, i) => ({ kind: (i % 2 === 1 ? 'key' : 'text') as 'text' | 'key', value }))
    .filter((part) => part.value.length > 0);
}
