import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { guillemets } from '@/ui/text';
import { capitalize } from './text';

/** Titre court et lisible d'une mission (sans jargon ni emoji parasite). */
export function missionShortTitle(mission: SlicedHomeworkMission): string {
  // Les signes et parenthèses du titre relu peuvent porter le sens du cours (−3 °C, f(x), x ≠ 0).
  if (mission.aidsSource === 'agent') return mission.title;
  return mission.title
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/^(fran[cç]ais|maths?|math[ée]matiques|histoire[- ]g[ée]o\w*|svt|anglais)\b[^—–]*[—–]\s*/iu, '')
    .replace(/\s*\([^)]*\)\s*$/u, '')
    .trim();
}

const EXERCISE_LEAD = /^(?:exercices?|exos?|ex\.|questions?|probl[èe]mes?)\s*\d+\s*[:.)\-–—]\s*/iu;

/**
 * Le titre d'une mission pour l'écran de départ et l'arrivée : le verbe et l'objet de la consigne, jamais
 * « Exercice 4 : » seul. Les devoirs saisis avant la correction portent encore ce début dans leur titre.
 */
export function heroTitle(mission: SlicedHomeworkMission): string {
  const short = missionShortTitle(mission);
  if (mission.aidsSource === 'agent') return short;
  const stripped = short.replace(EXERCISE_LEAD, '').trim();
  return capitalize(stripped.length > 0 ? stripped : short);
}

/** Annonce d’arrivée telle qu’elle est affichée et lue à chaque âge. */
export function missionArrivalLines(title: string) {
  return {
    explorateur: `Tu as fini ${guillemets(title)} ! Ta soirée est plus libre.`,
    aventurier: `Tu as fini ${guillemets(title)} ! Il te reste du temps pour toi ce soir.`,
    pilote: `Devoir terminé · ${title}.`,
  };
}

/** Annonce de Ma Base quand plusieurs missions restent à faire. */
export function multipleMissionsWithTitle(count: number, title: string) {
  return {
    aventurier: `${count} devoirs en plusieurs étapes. On commence par ${guillemets(title)} ?`,
    pilote: `${count} devoirs. On commence par ${guillemets(title)}.`,
  };
}
