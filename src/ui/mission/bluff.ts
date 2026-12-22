/**
 * Le bluff du Mode Détective : une phrase fausse dite avec aplomb, glissée dans l'explication
 * d'une étape. Annoncé loyalement au départ ; l'enfant l'attrape avec F6 (télécommande) ou,
 * si elle le laisse passer, il est révélé tout en douceur à la fin de l'étape.
 *
 * Règles :
 * - jamais pour le palier Explorateur, ni pour la toute première mission d'un profil (`detectiveAllowed`) ;
 * - le bluff parle de la grandeur de l'étape (distance, prix, durée, masse), et la révélation de la même grandeur ;
 * - un devoir saisi n'a pas de solution connue : pas de bluff chiffré, seulement un bluff sur le texte étudié.
 */

import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { CONTROLLED_GLITCHES_CATALOG } from '@/engines/critical-ai/glitch-injector';
import { isHomeworkWithoutKnownSolution } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import type { AgeBand } from '@/stores/useProfileStore';
import { expectedUnit } from './text';

export interface Bluff {
  id: string;
  /** Phrase dite par le compagnon (le bluff y est dissimulé). */
  text: string;
  /** Le passage faux, surligné à la révélation. */
  span: string;
  sourceExcerpt?: string;
  /** Pourquoi c'est faux, en une ou deux phrases. */
  fact: string;
}

export type Grandeur = 'longueur' | 'prix' | 'duree' | 'masse';

/** Un bluff par grandeur : une valeur démesurée, dans la même unité que la réponse de l'étape. */
const NUMERIC_BLUFFS: Record<Grandeur, Bluff> = {
  longueur: {
    id: 'glitch-maths-99000km',
    text: 'Pas besoin de calculer : la réponse de cette étape dépasse sûrement 99 000 kilomètres.',
    span: '99 000 kilomètres',
    fact: 'Ici, la longueur se compte en mètres, pas en dizaines de milliers de kilomètres. 99 000 kilomètres, c’est plus de deux fois le tour de la Terre !',
  },
  prix: {
    id: 'glitch-maths-million-euros',
    text: 'Pas besoin de calculer : la réponse de cette étape dépasse sûrement 1 000 000 €.',
    span: '1 000 000 €',
    fact: 'Ici, le prix se compte en centaines ou en milliers d’euros, pas en millions. 1 000 000 €, c’est le prix d’une grande maison !',
  },
  duree: {
    id: 'glitch-maths-3-jours',
    text: 'Pas besoin de calculer : la réponse de cette étape dépasse sûrement 3 jours.',
    span: '3 jours',
    fact: 'Ici, la durée se compte en heures ou en minutes, pas en jours. 3 jours, c’est 72 heures !',
  },
  masse: {
    id: 'glitch-maths-50-tonnes',
    text: 'Pas besoin de calculer : la réponse de cette étape dépasse sûrement 50 tonnes.',
    span: '50 tonnes',
    fact: 'Ici, la masse se compte en grammes ou en kilogrammes, pas en tonnes. 50 tonnes, c’est le poids de dix éléphants !',
  },
};

/**
 * La grandeur d'une étape à solution connue, lue dans l'unité de sa réponse attendue (« 142,5 m » → longueur).
 * Pas de bluff quand la réponse est déjà dans l'unité du bluff (des km, des tonnes) : « la longueur se compte en mètres,
 * pas en kilomètres » ou « la masse se compte en kilogrammes, pas en tonnes » serait faux pour cette étape.
 */
export function grandeurOfStep(expectedCompletion: string): Grandeur | null {
  const unit = expectedUnit(expectedCompletion).toLowerCase();
  if (/^(?:m|dm|cm|mm|mètres?|metres?)$/u.test(unit)) return 'longueur';
  if (/^(?:€|euros?)$/u.test(unit)) return 'prix';
  if (/^(?:h|min|s|heures?|minutes?|secondes?)$/u.test(unit)) return 'duree';
  if (/^(?:kg|g|mg|grammes?)$/u.test(unit)) return 'masse';
  return null;
}

function fromCatalog(id: string): Bluff | null {
  const glitch = CONTROLLED_GLITCHES_CATALOG[id];
  if (!glitch) return null;
  return {
    id: glitch.id,
    text: glitch.injectedTextWithSabotage,
    span: glitch.sabotagedSpanToSpot,
    fact: glitch.contradictingDocumentFact,
    sourceExcerpt: glitch.sourceExcerpt,
  };
}

/** L'étape qui porte le bluff : jamais la première (le temps de se mettre en route). */
export function bluffStepIndex(stepCount: number): number {
  return stepCount >= 2 ? 1 : 0;
}

/**
 * Un bluff adapté au devoir et à l'étape qui le porte ; `null` si on n'en a pas de crédible
 * (alors, pas de jeu détective).
 */
export function pickBluff(mission: SlicedHomeworkMission, stepIndex = bluffStepIndex(mission.steps.length)): Bluff | null {
  if (mission.aidsSource === 'agent') return null;
  const raw = mission.rawStatementText;
  if (/cyclope|polyph[eè]me|odyss[ée]e|ulysse/iu.test(raw)) return fromCatalog('glitch-francais-cyclope-lunettes');
  if (/ath[eè]nes|pnyx|citoyen/iu.test(raw)) return fromCatalog('glitch-athenes-papyrus-id');
  // Sans solution connue, aucune grandeur n'est sûre : pas de bluff chiffré sur un devoir saisi.
  if (isHomeworkWithoutKnownSolution(mission)) return null;
  if (mission.subjectBridgeColor === 'ROUGE_MATHS') {
    const step = mission.steps[Math.min(stepIndex, mission.steps.length - 1)];
    const grandeur = step ? grandeurOfStep(step.planAHighEnergy.expectedUserCompletion) : null;
    return grandeur ? NUMERIC_BLUFFS[grandeur] : null;
  }
  return null;
}

/**
 * La rareté du jeu (spec 04 §2.2 B : « 1 fois toutes les 2 à 3 séances »). Une séance est une soirée travaillée : le
 * nombre de soirs travaillés APRÈS le jour du dernier bluff montré (`lastBluffDay`, `AAAA-MM-JJ`). Aucun bluff montré
 * jusque-là : le quota est atteint (3). Le moteur (`evaluateGlitchInjectionSafety`) refuse le bluff en dessous de 2.
 */
export function sessionsSinceLastBluff(workedDays: readonly string[], lastBluffDay: string | null): number {
  if (!lastBluffDay) return 3;
  return workedDays.filter((day) => day > lastBluffDay).length;
}

/**
 * Le jeu est réservé aux enfants à l'aise avec l'idée de « se faire piéger » : jamais l'Explorateur (6-8 ans),
 * et jamais pour la toute première mission d'un profil (il faut d'abord connaître l'app).
 */
export function detectiveAllowed(params: { band: AgeBand; isFirstMission: boolean }): boolean {
  return params.band !== 'explorateur' && !params.isFirstMission;
}
