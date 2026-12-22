import type { CriticalSensors5DInput } from '@/engines/critical-ai/critical-sensors-5d';

function entier(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

export function compteBluffs(input: CriticalSensors5DInput) {
  const proposes = entier(input.verifiedGlitchesProposed);
  const reperes = Math.min(proposes, entier(input.verifiedGlitchesCaught));
  return { proposes, reperes };
}

export function ancienCompteBluffs(input: CriticalSensors5DInput) {
  const verifie = compteBluffs(input);
  const proposes = Math.max(0, entier(input.glitchesInjectedCount) - verifie.proposes);
  const reperes = Math.max(0, Math.min(proposes, entier(input.glitchesCaughtCount) - verifie.reperes));
  return { proposes, reperes };
}

export function bilanDesSignalements({ reperes, proposes }: ReturnType<typeof compteBluffs>): string {
  const trouves = reperes > 1 ? 'bluffs repérés du premier coup' : 'bluff repéré du premier coup';
  const defis = proposes > 1 ? 'défis' : 'défi';
  return `${reperes} ${trouves} sur ${proposes} ${defis}.`;
}
