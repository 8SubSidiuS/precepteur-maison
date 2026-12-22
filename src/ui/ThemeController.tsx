'use client';

/**
 * Applique le profil d'affichage sur <html> (thème, âge, couleur, univers, police, mouvement)
 * et branche les capteurs matériels existants (molette / trajectoire du pointeur).
 */

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { selectAgeBand, useProfileStore } from '@/stores/useProfileStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { resolveUnivers } from '@/ui/univers';
import { setAmbientSound } from '@/ui/lib/ambient';

function isEvening(date: Date): boolean {
  const h = date.getHours();
  return h >= 18 || h < 7;
}

export function ThemeController() {
  const profile = useProfileStore();
  const passions = usePrecepteurStore((s) => s.passions);
  const dosage = usePrecepteurStore((s) => s.passionDosageMode);
  const directModeTonight = usePrecepteurStore((s) => s.directModeTonightActive);
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);
  const manualPointer = usePrecepteurStore((s) => s.pointingDeviceManuallySet ? s.pointingDevice : null);
  const detectHardwareFromWheel = usePrecepteurStore((s) => s.detectHardwareFromWheel);
  const recordPointerMoveSample = usePrecepteurStore((s) => s.recordPointerMoveSample);
  const lastSampleRef = useRef(0);
  // Le thème « automatique » (Doux le jour, Soir dès 18 h) se relit quand l'enfant change d'écran, JAMAIS sur un minuteur : à 18 h pile,
  // toutes les couleurs basculaient au milieu d'une étape, d'une dictée ou d'un jeu. Entre deux écrans, le changement passe inaperçu.
  const pathname = usePathname();
  const observeChildPointer = !!pathname && !/^\/(?:parents|famille|oauth)(?:\/|$)/u.test(pathname);
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    setClock(new Date());
  }, [pathname]);

  // Pendant la visée, la même souris alterne mouvements amples et ajustements fins.
  // La détection continue, mais redimensionner les boutons sous le pointeur déplacerait
  // toute la page. Seul un choix explicite s’applique sans attendre la navigation.
  useEffect(() => {
    const device = manualPointer ?? usePrecepteurStore.getState().pointingDevice;
    document.documentElement.dataset.pointer = device === 'TRACKPAD_INTERNAL' ? 'trackpad' : 'souris';
  }, [pathname, activeProfileId, manualPointer]);

  useEffect(() => {
    const root = document.documentElement;
    const theme =
      profile.colorMode === 'auto' ? (isEvening(clock) ? 'soir' : 'doux') : profile.colorMode;
    root.dataset.theme = theme;
    root.dataset.age = selectAgeBand(profile);
    root.dataset.accent = profile.accent;
    root.dataset.font = profile.readingFont;
    root.dataset.spacing = profile.extraSpacing ? 'large' : 'normal';
    root.dataset.motion = profile.reducedMotion ? 'reduced' : 'full';
    root.dataset.univers = resolveUnivers({
      choice: profile.univers,
      passions,
      dosage,
      directModeTonight,
    });
    root.style.setProperty('--text-scale', String(profile.textScale));
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', theme === 'soir' ? '#0e1b2a' : theme === 'doux' ? '#f1e4c9' : '#faf7f0');
  }, [profile, passions, dosage, directModeTonight, clock]);

  useEffect(() => {
    setAmbientSound(profile.ambient);
  }, [profile.ambient]);

  useEffect(() => {
    // Les gestes de l’adulte dans son espace ne décrivent pas le matériel de l’enfant.
    if (!observeChildPointer) return;
    const onWheel = (e: WheelEvent) =>
      detectHardwareFromWheel({ deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode });
    const onPointerMove = (e: PointerEvent) => {
      // Le détecteur distingue un trackpad d'une souris : seuls les mouvements d'un pointeur de ce genre (un trackpad
      // ou une souris, aussi branchés sur une tablette, se présentent en « mouse ») l'intéressent. Un doigt ou un stylet
      // y était pris pour l'un ou l'autre selon sa vitesse (une souris externe ramène les cibles de 52 à 42 px) et
      // chaque glissement réécrivait toute la progression de l'enfant dans le stockage de l'appareil.
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const now = performance.now();
      if (now - lastSampleRef.current < 24) return;
      lastSampleRef.current = now;
      recordPointerMoveSample({
        x: e.clientX,
        y: e.clientY,
        timestampMs: now,
        pointerType: e.pointerType,
      });
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [detectHardwareFromWheel, recordPointerMoveSample, observeChildPointer]);

  return null;
}
