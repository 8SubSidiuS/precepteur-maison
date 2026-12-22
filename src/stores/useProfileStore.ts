'use client';

/**
 * [REFONTE UX] Profil d'affichage de l'enfant (persisté localement, un par enfant).
 * Pilote l'adaptation à l'âge (paliers Explorateur / Aventurier / Pilote), le confort
 * de lecture et le compagnon. Les données pédagogiques restent dans `usePrecepteurStore` ;
 * le code parent, commun à la famille, vit dans `useFamilyStore`.
 */

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { eveningDayKey } from '@/engines/daily-life/day-clock';
import { childJSONStorage, registerChildStore } from './childStorage';
import { cleanChildName } from './childName';
import { isRecord, keepSameShape } from './persistedShape';
import { CHILD_STORAGE_KEYS } from './storageKeys';
import { AGE_MAX, AGE_MIN, DEFAULT_PROFILE_AGE, ageToBand } from './ageBands';
import { useFamilyStore } from './useFamilyStore';

export type AgeBand = 'explorateur' | 'aventurier' | 'pilote';
/** Clair, Doux (crème, anti-éblouissement) ou Soir (sombre) ; `auto` = Doux le jour, Soir après 18 h. */
export type ColorMode = 'auto' | 'jour' | 'doux' | 'soir';
export type AccentId = 'corail' | 'lagon' | 'menthe' | 'lilas' | 'soleil';
export type ReadingFont = 'lexend' | 'atkinson' | 'andika';
/** Habillage de la carte selon la passion du moment (règle 20/80 : décor, jamais la structure). */
export type UniversId = 'auto' | 'traversee' | 'falaise' | 'orbite' | 'circuit' | 'horizon';
export type TextScale = 1 | 1.12 | 1.25;
export type AmbientSound = 'off' | 'pluie' | 'vagues' | 'brun';

export interface CompanionPrefs {
  name: string;
  accent: AccentId;
  /** Les préados peuvent masquer le compagnon (recommandation : compagnon optionnel et sobre). */
  visible: boolean;
  /**
   * L'enfant a choisi que Cap porte l'accessoire de son univers (casquette de marin, mousqueton, étoile, bandeau). Absent ou
   * faux : rien, comme le veut le défaut depuis le 2026-10-21 (D5, Tome 13). Une tenue du carnet passe avant ; le Hublot n'en porte pas.
   */
  universAccessory?: boolean;
}

/**
 * Motif de l'écharpe du compagnon (ou de l'anneau du Hublot) : un extra du carnet, au palier de 4 tampons. La COULEUR de l'écharpe est un
 * don de départ (`companion.accent`) ; le carnet n'offre qu'un motif peint par-dessus (Tome 14, C-01, K6).
 */
export type ScarfChoice = 'aucune' | 'rayures' | 'pois' | 'vagues' | 'etoiles';
/** Tenue du compagnon, une par univers (la saveur de la passion, jamais un achat). */
export type OutfitChoice = 'aucune' | 'capitaine' | 'grimpeur' | 'astronaute' | 'pilote' | 'explorateur';
/** Motif discret du fond de la carte de progression. */
export type MapMotifChoice = 'aucun' | 'vagues' | 'reliefs' | 'etoiles' | 'damier' | 'boussoles';

/**
 * Extras du carnet de tampons : purement décoratifs, choisis par l'enfant, débloqués par les paliers du
 * carnet (`src/ui/carnet/milestones.ts`). Aucune boutique, rien ne s'achète ni ne se perd.
 */
export interface CarnetCosmetics {
  scarf: ScarfChoice;
  outfit: OutfitChoice;
  motif: MapMotifChoice;
}

export const SCARF_CHOICES: readonly ScarfChoice[] = ['aucune', 'rayures', 'pois', 'vagues', 'etoiles'];
export const OUTFIT_CHOICES: readonly OutfitChoice[] = ['aucune', 'capitaine', 'grimpeur', 'astronaute', 'pilote', 'explorateur'];
export const MAP_MOTIF_CHOICES: readonly MapMotifChoice[] = ['aucun', 'vagues', 'reliefs', 'etoiles', 'damier', 'boussoles'];

export const DEFAULT_CARNET_COSMETICS: CarnetCosmetics = { scarf: 'aucune', outfit: 'aucune', motif: 'aucun' };

/**
 * Allure de la mascotte (une seule identité, « Cap », qui grandit avec l'enfant) :
 * - `moussaillon` : loutre entière, ronde, grands yeux (palier 6-8 ans) ;
 * - `navigateur` : la même loutre, plus élancée, paupières et sourcils complices (palier 9-12 ans) ;
 * - `hublot` : glyphe minimal, deux yeux dans un hublot (palier 13 ans et +).
 * `auto` suit le palier d'âge ; l'enfant peut en choisir une autre, jamais imposée par l'âge seul.
 */
export type MascotStage = 'moussaillon' | 'navigateur' | 'hublot';
export type MascotLook = 'auto' | MascotStage;
export const MASCOT_LOOKS: readonly MascotLook[] = ['auto', 'moussaillon', 'navigateur', 'hublot'];
/** Les allures dans l'ordre de croissance. */
export const MASCOT_STAGES: readonly MascotStage[] = ['moussaillon', 'navigateur', 'hublot'];

/**
 * Avant la 0.2.19 (Tome 14, C-01), l'extra « écharpe » du carnet était une COULEUR (`corail`, `lagon`…) qui remplaçait celle du
 * compagnon : l'enfant voyait Cap porter cette couleur. Le palier offre désormais un MOTIF. Un profil enregistré avec une couleur garde
 * ce qu'il voyait : la couleur devient celle du compagnon (`companion.accent`, la couleur de l'écharpe) et le motif reste « aucun ».
 * Renvoie la couleur à reporter sur le compagnon, ou `null` (profil récent, ou jamais d'écharpe choisie).
 */
export function legacyScarfColor(value: unknown): AccentId | null {
  const scarf = isRecord(value) ? value.scarf : null;
  return typeof scarf === 'string' && (ACCENT_IDS as readonly string[]).includes(scarf) ? (scarf as AccentId) : null;
}

/** Garde les valeurs connues d'un extra, retombe sur « aucun » pour le reste (stockage modifié ou plus ancien). */
export function sanitizeCarnetCosmetics(value: unknown): CarnetCosmetics {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof CarnetCosmetics, unknown>>;
  return {
    scarf: SCARF_CHOICES.includes(raw.scarf as ScarfChoice) ? (raw.scarf as ScarfChoice) : DEFAULT_CARNET_COSMETICS.scarf,
    outfit: OUTFIT_CHOICES.includes(raw.outfit as OutfitChoice) ? (raw.outfit as OutfitChoice) : DEFAULT_CARNET_COSMETICS.outfit,
    motif: MAP_MOTIF_CHOICES.includes(raw.motif as MapMotifChoice) ? (raw.motif as MapMotifChoice) : DEFAULT_CARNET_COSMETICS.motif,
  };
}

/** Les valeurs que chaque réglage d'affichage peut prendre (ce que les écrans de réglage proposent). */
export const ACCENT_IDS: readonly AccentId[] = ['corail', 'lagon', 'menthe', 'lilas', 'soleil'];
export const COLOR_MODES: readonly ColorMode[] = ['auto', 'jour', 'doux', 'soir'];
export const READING_FONTS: readonly ReadingFont[] = ['lexend', 'atkinson', 'andika'];
export const TEXT_SCALES: readonly TextScale[] = [1, 1.12, 1.25];
export const AMBIENT_SOUNDS: readonly AmbientSound[] = ['off', 'pluie', 'vagues', 'brun'];
export const UNIVERS_IDS: readonly UniversId[] = ['auto', 'traversee', 'falaise', 'orbite', 'circuit', 'horizon'];
export const AGE_BANDS: readonly AgeBand[] = ['explorateur', 'aventurier', 'pilote'];
/** La main qui tient le stylo : elle décide de la posture du recopiage (l'autre main tape Espace). */
export type WritingHand = 'droite' | 'gauche';
export const WRITING_HANDS: readonly WritingHand[] = ['droite', 'gauche'];

/** Les bornes d'âge d'un profil, définies dans `ageBands.ts` (noms gardés pour `profiles.ts`). */
export const MIN_PROFILE_AGE = AGE_MIN;
export const MAX_PROFILE_AGE = AGE_MAX;

/** La classe telle qu'elle est gardée : un court texte (« 6e »), jamais un long texte collé. */
export function cleanGradeLevel(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 12) : '';
}

/** Le compagnon relu champ par champ : un champ absent ou mal typé reprend sa valeur de départ. */
function sanitizeCompanion(value: unknown, fallback: CompanionPrefs): CompanionPrefs {
  if (!isRecord(value)) return fallback;
  return {
    name: typeof value.name === 'string' && value.name.trim() !== '' ? value.name.slice(0, 40) : fallback.name,
    accent: ACCENT_IDS.includes(value.accent as AccentId) ? (value.accent as AccentId) : fallback.accent,
    visible: typeof value.visible === 'boolean' ? value.visible : fallback.visible,
    universAccessory: typeof value.universAccessory === 'boolean' ? value.universAccessory : fallback.universAccessory === true,
  };
}

/** `value` s'il fait partie des valeurs permises, sinon `fallback` (une valeur inconnue d'un réglage reste du bon genre). */
function oneOf<T>(allowed: readonly T[], value: unknown, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export interface ProfileState {
  childName: string;
  /** Comment l'enfant appelle son parent (« Papa », « Maman »…) ; vide = « ta famille ». */
  parentNickname: string;
  age: number;
  /** Forcé par le parent ; `null` = déduit de l'âge. */
  ageBandOverride: AgeBand | null;
  colorMode: ColorMode;
  accent: AccentId;
  readingFont: ReadingFont;
  textScale: TextScale;
  /** Espacement lettres/mots renforcé (effet le mieux documenté pour la lecture). */
  extraSpacing: boolean;
  reducedMotion: boolean;
  soundOn: boolean;
  readAloudOn: boolean;
  /** Lecture spontanée des consignes guidées uniquement, si la voix est activée. */
  autoReadOn: boolean;
  ambient: AmbientSound;
  companion: CompanionPrefs;
  univers: UniversId;
  hasCompletedWelcome: boolean;
  /** Soirées (AAAA-MM-JJ, la soirée change à 4 h du matin) où une séance a été terminée : série bienveillante, jamais punitive. */
  workedDays: string[];
  /** Minutes de soirée libérées cumulées (D12 « Gain de liberté »). */
  freedMinutesTotal: number;
  /** Extras choisis grâce aux paliers du carnet de tampons (écharpe, tenue, motif de carte). */
  carnetCosmetics: CarnetCosmetics;
  /** Allure de la mascotte : `auto` suit le palier d'âge, sinon l'enfant (surtout l'ado) choisit lui-même. */
  mascotLook: MascotLook;
  /** « Compagnon calme » : plus de petits gestes spontanés ni d'étincelles, seulement respiration et réactions douces. */
  mascotCalm: boolean;
  /** Dernière allure de Cap que l'enfant a vue : quand l'âge la fait changer, on le lui dit une fois (« Cap a grandi »). */
  mascotStageSeen: MascotStage | null;
  /** Main qui tient le stylo au recopiage du cahier (l'autre repose sur Espace). Ne change pas le doigté du clavier. */
  writingHand: WritingHand;
  /**
   * La classe (« 6e »), COPIE de celle de la progression (`usePrecepteurStore.gradeLevel`, qui fait foi) : le résumé des autres enfants
   * (sélecteur, Réglages) se lit ici, dans un petit enregistrement, sans relire ni analyser leur progression entière.
   */
  gradeLevel: string;

  setChildName: (name: string) => void;
  setParentNickname: (nickname: string) => void;
  setAge: (age: number) => void;
  updateDisplayedProfile: (changes: Partial<Pick<ProfileState, 'childName' | 'parentNickname' | 'age' | 'gradeLevel'>>) => void;
  setAgeBandOverride: (band: AgeBand | null) => void;
  setColorMode: (mode: ColorMode) => void;
  setAccent: (accent: AccentId) => void;
  setReadingFont: (font: ReadingFont) => void;
  setTextScale: (scale: TextScale) => void;
  setExtraSpacing: (on: boolean) => void;
  setUnivers: (univers: UniversId) => void;
  setReducedMotion: (on: boolean) => void;
  setSoundOn: (on: boolean) => void;
  setReadAloudOn: (on: boolean) => void;
  setAutoReadOn: (on: boolean) => void;
  setAmbient: (ambient: AmbientSound) => void;
  setCompanion: (patch: Partial<CompanionPrefs>) => void;
  setCarnetCosmetics: (patch: Partial<CarnetCosmetics>) => void;
  setMascotLook: (look: MascotLook) => void;
  setMascotCalm: (on: boolean) => void;
  setMascotStageSeen: (stage: MascotStage) => void;
  setWritingHand: (hand: WritingHand) => void;
  /** Recopie la classe de la progression (appelé par `setGradeLevel` de la progression, jamais par un écran). */
  rememberGradeLevel: (gradeLevel: string) => void;
  completeWelcome: () => void;
  restartWelcome: () => void;
  recordWorkedSession: (params: { freedMinutes: number }) => void;
}

// Les bornes d'âge, l'âge de départ et les seuils des paliers vivent dans `ageBands.ts` (le script du <head> les lit aussi).
export { DEFAULT_PROFILE_AGE, ageToBand };

export const useProfileStore = create<ProfileState>()(
  persist(
    (set) => ({
      // Prénom vide jusqu'à l'étape du parent : un nouveau profil n'hérite d'aucune donnée.
      childName: '',
      parentNickname: '',
      age: DEFAULT_PROFILE_AGE,
      ageBandOverride: null,
      colorMode: 'auto',
      accent: 'lagon',
      readingFont: 'lexend',
      textScale: 1,
      extraSpacing: false,
      reducedMotion: false,
      // Sons d'interface coupés par défaut : l'enfant les active elle-même pendant la rencontre.
      soundOn: false,
      readAloudOn: false,
      autoReadOn: true,
      ambient: 'off',
      companion: { name: 'Cap', accent: 'soleil', visible: true, universAccessory: false },
      univers: 'auto',
      hasCompletedWelcome: false,
      workedDays: [],
      freedMinutesTotal: 0,
      carnetCosmetics: DEFAULT_CARNET_COSMETICS,
      mascotLook: 'auto',
      mascotCalm: false,
      mascotStageSeen: null,
      writingHand: 'droite',
      gradeLevel: '',

      setChildName: (childName) => set({ childName: cleanChildName(childName) }),
      setParentNickname: (parentNickname) => set({ parentNickname: parentNickname.trim().slice(0, 24) }),
      setAge: (age) => set({ age: Math.min(AGE_MAX, Math.max(AGE_MIN, Math.round(age))) }),
      updateDisplayedProfile: ({ childName, parentNickname, age, gradeLevel }) => {
        const patch: Partial<ProfileState> = {};
        if (childName !== undefined) patch.childName = cleanChildName(childName);
        if (parentNickname !== undefined) patch.parentNickname = parentNickname.trim().slice(0, 24);
        if (age !== undefined) patch.age = Math.min(AGE_MAX, Math.max(AGE_MIN, Math.round(age)));
        if (gradeLevel !== undefined) patch.gradeLevel = cleanGradeLevel(gradeLevel);
        if (Object.keys(patch).length) set(patch);
      },
      setAgeBandOverride: (ageBandOverride) => set({ ageBandOverride }),
      setColorMode: (colorMode) => set({ colorMode }),
      setAccent: (accent) => set({ accent }),
      setReadingFont: (readingFont) => set({ readingFont }),
      setTextScale: (textScale) => set({ textScale }),
      setExtraSpacing: (extraSpacing) => set({ extraSpacing }),
      setUnivers: (univers) => set({ univers }),
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setSoundOn: (soundOn) => set({ soundOn }),
      setReadAloudOn: (readAloudOn) => set({ readAloudOn }),
      setAutoReadOn: (autoReadOn) => set({ autoReadOn }),
      setAmbient: (ambient) => set({ ambient }),
      setCompanion: (patch) =>
        set((state) => ({ companion: { ...state.companion, ...patch } })),
      setCarnetCosmetics: (patch) =>
        set((state) => ({ carnetCosmetics: sanitizeCarnetCosmetics({ ...state.carnetCosmetics, ...patch }) })),
      setMascotLook: (mascotLook) => set({ mascotLook: MASCOT_LOOKS.includes(mascotLook) ? mascotLook : 'auto' }),
      setMascotCalm: (mascotCalm) => set({ mascotCalm }),
      setMascotStageSeen: (mascotStageSeen) => set({ mascotStageSeen }),
      setWritingHand: (writingHand) => set({ writingHand: WRITING_HANDS.includes(writingHand) ? writingHand : 'droite' }),
      rememberGradeLevel: (gradeLevel) => set({ gradeLevel: cleanGradeLevel(gradeLevel) }),
      completeWelcome: () => set({ hasCompletedWelcome: true }),
      restartWelcome: () => set({ hasCompletedWelcome: false }),
      recordWorkedSession: ({ freedMinutes }) =>
        set((state) => {
          // Le soir travaillé est celui de la SOIRÉE (elle change à 4 h du matin) : une séance qui passe minuit n'est pas deux soirs.
          const today = eveningDayKey(new Date());
          const workedDays = state.workedDays.includes(today)
            ? state.workedDays
            : [...state.workedDays, today].slice(-60);
          return {
            workedDays,
            freedMinutesTotal: state.freedMinutesTotal + Math.max(0, freedMinutes),
          };
        }),
    }),
    {
      name: CHILD_STORAGE_KEYS.profil,
      version: 1,
      // Une autre version : l'état est gardé tel quel (voir `useFamilyStore`) ; `merge` nettoie ensuite champ par champ.
      migrate: (persisted) => persisted as ProfileState,
      storage: childJSONStorage<ProfileState>(),
      // Un profil enregistré avant le carnet n'a pas d'extras : il garde ses réglages et reçoit « aucun ».
      // Même principe pour la mascotte : un profil plus ancien suit son palier d'âge (`auto`), sans mode calme.
      merge: (persisted, current) => {
        // Un champ qui n'a pas le genre de sa valeur de départ est écarté (voir `persistedShape.ts`) ; le compagnon et la série de
        // jours travaillés, que l'interface lit champ par champ, sont de plus relus champ par champ.
        const stored = keepSameShape(persisted, current) as Partial<ProfileState>;
        const companion = sanitizeCompanion(stored.companion, current.companion);
        const couleurDEcharpe = legacyScarfColor(stored.carnetCosmetics);
        return {
          ...current,
          ...stored,
          // Une valeur d'un autre genre est déjà écartée ; une valeur du bon genre mais inconnue (« zzz » pour un univers,
          // une tranche d'âge qu'une autre version a ajoutée) faisait planter l'espace de l'enfant à chaque ouverture, ou
          // rendait un texte énorme. Chaque réglage retombe sur sa valeur de départ.
          age:
            typeof stored.age === 'number' && Number.isFinite(stored.age)
              ? Math.min(AGE_MAX, Math.max(AGE_MIN, Math.round(stored.age)))
              : current.age,
          ageBandOverride: oneOf<AgeBand | null>([null, ...AGE_BANDS], stored.ageBandOverride, current.ageBandOverride),
          colorMode: oneOf(COLOR_MODES, stored.colorMode, current.colorMode),
          accent: oneOf(ACCENT_IDS, stored.accent, current.accent),
          readingFont: oneOf(READING_FONTS, stored.readingFont, current.readingFont),
          textScale: oneOf(TEXT_SCALES, stored.textScale, current.textScale),
          ambient: oneOf(AMBIENT_SOUNDS, stored.ambient, current.ambient),
          univers: oneOf(UNIVERS_IDS, stored.univers, current.univers),
          freedMinutesTotal:
            typeof stored.freedMinutesTotal === 'number' && Number.isFinite(stored.freedMinutesTotal) && stored.freedMinutesTotal >= 0
              ? stored.freedMinutesTotal
              : current.freedMinutesTotal,
          // Une écharpe du carnet d'avant les motifs était une couleur : elle devient la couleur du compagnon (rien ne change à l'écran).
          companion: couleurDEcharpe ? { ...companion, accent: couleurDEcharpe } : companion,
          workedDays: Array.isArray(stored.workedDays)
            ? stored.workedDays.filter((day): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day))
            : current.workedDays,
          // Un prénom enregistré avec un caractère invisible (copié d'une page web) est nettoyé à la relecture.
          childName: typeof stored.childName === 'string' ? cleanChildName(stored.childName) : current.childName,
          carnetCosmetics: sanitizeCarnetCosmetics(stored.carnetCosmetics),
          mascotLook: MASCOT_LOOKS.includes(stored.mascotLook as MascotLook) ? (stored.mascotLook as MascotLook) : 'auto',
          mascotCalm: stored.mascotCalm === true,
          mascotStageSeen: MASCOT_STAGES.includes(stored.mascotStageSeen as MascotStage) ? (stored.mascotStageSeen as MascotStage) : null,
          // Un profil d'avant ce réglage (ou une valeur inconnue) garde la posture d'origine : stylo dans la main droite.
          writingHand: oneOf(WRITING_HANDS, stored.writingHand, current.writingHand),
          // Un profil d'avant cette copie n'a pas de classe ici : elle est recopiée de sa progression à la première ouverture.
          gradeLevel: cleanGradeLevel(stored.gradeLevel),
        };
      },
    }
  )
);

registerChildStore(useProfileStore);

export function selectAgeBand(state: Pick<ProfileState, 'age' | 'ageBandOverride'>): AgeBand {
  return state.ageBandOverride ?? ageToBand(state.age);
}

/** « Papa », « Maman »… ou « ta famille » par défaut (pour les phrases adressées à l'enfant). */
export function useParentLabel(): string {
  const nickname = useProfileStore((s) => s.parentNickname);
  return nickname || 'ta famille';
}

export function useAgeBand(): AgeBand {
  return useProfileStore(selectAgeBand);
}

/**
 * Vrai une fois la famille et le profil actif relus depuis localStorage (évite les écarts SSR/client).
 * Repasse brièvement à faux pendant un changement de profil.
 */
export function useProfileHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    // Sans stockage disponible (rendu serveur, tests), `persist` est absent : rien à attendre.
    const check = () =>
      setHydrated((useFamilyStore.persist?.hasHydrated() ?? true) && (useProfileStore.persist?.hasHydrated() ?? true));
    check();
    const offProfileStart = useProfileStore.persist?.onHydrate(() => setHydrated(false));
    const offProfile = useProfileStore.persist?.onFinishHydration(check);
    const offFamily = useFamilyStore.persist?.onFinishHydration(check);
    return () => {
      offProfileStart?.();
      offProfile?.();
      offFamily?.();
    };
  }, []);
  return hydrated;
}
