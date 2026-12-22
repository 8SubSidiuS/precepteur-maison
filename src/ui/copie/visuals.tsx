'use client';

/**
 * Les trois couleurs de « Ma copie corrigée » : vert = compris, orange = piège d'inattention,
 * bleu = pas eu le temps. L'anneau est le grand visuel ; la barre sert d'aperçu dans le formulaire.
 *
 * Chaque couleur a aussi sa forme, pour ne jamais dépendre de la couleur seule (R10) : une pousse (ce qui a
 * poussé), une loupe (un détail à repérer), un sablier (le temps a manqué) ; et, dans l'anneau comme dans la
 * barre, le vert est plein, l'orange est rayé et le bleu est pointillé. Rien de rouge, rien de reproche.
 *
 * L'anneau et la barre sont des GRAPHIQUES (fonctionnels : leur encodage ne change pas). Les rayures et les points sont TRACÉS
 * (un seul chemin par motif, découpé par un `clipPath` au secteur de la couleur : coût nul) ; il n'y a plus aucun `<pattern>`,
 * ni de `patternTransform` (budget de rendu, T-4 et T-6). Les trois icônes sont de vrais petits objets, dessinés en rôles.
 */

import { motion } from 'framer-motion';
import { useId, type ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { contour, darken, Decor, f, lighten, matiere, mix, R, tint } from '@/ui/illustrations/atelier';
import { MAX_POINTS, pointsWord } from './logic';

export type ColorId = 'vert' | 'orange' | 'bleu';

/** Une icône de 24 × 24 affichée à 20 px : un objet (≤ 60 éléments, 0 dégradé), en silhouette lisible, jamais deux icônes de même forme. */
function Icone({ children, id }: { children: ReactNode; id: ColorId }) {
  return (
    <Decor kind="objet" viewBox="0 0 24 24" width={20} height={20} detail="silhouette" data={{ 'data-icone': id }}>
      {children}
    </Decor>
  );
}

/** Une pousse : deux feuilles sur une tige, dans un peu de terre. Ce que tu avais compris a poussé. */
function SproutIcon() {
  const k = matiere(R.objetVert);
  return (
    <Icone id="vert">
      <path d="M4.6 22.6C7 19.4 17 19.4 19.4 22.6Z" fill={R.bois} stroke={contour(R.bois, 44)} strokeWidth={1} strokeLinejoin="round" />
      <path d="M12 20.6V11.4" fill="none" stroke={k.trait} strokeWidth={3.4} strokeLinecap="round" />
      <path d="M12 20.6V11.4" fill="none" stroke={k.ombre} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M12 13.6C6 13.8 2.8 10.4 3.2 5C8.8 4.6 12.6 7.4 12 13.6Z" fill={k.base} stroke={k.trait} strokeWidth={1.1} strokeLinejoin="round" />
      <path d="M12 13.6C6 13.8 2.8 10.4 3.2 5C5.2 5.4 7.2 6.4 8.6 8.2C10.2 10 11.6 11.6 12 13.6Z" fill={k.clair} />
      <path d="M12 10.8C11.6 6 14.8 2.8 21 3.2C21.4 8.6 17.6 12 12 10.8Z" fill={k.ombre} stroke={k.trait} strokeWidth={1.1} strokeLinejoin="round" />
    </Icone>
  );
}

/** Une loupe avec une étincelle : le détail était là, il suffit de le repérer la prochaine fois. */
function MagnifierIcon() {
  const manche = matiere(R.bois);
  return (
    <Icone id="orange">
      <path d="M15.4 15.4L21.2 21.2" fill="none" stroke={manche.trait} strokeWidth={5} strokeLinecap="round" />
      <path d="M15.4 15.4L21.2 21.2" fill="none" stroke={R.bois} strokeWidth={3} strokeLinecap="round" />
      <circle cx={10} cy={10} r={8.2} fill={contour(R.metal, 20)} />
      <circle cx={10} cy={10} r={7.2} fill={R.metalClair} />
      <circle cx={10} cy={10} r={5.4} fill={R.lumiere} />
      <path d="M10 6.4C10.3 8.6 11.4 9.7 13.6 10C11.4 10.3 10.3 11.4 10 13.6C9.7 11.4 8.6 10.3 6.4 10C8.6 9.7 9.7 8.6 10 6.4Z" fill={R.feuille} />
    </Icone>
  );
}

/** Un sablier : le sable est presque tombé, le temps a manqué. Ce n'est pas un manque de savoir. */
function HourglassIcon() {
  const sable = matiere(R.objetBleu);
  const verre = mix(R.objetBleu, 22, R.feuille);
  return (
    <Icone id="bleu">
      <path d="M6.6 3.6H17.4C17.4 8.6 14.6 10.4 12 12C9.4 10.4 6.6 8.6 6.6 3.6Z" fill={verre} />
      <path d="M6.6 20.4H17.4C17.4 15.4 14.6 13.6 12 12C9.4 13.6 6.6 15.4 6.6 20.4Z" fill={verre} />
      <path d="M8.6 5.2H15.4C15 7 13.8 8.1 12 9.2C10.2 8.1 9 7 8.6 5.2Z" fill={sable.base} />
      <path d="M12 10V15.2" fill="none" stroke={sable.base} strokeWidth={1.3} strokeLinecap="round" />
      <path d="M7.6 20C8 17.8 9.6 16.6 12 15.4C14.4 16.6 16 17.8 16.4 20Z" fill={sable.base} />
      <path d="M6.6 3.6C6.6 8.6 9.4 10.4 12 12C14.6 10.4 17.4 8.6 17.4 3.6M6.6 20.4C6.6 15.4 9.4 13.6 12 12C14.6 13.6 17.4 15.4 17.4 20.4" fill="none" stroke={sable.trait} strokeWidth={1.3} strokeLinejoin="round" />
      <rect x={4.4} y={1.8} width={15.2} height={3} rx={1.5} fill={R.bois} stroke={contour(R.bois, 44)} strokeWidth={1} />
      <rect x={4.4} y={19.2} width={15.2} height={3} rx={1.5} fill={R.bois} stroke={contour(R.bois, 44)} strokeWidth={1} />
    </Icone>
  );
}

/**
 * Les couleurs sont des rôles du kit (`R.lumiere`) ou, pour le vert et le bleu, les jetons de teinte du site (`OBJET`, à promouvoir en rôles :
 * les rôles de scène sont redéfinis pour une nuit en mer et trop sombres pour tracer un arc sur une carte sombre).
 */
export const COLOR_META: Record<
  ColorId,
  { label: string; question: string; color: string; soft: string; icon: ReactNode }
> = {
  vert: {
    label: 'Points obtenus',
    question: 'Les points que tu as obtenus',
    color: R.objetVert,
    soft: 'var(--c-kelp-soft)',
    icon: <SproutIcon />,
  },
  orange: {
    label: 'Détails oubliés',
    question: 'Une unité, un mot ou un signe oublié',
    color: R.lumiere,
    soft: 'var(--c-wax-soft)',
    icon: <MagnifierIcon />,
  },
  bleu: {
    label: 'Manque de temps',
    question: 'Des questions que tu n’as pas pu faire',
    color: R.objetBleu,
    soft: 'var(--c-cap-soft)',
    icon: <HourglassIcon />,
  },
};

export interface ColorPart {
  id: ColorId;
  points: number;
}

const RADIUS = 84;
const STROKE = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;
const R_IN = RADIUS - STROKE / 2;
const R_OUT = RADIUS + STROKE / 2;

/** Motif par couleur, en CSS (barre) : plein, rayé, pointillé. */
export const BAR_PATTERN: Record<ColorId, string | undefined> = {
  vert: undefined,
  orange: `repeating-linear-gradient(135deg, color-mix(in oklab, ${R.capEncre} 26%, transparent) 0 2px, transparent 2px 6px)`,
  bleu: 'radial-gradient(color-mix(in oklab, white 55%, transparent) 1.3px, transparent 1.7px)',
};

/** Les 20 graduations du cadran (un point = une dent), en un seul tracé, à l'intérieur de l'anneau. */
const TICKS = Array.from({ length: MAX_POINTS }, (_, i) => {
  const angle = (Math.PI * 2 * i) / MAX_POINTS - Math.PI / 2;
  const [r0, r1] = i % 5 === 0 ? [60, 53] : [60, 56];
  return `M${(100 + r0 * Math.cos(angle)).toFixed(1)} ${(100 + r0 * Math.sin(angle)).toFixed(1)} L${(100 + r1 * Math.cos(angle)).toFixed(1)} ${(100 + r1 * Math.sin(angle)).toFixed(1)}`;
}).join(' ');

/** Un secteur d'anneau (de l'angle `a0` à `a1`, sens horaire, dans le repère tourné de l'anneau), en un ou deux demi-secteurs. */
function secteur(a0: number, a1: number): string {
  const p = (r: number, a: number) => `${f(100 + r * Math.cos(a))} ${f(100 + r * Math.sin(a))}`;
  const morceau = (b0: number, b1: number) =>
    `M${p(R_OUT, b0)}A${R_OUT} ${R_OUT} 0 0 1 ${p(R_OUT, b1)}L${p(R_IN, b1)}A${R_IN} ${R_IN} 0 0 0 ${p(R_IN, b0)}Z`;
  const milieu = (a0 + a1) / 2;
  return a1 - a0 > Math.PI * 0.95 ? `${morceau(a0, milieu)}${morceau(milieu, a1)}` : morceau(a0, a1);
}

/** Les rayures de l'orange : UN tracé de diagonales qui couvre l'anneau (le `clipPath` ne garde que le secteur de la couleur). */
const RAYURES = (() => {
  let d = '';
  for (let k = 4; k < 400; k += 7) d += `M${Math.max(0, k - 200)} ${Math.min(k, 200)}L${Math.min(k, 200)} ${Math.max(0, k - 200)}`;
  return d;
})();

/** Les points du bleu : UN tracé de points ronds en quinconce, posés seulement dans l'épaisseur de l'anneau. */
const POINTS = (() => {
  let d = '';
  for (let j = 0; j < 4; j += 1) {
    const r = R_IN + 3.4 + j * 6.4;
    const n = Math.round((2 * Math.PI * r) / 7);
    for (let i = 0; i < n; i += 1) {
      const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
      d += `M${f(100 + r * Math.cos(a))} ${f(100 + r * Math.sin(a))}h.01`;
    }
  }
  return d;
})();

/** Anneau des points sur 20. Le centre indique la note inscrite sur la copie. */
export function ThreeColorRing({
  parts,
  centerValue,
  centerLabel,
  ariaLabel,
  size = 250,
}: {
  parts: ColorPart[];
  centerValue: string;
  centerLabel: string;
  ariaLabel: string;
  size?: number;
}) {
  const motionTokens = useMotionTokens();
  const clipId = `copie-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  let cursor = 0;
  const arcs = parts
    .filter((part) => part.points > 0)
    .map((part) => {
      const length = (part.points / MAX_POINTS) * CIRCUMFERENCE;
      const arc = { id: part.id, length, start: cursor };
      cursor += length;
      return arc;
    });
  const dureeTotale = motionTokens.slow * 3;

  return (
    <div className="relative mx-auto aspect-square max-w-full shrink-0" style={{ width: size }} role="img" aria-label={ariaLabel}>
      <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" focusable="false" className="il h-auto w-full">
        <circle cx="100" cy="100" r="98" fill={tint('var(--c-bg-deep)', 55)} />
        <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--c-bg-deep)" strokeWidth={STROKE} />
        <circle cx="100" cy="100" r={RADIUS + STROKE / 2 - 0.8} fill="none" stroke="var(--c-line)" strokeWidth="1.200" opacity="0.7" />
        <g transform="rotate(-90 100 100)">
          {arcs.map((arc) => {
            const visible = Math.max(0, arc.length - (arcs.length > 1 ? GAP : 0));
            const delai = dureeTotale * arc.start / CIRCUMFERENCE;
            const duree = dureeTotale * arc.length / CIRCUMFERENCE;
            const common = {
              cx: 100,
              cy: 100,
              r: RADIUS,
              fill: 'none',
              strokeDashoffset: -arc.start,
              initial: motionTokens.calm ? false : { strokeDasharray: `0 ${CIRCUMFERENCE}` },
              animate: { strokeDasharray: `${visible} ${CIRCUMFERENCE}` },
              transition: { duration: duree, delay: delai, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
            };
            const a0 = arc.start / RADIUS;
            const a1 = (arc.start + visible) / RADIUS;
            const couleur = COLOR_META[arc.id].color;
            return (
              <g key={arc.id} data-couleur={arc.id}>
                <motion.circle {...common} stroke={couleur} strokeWidth={STROKE} />
                {arc.id !== 'vert' ? (
                  <>
                    <clipPath id={`${clipId}-${arc.id}`}>
                      <path d={secteur(a0, a1)} />
                    </clipPath>
                    {/* les rayures (orange) ou les points (bleu) : tracés, découpés au secteur ; ils apparaissent quand l'arc est posé */}
                    <motion.g
                      initial={motionTokens.calm ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.25, delay: motionTokens.calm ? 0 : delai + duree * 0.8 }}
                    >
                      <g clipPath={`url(#${clipId}-${arc.id})`}>
                        {arc.id === 'orange' ? (
                          <path d={RAYURES} fill="none" stroke={darken(couleur, 34)} strokeWidth={2.2} strokeLinecap="butt" />
                        ) : (
                          <path d={POINTS} fill="none" stroke={lighten(couleur, 62)} strokeWidth={3} strokeLinecap="round" />
                        )}
                      </g>
                    </motion.g>
                  </>
                ) : null}
              </g>
            );
          })}
        </g>
        <circle cx="100" cy="100" r={RADIUS - STROKE / 2 - 1} fill="none" stroke="var(--c-line)" strokeWidth="1.200" opacity="0.7" />
        <path d={TICKS} stroke="var(--c-ink-soft)" strokeWidth="1.500" strokeLinecap="round" fill="none" opacity="0.65" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
        <span className="font-display leading-none text-ink" style={{ fontSize: centerValue.length > 4 ? "2.4rem" : "3.2rem" }}>{centerValue}</span>
        <span className="mt-1.5 text-[0.82rem] font-medium leading-tight text-ink-soft">{centerLabel}</span>
      </div>
    </div>
  );
}

/** Barre fine des 20 points, pour voir la répartition se construire dans le formulaire. */
export function ThreeColorBar({
  parts,
  unplaced = 0,
  unplacedLabel = 'Autres points perdus',
  className,
}: {
  parts: ColorPart[];
  unplaced?: number;
  /** Le nom écrit à côté de la barre pour ces points : la barre et la liste disent le même. */
  unplacedLabel?: string;
  className?: string;
}) {
  return (
    <div
      className={cn('flex h-5 w-full gap-0.5 overflow-hidden rounded-full bg-bg-deep', className)}
      role="img"
      aria-label={parts.map((part) => `${COLOR_META[part.id].label} : ${pointsWord(part.points)}`).join(', ') + (unplaced ? `, ${unplacedLabel} : ` + pointsWord(unplaced) : '')}
    >
      {parts.map((part) => (
        <div
          key={part.id}
          className="h-full transition-[width] duration-300"
          style={{
            width: `${(part.points / MAX_POINTS) * 100}%`,
            backgroundColor: COLOR_META[part.id].color,
            backgroundImage: BAR_PATTERN[part.id],
            backgroundSize: part.id === 'bleu' ? '6px 6px' : undefined,
          }}
        />
      ))}
      {unplaced > 0 ? (
        <div className="h-full bg-line/60 transition-[width] duration-300" style={{ width: `${(unplaced / MAX_POINTS) * 100}%` }} />
      ) : null}
    </div>
  );
}
