'use client';

/**
 * La carte d'escales : une petite carte marine illustrée, où chaque escale est une île posée sur une route. C'est le monde commun (K1) :
 * le fond est la version marine commune de `FondDeCarte`, jamais les marques de l'univers de l'enfant ; seul Cap porte son habillage.
 * 3 à 4 îles au maximum, disposées comme sur une carte, pas en liste. Le compagnon se déplace d'île en île.
 *
 * L'état se lit par la forme autant que par la couleur :
 * - à découvrir : l'île est sous le brouillard (cime lisible, rivage en pointillés, numéro net par-dessus) ;
 * - en cours : île plus grande, anneau et fanion de l'accent, numéro plein ;
 * - déjà vue : île nette, coche verte, et la route qui y mène est tracée en plein.
 * La dernière île porte un drapeau à damier : c'est l'arrivée.
 */

import { useEffect } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { Check } from 'lucide-react';
import type { SpatialLessonStopover } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { useProfileStore } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Companion, SUBJECTS } from '@/ui/kit';
import { IslandArt, type IslandState } from '@/ui/illustrations/lecons/chart';
import { EMBLEM_OF } from '@/ui/illustrations/lecons/emblems';
import { segmentPaths } from '@/ui/illustrations/lecons/route';
import { EtudePeinte } from '@/ui/illustrations/atelier/Peinture';
import { type ChartUnivers, FondDeCarte, mix, R } from '@/ui/illustrations/atelier';
import { useUnivers, type ResolvedUnivers } from '@/ui/univers';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { stopoverTag } from './text';

const W = 760;
const H = 300;

/** Le fond de la carte d'escales : la version marine commune (K1, B-03), le même que la carte du Permis PC. */
const CARTE_COMMUNE: ChartUnivers = 'traversee';

/**
 * Positions (en %) des îles : une courbe douce, jamais une grille. Plus hautes qu'avant (de 10 points au plus) : le jeton, puis l'étiquette,
 * sont posés SOUS le pied de l'île, et la pile île + jeton + étiquette doit tenir dans le cadre (QA-04).
 */
const POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 48]],
  2: [[27, 53], [73, 36]],
  3: [[16, 52], [50, 31], [79, 50]],
  4: [[12, 52], [37, 30], [63, 54], [88, 32]],
};

export function positionsFor(count: number): Array<[number, number]> {
  return POSITIONS[Math.min(4, Math.max(1, count))];
}

export interface MapCanvasProps {
  stopovers: SpatialLessonStopover[];
  subject: SubjectBridgeColor;
  selected: number;
  visited: ReadonlySet<number>;
  onSelect: (index: number) => void;
  /** Les libellés relus du connecteur n'ont pas les préfixes décoratifs du catalogue. */
  preserveLabels?: boolean;
}

/** L’eau libre passe devant les îles. La coque masque les jambes de Cap, y compris pendant le trajet. */
function BarqueDeCap({ cx, cy, positions, calme, univers }: {
  cx: number;
  cy: number;
  positions: readonly [number, number][];
  calme: boolean;
  univers: ResolvedUnivers;
}) {
  const x = useMotionValue(cx);
  const y = useMotionValue(cy);
  const bord = cx < 50 ? .48 : -.48;
  const decalage = useMotionValue(bord);
  const left = useTransform(() => `calc(${x.get()}% + var(--isl) * ${decalage.get()})`);
  const top = useTransform(y, v => `calc(${v}% + var(--isl) * .34)`);

  useEffect(() => {
    const departX = x.get();
    const departY = y.get();
    const departBord = decalage.get();
    if (calme || (departX === cx && departY === cy && departBord === bord)) {
      x.set(cx);
      y.set(cy);
      decalage.set(bord);
      return;
    }
    const traversees = positions.filter(([px]) => px >= Math.min(departX, cx) && px <= Math.max(departX, cx));
    const large = Math.max(departY, cy, ...traversees.map(([, py]) => py)) + 9;
    const trajet = animate(0, 1, {
      duration: .55, ease: 'easeInOut',
      onUpdate(t) {
        x.set(departX + (cx - departX) * t);
        decalage.set(departBord + (bord - departBord) * t);
        // Un arc passe au large des rivages intermédiaires, dans les deux sens.
        y.set(departY + (cy - departY) * t + (large - (departY + cy) / 2) * 4 * t * (1 - t));
      },
    });
    return () => trajet.stop();
  }, [cx, cy, bord, positions, calme, x, y, decalage]);

  const coque = (
    <EtudePeinte nom="escale-barque" width={100} height={35} preserveAspectRatio="none">
      <path d="M2 11Q50 21 98 4L88 29Q48 39 11 30Z" fill={R.terre} />
    </EtudePeinte>
  );
  return (
    <motion.div className="pointer-events-none absolute z-[3]" style={{ left, top }} data-role="barque-cap">
      <div className="absolute bottom-0 left-0 -translate-x-1/2" style={{ width: 'calc(var(--isl) * .49)', aspectRatio: '1.26' }}>
        <svg aria-hidden="true" viewBox="0 0 100 40" className="absolute bottom-0 w-full overflow-visible">
          <ellipse cx="49" cy="36" rx="44" ry="3.4" fill={R.mer2} opacity=".66" />
          <path d="M2 33q9 5 21 4m48 1q14-1 25-6" fill="none" stroke={R.ecume} strokeWidth="1.4" />
          {coque}
        </svg>
        <div className="absolute left-1/2 -translate-x-1/2" style={{ bottom: '12%', width: '82%', aspectRatio: 1 }}>
          <Companion mood="curieux" size={44} univers={univers} className="!block !size-full" />
        </div>
        <svg aria-hidden="true" viewBox="0 0 100 40" className="absolute bottom-0 w-full"
          style={{ clipPath: 'polygon(0 20%, 14% 36%, 38% 43%, 60% 43%, 83% 29%, 100% 7%, 100% 100%, 0 100%)' }}>
          {coque}
        </svg>
      </div>
    </motion.div>
  );
}

export function MapCanvas({ stopovers, subject, selected, visited, onSelect, preserveLabels = false }: MapCanvasProps) {
  const univers = useUnivers();
  const motionTokens = useMotionTokens();
  const companionVisible = useProfileStore((s) => s.companion.visible);
  const meta = SUBJECTS[subject];
  const kind = subject === 'GRIS_AUTRE' ? 'francais' : EMBLEM_OF[subject];
  const positions = positionsFor(stopovers.length);
  const segments = segmentPaths(positions);
  const [cx, cy] = positions[Math.min(selected, positions.length - 1)];
  const next = stopovers.findIndex((_, index) => !visited.has(index));

  return (
    <div className="space-y-2.5" role="region" aria-label="Carte du parcours des escales">
      <div
        className="relative min-h-[15.5rem] w-full overflow-hidden rounded-card border border-line/70 shadow-soft [--isl:4.8rem] sm:[--isl:6.8rem]"
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        {/* Le fond de carte : la mer peinte, les lignes et les marques de l'univers, les bords d'un papier qui a vécu, le cadre fin, deux îlots lointains
            dans les angles libres (le centre reste pour la route) et la rose des vents. Un seul composant, partagé avec la carte du Permis PC. */}
        <FondDeCarte univers={CARTE_COMMUNE} />

        {/* La route : en plein là où l'enfant est passé, en pointillés devant lui, avec un chevron directionnel par étape. */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full"
          style={{ transform: 'translateY(calc(var(--isl) * 0.21))' }}
          aria-hidden="true"
          focusable="false"
        >
          {segments.map((d, index) => {
            const walked = visited.has(index) && visited.has(index + 1);
            const [ax, ay] = positions[index];
            const [bx, by] = positions[index + 1];
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2;
            const len = Math.hypot(bx - ax, by - ay) || 1;
            const ux = (bx - ax) / len;
            const uy = (by - ay) / len;
            const nx = -uy;
            const ny = ux;
            const chevron = `M${(mx - ux * 1.4 + nx * 1.6).toFixed(1)} ${(my - uy * 1.4 + ny * 1.6).toFixed(1)}L${(mx + ux * 1.2).toFixed(1)} ${(my + uy * 1.2).toFixed(1)}L${(mx - ux * 1.4 - nx * 1.6).toFixed(1)} ${(my - uy * 1.4 - ny * 1.6).toFixed(1)}`;
            return walked ? (
              // La route faite : l'accent de l'enfant, toujours cerné d'un liseré clair (bible R5) pour se lire sur la mer des cinq univers.
              <g key={index} data-route="walked" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d={d} vectorEffect="non-scaling-stroke" stroke={R.lisere} strokeWidth="11" />
                <path d={d} vectorEffect="non-scaling-stroke" stroke={R.acc} strokeWidth="6" />
                <path d={d} vectorEffect="non-scaling-stroke" stroke={R.accClair} strokeWidth="1.6" transform="translate(0 -0.35)" />
                <path d={chevron} vectorEffect="non-scaling-stroke" stroke={R.lisere} strokeWidth="6" />
                <path d={chevron} vectorEffect="non-scaling-stroke" stroke={R.acc} strokeWidth="3" />
              </g>
            ) : (
              // La route à faire : des points d'écume, de l'encre du thème (une carte claire le jour, sombre la nuit).
              <g key={index} fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path
                  data-route="ahead"
                  d={d}
                  vectorEffect="non-scaling-stroke"
                  stroke={mix(R.encre, 70, R.mer2)}
                  strokeWidth="4"
                  strokeDasharray="1 9"
                />
                <path d={chevron} vectorEffect="non-scaling-stroke" stroke={mix(R.encre, 75, R.mer2)} strokeWidth="2.5" />
              </g>
            );
          })}
        </svg>

        {stopovers.map((stop, index) => {
          const [x, y] = positions[index];
          const isSelected = index === selected;
          const isVisited = visited.has(index);
          const state: IslandState = isSelected ? 'current' : isVisited ? 'done' : 'todo';
          const tag = preserveLabels ? stop.bridgeDeckLabel : stopoverTag(stop.bridgeDeckLabel);
          return (
            <button
              key={stop.stopoverNumber}
              type="button"
              aria-pressed={isSelected}
              aria-label={`Escale ${index + 1} sur ${stopovers.length} : ${tag}${isVisited ? ', déjà vue' : ''}`}
              onClick={() => onSelect(index)}
              className="group absolute z-[2] -translate-x-1/2 -translate-y-1/2 cursor-pointer"
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              <span
                className={cn('relative block origin-[50%_75%]', isSelected ? 'scale-110' : 'group-hover:scale-105')}
                style={{
                  width: 'var(--isl)',
                  aspectRatio: '128 / 100',
                  transition: motionTokens.calm ? 'none' : 'transform 200ms ease-out',
                }}
              >
                <IslandArt
                  kind={kind}
                  color={meta.color}
                  state={state}
                  arrival={index === stopovers.length - 1}
                  className="absolute inset-0 size-full overflow-visible"
                />
                {/* La prochaine île à découvrir : un contour en pointillés de l'accent, qui se lit sans couleur */}
                {index === next && !isSelected ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[1.5%] top-[56%] h-[37%] w-[95%] rounded-[50%] border-2 border-dashed border-accent"
                  />
                ) : null}
                {/* Le jeton : posé SOUS le pied de l'île (son bord haut touche à peine l'eau claire du pourtour, jamais la terre), il porte le numéro de
                    l'escale. L'emblème de la matière est peint dans l'île : le répéter ici l'empilait deux fois et cachait le bas de l'île (QA-04). */}
                <span
                  aria-hidden="true"
                  data-token={state}
                  className={cn(
                    'absolute left-1/2 top-[94%] flex size-[2.2rem] -translate-x-1/2 items-center justify-center rounded-full border-2 leading-none shadow-soft sm:size-[2.5rem]',
                    state === 'current' && 'border-accent-deep bg-accent text-on-accent',
                    state === 'done' && 'border-kelp bg-raised text-ink',
                    state === 'todo' && 'border-dashed border-ink-soft bg-raised text-ink'
                  )}
                >
                  <span className="font-display text-[1.15rem] sm:text-[1.3rem]">{stop.stopoverNumber}</span>
                </span>
                {isVisited && !isSelected ? (
                  <span className="absolute right-[4%] top-[14%] flex size-6 items-center justify-center rounded-full bg-kelp text-on-kelp shadow-soft">
                    <Check className="size-4" strokeWidth={3} />
                  </span>
                ) : null}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-1/2 top-full mt-[2.15rem] block w-max max-w-[6.2rem] -translate-x-1/2 truncate rounded-chip px-2 py-0.5 text-center text-[0.68rem] font-semibold leading-tight shadow-soft sm:mt-[2.7rem] sm:max-w-[9.5rem] sm:whitespace-normal sm:px-2.5 sm:py-1 sm:text-[0.76rem]',
                  isSelected ? 'bg-accent text-on-accent' : 'bg-raised/95 text-ink'
                )}
              >
                {tag}
              </span>
            </button>
          );
        })}

        {companionVisible && <BarqueDeCap cx={cx} cy={cy} positions={positions} calme={motionTokens.calm} univers={univers.id} />}
      </div>

      <ul aria-label="Repères de lecture de la carte" className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[0.78rem] text-ink-soft">
        <li className="font-medium text-ink">Ordre : de 1 à {stopovers.length}</li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 rounded-full bg-accent" />
          <span>Escale ouverte</span>
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-kelp bg-raised" />
          <span>Déjà lue</span>
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-dashed border-ink-soft bg-raised" />
          <span>À découvrir</span>
        </li>
      </ul>
    </div>
  );
}
