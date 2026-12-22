import type { IrreplaceableHumanSkillRow } from '@/engines/critical-ai/ballpark-check';
import { spokenJoin } from '@/ui/lib/spokenText';
import type { MancheTri } from '../donnees';

export const INDICES_TRI = {
  machine: 'Pour ce devoir, l’outil peut s’occuper de cette tâche. Tu peux aussi apprendre à la faire toi-même.',
  humain: 'Pour ce devoir, tu gardes cette vérification. Un outil peut t’aider. Parfois, il te faut aussi une source ou un adulte.',
};

export function lectureMancheTri(manche: MancheTri, index: number) {
  const cartes = index % 2 === 0 ? [manche.machine, manche.humain] : [manche.humain, manche.machine];
  return spokenJoin(manche.contexte, ...cartes);
}

export function lectureIndiceTri(manche: MancheTri, carte: keyof typeof INDICES_TRI) {
  const tache = carte === 'machine' ? manche.machine : manche.humain;
  return spokenJoin(tache, INDICES_TRI[carte]);
}

export function lectureBilanTri(ligne: IrreplaceableHumanSkillRow) {
  return spokenJoin(ligne.irreplaceableHumanSkill80Pct, `Exemple : ${ligne.exampleForChild}`);
}
