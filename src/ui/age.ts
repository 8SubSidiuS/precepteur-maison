'use client';

/**
 * Adaptation de l'interface à l'âge.
 * - Explorateur (5-8 ans) : gros texte, icônes + mots, compagnon très présent, voix d'abord.
 * - Aventurier (9-12 ans) : look « appli de grand », vocabulaire authentique, compagnon complice.
 * - Pilote (13 ans et +) : sobre et dense, compagnon discret, autonomie maximale.
 * Chaque écran lit `useAgeUi()` au lieu de coder une taille, un ton ou un niveau d'effet en dur.
 *
 * Noms affichés : « Explorateur / Aventurier / Pilote » sont les identifiants INTERNES des paliers (le code,
 * les tests). Ce que lisent le parent et l'enfant, c'est le nom du STYLE : « Ludique / Équilibré / Épuré »
 * (`styleName`), accompagné de la tranche d'âge côté parent (`label`). Un seul vocabulaire partout, et plus
 * de « Studio », qui se confondait avec le Studio d'idées du Hors-piste.
 */

import { useAgeBand, type AgeBand } from '@/stores/useProfileStore';

/** Nom du style d'interface vu par le parent ET par l'enfant (sans âge dans le mot). */
export type StyleName = 'Ludique' | 'Équilibré' | 'Épuré';

export interface AgeUiConfig {
  band: AgeBand;
  /** « Ludique », « Équilibré » ou « Épuré » : le nom court, partout où le style est nommé. */
  styleName: StyleName;
  /** « 5-8 ans », « 9-12 ans », « 13 ans et + » : la tranche d'âge, pour le parent seulement. */
  ages: string;
  /** Nom du style suivi de la tranche d'âge (réglages parents) : « Équilibré · 9-12 ans ». */
  label: string;
  /** Description courte pour les réglages parent. */
  parentDescription: string;
  /** Nombre maximal de choix/cartes visibles simultanément sur un écran enfant. */
  maxChoices: number;
  /** Afficher les libellés sous les icônes de navigation. */
  navLabels: boolean;
  /** Présence du compagnon : grand avec visage / orbe expressif / simple halo. */
  companionStyle: 'grand' | 'orbe' | 'halo';
  /** Intensité des célébrations (confettis, durée). */
  celebration: 'festive' | 'franche' | 'sobre';
  /** Emoji dans les titres enfant. */
  emoji: boolean;
  /**
   * Consignes portées par une bulle de Cap plutôt que par une ligne de texte avec « Lis-moi » (mise en page des 5-8 ans).
   * La lecture automatique, elle, vaut à tout âge : voir `autoReadOn` dans le profil.
   */
  companionInstructions: boolean;
}

export const AGE_UI: Record<AgeBand, AgeUiConfig> = {
  explorateur: {
    band: 'explorateur',
    styleName: 'Ludique',
    ages: '5-8 ans',
    label: 'Ludique · 5-8 ans',
    parentDescription:
      'Très gros boutons, mots simples et consignes dites par Cap, le compagnon. Cap est dessiné en petite loutre toute ronde.',
    maxChoices: 3,
    navLabels: true,
    companionStyle: 'grand',
    celebration: 'festive',
    emoji: true,
    companionInstructions: true,
  },
  aventurier: {
    band: 'aventurier',
    styleName: 'Équilibré',
    ages: '9-12 ans',
    label: 'Équilibré · 9-12 ans',
    parentDescription:
      'Présentation moderne, jamais « bébé », avec un vrai vocabulaire. Cap, le compagnon, est une loutre qui donne des conseils.',
    maxChoices: 4,
    navLabels: true,
    companionStyle: 'orbe',
    celebration: 'franche',
    emoji: true,
    companionInstructions: false,
  },
  pilote: {
    band: 'pilote',
    styleName: 'Épuré',
    ages: '13 ans et +',
    label: 'Épuré · 13 ans et +',
    parentDescription:
      'Écrans sobres, plus d’informations à la fois, phrases directes. Cap, le compagnon, devient un simple anneau discret.',
    maxChoices: 5,
    navLabels: false,
    companionStyle: 'halo',
    celebration: 'sobre',
    emoji: false,
    companionInstructions: false,
  },
};

export function useAgeUi(): AgeUiConfig {
  return AGE_UI[useAgeBand()];
}

/** Choisit un texte selon le palier ; `aventurier` sert de valeur par défaut. */
export function byAge<T>(band: AgeBand, variants: { explorateur?: T; aventurier: T; pilote?: T }): T {
  return variants[band] ?? variants.aventurier;
}

export function useByAge() {
  const band = useAgeBand();
  return <T,>(variants: { explorateur?: T; aventurier: T; pilote?: T }) => byAge(band, variants);
}
