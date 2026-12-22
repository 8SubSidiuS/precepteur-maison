'use client';

/**
 * Célébrations courtes et non bloquantes, intensité adaptée à l'âge :
 * festive (6-8, confettis ~1,6 s) · franche (9-12, tampon + éclats ≤ 1,2 s) · sobre (13+, coche ≤ 0,8 s).
 * Jamais pendant le flow (le parent de l'écran décide quand l'afficher).
 *
 * Le tampon et les confettis parlent le MÊME langage que le tampon du carnet (`ui/carnet/StampArt.tsx`, registre C de la bible, R16) : trait
 * d'encre doublé, lavis décalé, papier réservé. Ils ne s'inventent pas un second style. Ils se jouent au-dessus des écrans : aucun filtre
 * sur ce qui bouge (transform et opacité seulement), mouvement réduit respecté, durée et intensité selon l'âge.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Decor, R, etincelle, graineDe, hasard, lisse, mix, tremble, type Pt } from '@/ui/illustrations/atelier';

const BURST_COLORS = ['var(--c-wax)', 'var(--c-kelp)', 'var(--c-cap)', 'var(--c-buoy)', 'var(--c-lilac)'];

export type StampTone = 'kelp' | 'cap' | 'buoy' | 'lilac' | 'wax';

/**
 * Couleur du TEXTE d'un tampon. Les tons bleu, vermillon, vert et lilas se lisent tels quels (4,5:1 ou plus sur le
 * papier des trois thèmes) ; l'ambre « cire » (#f4b942) ne tient que 1,5:1 sur le papier clair : son texte prend
 * l'ambre foncé des textes (`--c-hint`), le lavis garde la cire.
 */
export const STAMP_TEXT_COLOR: Record<StampTone, string> = {
  kelp: 'var(--c-kelp)',
  cap: 'var(--c-cap)',
  buoy: 'var(--c-buoy)',
  lilac: 'var(--c-lilac)',
  wax: 'var(--c-hint)',
};

/**
 * Le cadre d'un tampon, dans un repère de 100 × 100 étiré à la boîte du texte (`preserveAspectRatio="none"`, traits non étirés) : un contour
 * de plume irrégulier, UNE forme tracée dans les points (graine fixe : le même au rendu serveur et client, pas d'écart d'hydratation).
 */
const CADRE = (() => {
  const r = hasard(graineDe('celebrate:tampon'));
  const dehors: Pt[] = [[11, 3], [50, 1.6], [89, 3], [98, 16], [99, 50], [98, 84], [89, 97], [50, 98.4], [11, 97], [2, 84], [1, 50], [2, 16]];
  const dedans: Pt[] = dehors.map(([x, y]) => [50 + (x - 50) * 0.92, 50 + (y - 50) * 0.7]);
  const trace = (pts: Pt[]) => lisse(tremble(pts, 1.1, r, { sub: 2 }), true);
  return { dehors: trace(dehors), dedans: trace(dedans) };
})();

/** Tampon d'escale (inspiré des carnets de voyage) : le « coup de tampon » est la récompense. */
export function Stamp({
  label,
  sublabel,
  className,
  tone = 'kelp',
  animate = true,
}: {
  label: string;
  sublabel?: string;
  className?: string;
  tone?: StampTone;
  animate?: boolean;
}) {
  const calm = useCalmMotion();
  const encre = R.encre;
  return (
    <motion.div
      initial={animate && !calm ? { scale: 1.35, rotate: -14, opacity: 0 } : false}
      animate={{ scale: 1, rotate: -6, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 18 }}
      className={cn('relative inline-flex flex-col items-center justify-center rounded-[18px] px-4 py-2 text-center font-display uppercase', className)}
      style={{ color: STAMP_TEXT_COLOR[tone] }}
      data-tampon={tone}
    >
      {/* le registre C : le papier réservé, le lavis de la couleur du ton décalé du trait, le trait d'encre doublé d'un fil et d'un écho */}
      <Decor kind="objet" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" data={{ 'data-cadre': tone }}>
        <path d={CADRE.dehors} fill={R.papier} />
        <path d={`${CADRE.dehors}${CADRE.dedans}`} fill={mix(`var(--c-${tone})`, 32, R.papier)} fillRule="evenodd" transform="translate(-0.75 2)" />
        <path d={CADRE.dehors} fill="none" stroke={encre} strokeWidth={2.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={CADRE.dedans} fill="none" stroke={encre} strokeWidth={1} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={CADRE.dehors} fill="none" stroke={encre} strokeWidth={0.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" transform="translate(0.5 1.3)" />
      </Decor>
      <span className="relative text-[1.05rem] leading-tight tracking-wide">{label}</span>
      {/* Pleine opacité : une encre atténuée à 80 % retombait à 3,3:1 sur le papier de Jour et de Doux. */}
      {sublabel ? <span className="relative text-[0.7rem] font-semibold tracking-[0.18em]">{sublabel}</span> : null}
    </motion.div>
  );
}

/**
 * Une pièce de confetti : une petite chose du carnet, en registre C (un lavis de la couleur, un trait d'encre) : une étincelle, un rond
 * cerné, un serpentin. Elle bouge (transform, opacité), rien d'autre : jamais un filtre.
 */
export function ConfettiPiece({ forme, couleur }: { forme: 0 | 1 | 2; couleur: string }) {
  const encre = R.encre;
  return (
    <Decor kind="objet" viewBox="-9 -9 18 18" className="block size-[1.05rem]" data={{ 'data-confetti': String(forme) }}>
      {forme === 0 ? (
        <>
          <path d={etincelle(0.7, 0.7, 7.6)} fill={couleur} />
          <path d={etincelle(0, 0, 7.6)} fill="none" stroke={encre} strokeWidth={1.2} strokeLinejoin="round" />
        </>
      ) : forme === 1 ? (
        <>
          <circle cx={-0.6} cy={0.8} r={5.4} fill={couleur} />
          <circle cx={0} cy={0} r={5.4} fill="none" stroke={encre} strokeWidth={1.3} />
        </>
      ) : (
        <>
          <path d="M-7.4 1.6q3.7-6.4 7.4 0t7.4 0" fill="none" stroke={couleur} strokeWidth={3.6} strokeLinecap="round" />
          <path d="M-7.4 0.4q3.7-6.4 7.4 0t7.4 0" fill="none" stroke={encre} strokeWidth={1.1} strokeLinecap="round" />
        </>
      )}
    </Decor>
  );
}

function Burst({ count, spread }: { count: number; spread: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const distance = spread * (0.55 + Math.random() * 0.45);
        return {
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance - spread * 0.25,
          rotate: (i % 2 ? -1 : 1) * (70 + Math.random() * 180),
          color: BURST_COLORS[i % BURST_COLORS.length],
          forme: (i % 3) as 0 | 1 | 2,
        };
      }),
    [count, spread]
  );
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          className="absolute block"
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
          animate={{
            x: [0, p.x * 0.66, p.x * 0.9, p.x],
            y: [0, p.y * 0.66 - 18, p.y * 0.9 + 8, p.y + 54],
            rotate: [0, p.rotate * 0.48, p.rotate * 0.8, p.rotate],
            scale: [0.6, 1, 0.86, 0.68],
            opacity: [1, 1, 0.88, 0],
          }}
          transition={{ duration: 1.04, delay: (i % 4) * 0.013, times: [0, 0.34, 0.69, 1], ease: 'linear' }}
        >
          <ConfettiPiece forme={p.forme} couleur={p.color} />
        </motion.span>
      ))}
    </div>
  );
}

/**
 * Superposition de célébration. `show` passe à vrai → animation → `onDone` après la durée du palier.
 * `pointer-events: none` : l'enfant peut continuer à cliquer, rien n'est bloqué.
 */
export function Celebrate({
  show,
  message,
  onDone,
  position = 'centre',
}: {
  show: boolean;
  message: string;
  onDone?: () => void;
  /**
   * `centre` (défaut) : au milieu de l'écran. `haut` : en haut, sur le titre de l'écran, quand le milieu porte ce que Cap
   * est en train de dire (fin de la rencontre : au milieu, le cartouche cachait sa bulle ; en bas, à 320 × 568, la fin de
   * sa bulle et son « Lis-moi »). Le haut (points d'étapes, titre) reste libre à toutes les hauteurs d'écran.
   */
  position?: 'centre' | 'haut';
}) {
  const { celebration } = useAgeUi();
  const calm = useCalmMotion();
  const play = useUiSound();
  const duration = celebration === 'festive' ? 1700 : celebration === 'franche' ? 1200 : 800;

  // `onDone` et `play` peuvent changer à chaque rendu du parent (fonction écrite en ligne) : ils ne doivent ni
  // relancer le minuteur (la célébration ne finirait jamais tant que le parent se redessine) ni rejouer le son.
  const onDoneRef = useRef(onDone);
  const playRef = useRef(play);
  useEffect(() => {
    onDoneRef.current = onDone;
    playRef.current = play;
  });

  useEffect(() => {
    if (!show) return;
    playRef.current('success');
    const id = window.setTimeout(() => onDoneRef.current?.(), duration);
    return () => window.clearTimeout(id);
  }, [show, duration]);

  // La zone vive est toujours là, avant son texte : créée avec lui (le décor ci-dessous apparaît d'un coup), il ne serait pas annoncé.
  // Elle vit dans `<body>` : ni espace ajouté dans la mise en page du parent, ni dans les listes qui comptent leurs enfants.
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHost(document.body);
  }, []);

  return (
    <>
      {host
        ? createPortal(
            <div role="status" aria-live="polite" className="sr-only">
              {show ? message : ''}
            </div>,
            host
          )
        : null}
      <CelebrateBurst show={show} message={message} celebration={celebration} calm={calm} position={position} />
    </>
  );
}

/** Le décor de la célébration, muet pour le lecteur d'écran : il entend le message une seule fois, par la zone vive. */
function CelebrateBurst({
  show,
  message,
  celebration,
  calm,
  position,
}: {
  show: boolean;
  message: string;
  celebration: 'festive' | 'franche' | 'sobre';
  calm: boolean;
  position: 'centre' | 'haut';
}) {
  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          aria-hidden="true"
          data-celebration={position}
          className={cn(
            'pointer-events-none fixed inset-0 z-[60] flex justify-center px-3',
            position === 'haut' ? 'items-start pt-[calc(0.75rem_+_env(safe-area-inset-top))]' : 'items-center'
          )}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          {/* `max-w-full` : à 320 px, texte agrandi, « Bluff démasqué ! » faisait 322 px et sortait de l'écran. */}
          <div className="relative max-w-full">
            {!calm && celebration !== 'sobre' ? (
              <Burst count={celebration === 'festive' ? 34 : 18} spread={celebration === 'festive' ? 220 : 150} />
            ) : null}
            <motion.div
              initial={calm ? { opacity: 0 } : { scale: 0.7, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className="flex max-w-full items-center gap-3 rounded-card border border-kelp/30 bg-raised px-5 py-4 shadow-lift sm:px-6"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-kelp text-on-kelp">
                <Check className="size-6" strokeWidth={3} />
              </span>
              <span className="min-w-0 break-words font-display text-[1.3rem] text-ink">{message}</span>
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
