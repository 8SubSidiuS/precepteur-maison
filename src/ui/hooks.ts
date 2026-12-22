'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useProfileStore } from '@/stores/useProfileStore';
import { playUiSound, type UiSound } from '@/ui/lib/sound';
import { useAgeUi } from '@/ui/age';

/** Joue un son d'interface seulement si l'enfant les a activés. */
export function useUiSound() {
  const soundOn = useProfileStore((s) => s.soundOn);
  return useCallback((sound: UiSound) => playUiSound(sound, soundOn), [soundOn]);
}

/** Vrai si le système OU le réglage Confort demande moins de mouvement. */
export function useCalmMotion(): boolean {
  const system = useReducedMotion();
  const pref = useProfileStore((s) => s.reducedMotion);
  return Boolean(system) || pref;
}

/**
 * Mouvement réduit : un fondu court, jamais une coupure sèche (une feuille, une bulle ou un retour qui surgit d'un coup surprend).
 * Les transformations, elles, sont sautées par `CalmMotionConfig` : seule l'opacité (et la couleur) passe en 150 ms.
 */
export const CALM_FADE_S = 0.15;

/** Durées d'animation adaptées à l'âge (recherche : 150-250 ms à 9-12 ans). */
export function useMotionTokens() {
  const calm = useCalmMotion();
  const { band } = useAgeUi();
  const base = band === 'explorateur' ? 0.32 : band === 'aventurier' ? 0.22 : 0.16;
  return {
    calm,
    fast: calm ? CALM_FADE_S * 0.8 : base * 0.6,
    base: calm ? CALM_FADE_S : base,
    slow: calm ? CALM_FADE_S : base * 1.8,
    spring: calm
      ? { duration: CALM_FADE_S, ease: 'easeOut' as const }
      : { type: 'spring' as const, stiffness: band === 'pilote' ? 520 : 420, damping: 32, mass: 0.8 },
  };
}

const sameHour = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate() &&
  a.getHours() === b.getHours();

/**
 * Le jour et l'heure d'aujourd'hui, `null` tant que la page n'est pas hydratée (pas de décalage serveur / client).
 * Une application installée reste ouverte des heures, voire des jours : on se remet à l'heure chaque minute et dès que
 * l'écran redevient visible, sans re-rendre tant que ni l'heure ni le jour n'ont changé.
 */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () =>
      setNow((previous) => {
        const current = new Date();
        return previous && sameHour(previous, current) ? previous : current;
      });
    tick();
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

/** Replace le clavier sur la carte indiquée par le lien de retour, après le chargement du profil. */
export function useReturnToCard(prefix: string, ready = true) {
  const restored = useRef(false);
  useEffect(() => {
    const fragment = window.location.hash;
    if (!ready || restored.current || !fragment.startsWith('#' + prefix)) return;
    const frame = requestAnimationFrame(() => {
      if (window.location.hash !== fragment) return;
      let id: string;
      try { id = decodeURIComponent(fragment.slice(1)); } catch { return; }
      const card = document.getElementById(id);
      if (!card) return;
      restored.current = true;
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [prefix, ready]);
}
