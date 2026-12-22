'use client';

/**
 * 1.2 · Le chargement du ferry — le « Clic-Clic » : un clic pour prendre, la main bouge librement
 * (sans rien maintenir enfoncé), un clic pour poser. Remplace le glisser-déposer.
 * Le quai et le pont se voient en même temps (côte à côte dès la tablette), et rien ne bouge quand un
 * véhicule est posé : chaque véhicule garde son emplacement sur le quai (un cadre vide le remplace) et
 * les emplacements du pont ont une taille fixe.
 * Remplace l'ancien bloc « Chargement du Ferry (8 véhicules) » du DojoErgotherapyHub.
 *
 * Tout ce que l'enfant manipule est PEINT (Tome 14, K4 et B-09) : les huit véhicules du quai (`VehicleArt`), le plancher d'acier du pont
 * (`DeckArt`) et ses emplacements (`BayArt`, la place de stationnement peinte ; occupée, une coche peinte). Le mot « pont » écrit à
 * l'écran désigne donc un objet dessiné (K2). Les états se lisent aussi à la forme : tirets (libre), trait plein et coche (occupé).
 */

import { motion, useMotionValue } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/ui/cn';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Kbd } from '@/ui/kit';
import { BayArt, CheckBadge, VehicleArt, type VehicleId } from '@/ui/illustrations/dojo/jeux';
import { GameSteps, Illustration } from './Illustration';
import { PierPlanks } from '@/ui/illustrations/dojo/sea';
import { R } from '@/ui/illustrations/atelier';
import { DemoCursor } from '../DemoCursor';
import { Dots, Hint, SplitPane, Stage } from './parts';
import type { GameProps } from '../scale';

const VEHICLES: Array<{ id: VehicleId; label: string }> = [
  { id: 'voiture', label: 'Voiture' },
  { id: 'citadine', label: 'Petite voiture' },
  { id: 'bus', label: 'Bus' },
  { id: 'camion', label: 'Camion' },
  { id: 'camping', label: 'Camping-car' },
  { id: 'tracteur', label: 'Tracteur' },
  { id: 'velo', label: 'Vélo' },
  { id: 'ambulance', label: 'Ambulance' },
];

export function FerryGame({ onWin, scale }: GameProps) {
  const play = useUiSound();
  const calm = useCalmMotion();
  const total = scale.vehicles;
  const fleet = VEHICLES.slice(0, total);
  const [held, setHeld] = useState<string | null>(null);
  const [followPointer, setFollowPointer] = useState(false);
  const [slots, setSlots] = useState<Array<string | null>>(() => Array.from({ length: total }, () => null));
  const [hint, setHint] = useState<string | null>(null);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const wrapRef = useRef<HTMLDivElement>(null);
  const firstVehicleRef = useRef<HTMLButtonElement>(null);
  const firstSlotRef = useRef<HTMLButtonElement>(null);
  const [demo, setDemo] = useState(true);
  const stopDemo = useCallback(() => setDemo(false), []);

  const placed = slots.filter(Boolean).length;
  const heldVehicle = fleet.find((v) => v.id === held) ?? null;
  // La démonstration montre le premier véhicule encore sur le quai.
  const firstOnQuai = fleet.findIndex((v) => !slots.includes(v.id));

  // La main libre : le véhicule suit le pointeur tant qu'il est « en main ».
  useEffect(() => {
    if (!held) return;
    const onMove = (e: PointerEvent) => {
      x.set(Math.min(e.clientX + 14, window.innerWidth - 100));
      y.set(Math.min(e.clientY + 14, window.innerHeight - 72));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeld(null);
        setHint(null);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [held, x, y]);

  useEffect(() => {
    if (placed < total) return;
    play('step');
    const id = window.setTimeout(onWin, 700);
    return () => window.clearTimeout(id);
  }, [placed, total, onWin, play]);

  const pick = (id: string, event: React.MouseEvent) => {
    if (held === id) {
      setHeld(null);
      setHint(null);
      return;
    }
    const pointer = event.nativeEvent as MouseEvent & { pointerType?: string };
    setFollowPointer(event.detail > 0 && pointer.pointerType !== 'touch');
    x.set(Math.min(event.clientX + 14, window.innerWidth - 100));
    y.set(Math.min(event.clientY + 14, window.innerHeight - 72));
    setHeld(id);
    setHint(null);
    play('pick');
  };

  const drop = useCallback(
    (index: number) => {
      if (!held) {
        setHint('D’abord, clique sur un véhicule du quai.');
        return;
      }
      if (slots[index]) {
        setHint('Cet emplacement est déjà pris : choisis-en un autre.');
        return;
      }
      setSlots((prev) => prev.map((s, i) => (i === index ? held : s)));
      setHeld(null);
      setHint(null);
      play('step');
    },
    [held, slots, play]
  );

  // Tailles fixes : un véhicule posé ne change la taille de rien, ni sur le quai ni sur le pont.
  const tile = scale.large ? 'h-[6.25rem]' : 'h-[5.5rem]';
  const slotSize = scale.large ? 'h-[5.5rem]' : 'h-[4.25rem]';
  // Le véhicule peint remplit sa tuile sans jamais la dépasser (`w-full` plafonné) : la tuile de 5,5 rem a 4,5 rem de large une fois son
  // remplissage ôté.
  const artSize = scale.large ? 'w-full max-w-[5.5rem]' : 'w-full max-w-[4.5rem]';

  const quai = (
    <div className="relative overflow-hidden rounded-card border border-line/70 px-3 pb-3 pt-2">
      <PierPlanks />
      <div className="relative space-y-2">
        <p className="w-fit rounded-md bg-raised px-2 py-0.5 text-[0.82rem] font-semibold uppercase tracking-[0.12em] text-ink">Le quai</p>
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(min(5.5rem,calc((100%_-_0.625rem)/2)),1fr))] gap-2.5"
          role="group"
          aria-label="Véhicules sur le quai"
        >
          {fleet.map((v, vi) => {
            if (slots.includes(v.id)) {
              // Embarqué : son emplacement reste réservé sur le quai, les autres véhicules ne se déplacent pas.
              return (
                <span key={v.id} aria-hidden="true" className={cn('rounded-btn border-2 border-dashed border-line/50', tile)} />
              );
            }
            const isHeld = held === v.id;
            return (
              <button
                key={v.id}
                ref={vi === firstOnQuai ? firstVehicleRef : undefined}
                type="button"
                aria-pressed={isHeld}
                onClick={(e) => pick(v.id, e)}
                className={cn(
                  'tap flex cursor-pointer flex-col items-center justify-center gap-1 rounded-btn border-2 bg-raised/85 px-2 transition-colors',
                  tile,
                  isHeld ? 'border-accent shadow-lift ring-4 ring-accent/25' : 'border-line hover:border-ink-faint'
                )}
              >
                <VehicleArt id={v.id} className={cn(artSize, isHeld && followPointer && 'opacity-30')} />
                <span className="max-w-full text-center text-[0.8rem] font-medium leading-tight text-ink [overflow-wrap:anywhere]">{isHeld ? 'En main' : v.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const pont = (
    <div className="min-w-0 rounded-card border border-line/70 bg-surface">
      <p className="px-3 py-1 text-center text-[0.82rem] font-semibold uppercase tracking-[0.12em] text-ink">Le pont du ferry</p>
      <Stage tone="sea" className="w-full min-w-0 rounded-t-none border-0 [container-type:inline-size]">
        <Illustration motif="pont-ferry" className="dojo-coque absolute inset-0 size-full rounded-none" />
        <div aria-hidden="true" className="pb-[20%]" />
        <div
          className="relative mx-[8%] grid items-center gap-1 py-[5.33%]"
          style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, max(var(--target), 52px, ${scale.large ? '28%' : '22%'})), 1fr))` }}
        >
          {slots.map((id, i) => {
            const v = fleet.find((f) => f.id === id);
            return (
              <button
                key={i}
                ref={i === 0 ? firstSlotRef : undefined}
                type="button"
                aria-label={v ? `Emplacement ${i + 1} : ${v.label}` : `Emplacement ${i + 1}, libre`}
                onClick={() => drop(i)}
                className={cn(
                  // `relative` : l'emplacement passe au-dessus du plancher peint. Quand l'enfant tient un véhicule, les places libres
                  // reçoivent le cerne tireté de l'accent (« pose-le ici » : c'est son geste).
                  'tap relative flex max-h-[clamp(var(--target),12cqw,5.5rem)] cursor-pointer items-center justify-center rounded-btn transition-colors',
                  slotSize,
                  !v && held && 'outline-dashed outline-[3px] -outline-offset-2 outline-accent hover:bg-accent-soft/30'
                )}
              >
                <BayArt occupee={Boolean(v)} className="pointer-events-none absolute inset-0 size-full" />
                {v ? (
                  <motion.span
                    initial={calm ? false : { y: -4, scale: 1.04 }}
                    animate={{ y: 0, scale: 1 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="relative flex w-[78%] items-center justify-center"
                  >
                    <VehicleArt id={v.id} className="w-full" />
                    <CheckBadge className="absolute -right-3 -top-3 size-5" />
                  </motion.span>
                ) : (
                  <span className="relative text-[1.1rem] font-semibold" style={{ color: R.mur }}>
                    {i + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Stage>
    </div>
  );

  return (
    <div ref={wrapRef} className="relative space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dots done={placed} total={total} label="Véhicules embarqués" />
        <GameSteps
          activeStep={placed >= total ? 2 : held ? 1 : 0}
          steps={['Choisis un véhicule', 'Choisis une place libre']}
        />
      </div>

      {/* Le quai et le pont se voient en même temps : côte à côte dès la tablette, empilés sur un petit écran. */}
      <div data-ferry-board="">
        <SplitPane from="md" left={quai} right={pont} className="gap-4" />
      </div>

      <Hint tone={hint ? 'hint' : 'info'}>
        {hint ??
          (heldVehicle ? (
            <>
              Véhicule choisi · {heldVehicle.label}. Clique sur une place libre.{' '}
              <Kbd>Échap</Kbd> pour le reposer sur le quai.
            </>
          ) : placed < total ? (
            'Clique sur un véhicule, puis relâche le bouton.'
          ) : (
            'Tout le monde est à bord !'
          ))}
      </Hint>

      {demo && placed === 0 && !held ? (
        <DemoCursor containerRef={wrapRef} targets={[{ ref: firstVehicleRef }, { ref: firstSlotRef }]} onDone={stopDemo} />
      ) : null}

      {heldVehicle && followPointer ? (
        <motion.div className="pointer-events-none fixed left-0 top-0 z-[70]" style={{ x, y }} aria-hidden="true">
          <span className="flex w-24 items-center justify-center rounded-2xl bg-raised p-1.5 shadow-lift">
            <VehicleArt id={heldVehicle.id} className="w-full" />
          </span>
        </motion.div>
      ) : null}
    </div>
  );
}
