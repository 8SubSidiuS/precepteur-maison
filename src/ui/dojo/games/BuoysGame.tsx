'use client';

/**
 * 1.1 · Les bouées — clic franc sur des cibles de plus en plus petites, puis l'ancre à la molette.
 * La compétence se valide à la PRÉCISION : chaque bouée doit être touchée franchement (sans glisser, sur la
 * bouée). Un clic glissé ou à côté ne compte pas mais ne retire rien ; plusieurs clics à côté d'affilée
 * font briller la bouée. Le temps n'est ni affiché ni bloquant : il est seulement mesuré, pour information.
 * Remplace l'ancien bloc « Amarrage des bouées » du DojoErgotherapyHub.
 */

import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/ui/cn';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Button, Kbd } from '@/ui/kit';
import { AnchorArt } from '@/ui/illustrations/dojo/jeux';
import { BuoyArt, SeaColumn, SeaScene } from '@/ui/illustrations/dojo/sea';
import { DemoCursor } from '../DemoCursor';
import { BUOY_SPOTS, buoyFootprint, buoySize, placeInStage } from '../layout';
import {
  activeDurationMs,
  applyBuoyClick,
  EMPTY_TALLY,
  HELP_AFTER_MISSES,
  isFrankClick,
  precisionOf,
  type BuoyClick,
  type GameResult,
  type Point,
} from '../rounds';
import { useBoxSize } from '../useBoxSize';
import { Dots, Hint, Stage, STAGE_HEIGHT } from './parts';
import type { GameProps } from '../scale';

const TARGET_DEPTH = 25;
const MAX_DEPTH = 40;
const WHEEL_STEP = 60;

function BuoyRound({
  count,
  scale,
  onDone,
}: {
  count: number;
  scale: GameProps['scale'];
  onDone: (result: GameResult) => void;
}) {
  const play = useUiSound();
  const calm = useCalmMotion();
  const [tally, setTally] = useState(EMPTY_TALLY);
  const [remous, setRemous] = useState<{ x: number; y: number; largeur: number } | null>(null);
  const [hint, setHint] = useState<{ text: string; tone: 'hint' | 'good' } | null>(null);
  const stamps = useRef<number[]>([]);
  const downAt = useRef<Point | null>(null);
  const [wrapRef, box] = useBoxSize<HTMLDivElement>();
  const buoyRef = useRef<HTMLButtonElement>(null);
  const [demo, setDemo] = useState(true);
  const stopDemo = useCallback(() => setDemo(false), []);
  // Une bouée touchée au clavier (Entrée ou Espace) laisse la place à la suivante : le focus la suit.
  const keyboardHit = useRef(false);

  const hit = tally.hits;
  const size = buoySize(hit, count, scale.large);
  const spot = BUOY_SPOTS[hit % BUOY_SPOTS.length];
  // L'aire est mesurée : la bouée est posée en pixels, toujours entièrement dans l'aire visible.
  // Avant la mesure (rendu serveur), la position préférée en % sert de repli.
  const placed = box ? placeInStage(spot, box, buoyFootprint(size)) : null;
  const helping = tally.missStreak >= HELP_AFTER_MISSES;

  useEffect(() => {
    if (hit > 0 && keyboardHit.current) buoyRef.current?.focus();
  }, [hit]);

  const register = (kind: BuoyClick, event: React.MouseEvent) => {
    keyboardHit.current = kind === 'hit' && event.detail === 0;
    const { tally: next, outcome } = applyBuoyClick(tally, kind, count);
    if (kind === 'hit' && !calm && placed) {
      setRemous({ x: placed.x, y: placed.y + size * 0.48, largeur: size });
    }
    setTally(next);
    if (outcome === 'drag') {
      setHint({ text: 'Tu as glissé. Appuie puis relâche au même endroit.', tone: 'hint' });
    } else if (outcome === 'miss') {
      setHint({ text: 'Un peu à côté. Vise le centre de la bouée.', tone: 'hint' });
    } else if (outcome === 'help') {
      setHint({ text: 'Touche la bouée qui brille.', tone: 'hint' });
    } else {
      play('pick');
      setHint(null);
      stamps.current.push(performance.now());
      if (outcome === 'done') {
        play('step');
        onDone({ durationMs: activeDurationMs(stamps.current), precision: precisionOf(next) });
      }
    }
    event.stopPropagation();
  };

  // Clic franc ou glissé ? On compare l'endroit de l'appui et celui du relâchement.
  const kindOf = (event: React.MouseEvent): 'frank' | 'drag' => {
    const down = downAt.current;
    downAt.current = null;
    return isFrankClick(down, { x: event.clientX, y: event.clientY }) ? 'frank' : 'drag';
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dots done={hit} total={count} label="Bouées touchées" />
      </div>
      <div
        ref={wrapRef}
        role="group"
        aria-label="La mer : touche chaque bouée"
        className={cn('relative', STAGE_HEIGHT)}
        onPointerDown={(e) => {
          downAt.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={(e) => {
          // Un clic sur l'eau : une bouée manquée. Un glissé sur l'eau (sélection, geste ample) ne compte pas.
          if (kindOf(e) === 'frank') register('miss', e);
        }}
      >
        <Stage tone="sea" className="size-full">
          <SeaScene />
          {remous && !calm && <motion.span key={`remous-${hit}`} aria-hidden="true"
            className="pointer-events-none absolute rounded-[50%] border-2" style={{ left: remous.x - remous.largeur / 2, top: remous.y - remous.largeur * .1,
              width: remous.largeur, height: remous.largeur * .2, borderColor: 'var(--il-ecume)' }}
            initial={{ opacity: .9, scale: .55 }} animate={{ opacity: 0, scale: 1.8 }} transition={{ duration: .6, ease: 'easeOut' }} />}

          <motion.button
            key={hit}
            ref={buoyRef}
            type="button"
            aria-label={`Bouée ${hit + 1} sur ${count}`}
            onClick={(e) => register(kindOf(e) === 'frank' ? 'hit' : 'drag', e)}
            initial={calm ? false : { y: 3, rotate: -3, opacity: 0.4 }}
            animate={{ y: 0, rotate: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 520, damping: 20 }}
            whileTap={calm ? undefined : { scale: 0.9 }}
            className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full"
            style={
              placed
                ? { left: placed.x, top: placed.y }
                : { left: `${spot[0]}%`, top: `${spot[1]}%` }
            }
          >
            <BuoyArt size={size} />
            {hit === 0 || helping ? (
              <span className="pointer-events-none absolute inset-[-10px] animate-pulse rounded-full border-4 border-accent/60 motion-reduce:animate-none" />
            ) : null}
          </motion.button>
        </Stage>
        {demo && hit === 0 ? <DemoCursor containerRef={wrapRef} targets={[{ ref: buoyRef }]} onDone={stopDemo} /> : null}
      </div>
      <Hint tone={hint?.tone}>{hint?.text}</Hint>
    </div>
  );
}

function AnchorRound({ onDone }: { onDone: () => void }) {
  const play = useUiSound();
  const calm = useCalmMotion();
  const zoneRef = useRef<HTMLDivElement>(null);
  const wheelAcc = useRef(0);
  const depthRef = useRef(0);
  const [depth, setDepth] = useState(0);
  const settled = depth === TARGET_DEPTH;

  const move = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(MAX_DEPTH, depthRef.current + delta));
      if (next === depthRef.current) return;
      depthRef.current = next;
      setDepth(next);
      play('tap');
    },
    [play]
  );

  useEffect(() => {
    zoneRef.current?.focus();
  }, []);

  // La molette (ou deux doigts sur le trackpad) descend l'ancre : un cran tous les 60 « points ».
  useEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      wheelAcc.current += event.deltaY;
      while (Math.abs(wheelAcc.current) >= WHEEL_STEP) {
        const dir = wheelAcc.current > 0 ? 1 : -1;
        wheelAcc.current -= dir * WHEEL_STEP;
        move(dir * 5);
      }
    };
    zone.addEventListener('wheel', onWheel, { passive: false });
    return () => zone.removeEventListener('wheel', onWheel);
  }, [move]);

  useEffect(() => {
    if (!settled) return;
    play('step');
    const id = window.setTimeout(onDone, 650);
    return () => window.clearTimeout(id);
  }, [settled, onDone, play]);

  const marks = Array.from({ length: MAX_DEPTH / 5 + 1 }, (_, i) => i * 5);

  return (
    <div className="space-y-3">
      <p className="font-medium text-ink" id="but-ancre">
        Place l’ancre sur la ligne verte à {TARGET_DEPTH} m.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-stretch">
        <div
          ref={zoneRef}
          role="slider"
          tabIndex={0}
          aria-label="Profondeur de l’ancre"
          aria-describedby="but-ancre"
          aria-valuemin={0}
          aria-valuemax={MAX_DEPTH}
          aria-valuenow={depth}
          aria-valuetext={`${depth} mètres`}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              move(5);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              move(-5);
            }
          }}
          className="relative h-[clamp(11rem,calc(100dvh_-_24rem),18rem)] cursor-ns-resize overflow-hidden rounded-card border border-line/70 outline-none focus-visible:ring-4 focus-visible:ring-accent/40"
        >
          <SeaColumn />
          <div className="absolute inset-x-0 top-[56px] bottom-4">
            {marks.map((m) => (
              <div key={m} className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2 px-3" style={{ top: `${100 * m / MAX_DEPTH}%` }}>
                <span className="w-10 shrink-0 rounded bg-bg/85 px-1 text-right text-[0.72rem] font-semibold text-ink">{m} m</span>
                <span className="h-px flex-1 bg-ink/20" />
              </div>
            ))}
            <div className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2 px-3" style={{ top: `${100 * TARGET_DEPTH / MAX_DEPTH}%` }}>
              <span className="w-10 shrink-0" />
              <span className="h-0 flex-1 border-t-[3px] border-dashed border-kelp" />
              <span className="rounded-chip bg-kelp-soft px-2 py-0.5 text-[0.75rem] font-semibold text-ink">ici</span>
            </div>
            <motion.div
              className="pointer-events-none absolute left-1/2 w-12 -translate-x-1/2"
              initial={false}
              animate={{ top: `${100 * depth / MAX_DEPTH}%` }}
              transition={calm ? { duration: 0 } : { duration: 0.24, ease: 'easeOut' }}
            >
              {/* L’anneau et le diamant de l’ancre occupent les ordonnées 7 et 52 du dessin de 48 × 56. */}
              <span className="absolute bottom-[45px] left-1/2 h-screen w-[3px] -translate-x-1/2 border-x border-ink/60 bg-[repeating-linear-gradient(145deg,var(--c-wax)_0_2px,var(--c-ink-faint)_2px_4px)]" aria-hidden="true" />
              <AnchorArt posee={settled} className="absolute left-1/2 top-[-52px] h-[56px] w-[48px] -translate-x-1/2" />
            </motion.div>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2 sm:flex-col sm:justify-center">
          <Button variant="secondary" className="grow sm:grow-0" icon={<ArrowUp />} onClick={() => move(-5)} disabled={depth <= 0}>
            Remonter
          </Button>
          <Button variant="secondary" className="grow sm:grow-0" icon={<ArrowDown />} onClick={() => move(5)} disabled={depth >= MAX_DEPTH}>
            Descendre
          </Button>
        </div>
      </div>
      <Hint tone={settled ? 'good' : depth > TARGET_DEPTH ? 'hint' : 'info'}>
        {settled
          ? 'Ancre posée !'
          : depth > TARGET_DEPTH
            ? 'L’ancre est trop basse. Appuie sur « Remonter » jusqu’à la ligne verte.'
            : (
              <>
                Appuie sur « Descendre » ou tourne la molette au-dessus de l’eau. Au clavier, utilise <Kbd>↓</Kbd> et <Kbd>↑</Kbd>.
              </>
            )}
      </Hint>
    </div>
  );
}

export function BuoysGame({ onWin, scale, onIntroDone }: GameProps) {
  const [phase, setPhase] = useState<'buoys' | 'anchor'>('buoys');
  const result = useRef<GameResult | undefined>(undefined);
  const goAnchor = useCallback((roundResult: GameResult) => {
    result.current = roundResult;
    setPhase('anchor');
    onIntroDone?.();
  }, [onIntroDone]);
  const finish = useCallback(() => onWin(result.current), [onWin]);

  return phase === 'buoys' ? (
    <BuoyRound count={scale.buoys} scale={scale} onDone={goAnchor} />
  ) : (
    <AnchorRound onDone={finish} />
  );
}
