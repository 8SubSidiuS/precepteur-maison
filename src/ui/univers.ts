'use client';

/**
 * Univers = habillage de la carte selon la passion du moment (Cahier des charges §1.B).
 * Le décor accompagne la progression et les moments de pause. Les consignes pour agir restent explicites.
 *
 * Un mot d'univers désigne un objet dessiné sur la route de cet univers, ou un geste de l'enfant (Tome 14, K2) :
 * - Traversée : le phare, le port, le quai, le voilier (sa voile, sa cabine) ;
 * - Falaise : la prise, la dégaine clipsée, la corde, le baudrier du grimpeur, le relais ;
 * - Orbite : la planète à anneau, la trajectoire, la fusée, la station et son anneau d'amarrage ;
 * - Circuit : le virage et sa balise, le kart, les stands, la ligne et la bannière à damier ;
 * - Horizon : l'univers neutre, ses mots sont ceux de tout le monde (étape, arrivée, bulle).
 *
 * Au palier 6-8 ans, l'aide et l'amorce se disent simplement, sans le jargon de l'univers (Tome 14, A-19) :
 * `useUnivers()` résout la bonne version, les appelants ne voient aucune différence de forme.
 */

import { usePrecepteurStore, type ActivePassion } from '@/stores/usePrecepteurStore';
import { useAgeBand, useProfileStore, type AgeBand, type UniversId } from '@/stores/useProfileStore';

export type ResolvedUnivers = Exclude<UniversId, 'auto'>;

export interface UniversVocabulary {
  id: ResolvedUnivers;
  name: string;
  /** Nom d'une étape sur le chemin (pluriel / singulier), et son genre pour accorder « franchi(e) ». */
  stepNoun: { one: string; many: string; feminine: boolean };
  /** Point d'arrivée de la mission. */
  arrival: string;
  /** Rôle 4 — le bouton d'aide « zéro honte ». */
  helpLabel: string;
  helpMeaning: string;
  /** Rôle 3 — l'amorce à 50 %. */
  starterLabel: string;
  /** Rôle 1 — le conteneur de sécurité. */
  safeSpace: string;
  /** Phrase d'arrivée (célébration). */
  arrivalCheer: string;
}

// Les décors changent, le même geste garde le même nom dans les leçons et les devoirs.
const exerciseWords = {
  helpLabel: 'Coup de pouce',
  helpMeaning: 'Voir un indice pour continuer.',
  starterLabel: 'Début déjà écrit',
};

export const UNIVERS: Record<ResolvedUnivers, UniversVocabulary> = {
  traversee: {
    id: 'traversee',
    name: 'Traversée',
    stepNoun: { one: 'phare', many: 'phares', feminine: false },
    arrival: 'le port',
    ...exerciseWords,
    safeSpace: 'La cabine du bateau',
    arrivalCheer: 'À quai ! Traversée réussie.',
  },
  falaise: {
    id: 'falaise',
    name: 'Falaise',
    stepNoun: { one: 'prise', many: 'prises', feminine: true },
    arrival: 'le relais',
    ...exerciseWords,
    safeSpace: 'La cordée',
    arrivalCheer: 'Au relais ! Voie enchaînée.',
  },
  orbite: {
    id: 'orbite',
    name: 'Orbite',
    stepNoun: { one: 'planète', many: 'planètes', feminine: true },
    arrival: 'la station',
    ...exerciseWords,
    safeSpace: 'La station orbitale',
    arrivalCheer: 'Amarrage réussi !',
  },
  circuit: {
    id: 'circuit',
    name: 'Circuit',
    stepNoun: { one: 'virage', many: 'virages', feminine: false },
    arrival: 'la ligne d’arrivée',
    ...exerciseWords,
    safeSpace: 'Le stand',
    arrivalCheer: 'Drapeau à damier !',
  },
  horizon: {
    id: 'horizon',
    name: 'Horizon',
    stepNoun: { one: 'étape', many: 'étapes', feminine: true },
    arrival: 'l’arrivée',
    ...exerciseWords,
    safeSpace: 'Ta bulle',
    arrivalCheer: 'Bravo, tu as fini !',
  },
};

/**
 * « franchi », « franchie », « franchis » ou « franchies » : s'accorde avec le nom de l'étape de l'univers
 * (un phare est franchi, une planète ou une prise est franchie), pour `count` étapes.
 */
export function franchi(noun: Pick<UniversVocabulary['stepNoun'], 'feminine'>, count = 1): string {
  return `franchi${noun.feminine ? 'e' : ''}${count > 1 ? 's' : ''}`;
}

/**
 * Les deux textes qui se disent autrement au palier 6-8 ans (`explorateur`) : une phrase simple, la même dans les cinq univers,
 * à la place du jargon (« baudrier », « stabilise », « dégaine »…). Le reste du vocabulaire ne change pas avec l'âge.
 */
export const TEXTES_6_8_ANS: Pick<UniversVocabulary, 'helpMeaning' | 'starterLabel'> = {
  helpMeaning: 'Je t’aide sans te donner la réponse.',
  starterLabel: 'Le début est déjà fait',
};

/** Les vocabulaires du palier 6-8 ans, construits une fois : `useUnivers()` rend le même objet à chaque rendu. */
const UNIVERS_6_8_ANS = Object.fromEntries(
  (Object.keys(UNIVERS) as ResolvedUnivers[]).map((id) => [id, { ...UNIVERS[id], ...TEXTES_6_8_ANS }])
) as Record<ResolvedUnivers, UniversVocabulary>;

/** Le vocabulaire d'un univers pour un palier d'âge : la version simple pour les 6-8 ans, `UNIVERS[id]` pour les autres. */
export function universForBand(id: ResolvedUnivers, band: AgeBand): UniversVocabulary {
  return band === 'explorateur' ? UNIVERS_6_8_ANS[id] : UNIVERS[id];
}

// Les mots doivent commencer un mot (pas de « port » dans « sport », ni de « mer » dans
// « programmer ») ; les mots courts doivent aussi le finir (« lune » mais pas « lunettes »).
const KEYWORDS: Array<[ResolvedUnivers, RegExp]> = [
  ['falaise', /(?<!\p{L})(escalad|grimp|blocs?(?!\p{L})|montagn|alpin|varappe|paroi)/iu],
  [
    'traversee',
    /(?<!\p{L})(ferr(?:y|ys|ies)(?!\p{L})|bateau|navire|mers?(?!\p{L})|voile|marin|océan|ocean|phare|ports?(?!\p{L}))/iu,
  ],
  ['orbite', /(?<!\p{L})(espace|astro|planète|planete|fusée|fusee|étoile|etoile|galax|cosmo|lunes?(?!\p{L}))/iu],
  ['circuit', /(?<!\p{L})(f1(?!\d)|formule\s*1|voiture|course|karting|motos?(?!\p{L})|rallye|autos?(?!\p{L})|vélo|velo)/iu],
];

export function universFromPassion(passion: Pick<ActivePassion, 'label' | 'nuance'>): ResolvedUnivers {
  const text = `${passion.label} ${passion.nuance}`;
  for (const [id, pattern] of KEYWORDS) {
    if (pattern.test(text)) return id;
  }
  return 'horizon';
}

export function resolveUnivers(params: {
  choice: UniversId;
  passions: ActivePassion[];
  dosage: 'IMMERSIF_20_80' | 'TOUCHES_DISCRETES' | 'SOBRE_NEUTRE';
  directModeTonight: boolean;
}): ResolvedUnivers {
  if (params.dosage === 'SOBRE_NEUTRE' || params.directModeTonight) return 'horizon';
  if (params.choice !== 'auto') return params.choice;
  const first = params.passions[0];
  return first ? universFromPassion(first) : 'horizon';
}

/**
 * Univers actif (choix de l'enfant > 1re passion > neutre), en respectant « Mode direct ce soir ».
 * Au palier 6-8 ans, l'aide et l'amorce sont les phrases simples de `TEXTES_6_8_ANS`.
 */
export function useUnivers(): UniversVocabulary {
  const choice = useProfileStore((s) => s.univers);
  const passions = usePrecepteurStore((s) => s.passions);
  const dosage = usePrecepteurStore((s) => s.passionDosageMode);
  const directModeTonight = usePrecepteurStore((s) => s.directModeTonightActive);
  const band = useAgeBand();
  return universForBand(resolveUnivers({ choice, passions, dosage, directModeTonight }), band);
}

/** Univers qu'on peut proposer à l'enfant : ceux de ses passions + neutre. */
export function availableUniversFor(passions: ActivePassion[]): ResolvedUnivers[] {
  const ids = new Set<ResolvedUnivers>(passions.map(universFromPassion));
  ids.add('horizon');
  return Array.from(ids);
}
