'use client';

/**
 * Cap assemblé : le dessin d'une allure, ses accessoires du carnet (écharpe, tenue), et le moteur d'animation. Ne lit ni le
 * profil ni l'âge : tout vient en paramètres (`Companion` du kit les résout). C'est l'unique `<svg>` de la mascotte, jamais
 * imbriqué ; il est posé par `Decor kind="mascotte"` du kit (Tome 13) : ≤ 120 éléments (140 habillé), une lumière partagée entre les pièces, et les détails fins (moustaches, poils) tombent d'eux-mêmes aux petites tailles (`detailPour`, R9).
 *
 * Le pelage est NATUREL (brun doré de loutre) et le même pour tous les enfants (D3, Tome 11 § 1 révisé le 2026-10-21) : la couleur
 * choisie par l'enfant est portée par l'ÉCHARPE (et, pour le Hublot, par l'anneau). Aucune coiffe par défaut (D5).
 */

import { lightFromRight, type CapLight } from './light';
import { motion } from 'framer-motion';
import { useId, type CSSProperties, type ReactNode } from 'react';
import type { OutfitChoice, ScarfChoice } from '@/stores/useProfileStore';
import { CompanionOutfit, CompanionScarf, CompanionUniversHead, CompanionUniversNeck } from '@/ui/carnet/cosmetics';
import { darken, Decor, detailPour, R, type Spot } from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';
import type { MascotMood, MascotScene, MascotStage } from './contract';
import { GEOMETRY } from './geometry';
import { Hublot } from './Hublot';
import { Moussaillon } from './Moussaillon';
import { Navigateur } from './Navigateur';
import type { CapValues } from './motionValues';
import { Part, StillGamePose } from './parts';
import type { FigureProps } from './figureTypes';
import { useMascotMotion } from './useMascotMotion';
import { observationPose, type ObservationRequest } from './observation';
import { GameReflection, GameScenery } from './GameScenery';
import { stillGamePose, type GameRequest } from './games';

const FIGURES: Record<MascotStage, (props: FigureProps) => ReactNode> = {
  moussaillon: Moussaillon,
  navigateur: Navigateur,
  hublot: Hublot,
};

/** Étincelles d'une célébration : 4 petites étoiles qui s'écartent de la tête et s'éteignent (≤ 1,5 s). */
const SPARKS = [
  { dx: -24, dy: -16, r: 4.2, delay: 0 },
  { dx: 25, dy: -20, r: 5, delay: 0.08 },
  { dx: -30, dy: 6, r: 3.4, delay: 0.16 },
  { dx: 31, dy: 2, r: 3.8, delay: 0.04 },
  { dx: 2, dy: -34, r: 3.6, delay: 0.12 },
] as const;

function sparkPath(r: number): string {
  return `M0 ${-r} Q${r * 0.18} ${-r * 0.18} ${r} 0 Q${r * 0.18} ${r * 0.18} 0 ${r} Q${-r * 0.18} ${r * 0.18} ${-r} 0 Q${-r * 0.18} ${-r * 0.18} 0 ${-r} Z`;
}

/**
 * Les étincelles ne font PAS partie de la figure (elles passent, elles ne comptent pas dans le budget de 120 éléments) :
 * de l'`opacity` et de la transformation, sur des `<g>`.
 */
function Sparks({ stage, burst }: { stage: MascotStage; burst: number }) {
  const { cx, cy } = GEOMETRY[stage].head;
  return (
    <g key={burst} data-part="etincelles" pointerEvents="none">
      {SPARKS.map((spark, i) => (
        <motion.g
          key={i}
          initial={{ x: 0, y: 0, scale: 0.2, opacity: 0 }}
          animate={{ x: spark.dx, y: spark.dy, scale: [0.2, 1, 0.7], opacity: [0, 1, 0] }}
          transition={{ duration: 1.1, delay: spark.delay, ease: 'easeOut' }}
        >
          <path d={sparkPath(spark.r)} transform={`translate(${cx} ${cy})`} fill={R.lumiere} stroke={darken(R.lumiere, 30)} strokeWidth={0.9} strokeLinejoin="round" />
        </motion.g>
      ))}
    </g>
  );
}

/** Deux cercles d'eau qui s'ouvrent autour de la loutre pendant qu'elle sort. */
function Ripples({ v }: { v: CapValues }) {
  return (
    <Part v={v} name="remous" at={[60, 106]} map={{ opacity: 'rippleOp', scaleX: 'rippleSx' }}>
      <ellipse cx="60" cy="106" rx="34" ry="5" fill="none" stroke={R.ecume} strokeWidth={2.4} />
      <ellipse cx="60" cy="106" rx="46" ry="7" fill="none" stroke={R.ecume} strokeWidth={1.6} opacity={0.7} />
    </Part>
  );
}

export interface CapProps {
  playground?: boolean;
  light?: CapLight;
  game?: GameRequest;
  observation?: ObservationRequest;
  stage: MascotStage;
  mood: MascotMood;
  scene: MascotScene;
  size: number;
  /**
   * Couleur du compagnon (jeton CSS : `ACCENT_VAR[accent]`, le réglage « Sa couleur »). Depuis le 2026-10-21 : la couleur de
   * l'ÉCHARPE (et de l'anneau du Hublot), plus celle du pelage, qui est naturel (Tome 11 § 1, D3).
   */
  fur: string;
  /** Le motif de l'écharpe (extra du carnet, Tome 14 C-01) : `aucune` = l'écharpe unie de départ. La couleur est toujours `fur`. */
  scarf: ScarfChoice;
  /** `aucune` : pas de coiffe (D5). Les tenues sont un choix de l'enfant, posé par-dessus. */
  outfit: OutfitChoice;
  /**
   * Accessoire d'univers à porter (casquette de marin, mousqueton, étoile, bandeau ; Horizon n'en a pas). Absent : rien. Il n'est
   * passé que si l'enfant l'a choisi dans Moi › Mon compagnon (`companion.universAccessory`, D5) ; une tenue du carnet passe avant.
   */
  univers?: ResolvedUnivers;
  reactive?: boolean;
  voice?: boolean;
  entrance?: boolean;
  /** Labo : force « Compagnon calme » (sinon le profil). */
  calm?: boolean;
  /** Labo : force l'image fixe. */
  still?: boolean;
}

export function Cap({
  stage,
  mood,
  scene,
  size,
  fur,
  scarf,
  outfit,
  univers,
  reactive = false,
  voice = false,
  entrance = false,
  game, observation, light = 'atelier', playground = false,
  calm,
  still,
}: CapProps) {
  const instance = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `cap-eau-${instance}`;
  const notebook = scene === 'focus' && mood === 'calme' && stage !== 'hublot';
  const motionState = useMascotMotion({ mood, stage, scene, reactive, voice, entrance, notebook, calm, still, game, observation });
  const { values: v, mood: shown, speaking, burst, entering } = motionState;
  const Figure = FIGURES[stage];

  // La couleur de l'enfant est celle de l'écharpe (et de l'anneau du Hublot) : un don de départ ; le carnet n'y ajoute qu'un motif.
  const couleur = fur;
  const dressed = stage !== 'hublot';
  // L'écharpe est au cou de toute loutre assise ; la tenue choisie se pose par-dessus et remplace l'accessoire d'univers.
  // Le Hublot n'a rien de tout cela.
  const universPorte = outfit === 'aucune' ? univers : undefined;
  const neck = dressed
    ? (spot: Spot) => (
        <>
          <CompanionScarf color={`color-mix(in srgb, ${couleur} var(--pigment), var(--shade))`} motif={scarf} spot={spot} />
          {universPorte ? <CompanionUniversNeck univers={universPorte} spot={spot} /> : null}
        </>
      )
    : undefined;
  const hat = !dressed
    ? undefined
    : outfit !== 'aucune'
      ? (spot: Spot) => <CompanionOutfit outfit={outfit} spot={spot} />
      : universPorte && universPorte !== 'horizon' && universPorte !== 'falaise'
        ? (spot: Spot) => <CompanionUniversHead univers={universPorte} spot={spot} />
        : undefined;

  const fromRight = lightFromRight(light);
  const lightId = `lumiere-${instance}`;
  const afloat = playground && (stage === 'hublot' || shown === 'endormi' || game?.kind === 'vague');
  const swimming = playground && stage !== 'hublot' && shown === 'endormi';
  const shore = playground && <image href="/illustrations/gouache-v1/cap-rive.webp" x={-28} y={-9}
    width={176} height={138 * 480 / (afloat ? 333 : 450)} preserveAspectRatio="none" />;
  const wheelhouse = playground && stage === 'hublot';
  const rafting = playground && !wheelhouse && game?.kind === 'vague' && shown !== 'endormi';
  const footing = wheelhouse
    ? <image href="/illustrations/gouache-v1/cap-timonerie.webp" x={-64} y={-12} width={248} height={194} />
    : rafting && <g>
        <image href="/illustrations/gouache-v1/cap-radeau.webp" x={-4} y={100} width={128} height={30} preserveAspectRatio="none" />
        <ellipse cx={58} cy={111} rx={24} ry={2.4} fill="#322c37" opacity={.45} />
      </g>;
  const framing = wheelhouse ? 'translate(27 25) scale(.54)' : rafting ? 'translate(6 -1) scale(.9)' : undefined;
  const prop = game && scene !== 'focus' ? <GameScenery key={game.kind} kind={game.kind} progress={v?.gameProgress ?? null}
    waterline={playground ? 111 : undefined} pierY={playground ? (afloat ? 87 : 61) : undefined} /> : null;
  const behind = playground && game?.kind !== 'luciole';
  const figure = <Figure footing={footing} fromRight={fromRight} lighting={`url(#${lightId})`} mood={shown} v={v} speaking={speaking} notebook={notebook && shown === 'calme'} neck={neck} hat={hat} ringColor={couleur} motif={scarf} />;

  const pose = !v && (observation ? observationPose(observation.gesture, stage)
    : game && scene !== 'focus' ? stillGamePose(game.kind, stage) : null);
  return (
    <Decor
      kind="mascotte"
      viewBox={playground ? "-28 -9 176 138" : "0 0 120 120"}
      width={playground ? size * 176 / 138 : size}
      height={size}
      overflow={playground ? "hidden" : "visible"}
      detail={detailPour(size)}
      className={playground ? "il-cap rounded-card" : "il-cap"}
      data={{ 'data-swimming': swimming ? 'oui' : undefined, 'data-light': light, 'data-stage': stage, 'data-scene': scene, 'data-animated': v ? 'oui' : 'non' }}
    >
      <linearGradient id={lightId} x1={fromRight ? '100%' : '0%'} y1="16%" x2={fromRight ? '0%' : '100%'} y2="82%">
        <stop stopColor="color-mix(in srgb, var(--key) var(--key-strength), transparent)" />
        {game && scene !== 'focus'
          ? <GameReflection key={game.kind} kind={game.kind} progress={v?.gameProgress ?? null} fromRight={fromRight} />
          : <stop offset=".46" stopColor="var(--ambient)" />}
        <stop offset="1" stopColor="color-mix(in srgb, var(--shade) var(--shade-strength), transparent)" />
      </linearGradient>
      <linearGradient id={lightId+'-retour'} href={`#${lightId}`} x1={fromRight ? '0%' : '100%'} x2={fromRight ? '100%' : '0%'} />
      {entering && v ? (
        <defs>
          <clipPath id={clipId}>
            <motion.rect x={-40} y={-60} width={200} height={166} style={{ y: v.clipY }} />
          </clipPath>
        </defs>
      ) : null}
      {shore}
      {behind && prop}
      <g className="cap-volume" transform={framing} style={{ '--eclairage': `url(#${lightId})`, '--contrejour': `url(#${lightId}-retour)` } as CSSProperties} clipPath={entering && v ? `url(#${clipId})` : undefined}>
        <Part v={v} name="entree" map={{ opacity: 'enterOp' }}>
          {pose
            ? <StillGamePose.Provider value={pose}>{figure}</StillGamePose.Provider>
            : figure}
        </Part>
      </g>
      {swimming && <>
        <defs><clipPath id={clipId + '-rive'}>
          <path d="M-28 87Q9 90 24 87T60 88T94 87T148 89V130H-28Z" />
        </clipPath></defs>
        <g clipPath={`url(#${clipId}-rive)`}>{shore}</g>
        <image href="/illustrations/gouache-v1/cap-onde.webp" x={-3} y={84} width={126} height={8} preserveAspectRatio="none" />
      </>}
      {entering && v ? <Ripples v={v} /> : null}
      {!behind && prop}
      {burst ? <Sparks stage={stage} burst={burst} /> : null}
    </Decor>
  );
}
