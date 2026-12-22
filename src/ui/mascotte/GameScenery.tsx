'use client';

import { motion, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { R } from '@/ui/illustrations/atelier';
import { GAME_STILL, type CapGame } from './games';

function Prop({ kind, moored }: { kind: CapGame; moored: boolean }) {
  switch (kind) {
    case 'luciole':
      return <>
        <circle r="6.1" fill={R.lumiere} opacity=".23" />
        <path d="M-.3-.6C-5-7-7-4-5-1.6Q-3.2.7-.3-.6ZM.4-.6C2.1-6 5.6-6 4.7-2.6Q4-.3.4-.6Z"
          fill={R.ecume} stroke={R.pelageOmbre} strokeWidth=".55" />
        <path d="M-1.8 1.7Q-3.1-.8-.9-1.9Q1.2-2.5 2.7-.8Q3.4.6 1.9 1.8Q-.1 3.5-1.8 1.7Z"
          fill={R.lumiere} stroke={R.pelageOmbre} strokeWidth=".8" />
        <circle cx="2.1" cy="-1.3" r="1.2" fill={R.pelageOmbre} />
      </>;
    case 'vague':
      return <image href="/illustrations/gouache-v1/cap-onde.webp" x={-58} y={-4} width={116} height={8} preserveAspectRatio="none" />;
    case 'vigie':
      if (moored) return <image href="/illustrations/gouache-v1/phare.webp" x={-5.5} y={-17} width={11} height={17} preserveAspectRatio="none" />;
      return <>
        <path d="M-26 5Q-20 3-14 4Q-9 5-4 3Q6 .8 12 3" fill="none" stroke={R.mer2} strokeWidth=".9" strokeLinecap="round" />
        <path d="M-8 3Q-6 .4-4 1L.5-.7Q5 0 7 2.7Z" fill={R.pelageOmbre} />
        <path d="M-2.2 1.1l1-12h3.8l1.1 12Z" fill={R.papier} stroke={R.pelageOmbre} strokeWidth=".7" />
        <path d="M-.9-8.2h3.8l.3 3.2h-4.5Z" fill={R.rouge} />
        <path d="M-2-11h5l-.4-3.2h-4.1Z" fill={R.lumiere} stroke={R.pelageOmbre} strokeWidth=".7" />
        <path d="M-2.7-14.2l3.2-2.6 3.4 2.6Z" fill={R.rouge} />
      </>;
  }
}

// All three props share Cap’s own clock, including pauses when the tab is hidden.
export function GameScenery({ kind, progress, waterline = 107, pierY }: { kind: CapGame; progress: MotionValue<number> | null; waterline?: number; pierY?: number }) {
  const still = useMotionValue<number>(GAME_STILL[kind]);
  const clock = progress ?? still;
  const x = useTransform(clock, t => kind === 'luciole' ? 15 + 91 * t : kind === 'vague' ? 14 + 88 * t : pierY === undefined ? 104 : 118);
  const y = useTransform(clock, t => kind === 'luciole'
    ? 48 - 32 * Math.sin(t * Math.PI) - 9 * Math.sin(t * 2 * Math.PI)
    : kind === 'vague' ? waterline - 3 * Math.sin(t * 2 * Math.PI) : pierY ?? 77);
  const angle = useTransform(clock, t => kind === 'luciole' ? -16 * Math.cos(t * Math.PI * 2)
    : kind === 'vague' ? -4 * Math.sin(t * Math.PI * 2) : 0);
  const opacity = useTransform(clock, [0, .12, .82, 1], [0, 1, 1, 0]);
  if (!progress) return <g data-cap-prop={kind} transform={`translate(${x.get()} ${y.get()}) rotate(${angle.get()})`}><Prop kind={kind} moored={pierY !== undefined} /></g>;
  return <motion.g data-cap-prop={kind} style={{ x, y, rotate: angle, opacity, originX: '0px', originY: '0px' }}>
    <Prop kind={kind} moored={pierY !== undefined} />
  </motion.g>;
}

/** Reflet dans le vernis du personnage. Le bord éclairé suit le passage de l'objet.
 * Au repos, l'arrêt retrouve la lumière ambiante au milieu du dégradé. */
export function GameReflection({ kind, progress, fromRight }: {
  kind: CapGame; progress: MotionValue<number> | null; fromRight: boolean;
}) {
  const fixed = useMotionValue<number>(GAME_STILL[kind]);
  const clock = progress ?? fixed;
  const color = kind === 'luciole' ? 'var(--firefly)' : kind === 'vague' ? 'var(--surf)' : 'var(--beacon)';
  const intensity = useTransform(clock, [0, .18, .56, .78, 1], [0, .08, .34, .16, 0]);
  const tint = useTransform(intensity, value => `color-mix(in srgb, ${color} ${(100 * value).toFixed(1)}%, var(--ambient))`);
  const offset = useTransform(clock, t => {
    const along = kind === 'luciole' ? t : kind === 'vague' ? .82 : .88;
    const location = fromRight ? 1 - along : along;
    return .46 + (location - .46) * Math.sin(Math.PI * t);
  });
  if (!progress) return <stop offset={offset.get()} stopColor={tint.get()} />;
  return <motion.stop offset={offset} stopColor={tint} />;
}
