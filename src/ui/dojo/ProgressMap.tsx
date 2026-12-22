'use client';

/** Les cinq escales du Permis PC partagent la même baie dans tous les univers.
 * Chaque île, son quai et son objet sont peints ensemble. Cap se place sur ce quai.
 * La route et les boutons suivent le même tracé, en ligne ou en serpentin.
 */

import { motion } from 'framer-motion';
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { DojoLevelNumber } from '@/engines/hardware-ergonomics/dojo-engine';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { chartSeaBackground, Decor, lisse, R } from '@/ui/illustrations/atelier';
import type { Point } from '@/ui/illustrations/lecons/route';
import { ILES_PERMIS, LevelMedal } from '@/ui/illustrations/dojo/emblemes';
import { toneColor, type PlinthState } from '@/ui/illustrations/dojo/progress';
import { Companion } from '@/ui/kit';
import { resolveMascotStage } from '@/ui/mascotte/contract';
import { useUnivers } from '@/ui/univers';
import { levelName, levelTone, type DojoProgress, type LevelView } from './curriculum';

interface Layout {
  w: number;
  h: number;
  nodes: Point[];
  /** La route : un point de départ, les 5 niveaux, un point d'arrivée au-delà du dernier. */
  road: Point[];
}

const WIDE_NODES: Point[] = [
  [95, 214],
  [300, 150],
  [505, 208],
  [710, 144],
  [905, 202],
];
/** Étroit : un serpentin sur deux rangées (1-2-3 puis 4-5 au retour), pour que chaque médaillon garde sa place. */
const NARROW_NODES: Point[] = [
  [180, 330],
  [500, 262],
  [820, 330],
  [700, 545],
  [330, 595],
];

const LAYOUTS = {
  wide: { w: 1000, h: 340, nodes: WIDE_NODES, road: [[16, 238], ...WIDE_NODES, [986, 176]] },
  narrow: { w: 1000, h: 720, nodes: NARROW_NODES, road: [[16, 392], ...NARROW_NODES, [26, 660]] },
} satisfies Record<string, Layout>;

const ROADS = {
  wide: lisse(LAYOUTS.wide.road),
  narrow: lisse(LAYOUTS.narrow.road),
};

/** Part de la route parcourue quand on atteint le repère n (distances à vol d'oiseau, assez fidèles). */
function fractionAtNode(layout: Layout, node: number): number {
  const cumulated = layout.road.reduce<number[]>((acc, point, i) => {
    const step = i === 0 ? 0 : Math.hypot(point[0] - layout.road[i - 1][0], point[1] - layout.road[i - 1][1]);
    acc.push((acc[i - 1] ?? 0) + step);
    return acc;
  }, []);
  return cumulated[node] / cumulated[cumulated.length - 1];
}

function nodeState(level: LevelView, progress: DojoProgress): PlinthState {
  if (level.unlocked && level.complete) return 'done';
  if (level.unlocked) return level.level === progress.currentLevel ? 'current' : 'open';
  return level.level === progress.nextDestination ? 'next' : 'far';
}

function statusLabel(level: LevelView, progress: DojoProgress): { status: string; closedWithSkills: boolean; state: PlinthState } {
  const state = nodeState(level, progress);
  const closedWithSkills = !level.unlocked && level.done > 0;
  const status =
    state === 'done'
      ? 'Terminé'
      : closedWithSkills
        ? `${level.done} / ${level.total}`
        : state === 'next'
          ? 'Prochain niveau'
          : state === 'far'
            ? 'Plus loin'
            : `${level.done} / ${level.total}`;
  return { status, closedWithSkills, state };
}
function Road({
  layout,
  d,
  lit,
  calm,
  className,
}: {
  layout: Layout;
  d: string;
  lit: number;
  calm: boolean;
  className: string;
}) {
  const avance = { initial: calm ? (false as const) : { pathLength: 0 }, animate: { pathLength: lit }, transition: { duration: 0.6, ease: 'easeOut' as const } };
  const rond = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Decor kind="bandeau" viewBox={`0 0 ${layout.w} ${layout.h}`} className={cn('pointer-events-none absolute inset-0 size-full', className)}>
      <path d={d} {...rond} stroke={R.mer3} strokeWidth={3.5} strokeDasharray="2 9" vectorEffect="non-scaling-stroke" />
      <path d={d} {...rond} stroke={R.ecume} strokeWidth={2.2} strokeDasharray="2 9" vectorEffect="non-scaling-stroke" />
      <motion.path d={d} {...rond} stroke={R.lisere} strokeWidth={4.2} {...avance} />
      <motion.path d={d} {...rond} stroke={R.acc} strokeWidth={2.2} {...avance} />
    </Decor>
  );
}

/**
 * Le décalage d'une plaque qui déborderait sur le bord de la carte : la plaque (8 rem au plus, 18 % de la carte au plus) est centrée sous son
 * île ; celle du premier niveau (à 9,5 % de la largeur) et celle du dernier (à 90,5 %) toucheraient le cadre fin, à 8 px du bord. On les
 * décale vers l'intérieur de ce qui manque pour garder 8 px (`cqw` : la carte est un conteneur) ; les autres ne bougent pas.
 */
function reculDuBord(centrePct: number): string {
  const demi = 'min(4rem, 9cqw)';
  return `calc(max(0px, ${demi} + 8px - ${centrePct}cqw) + min(0px, 100cqw - ${demi} - 8px - ${centrePct}cqw))`;
}

/** Le jeu laissé entre le bas de la plus haute plaque et le bord de la carte (le cadre fin d'une carte imprimée est à 8 px du bord). */
const JEU_SOUS_PLAQUES = 14;

/**
 * La place que les plaques de légende demandent sous les îles (RG-01). Elles sont posées en absolu sous leur île : leur hauteur dépend du
 * TEXTE (une plaque de quatre lignes à 6-8 ans, de six à 125 % de texte), jamais du cadre. Une marge fixe ne suit donc pas : à 768 px,
 * « Grimpeur de Cordée / Prochaine destination » (les anciens noms et mots d'état) sortait de la carte de 10 px à 7 ans et de 61 px à 125 % de texte.
 * On mesure le bas de la plus basse plaque (`[data-plaque]`) sous la zone des îles (`cadre`) et la carte se rallonge d'autant ; elle se
 * remesure quand une plaque ou la carte change de taille (largeur de fenêtre, taille des textes, palier d'âge, état d'un niveau).
 * Renvoie la hauteur de marge en px, ou `null` tant qu'elle n'est pas connue (rendu serveur, plaques masquées sous 768 px : la
 * marge de secours en rem du CSS s'applique).
 */
function useMargeDesPlaques(cadre: RefObject<HTMLDivElement | null>): number | null {
  const [marge, setMarge] = useState<number | null>(null);
  useLayoutEffect(() => {
    const zone = cadre.current;
    if (!zone) return;
    const mesure = () => {
      const bas = zone.getBoundingClientRect().bottom;
      let besoin = 0;
      zone.querySelectorAll('[data-plaque]').forEach((plaque) => {
        const r = plaque.getBoundingClientRect();
        if (r.height > 0) besoin = Math.max(besoin, r.bottom - bas);
      });
      const suivante = besoin > 0 ? Math.ceil(besoin + JEU_SOUS_PLAQUES) : null;
      setMarge((avant) => (avant === suivante ? avant : suivante));
    };
    mesure();
    const observateur = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mesure);
    observateur?.observe(zone);
    zone.querySelectorAll('[data-plaque]').forEach((plaque) => observateur?.observe(plaque));
    window.addEventListener('resize', mesure);
    return () => {
      observateur?.disconnect();
      window.removeEventListener('resize', mesure);
    };
  }, [cadre]);
  return marge;
}

export function ProgressMap({
  progress,
  selected,
  onSelect,
}: {
  progress: DojoProgress;
  selected: DojoLevelNumber;
  onSelect: (level: DojoLevelNumber) => void;
}) {
  const univers = useUnivers();
  const calm = useCalmMotion();
  const play = useUiSound();
  const companionVisible = useProfileStore((s) => s.companion.visible);
  const look = useProfileStore((s) => s.mascotLook);
  const { companionStyle } = useAgeUi();
  const enCabine = resolveMascotStage(look, companionStyle) === 'hublot';
  const zoneDesIles = useRef<HTMLDivElement>(null);
  const margeDesPlaques = useMargeDesPlaques(zoneDesIles);

  // La route s'éclaire jusqu'au repère où se trouve l'enfant ; chaque niveau terminé la fait avancer.
  const litWide = progress.allDone ? 1 : fractionAtNode(LAYOUTS.wide, progress.currentLevel);
  const litNarrow = progress.allDone ? 1 : fractionAtNode(LAYOUTS.narrow, progress.currentLevel);

  const at = (layout: Layout, index: number) => ({ x: (layout.nodes[index][0] / layout.w) * 100, y: (layout.nodes[index][1] / layout.h) * 100 });
  /** Deux positions (étroite, large) passées au CSS : le même élément se place des deux façons selon la largeur. */
  const placed = (index: number) =>
    ({
      '--nx': `${at(LAYOUTS.narrow, index).x}%`,
      '--ny': `${at(LAYOUTS.narrow, index).y}%`,
      '--lx': `${at(LAYOUTS.wide, index).x}%`,
      '--ly': `${at(LAYOUTS.wide, index).y}%`,
    }) as CSSProperties;
  const position = 'left-[var(--nx)] top-[var(--ny)] sm:left-[var(--lx)] sm:top-[var(--ly)]';

  return (
    <div className="@container relative w-full rounded-card border border-line/70" style={{ backgroundImage: chartSeaBackground() }}>
      <div aria-hidden="true" data-fond-carte="traversee" className="permis-baie pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <span className="absolute right-[3%] top-[5%] aspect-square w-[min(9cqw,3rem)] bg-contain bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/illustrations/gouache-v1/permis-boussole.webp')" }} />
      </div>

      <div ref={zoneDesIles} data-dojo-map=""
        className="relative aspect-[1000/720] [--node:clamp(44px,25cqw,5.5rem)] sm:aspect-[1000/340] sm:[--node:min(16cqw,12rem)]">
        <Road layout={LAYOUTS.narrow} d={ROADS.narrow} lit={litNarrow} calm={calm} className="sm:hidden" />
        <Road layout={LAYOUTS.wide} d={ROADS.wide} lit={litWide} calm={calm} className="hidden sm:block" />

        {progress.levels.map((level) => {
          const { status, closedWithSkills, state } = statusLabel(level, progress);
          const tone = levelTone(level.level);
          const isSelected = selected === level.level;
          const name = levelName(level.level);
          const [quaiX, quaiY] = ILES_PERMIS[level.level].quai;
          return (
            <div
              key={level.level}
              className={cn('absolute z-20 -translate-x-1/2 -translate-y-1/2', position)}
              style={placed(level.level - 1)}
            >
              <button
                type="button"
                id={`dojo-niveau-${level.level}`}
                aria-controls="competences-niveau"
                aria-pressed={isSelected}
                aria-label={`Niveau ${level.level}, ${name} : ${status}${closedWithSkills ? ', pas encore ouvert' : ''}`}
                onClick={() => {
                  play('tap');
                  onSelect(level.level);
                }}
                className="relative block aspect-[3/2] w-[var(--node)] min-h-[44px] min-w-[44px] cursor-pointer rounded-[40%] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="pointer-events-none absolute left-1/2 top-1/2 aspect-[3/2] w-full -translate-x-1/2 -translate-y-1/2">
                  <LevelMedal level={level.level} state={state} color={toneColor(tone)} className="block size-full" />
                  {companionVisible && progress.currentLevel === level.level && (
                    <span data-ponton={level.level}
                      className={cn('absolute -translate-x-1/2', enCabine
                        ? 'aspect-[270/212] w-[37%] -translate-y-[86%] bg-contain bg-center bg-no-repeat'
                        : 'aspect-square w-[32%] -translate-y-[91%]')}
                      style={{
                        left: `${quaiX}%`, top: enCabine ? '98%' : `${quaiY}%`,
                        backgroundImage: enCabine ? "url('/illustrations/gouache-v1/cap-timonerie.webp')" : undefined,
                      }}>
                      {enCabine
                        ? <span className="absolute left-[36%] top-[22%] h-[36%] w-[30%] bg-surface" />
                        : <span className="absolute bottom-[7%] left-[20%] h-[7%] w-[56%] rounded-[50%] bg-black/35" />}
                      <Companion mood={progress.allDone ? 'fier' : 'curieux'} size={52} univers={univers.id} light="embruns" scene="ambient"
                        className={cn('block [&>svg]:block [&>svg]:size-full', enCabine
                          ? '!absolute left-[50%] top-[40%] aspect-square !h-auto !w-[53%] -translate-x-1/2 -translate-y-[53%]'
                          : '!size-full')} />
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    'pointer-events-none absolute left-[2%] top-[1%] flex size-[clamp(16px,2.5cqw,1.55rem)] items-center justify-center rounded-full border text-[clamp(10px,1.6cqw,0.78rem)] font-bold shadow-soft',
                    isSelected ? 'border-accent ring-2 ring-raised' : 'border-line',
                    (state === 'next' || state === 'far') && 'border-dashed',
                    state === 'done' ? 'bg-kelp-soft text-ink' : 'bg-surface text-ink-soft'
                  )}
                  aria-hidden="true"
                >
                  {level.level}
                </span>
              </button>
              {/*
                L'étiquette (nom du niveau et état) est posée sur une plaque de papier (`bg-raised`), jamais directement sur la mer :
                le texte sombre sur le bleu moyen de la carte peinte tombait à 2,5-2,9 : 1 (état) et 4,15-4,3 : 1 (nom) en Doux et en Jour (QA-03).
                Sur la plaque : l'encre (`text-ink`) et l'encre douce (`text-ink-soft`) dépassent 4,5 : 1 dans les trois thèmes. « Prochaine
                niveau » n'est plus à l'accent (`text-accent-deep`, trop pâle sur du papier avec l'accent soleil : 2,8 : 1) mais en encre,
                en gras. L'état d'un niveau se lit toujours à la forme de son île et de son médaillon : la plaque ne porte que les mots.
                Sa LARGEUR suit l'écart entre deux niveaux (18 % de la carte au plus, 8 rem au plus) : sur une carte de 640 px (iPad en portrait),
                deux plaques voisines ne se touchent pas. Les textes suivent la taille de l'enfant (rem) mais ne dépassent pas 2,5 % / 2,3 % de la
                largeur de la carte : à 125 % de texte ou à 6-8 ans, sur 640 px, un mot comme « Ingénieur » ou « sans regarder » ne tient pas en plus gros
                dans une plaque de 18 % et se coupait au milieu (« Ingénieu / r »). Sa HAUTEUR dépend du texte (quatre lignes à 6-8 ans, six à 125 % de texte), pas
                du cadre : la marge sous les îles est donc MESURÉE (`useMargeDesPlaques`) et suit la plus haute plaque, plus un jeu de
                14 px ; sans mesure (rendu serveur), `md:min-h-[3.4rem]` s'applique. Vérifié dans l'application réelle de 768 à 1180 px, à 7, 11 et
                14 ans et à 125 % de texte (RG-01).
              */}
              <div className="pointer-events-none absolute left-1/2 top-full mt-1 hidden w-[min(8rem,18cqw)] -translate-x-1/2 justify-center md:flex">
                <div data-plaque className="relative max-w-full rounded-xl bg-raised px-[min(0.5rem,0.8cqw)] py-1 text-center shadow-soft" style={{ left: reculDuBord(at(LAYOUTS.wide, level.level - 1).x) }}>
                  <p className="text-[length:min(0.82rem,2.5cqw)] font-semibold leading-tight text-ink">{name}</p>
                  <p className={cn('text-[length:min(0.74rem,2.3cqw)] leading-tight', state === 'next' ? 'font-semibold text-ink' : 'text-ink-soft')}>{status}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* La place des légendes sous les îles : mesurée sur la plus haute plaque (voir `useMargeDesPlaques`), 3,4 rem au moins */}
      <div aria-hidden="true" data-marge-plaques className="hidden md:block md:min-h-[3.4rem]" style={margeDesPlaques === null ? undefined : { height: margeDesPlaques }} />
      {(() => {
        const current = progress.levels[selected - 1] ?? progress.levels[0];
        const { status } = statusLabel(current, progress);
        return (
          <p
            data-repere-niveau-mobile
            className="relative z-10 mx-2.5 mb-2 rounded-lg border border-line/70 bg-surface px-3 py-1.5 text-center text-[0.82rem] leading-snug text-ink shadow-soft md:hidden"
          >
            <span className="font-semibold">Niveau {current.level} · {levelName(current.level)}</span> <span className="whitespace-nowrap">({status}).</span> Touche un niveau pour voir ses défis.
          </p>
        );
      })()}
      <p
        data-legende-parcours
        className="relative z-10 mx-2.5 mb-2.5 rounded-lg bg-raised px-3 py-1.5 text-center text-[0.78rem] leading-snug text-ink shadow-soft"
      >
        Du niveau 1 au niveau 5 · Drapeau = terminé · Trait plein = ouvert · Pointillés = à venir
      </p>
    </div>
  );
}
