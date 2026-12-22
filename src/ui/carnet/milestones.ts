/**
 * Paliers du carnet — la logique, sans React ni store (testable).
 *
 * Un palier se débloque en rangeant des tampons (des réussites distinctes, jamais du temps passé).
 * Il ouvre un extra purement décoratif que l'enfant choisit elle-même et peut changer quand elle veut :
 * un motif pour l'écharpe de son compagnon, un motif pour sa route, une tenue. Rien ne s'achète, rien ne se perd,
 * rien n'est tiré au sort, et il n'y a pas de dernier palier à « finir » : le carnet continue de se remplir.
 */

import type { AgeBand, MapMotifChoice, OutfitChoice, ScarfChoice } from '@/stores/useProfileStore';
import type { NomParure } from '@/ui/bienvenue/useParure';
import { de } from '@/ui/text';
import type { ResolvedUnivers } from '@/ui/univers';

export type RewardKind = 'echarpe' | 'motif' | 'tenue';

export interface Milestone {
  id: RewardKind;
  /** Nombre de tampons rangés à partir duquel l'extra est ouvert. */
  at: number;
  kind: RewardKind;
}

/** Trois paliers, espacés de plus en plus : le premier arrive vite, jamais un mur. */
export const MILESTONES: readonly Milestone[] = [
  { id: 'echarpe', at: 4, kind: 'echarpe' },
  { id: 'motif', at: 10, kind: 'motif' },
  { id: 'tenue', at: 18, kind: 'tenue' },
];

export function isMilestoneOpen(milestone: Milestone, stampCount: number): boolean {
  return stampCount >= milestone.at;
}

export function openMilestones(stampCount: number): Milestone[] {
  return MILESTONES.filter((m) => isMilestoneOpen(m, stampCount));
}

/** Le prochain palier à ouvrir, ou `null` quand tout est ouvert. */
export function nextMilestone(stampCount: number): Milestone | null {
  return MILESTONES.find((m) => !isMilestoneOpen(m, stampCount)) ?? null;
}

/**
 * Les paliers qui ont un sens pour l'enfant : l’allure Hublot porte un anneau
 * (pas de tenue à dessiner : le motif d'écharpe se peint sur l'anneau) et un compagnon masqué n'a rien à porter. La route, elle, est toujours là.
 */
export function relevantMilestones(params: { parure: NomParure; companionVisible: boolean }): Milestone[] {
  return MILESTONES.filter((milestone) => {
    if (milestone.kind === 'motif') return true;
    if (!params.companionVisible) return false;
    if (milestone.kind === 'tenue') return params.parure === 'écharpe';
    return true;
  });
}

/* ------------------------------ Les extras proposés ------------------------------ */

export interface RewardOption<T extends string> {
  value: T;
  label: string;
  /** Univers dont l'extra reprend la saveur (la proposition qui va avec le décor actuel passe en premier). */
  univers?: ResolvedUnivers;
}

/**
 * Les motifs peints sur l'écharpe de Cap (sur l'anneau, au Hublot). La COULEUR de l'écharpe est un don de départ (celle du compagnon,
 * choisie à la rencontre ou dans Mon compagnon) : le carnet n'offre que son motif (Tome 14, C-01, K6). « Sans motif » : l'écharpe unie.
 */
export const SCARF_OPTIONS: ReadonlyArray<RewardOption<ScarfChoice>> = [
  { value: 'aucune', label: 'Sans motif' },
  { value: 'rayures', label: 'Rayures' },
  { value: 'pois', label: 'Pois' },
  { value: 'vagues', label: 'Vagues' },
  { value: 'etoiles', label: 'Étoiles' },
];

export const MOTIF_OPTIONS: ReadonlyArray<RewardOption<MapMotifChoice>> = [
  { value: 'aucun', label: 'Sans motif' },
  { value: 'vagues', label: 'Vagues', univers: 'traversee' },
  { value: 'reliefs', label: 'Reliefs', univers: 'falaise' },
  { value: 'etoiles', label: 'Étoiles', univers: 'orbite' },
  { value: 'damier', label: 'Damier', univers: 'circuit' },
  { value: 'boussoles', label: 'Boussoles', univers: 'horizon' },
];

export const OUTFIT_OPTIONS: ReadonlyArray<RewardOption<OutfitChoice>> = [
  { value: 'aucune', label: 'Sans tenue' },
  { value: 'capitaine', label: 'Capitaine', univers: 'traversee' },
  { value: 'grimpeur', label: 'Grimpeur', univers: 'falaise' },
  { value: 'astronaute', label: 'Astronaute', univers: 'orbite' },
  { value: 'pilote', label: 'Pilote', univers: 'circuit' },
  { value: 'explorateur', label: 'Explorateur', univers: 'horizon' },
];

/** Place en premier l'option qui reprend le décor actuel (la « fausse » option « aucun » reste en tête). */
export function optionsForUnivers<T extends string>(
  options: ReadonlyArray<RewardOption<T>>,
  univers: ResolvedUnivers
): Array<RewardOption<T>> {
  const none = options.filter((o) => !o.univers && (o.value === 'aucune' || o.value === 'aucun'));
  const mine = options.filter((o) => o.univers === univers);
  const others = options.filter((o) => !none.includes(o) && !mine.includes(o));
  return [...none, ...mine, ...others];
}

/* ------------------------------ Textes des paliers ------------------------------ */

export interface MilestoneCopy {
  /** Ce que le palier offre, en une phrase courte (le nom du compagnon est celui que l'enfant a choisi). */
  title: string;
  /** Aide sous le titre. */
  hint: string;
}

/**
 * Textes d'un palier, sans jargon ni accord sur l'enfant ; `band` ne sert qu'à raccourcir pour les 6-8 ans. Le palier de 4 tampons offre un
 * MOTIF pour l'écharpe (l'anneau, pour le Hublot) : la couleur, elle, est un don de départ. On dit « écharpe » ou « anneau », jamais « halo ».
 */
export function milestoneCopy(kind: RewardKind, companionName: string, band: AgeBand, parure: NomParure): MilestoneCopy {
  switch (kind) {
    case 'echarpe': {
      const anneau = parure === 'anneau';
      return {
        title: `Un motif pour ${anneau ? 'l’anneau' : 'l’écharpe'} ${de(companionName)}`,
        hint: band === 'explorateur' ? `Choisis le motif de ${anneau ? 'son anneau' : 'son écharpe'}.` : `Choisis le motif de ${anneau ? 'son anneau' : 'son écharpe'}. Tu peux en changer quand tu veux.`,
      };
    }
    case 'motif':
      return {
        title: 'Un motif pour ta route',
        hint: band === 'explorateur' ? 'Ta route, c’est le chemin dessiné sur ta page d’accueil. Le motif se place derrière.' : 'Ta route, c’est le chemin dessiné sur ta page d’accueil. Le motif se place derrière. Tu peux l’enlever quand tu veux.',
      };
    case 'tenue':
      return {
        title: `Une tenue pour ${companionName}`,
        hint: band === 'explorateur' ? 'Choisis ce qu’il porte.' : 'Choisis ce qu’il porte. Tu peux en changer quand tu veux.',
      };
  }
}
