'use client';

/**
 * Contrat de la mascotte « Cap » (une loutre de mer stylisée qui grandit avec l'enfant).
 *
 * Ce fichier est le point de rencontre entre :
 * - le DESSIN et l'ANIMATION (`src/ui/mascotte/*`, consommé par `Companion` du kit) ;
 * - l'INTÉGRATION (écrans qui annoncent la scène, événements de mission, réglages).
 *
 * Règles (synthèse de recherche, voir specs/11_mascotte_cap.md) :
 * 1. La mascotte s'anime aux TRANSITIONS et s'efface pendant le FOCUS (mouvement périphérique = vol d'attention).
 * 2. Retour d'interaction 150-300 ms, transition 300-600 ms, célébration 0,8-1,5 s, jamais plus de 5 s, jamais en boucle.
 * 3. Jamais de tristesse dirigée vers l'enfant : après une erreur, curiosité et soutien (« on regarde ensemble »).
 * 4. Jamais de suivi du curseur, jamais de focus clavier, jamais de parole spontanée.
 * 5. `prefers-reduced-motion` / Confort « moins de mouvement » => image fixe ; « Compagnon calme » => pas de gestes spontanés.
 */

import { createContext, createElement, useContext, type ReactNode } from 'react';
import { create } from 'zustand';
import type { MascotLook, MascotStage } from '@/stores/useProfileStore';

export type { MascotLook, MascotStage };

/** Humeurs historiques du compagnon (API publique conservée). */
export type MascotMood = 'calme' | 'joie' | 'curieux' | 'fier' | 'ecoute' | 'endormi' | 'soutien';

/** Style de compagnon du palier d'âge (`AGE_UI[band].companionStyle`). */
export type CompanionStyle = 'grand' | 'orbe' | 'halo';

/** Allure effective : le choix de l'enfant, sinon celle de son palier d'âge. */
export function resolveMascotStage(look: MascotLook, companionStyle: CompanionStyle): MascotStage {
  if (look !== 'auto') return look;
  if (companionStyle === 'grand') return 'moussaillon';
  if (companionStyle === 'orbe') return 'navigateur';
  return 'hublot';
}

/* -------------------------------------------------------------------------- */
/* Scène : combien la mascotte a le droit de bouger ici                        */
/* -------------------------------------------------------------------------- */

/**
 * - `focus` : l'enfant réfléchit (consigne de mission, mini-jeu, leçon en cours, dossier) ; présence de
 *   body doubling quasi immobile : elle « travaille à côté » (lit son carnet de bord), respire, cligne rarement.
 * - `ambient` : écrans de navigation (Ma Base, rail, Moi…) ; vivante mais discrète, petits gestes espacés.
 * - `moment` : transitions et célébrations (accueil, fin d'étape, Moment fierté, rencontre) ; gestes francs et courts.
 */
export type MascotScene = 'focus' | 'ambient' | 'moment';

const MascotSceneContext = createContext<MascotScene | null>(null);

/** Annonce la scène pour toutes les mascottes en dessous (ex. FocusShell => `focus`). */
export function MascotSceneProvider({ scene, children }: { scene: MascotScene; children: ReactNode }) {
  return createElement(MascotSceneContext.Provider, { value: scene }, children);
}

/** Scène annoncée par un parent, ou `null` si aucune (la mascotte choisit alors selon son humeur). */
export function useMascotScene(): MascotScene | null {
  return useContext(MascotSceneContext);
}

/* -------------------------------------------------------------------------- */
/* Politique de mouvement (source de vérité chiffrée, issue de la recherche)   */
/* -------------------------------------------------------------------------- */

export interface MotionPolicy {
  /** Amplitude de respiration (échelle), ex. 0.02 = 2 %. */
  breathe: number;
  /** Période de respiration en secondes. */
  breathePeriod: number;
  /** Intervalle de clignement [min, max] en secondes ; `null` = pas de clignement. */
  blink: [number, number] | null;
  /** Petits gestes spontanés (oreille, queue, regard ailleurs) : intervalle [min, max] en s ; `null` = aucun. */
  fidget: [number, number] | null;
  /** Multiplicateur d'amplitude des réactions ponctuelles (0 = aucune, 1 = pleine). */
  reaction: number;
  /** Étincelles / particules autorisées lors des célébrations. */
  particles: boolean;
}

export const MOTION_POLICY: Record<MascotScene, MotionPolicy> = {
  focus: { breathe: 0.015, breathePeriod: 5, blink: [8, 15], fidget: null, reaction: 0.35, particles: false },
  ambient: { breathe: 0.025, breathePeriod: 4.2, blink: [3.5, 7], fidget: [12, 25], reaction: 0.8, particles: false },
  moment: { breathe: 0.03, breathePeriod: 3.6, blink: [3, 6], fidget: [8, 16], reaction: 1, particles: true },
};

/** Ajustements par allure : l'ado (hublot) bouge encore moins, le moussaillon a droit aux étincelles. */
export const STAGE_MOTION: Record<MascotStage, { reaction: number; particles: boolean }> = {
  moussaillon: { reaction: 1, particles: true },
  navigateur: { reaction: 0.75, particles: true },
  hublot: { reaction: 0.4, particles: false },
};

/** Durées de référence (secondes). */
export const MASCOT_DURATIONS = {
  feedback: 0.22,
  transition: 0.45,
  celebration: 1.2,
  /** Plafond absolu de toute animation non ambiante (WCAG 2.2.2). */
  max: 5,
} as const;

/** Politique effective : scène × allure × réglages (calme, mouvement réduit). */
export function motionPolicyFor(
  scene: MascotScene,
  stage: MascotStage,
  opts: { calmCompanion: boolean; reducedMotion: boolean }
): MotionPolicy {
  if (opts.reducedMotion) {
    return { breathe: 0, breathePeriod: 0, blink: null, fidget: null, reaction: 0, particles: false };
  }
  const base = MOTION_POLICY[scene];
  const stageAdj = STAGE_MOTION[stage];
  return {
    ...base,
    fidget: opts.calmCompanion ? null : base.fidget,
    reaction: base.reaction * stageAdj.reaction * (opts.calmCompanion ? 0.6 : 1),
    particles: base.particles && stageAdj.particles && !opts.calmCompanion,
  };
}

/** Scène par défaut quand aucun parent n'en annonce : une humeur de fierté/joie est un « moment ». */
export function defaultSceneForMood(mood: MascotMood): MascotScene {
  return mood === 'fier' || mood === 'joie' ? 'moment' : 'ambient';
}

/* -------------------------------------------------------------------------- */
/* Bus d'événements éphémère (non persisté, non lié au profil)                 */
/* -------------------------------------------------------------------------- */

/**
 * Réactions ponctuelles, émises par les écrans de travail :
 * - `reussite` : étape validée (petit hochement / pouce, jamais de fête pendant le flow) ;
 * - `essai` : réponse pas encore juste (regard curieux + hochement doux ; JAMAIS triste) ;
 * - `indice` : un indice s'ouvre (se penche, « regarde ça ») ;
 * - `relance` : l'enfant est arrêté depuis longtemps (un seul coup d'œil vers l'exercice) ;
 * - `fete` : fin de mission / leçon / défi (célébration bornée à 1,5 s) ;
 * - `coucou` : l'enfant touche la mascotte hors travail (petit geste joueur).
 */
export type MascotSignalKind = 'reussite' | 'essai' | 'indice' | 'relance' | 'fete' | 'coucou';

export interface MascotSignal {
  kind: MascotSignalKind;
  /** Change à chaque émission : deux `reussite` d'affilée rejouent la réaction. */
  nonce: number;
  at: number;
}

interface MascotBusState {
  signal: MascotSignal | null;
  /** Une lecture à voix haute est en cours (la bouche peut bouger doucement). */
  speaking: boolean;
  /** Une dictée est en cours (oreilles dressées, humeur « écoute »). */
  listening: boolean;
  emit: (kind: MascotSignalKind) => void;
  setSpeaking: (on: boolean) => void;
  setListening: (on: boolean) => void;
}

let nonce = 0;

export const useMascotBus = create<MascotBusState>()((set) => ({
  signal: null,
  speaking: false,
  listening: false,
  emit: (kind) => set({ signal: { kind, nonce: ++nonce, at: Date.now() } }),
  setSpeaking: (speaking) => set({ speaking }),
  setListening: (listening) => set({ listening }),
}));

/** Raccourci pour les écrans : `emitMascot('reussite')`, utilisable hors composant. */
export function emitMascot(kind: MascotSignalKind): void {
  useMascotBus.getState().emit(kind);
}
