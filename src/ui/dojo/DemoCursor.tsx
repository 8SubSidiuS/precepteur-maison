'use client';

/**
 * Démonstration visuelle d'un geste à la souris : un curseur traverse la scène, se pose sur chaque cible
 * et « clique » (une onde, deux pour un double-clic), UNE seule fois, puis disparaît.
 * Les positions sont mesurées sur les vrais éléments : la démo montre exactement le bon geste.
 */

import { motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { useCalmMotion } from '@/ui/hooks';

export interface DemoTarget {
  ref: RefObject<HTMLElement | null>;
  /** 1 clic (par défaut) ou 2 pour un double-clic. */
  clicks?: 1 | 2;
}

interface Point {
  x: number;
  y: number;
  clicks: 1 | 2;
}

const TRAVEL = 0.65;
const HOLD = 0.85;

export function DemoCursor({
  containerRef,
  targets,
  onDone,
}: {
  containerRef: RefObject<HTMLElement | null>;
  targets: DemoTarget[];
  onDone?: () => void;
}) {
  const calm = useCalmMotion();
  const [points, setPoints] = useState<Point[] | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const box = container.getBoundingClientRect();
    const measured: Point[] = [];
    for (const target of targets) {
      const el = target.ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      measured.push({ x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, clicks: target.clicks ?? 1 });
    }
    setPoints(measured);
    // Mesure unique au montage : la démonstration ne se rejoue pas quand la scène bouge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mouvement réduit : pas de démonstration animée (l'instruction écrite suffit).
  useEffect(() => {
    if (calm) onDone?.();
  }, [calm, onDone]);

  if (calm || !points || points.length === 0) return null;

  // Le curseur reste sur place pendant le clic. La dernière onde finit avant le démontage.
  const beat = TRAVEL + HOLD;
  const total = beat * points.length;
  const xs = [points[0].x + 30, ...points.flatMap(p => [p.x, p.x])];
  const ys = [points[0].y + 24, ...points.flatMap(p => [p.y, p.y])];
  const times = [0, ...points.flatMap((_, i) => [(i * beat + TRAVEL) / total, ((i + 1) * beat) / total])];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" style={{ margin: 0 }} aria-hidden="true">
      {points.map((p, i) =>
        Array.from({ length: p.clicks }, (_, k) => (
          <motion.span
            key={`${i}-${k}`}
            className="absolute -ml-6 -mt-6 size-12 rounded-full border-4 border-accent"
            style={{ left: p.x, top: p.y }}
            initial={{ scale: 0.2, opacity: 0 }}
            animate={{ scale: [0.2, 1.5], opacity: [0.8, 0] }}
            transition={{ delay: i * beat + TRAVEL + k * 0.26, duration: 0.4, ease: 'easeOut' }}
          />
        ))
      )}
      <motion.div
        className="absolute left-0 top-0"
        initial={{ x: xs[0], y: ys[0], opacity: 0 }}
        animate={{ x: xs, y: ys, opacity: xs.map((_, i) => (i === 0 ? 0 : 1)) }}
        transition={{ duration: total, times, ease: 'easeInOut' }}
        onAnimationComplete={onDone}
      >
        <svg width="30" height="30" viewBox="0 0 24 24" className="-ml-1 -mt-1 drop-shadow">
          <path d="M3 2 L3 20 L8 15.5 L11.5 22 L14.5 20.5 L11 14 L18 14 Z" style={{ fill: 'var(--c-ink)', stroke: 'var(--c-raised)' }} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </motion.div>
    </div>
  );
}
