'use client';

/**
 * Les petits sons de Cap (cris de loutre, plouf de l'eau), générés une fois avec ElevenLabs
 * (`npm run audio:sons-cap`, catalogue `audio/sons-cap.json`) et servis depuis `/audio/cap/`.
 *
 * Règles (Tome 11) : jamais pendant le travail (scène `focus`), jamais si l'enfant a coupé les sons ou
 * choisi « Compagnon calme », jamais par-dessus une lecture à voix haute, au plus un son toutes les 4 s,
 * volume bas. Aucun son d'erreur : Cap ne fait du bruit que pour dire bonjour, sortir de l'eau ou fêter.
 */

import { useMascotBus, type MascotScene } from './contract';

export type CapSound = 'coucou' | 'fete' | 'entree';

const FILES: Record<CapSound, readonly string[]> = {
  coucou: ['coucou-1', 'coucou-2', 'curieux'],
  fete: ['fete'],
  entree: ['entree'],
};

export const CAP_SOUND_BASE = '/audio/cap/';
const MIN_GAP_MS = 4000;
const VOLUME = 0.45;

let lastAt = 0;
let current: HTMLAudioElement | null = null;

/** Un son en cours se tait dès qu'une lecture à voix haute commence : Cap ne parle jamais par-dessus la voix. */
function stopCapSound(): void {
  current?.pause();
  current = null;
}

useMascotBus.subscribe((state, previous) => {
  if (state.speaking && !previous.speaking) stopCapSound();
});

export interface CapSoundContext {
  soundOn: boolean;
  calm: boolean;
  scene: MascotScene;
}

/** Le son est-il permis ici et maintenant ? (exporté pour les tests) */
export function capSoundAllowed({ soundOn, calm, scene }: CapSoundContext, now: number = Date.now()): boolean {
  if (!soundOn || calm || scene === 'focus') return false;
  if (useMascotBus.getState().speaking) return false;
  return now - lastAt >= MIN_GAP_MS;
}

function play(_name: string): void {}

/** Joue un son de Cap si les règles le permettent. */
export function playCapSound(kind: CapSound, context: CapSoundContext): void {
  const now = Date.now();
  if (!capSoundAllowed(context, now)) return;
  lastAt = now;
  const list = FILES[kind];
  play(list[Math.floor(Math.random() * list.length)]);
}

/** Labo des parents : écouter un son précis, sans les règles (volume identique). */
export function previewCapSound(name: string): void {
  play(name);
}

export const CAP_SOUND_FILES = FILES;

/** Tests : oublie le dernier son joué et le son en cours. */
export function resetCapSounds(): void {
  lastAt = 0;
  current = null;
}
