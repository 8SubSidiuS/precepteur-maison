'use client';

/**
 * Chemin de progression habillé par l'univers (remplace tout chronomètre).
 * L'enfant voit où elle est, ce qui reste, et que c'est court et borné.
 *
 * Le dessin vit dans `ui/illustrations/route/` : un décor, des repères d'étape, un pion et une arrivée par univers.
 * Ici : la mesure du conteneur, la liste lue par les lecteurs d'écran et les étiquettes (en HTML, sous le SVG).
 */

import { useEffect, useRef, useState } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { ART } from '@/ui/illustrations/route/art';
import { COMPACT_BAND, COMPACT_PX, pointsDeRoute, SCENE_H } from '@/ui/illustrations/route/geometry';
import { MAX_ADVANCE_SECONDS, RouteScene } from '@/ui/illustrations/route/RouteScene';
import type { RouteStepStatus } from '@/ui/illustrations/route/types';
import { franchi, useUnivers } from '@/ui/univers';

export type { RouteStepStatus };

export interface RouteStep {
  label: string;
  status: RouteStepStatus;
}

/** Largeur de référence du décor ; sur écran étroit le chemin est resserré pour rester lisible. */
const W = 1000;
const W_NARROW = 620;
/** Sous cette largeur de conteneur, seule l'étiquette de l'étape en cours reste affichée. */
const NARROW_BELOW = 680;

/** La mise en page d'une largeur de conteneur : large ou étroite, et la largeur arrondie au pas de 16 px (on ne redessine pas à chaque pixel). */
const boiteDe = (width: number) => ({ narrow: width < NARROW_BELOW, width: Math.max(160, Math.floor(width / 16) * 16) });

export function RouteMap({
  steps,
  className,
  compact,
  showLabels = true,
  largeurInitiale,
  atteinte,
  reperes = 'univers',
  hauteur,
}: {
  steps: RouteStep[];
  className?: string;
  compact?: boolean;
  showLabels?: boolean;
  /**
   * L'arrivée est-elle atteinte ? Sans cette prop, elle l'est dès que toutes les étapes sont franchies (une leçon, un dossier). Une mission,
   * elle, n'arrive qu'à son écran d'arrivée : elle passe `false` avant, et le pion s'arrête devant l'arrivée.
   */
  atteinte?: boolean;
  /**
   * La largeur du conteneur, en px, quand on la connaît d'avance (rendu serveur, planches, tests) : la carte se dessine tout de suite
   * à la bonne largeur, sans attendre le `ResizeObserver` (donc sans saut au premier rendu). Dans l'application, la mesure prend le relais.
   */
  largeurInitiale?: number;
  /**
   * Ce que sont les repères. `univers` (défaut) : les étapes d'une mission, d'une leçon ou d'un dossier, nommées par l'univers (prise,
   * phare…). `missions` : la route de l'accueil, dont chaque repère est une MISSION ; le mot d'univers ne la qualifie pas (Tome 14, K3).
   */
  reperes?: 'univers' | 'missions';
  /** Hauteur panoramique cible en px (ex. 144 sur Ma Base) sans rogner le dessin ni décaler les étiquettes. */
  hauteur?: number;
}) {
  const univers = useUnivers();
  const motionTokens = useMotionTokens();
  // Motif de fond choisi grâce aux paliers du carnet de tampons (aucun par défaut).
  const motif = useProfileStore((s) => s.carnetCosmetics.motif);
  const containerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(() => (largeurInitiale ? boiteDe(largeurInitiale) : { narrow: false, width: 0 }));
  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = boiteDe(entry.contentRect.width);
      setBox((prev) => (prev.narrow === next.narrow && prev.width === next.width ? prev : next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { narrow } = box;
  // Mode compact : la scène prend le rapport du conteneur (64 px de haut), la route occupe toute la largeur.
  // Avec `hauteur` : même principe panoramique pour garder toute la scène à ~140-150 px de haut sans letterbox.
  const width = compact
    ? Math.round((COMPACT_BAND.height * (box.width || 560)) / COMPACT_PX)
    : hauteur
      ? Math.max(W_NARROW, Math.round((SCENE_H * (box.width || 960)) / hauteur))
      : narrow
        ? W_NARROW
        : W;
  const statuses = steps.map((s) => s.status);
  const seconds = Math.min(MAX_ADVANCE_SECONDS, motionTokens.slow * 1.5);
  const pts = pointsDeRoute(ART[univers.id].ligne, steps.length, width, Boolean(compact));

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <ol className="sr-only">
        {steps.map((step, i) => (
          <li key={`${step.label}-${i}`}>
            {reperes === 'missions' ? 'devoir' : univers.stepNoun.one} {i + 1} sur {steps.length} : {step.label} ·{' '}
            {step.status === 'done'
              ? reperes === 'missions'
                ? 'terminé'
                : franchi(univers.stepNoun)
              : step.status === 'current'
                ? 'en cours'
                : 'à venir'}
          </li>
        ))}
      </ol>
      <RouteScene
        univers={univers.id}
        statuses={statuses}
        w={width}
        compact={compact}
        calm={motionTokens.calm}
        seconds={seconds}
        motif={motif}
        atteinte={atteinte}
      />
      {showLabels && !compact ? (
        // La liste ci-dessus (étape, nom, état) est ce que lit le lecteur d'écran : ces étiquettes, qui répètent les noms, ne sont que pour l'œil.
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-0">
          {steps.map((step, i) => {
            // Sur écran étroit, seule l'étape en cours est nommée (évite les chevauchements).
            if (narrow && step.status !== 'current') return null;
            const leftPct = (pts[i][0] / width) * 100;
            const align = leftPct < 16 ? 'translate-x-[-12%]' : leftPct > 84 ? '-translate-x-[88%]' : '-translate-x-1/2';
            return (
              <span
                key={`${step.label}-${i}`}
                className={cn(
                  'absolute top-1 whitespace-nowrap rounded-chip px-2 py-0.5 text-[0.72rem] font-semibold',
                  align,
                  step.status === 'current' ? 'bg-accent text-on-accent' : 'text-ink-faint',
                  step.status === 'done' && 'text-ink-soft'
                )}
                style={{ left: `${leftPct}%` }}
              >
                {step.label}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
