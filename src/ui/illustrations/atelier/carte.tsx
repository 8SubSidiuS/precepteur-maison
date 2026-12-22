/**
 * Le fond de carte marine : la mer peinte vue de dessus, les lignes de l'univers, les îlots lointains, la rose des vents, les bords sombres d'un
 * papier qui a vécu (`FondDeCarte`). Promu dans le kit depuis `lecons/chart.tsx` (rangement d'intégration, 2026-10-21) : la carte d'escales
 * (`MapCanvas`, z-route) et la carte du Permis PC (`ProgressMap`, z-lecons-dojo) le posent toutes deux. Tout est en rôles, sans filtre.
 */

import { EtudePeinte, PaysagePeint } from './Peinture';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { Decor, Defs, Fin } from './Decor';
import { Mer } from './eau';
import { hasard, limbe, polygone, rugueux, type Pt } from './geometrie';
import { darken, mix, R, voile } from './palette';


/** Les cinq univers de carte (voir `UniversId` sans `auto`). */
export type ChartUnivers = 'horizon' | 'traversee' | 'falaise' | 'orbite' | 'circuit';

/** La rose des vents : un disque de papier, deux anneaux, huit pointes en deux valeurs, le nord en or. Boîte de 64 × 64, centrée. */
export function CompassRose({ className }: { className?: string }) {
  const encre = mix(R.encre, 70, R.mer3);
  const clair = mix(R.mur, 92, R.mer1);
  /** Une demi-pointe (un côté) tournée de `angle` degrés vers la droite depuis le nord : le centre, un point du flanc, la pointe. */
  const pointe = (angle: number, long: number, cote: 1 | -1): string => {
    const a = (angle * Math.PI) / 180;
    const rot = (x: number, y: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    const k = long * 0.16;
    const flanc = rot(cote * k, -k);
    const bout = rot(0, -long);
    return `M0 0L${flanc[0].toFixed(1)} ${flanc[1].toFixed(1)}L${bout[0].toFixed(1)} ${bout[1].toFixed(1)}Z`;
  };
  const inter = [45, 135, 225, 315];
  const cardinaux = [90, 180, 270];
  return (
    <Decor kind="objet" viewBox="-32 -32 64 64" className={className}>
      <circle r={30.4} fill={mix(R.papier, 40, R.mer1)} stroke={encre} strokeWidth={0.9} />
      <circle r={27} fill="none" stroke={encre} strokeWidth={0.9} />
      <Fin>
        <circle r={22.6} fill="none" stroke={encre} strokeWidth={0.9} strokeDasharray="1 3.4" strokeLinecap="round" />
      </Fin>
      <path d={inter.map((a) => pointe(a, 17, -1)).join('')} fill={clair} />
      <path d={inter.map((a) => pointe(a, 17, 1)).join('')} fill={mix(R.metal, 70, R.mer3)} />
      <path d={cardinaux.map((a) => pointe(a, 26, -1)).join('')} fill={clair} />
      <path d={cardinaux.map((a) => pointe(a, 26, 1)).join('')} fill={mix(R.metal, 80, R.mer3)} />
      <path d={pointe(0, 26, -1)} fill={mix(R.lueur, 70, R.lumiere)} />
      <path d={pointe(0, 26, 1)} fill={R.rouge} />
      <circle r={2.4} fill={clair} stroke={encre} strokeWidth={0.9} />
    </Decor>
  );
}

/** Un îlot lointain, dans la brume, avec un petit motif propre à l'univers. Boîte de 48 × 34. */
export function FarIslet({ univers, className }: { univers: ChartUnivers; className?: string }) {
  const r = hasard(7);
  const c = (x: string) => voile(x, 0.3);
  const sable = mix(R.lueur, 30, R.terre);
  const vert = mix(R.vert, 80, R.terre);
  const motif: ReactNode = (() => {
    switch (univers) {
      case 'traversee':
        return (
          <g>
            <path d="M21.4 26L23.4 10H28.6L30.6 26Z" fill={c(R.mur)} />
            <path d="M26 10H28.6L30.6 26H26Z" fill={c(R.murOmbre)} />
            <path d="M22.6 17H29.4L29.8 21H22.2Z" fill={c(R.rouge)} />
            <rect x={22.6} y={6} width={6.8} height={4.2} rx={0.8} fill={c(R.lumiere)} />
            <path d="M21.6 6L26 2L30.4 6Z" fill={c(R.rougeOmbre)} />
          </g>
        );
      case 'falaise':
        return (
          <g>
            <path d="M11 27L23 7L35 27Z" fill={c(vert)} />
            <path d="M23 7L35 27H26Z" fill={c(darken(vert, 30))} />
            <path d="M23 7L27.4 14.4L23 13L19.4 15Z" fill={c(R.mur)} />
            <path d="M30 27L36 17L42 27Z" fill={c(darken(vert, 26))} />
          </g>
        );
      case 'orbite':
        return (
          <g>
            <circle cx={25} cy={15} r={8.6} fill={c(R.u3)} />
            <path d="M25 6.4A8.6 8.6 0 0 1 33.6 15A8.6 8.6 0 0 1 25 23.6Z" fill={c(darken(R.u3, 26))} />
            <ellipse cx={25} cy={15} rx={15} ry={3.6} fill="none" stroke={c(R.lumiere)} strokeWidth={1.8} transform="rotate(-14 25 15)" />
            <circle cx={21.6} cy={12.4} r={2.4} fill={c(mix(R.mur, 60, R.u3))} />
          </g>
        );
      case 'circuit':
        return (
          <g>
            <path d="M18 27V8" stroke={c(R.metal)} strokeWidth={1.6} strokeLinecap="round" />
            <rect x={18} y={8} width={14} height={10} fill={c(R.mur)} stroke={c(R.rocheOmbre)} strokeWidth={0.8} />
            <path d="M18 8h3.5v5h3.5V8h3.5v5H32v5h-3.5v-5H25v5h-3.5v-5H18Z" fill={c(R.encre)} />
          </g>
        );
      default: {
        const l = (bas: Pt, haut: Pt, c1: number) => limbe(bas, haut, 3.6, { courbe: c1, n: 8 });
        const frondes = [l([26, 12], [15, 8], 3), l([26, 12], [20, 3], 2), l([26, 12], [33, 3], -2), l([26, 12], [38, 9], -3)];
        return (
          <g>
            <path d="M24.4 27C24.4 21 24 16 26 11" fill="none" stroke={c(R.rocheOmbre)} strokeWidth={1.9} strokeLinecap="round" />
            {frondes.map((fr, i) => (
              <g key={i}>
                <path d={polygone(fr.gauche)} fill={c(vert)} />
                <path d={polygone(fr.droite)} fill={c(darken(vert, 26))} />
              </g>
            ))}
          </g>
        );
      }
    }
  })();
  return (
    <Decor kind="objet" viewBox="0 0 48 34" className={className}>
      <ellipse cx={24} cy={27} rx={22} ry={6} fill={c(mix(R.ecume, 40, R.mer1))} />
      <path d={rugueux([[6, 27], [9, 22], [16, 20], [24, 19.6], [32, 20], [39, 22], [42, 27], [36, 31], [24, 33], [12, 31]], 0.5, r, { sub: 2 })} fill={c(sable)} />
      <path d="M12 31Q18 33.4 32 32.6Q40 31 42 27Q40 31 24 33Q16 32.4 12 31Z" fill={c(mix(R.rocheOmbre, 26, sable))} />
      {univers === 'traversee'
        ? <EtudePeinte nom="phare" x={12} y={1} width={28} height={27} preserveAspectRatio="xMidYMax meet" opacity={0.83}>{motif}</EtudePeinte>
        : motif}
    </Decor>
  );
}

/** Positions des marques du fond de carte, en % de la carte (déterministes, jamais au hasard). */
const MARKS: ReadonlyArray<readonly [number, number]> = [
  [6, 24], [22, 8], [31, 78], [44, 16], [61, 54], [74, 10], [81, 84], [93, 46], [38, 50],
];

/**
 * Les lignes du fond de carte étirable (aucun cercle, rien qui se déforme) : graduation en pointillés, trois lignes de contour
 * sinueuses et une dizaine de marques propres à l'univers (vaguelettes, hachures, points, tirets). Le SVG est en coordonnées
 * 0-100, étiré sur la carte : tous les traits restent à épaisseur constante à l'écran. Des traits opaques, aucune transparence.
 */
export function ChartLines({ univers }: { univers: ChartUnivers }) {
  const ns = { vectorEffect: 'non-scaling-stroke' } as const; // `vector-effect` ne s'hérite pas : il se pose sur chaque tracé.
  const encre = (pct: number) => mix(R.encre, pct, R.mer2);
  return (
    <Decor kind="bandeau" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
      <g fill="none" stroke={encre(18)} strokeWidth={1} strokeDasharray="2 7">
        <path {...ns} d="M20 0V100M40 0V100M60 0V100M80 0V100M0 34H100M0 67H100" />
      </g>
      <g fill="none" stroke={encre(14)} strokeWidth={1.4}>
        <path {...ns} d="M-2 20Q14 15 28 20T56 20T84 20T102 20" />
        <path {...ns} d="M-2 56Q16 51 32 56T64 56T98 56T104 56" />
        <path {...ns} d="M-2 88Q12 84 26 88T54 88T82 88T104 88" />
      </g>
      <g fill="none" stroke={encre(30)} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        {MARKS.map(([x, y]) => {
          switch (univers) {
            case 'falaise':
              return <path key={`${x}-${y}`} {...ns} d={`M${x} ${y}l1.1 -2.2l1.1 2.2`} />;
            case 'orbite':
              return <path key={`${x}-${y}`} {...ns} d={`M${x} ${y}h0.01`} strokeWidth={3.2} />;
            case 'circuit':
              return <path key={`${x}-${y}`} {...ns} d={`M${x} ${y}h2.6`} strokeWidth={2.2} />;
            default:
              return <path key={`${x}-${y}`} {...ns} d={`M${x} ${y}q1 -1.8 2 0t2 0`} />;
          }
        })}
      </g>
    </Decor>
  );
}

/** Le dégradé de la mer de la carte : clair en haut à gauche, plus profond en bas à droite (les rôles de la mer : une nuit en mer dans Soir). */
export function chartSeaBackground(): string {
  // un peu de la couleur de scène de l'univers (`--u-2`, posée sur la racine) teinte la mer : les cinq cartes ne se ressemblent pas
  const t = (c: string) => mix(c, 88, R.u2);
  return `linear-gradient(160deg, ${t(R.mer1)} 0%, ${t(mix(R.mer1, 46, R.mer2))} 38%, ${t(R.mer2)} 68%, ${t(mix(R.mer3, 60, R.mer2))} 100%)`;
}

/** La mer de la carte vue de dessus : un dégradé et des touches de pinceau groupées par teinte (`Mer`), teintée par l'univers, qui remplit le cadre en le rognant. */
function MerDeCarte({ graine }: { graine: number }) {
  return (
    <Decor kind="bandeau" viewBox="0 0 1000 400" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <Defs noms={['mer']} />
      <Mer w={1000} hz={0} bas={400} densite={104} graine={graine} />
      <PaysagePeint nom="chenal" width={1000} height={400} />
      {/* la couleur de scène de l'univers (`R.u2`) teinte la mer d'un lavis léger : un lavis, 16 % */}
      <rect x={0} y={0} width={1000} height={400} fill={R.u2} opacity={0.16} />
    </Decor>
  );
}

const FOND_ILOTS: ReadonlyArray<readonly [number, number, boolean?]> = [[6, 13], [45, 87]];

/**
 * LE FOND DE CARTE MARINE : la mer peinte, les lignes de l'univers, les bords sombres d'un papier qui a vécu, le cadre fin d'une carte
 * imprimée, deux îlots lointains et la rose des vents. Remplit son parent (`relative`, arrondi) : à poser en premier. Il remplace la
 * pile que `MapCanvas` et `ProgressMap` écrivaient chacun de leur côté (`MapCanvas` l'adoptera à l'intégration).
 *
 * `ilots` : positions en % `[x, y, visibleSurTéléphone?]` (le troisième champ à `false` cache l'îlot sous 640 px) ; `rose` : classes de
 * position de la rose des vents.
 */
export function FondDeCarte({
  univers,
  ilots = FOND_ILOTS,
  rose = 'bottom-3 right-3 size-11 sm:size-14',
  className,
}: {
  univers: ChartUnivers;
  ilots?: ReadonlyArray<readonly [number, number, boolean?]>;
  rose?: string;
  className?: string;
}) {
  return (
    <div aria-hidden="true" data-fond-carte={univers} className={cn('pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]', className)}>
      <MerDeCarte graine={graineUnivers(univers)} />
      <ChartLines univers={univers} />
      <div className="absolute inset-0 rounded-[inherit]" style={{ boxShadow: `inset 0 0 48px 4px ${R.ombreBord}` }} />
      <div className="absolute inset-2 rounded-[calc(var(--r-card)-0.5rem)] border border-ink-faint/25" />
      {ilots.map(([x, y, etroit = true]) => (
        <span key={`${x}-${y}`} className={cn('absolute -translate-x-1/2 -translate-y-1/2', !etroit && 'hidden sm:block')} style={{ left: `${x}%`, top: `${y}%` }}>
          <FarIslet univers={univers} className="w-9 sm:w-12" />
        </span>
      ))}
      <CompassRose className={cn('absolute opacity-95', rose)} />
    </div>
  );
}

const UNIVERS_GRAINES: Record<ChartUnivers, number> = { horizon: 31, traversee: 47, falaise: 59, orbite: 71, circuit: 83 };
const graineUnivers = (univers: ChartUnivers): number => UNIVERS_GRAINES[univers];
