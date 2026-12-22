/**
 * Niveaux ouverts du Permis PC (Dojo) : toujours une suite sans trou, 1, puis 2 quand le 1 est acquis, etc. (spec 01 §2 :
 * « 5 niveaux progressifs »). Module PUR, partagé par le store (`completeDojoSubSkill`, relecture du stockage) et testé seul.
 *
 * Le moteur du transfert lit « le plus haut niveau ouvert » comme « tout ce qui est en dessous est acquis » (rappels de
 * raccourcis, Défi Mousqueton) : une liste « 1 et 4 », ouverte parce qu'une compétence du niveau 4 a été réussie depuis
 * les outils alors que le 2 et le 3 sont fermés, lui faisait proposer des raccourcis jamais appris.
 */

import { DOJO_5_LEVELS_CURRICULUM, type DojoLevelNumber } from '@/engines/hardware-ergonomics/dojo-engine';

const LAST_LEVEL = 5;

/**
 * Les niveaux ouverts d'après les niveaux demandés (`asked` : ceux d'un état enregistré, ou ceux d'avant plus celui d'une
 * compétence qui vient d'être réussie) et les compétences acquises. Le niveau 1 est toujours ouvert ; un niveau demandé ne
 * s'ouvre que si le précédent l'est ; un niveau entièrement acquis ouvre le suivant. Une valeur étrangère est ignorée.
 */
export function openedDojoLevels(asked: unknown, completed: Readonly<Record<string, boolean>> | undefined): DojoLevelNumber[] {
  const wanted = new Set<number>(
    Array.isArray(asked) ? asked.filter((level): level is number => Number.isInteger(level) && level >= 1 && level <= LAST_LEVEL) : []
  );
  const open = new Set<number>([1]);
  for (let level = 1; level < LAST_LEVEL && open.has(level); level += 1) {
    const curriculum = DOJO_5_LEVELS_CURRICULUM.find((entry) => entry.level === level);
    const acquired = Boolean(curriculum) && curriculum!.subSkills.every((skill) => Boolean(completed?.[skill.skillId]));
    if (wanted.has(level + 1) || acquired) open.add(level + 1);
  }
  return [...open].sort((a, b) => a - b) as DojoLevelNumber[];
}

/** Les niveaux de 1 à `level`, pour l'ouverture explicite d'un niveau : ouvrir le 3, c'est ouvrir aussi le 1 et le 2. */
export function levelsUpTo(level: DojoLevelNumber): DojoLevelNumber[] {
  return Array.from({ length: level }, (_, index) => (index + 1) as DojoLevelNumber);
}
