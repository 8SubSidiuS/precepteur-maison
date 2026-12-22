/**
 * TRAVERSÉE : la mer calme, un horizon net et bas (≈ 45 % de la hauteur), trois plans, une terre lointaine à gauche.
 *
 * Palette : celle de la mer de l'étalon (`R.mer1…4`, `R.ecume`), un ciel doré à l'horizon, des murs blancs et des rouges (`R.mur`,
 * `R.rouge`) ; aucun `R.u*` : la mer est la même dans les cinq univers de décor commun.
 * Lumière : fin d'après-midi, soleil à gauche et sa route sur l'eau ; Soir = nuit en mer (lune, phares allumés, faisceaux, étoiles).
 * Repère : le PHARE (kit) : éteint dans la brume / allumé et net, faisceaux, en cours / franchi, allumé.
 * Pion : le VOILIER, voile à l'accent. Arrivée : le PORT (colline, maisons, clocher, fanion).
 *
 * C'est l'étalon (`atelier/etalon/BandeauTraversee.tsx`) généralisé : de 1 à 12 étapes, la route suit une ligne dont la profondeur
 * fixe l'échelle de chaque phare, et au-delà de quatre étapes les phares se simplifient (`PhareReduit`).
 */

import { PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import {
  Astre,
  Ciel,
  Cretes,
  Etoiles,
  f,
  Fanion,
  Filament,
  Fin,
  hasard,
  Jour,
  Lointain,
  Mer,
  mix,
  Nuage,
  Phare,
  PhareReduit,
  Port,
  type Pt,
  R,
  Reflet,
  Voilier,
} from '@/ui/illustrations/atelier';
import { clamp, courbeParNoeuds } from './geometry';
import type { ArriveeProps, FondProps, Ligne, PionProps, RepereProps, UniversArt } from './types';

const H = 250;
const HZ = 112;

/** La route part tout près (en bas à gauche), se faufile entre les phares, puis s'enfonce vers le port, loin à l'horizon. */
const ligne: Ligne = {
  profondeur: (() => {
    const courbe = courbeParNoeuds([[0, 1], [0.076, 0.98], [0.19, 0.94], [0.267, 0.83], [0.354, 0.66], [0.44, 0.8], [0.506, 0.93], [0.61, 1], [0.71, 0.91], [0.805, 0.53], [0.874, 0.18], [0.943, 0.04], [1, 0]]);
    return (t: number) => clamp(courbe(t), 0, 1);
  })(),
  yPlein: (d) => 146 + 94 * d,
  yCompact: (d) => 138 + 44 * d,
};

function Fond({ w }: FondProps) {
  const sx = w / 1000;
  const X = (x: number) => x * sx;
  // Des nuages en plus quand le dessin s'étire (compact : jusqu'à 1 570 unités), pour ne pas laisser de ciel vide.
  const nuages: Array<readonly [number, number, number, number, number]> = [
    [338, 46, 150, 30, 3],
    [566, 76, 112, 20, 4],
    [820, 38, 176, 34, 5],
    [70, 84, 96, 18, 6],
  ];
  const r = hasard(5);
  for (let k = 1; k < Math.floor(w / 900) + 1; k += 1) nuages.push([1000 * k * 1.1 + r.range(0, 200), 34 + r.range(0, 40), 120 + r.range(0, 60), 22 + r.range(0, 12), 7 + k]);
  return (
    <>
      <Ciel w={w} hz={HZ} />
      <Etoiles w={w} hauteur={HZ - 14} nombre={Math.round(42 * Math.max(1, sx))} graine={11} />
      <Astre cx={X(186)} cy={62} r={24} halo={150} />
      {nuages.map(([cx, cy, cw, ch, g]) => (
        <Nuage key={g} cx={X(cx)} cy={cy} w={cw} h={ch} graine={g} />
      ))}
      <Filament x1={X(430)} y1={22} x2={X(560)} y2={18} />
      <Filament x1={X(640)} y1={52} x2={X(770)} y2={50} w={3.4} />
      <Jour>
        <Fin>
          <path
            d={`M${f(X(520))} 40q5-5 10 0q5-5 10 0M${f(X(548))} 56q4-4 8 0q4-4 8 0M${f(X(496))} 62q3-3 6 0q3-3 6 0M${f(X(760))} 30q6-6 12 0q6-6 12 0`}
            fill="none"
            stroke={mix(R.encre, 55, R.cielBas)}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </Fin>
      </Jour>
      <Lointain pts={[[-10, HZ + 1], [-10, 96], [28, 88], [52, 92], [84, 79], [122, 90], [152, 86], [190, 100], [226, 107], [256, HZ + 1]].map(([x, y]): Pt => [X(x), y])} plan="loin" graine={7} />
      <Lointain pts={[[-10, HZ + 1], [-10, 103], [40, 99], [72, 105], [112, 100], [142, HZ + 1]].map(([x, y]): Pt => [X(x), y])} plan="cote" graine={8} />
      <Lointain pts={[[664, HZ + 1], [692, 103], [722, 99], [756, 106], [806, HZ + 1]].map(([x, y]): Pt => [X(x), y])} plan="loin" graine={9} />
      <Mer w={w} hz={HZ} bas={H} densite={Math.round(100 * Math.max(1, sx))} graine={21} />
      <Reflet cx={X(186)} hz={HZ} />
      <Cretes w={w} hz={HZ} bas={H} nombre={Math.round(15 * Math.max(1, sx))} />
      {/* deux voiliers lointains, voiles blanches : de la vie sur la mer, bien plus petits que le pion */}
      {[[480, 126], [720, 122]].map(([bx, by]) => (
        <g key={bx} transform={`translate(${f(X(bx))} ${by}) scale(0.34)`}>
          <path d="M-26 0L28 -2Q24 8 10 9H-18Q-24 6-26 0Z" fill={R.rougeOmbre} />
          <path d="M2 -4V-52L-22 -8ZM5 -4V-44L26 -6Z" fill={R.mur} stroke={R.murOmbre} strokeWidth={1} strokeLinejoin="round" />
        </g>
      ))}
      <PaysagePeint nom="traversee" width={w} height={H} />
    </>
  );
}

/** Un phare : le kit, avec sa brume selon l'état (le lointain s'efface ; « pas encore » = dans la brume, lanterne éteinte). */
function Repere({ x, y, s, statut, reduit, index }: RepereProps) {
  const allume = statut !== 'todo';
  const brume = allume ? clamp((0.62 - s) * 0.8, 0, 0.3) : 0.5;
  return (
    <>
      {reduit ? <PhareReduit x={x} y={y} s={s} allume={allume} brume={brume} /> : <Phare peint x={x} y={y} s={s} allume={allume} brume={brume} graine={3 + index} />}
      {/* franchi : un fanion à l'accent flotte au sommet de la tour (ce qui est à elle) ; en cours : les faisceaux ; à faire : la brume */}
      {statut === 'done' ? (
        <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
          <Fanion x={0} y={-124} h={22} />
        </g>
      ) : null}
    </>
  );
}

/** Le port : le port PARTAGÉ avec le bandeau du Hors-piste (colline verte dans la brume, cinq maisons, un clocher, le quai) et son fanion à l'accent. Pied = quai. */
function Arrivee({ y, s, atteinte }: ArriveeProps) {
  return (
    <g transform={`translate(0 ${f(y - 10 * s)}) scale(${f(0.78 * s)})`}>
      <Port />
      {atteinte && <Fanion x={-64} y={-18} h={15} />}
    </g>
  );
}

/** Le voilier, voile à l'accent ; l'échelle 1 est celle de l'étalon (voilier à 0,8). */
function Pion({ s }: PionProps) {
  return <Voilier y={-8 * s} s={0.8 * s} />;
}

export const traversee: UniversArt = {
  ligne,
  degrades: ['ciel', 'mer', 'halo', 'mur', 'rouge', 'voile', 'faisceau', 'lueur'],
  Fond,
  Repere,
  Arrivee,
  AvantPlan: () => null,
  Pion,
  echelle: (d) => 0.42 + 0.66 * Math.pow(d, 1.8),
  echellePion: (d) => 0.72 + 0.28 * Math.pow(d, 0.7),
  compactRepere: 0.62,
  compactPion: 0.82,
  devantRoute: 0.8,
  levee: 24,
  anneau: { rx: 60, ry: 10, dy: -2 },
  foyer: { dy: 103, r: 42 },
  largeurRoute: 7.2,
  ecart: 76,
  amarre: [-58, 0],
  inclinaison: 0,
  horizon: HZ,
};
