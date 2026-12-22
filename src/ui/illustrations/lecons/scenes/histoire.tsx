/**
 * La scène d'Histoire-Géo : l'Acropole et son Parthénon, la cité blanche à ses pieds, une trière au large, des ruines et une
 * amphore sur la plage du port. Jaune de la matière (`--il-mat`) dans la pierre et la lumière.
 *
 * À la forme près, c'est la scène de l'étalon (`VignetteAthenes`) refaite dans la zone : les colonnes, le fronton et les maisons
 * sont recomposés, les ruines et l'amphore sont nouvelles. Besoin : `Defs noms={['pierre', 'lueur']}`.
 */

import { Cypres, f, fenetres, Fin, hasard, Maison, mix, Nuit, Olivier, type Pt, R, rugueux, useDecor, useDegrade, useIdLocal } from '../../atelier';
import { type SceneProps } from './geometrie';

const marbre = mix(R.mat, 26, R.mur);
const crepi = mix(R.rougeClair, 18, R.mur);

/** Les huit colonnes d'un temple : un dégradé qui se répète tous les `pas` (chaque colonne est éclairée à gauche, dans l'ombre à droite). */
function Parthenon() {
  const { uid } = useDecor();
  const pas = 13.8;
  const xs = Array.from({ length: 8 }, (_, i) => -49.2 + i * pas);
  const colonnes = xs.map((x) => `M${f(x - 4.2)} -6h8.4V-32.5h-8.4Z`).join('');
  const chapiteaux = xs.map((x) => `M${f(x - 5.2)} -32.5h10.4v-2.6h-10.4Z`).join('');
  const triglyphes = Array.from({ length: 15 }, (_, i) => `M${f(-52 + i * 6.9)} -42.4h2.6v5.2h-2.6Z`).join('');
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}-colonne`} gradientUnits="userSpaceOnUse" x1={-53.4} x2={-53.4 + pas} spreadMethod="repeat">
          <stop offset={0} stopColor={mix(R.lueur, 40, marbre)} />
          <stop offset={0.42} stopColor={marbre} />
          <stop offset={0.609} stopColor={mix(R.murOmbre, 55, marbre)} />
        </linearGradient>
      </defs>
      <path d="M54 -1L84 -5L70 0Z" fill={mix(R.rocheOmbre, 40, R.pierre)} />
      <rect x={-59} y={-3} width={118} height={3} fill={R.murOmbre} />
      <rect x={-57} y={-6} width={114} height={3.2} fill={marbre} />
      <rect x={-52} y={-33} width={104} height={27} fill={mix(R.pierreOmbre, 60, R.murOmbre)} />
      <path d={colonnes} fill={`url(#${uid}-colonne)`} />
      <path d={chapiteaux} fill={marbre} />
      <rect x={-54} y={-43} width={108} height={8} fill={marbre} />
      <path d={triglyphes} fill={mix(R.murOmbre, 55, marbre)} />
      <rect x={-57} y={-46.4} width={114} height={3.6} fill={mix(R.lueur, 22, marbre)} />
      <path d="M-58 -46.4L0 -64.6L58 -46.4Z" fill={mix(R.murOmbre, 20, marbre)} />
      <path d="M-47.6 -48.4L0 -61L47.6 -48.4Z" fill={mix(R.murOmbre, 78, marbre)} />
      <path d="M-30 -48.4Q-27 -53 -22 -50.4Q-18 -55 -12 -50.6Q-4 -57 2 -50.6Q9 -55 14 -50.4Q20 -53 25 -48.4Z" fill={mix(marbre, 85, R.murOmbre)} />
    </g>
  );
}

/** La trière, au large : coque rouge à rames, voile carrée. Autour de (0, 0) = flottaison. */
function Triere({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.9)`}>
      <ellipse cx={-3} cy={10} rx={20} ry={3.4} fill={mix(R.mer4, 40, R.mer2)} />
      <path d="M-24 -3Q-22 5 -10 6H16Q26 4 30 -8L24 -6Q14 -4 -4 -4Z" fill={R.rougeOmbre} />
      <path d="M30 -8L36 -6L30 -4Z" fill={R.metal} />
      <path d="M-24 -3L-27 -9L-22 -6" fill="none" stroke={R.rougeOmbre} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M-18 0H20" stroke={R.mur} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Fin niveau={2}>
        <path d="M-14 5L-21 12M-6 6L-12 13M2 6L-3 13M10 5L6 12M18 3L15 10" fill="none" stroke={mix(R.metal, 75, R.mer2)} strokeWidth={1} strokeLinecap="round" />
      </Fin>
      <path d="M2 -4V-34" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <path d="M-12 -32H16V-12Q2 -8 -12 -12Z" fill={R.mur} />
      <path d="M5 -32H16V-12Q10.6 -10.6 5 -11Z" fill={R.murOmbre} />
      <path d="M-12 -24H16" stroke={R.rouge} strokeWidth={3} fill="none" />
    </g>
  );
}

/** L'Acropole : un plateau à falaises (pierre éclairée à gauche, ombre à droite), strates, sentier clair, le Parthénon, le fanion. */
function Acropole() {
  const g = useDegrade();
  const r = hasard(5);
  const { id, url } = useIdLocal('colline');
  const colline: readonly Pt[] = [[236, 156], [268, 148], [292, 132], [308, 112], [320, 94], [329, 80], [338, 74], [380, 72], [430, 73], [462, 74], [472, 82], [482, 100], [496, 122], [520, 140], [552, 152], [552, 172], [236, 172]];
  const d = rugueux(colline, 0.9, r, { sub: 2 });
  return (
    <g>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={g('pierre')} />
      <g clipPath={url}>
        <path d={rugueux([[304, 112], [336, 84], [352, 100], [340, 126], [322, 152], [292, 152]], 1.2, r, { sub: 2 })} fill={mix(R.pierreClair, 62, R.pierre)} />
        <path d={rugueux([[440, 76], [470, 78], [500, 126], [540, 152], [440, 162], [452, 120]], 1.2, r, { sub: 2 })} fill={mix(R.pierreOmbre, 62, R.pierre)} />
        <Fin niveau={2}>
          <path d="M338 80Q380 84 430 82M324 96Q354 102 382 100M314 110Q332 114 352 112M472 84Q484 98 492 114M488 106Q500 120 512 130" fill="none" stroke={mix(R.pierreOmbre, 55, R.pierre)} strokeWidth={1.3} strokeLinecap="round" />
        </Fin>
        <path d="M340 152Q346 140 354 132Q366 122 362 110Q358 100 368 92Q376 86 374 76" fill="none" stroke={mix(marbre, 75, R.pierre)} strokeWidth={3} strokeLinecap="round" strokeDasharray="5 3.4" />
      </g>
      <g transform="translate(408 74)">
        <Parthenon />
      </g>
      <g data-role="fanion">
        <path d="M347 73V52" stroke={R.metal} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        <path d="M347 52L362 57L347 62Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>
    </g>
  );
}

/** La cité au pied de la colline : maisons blanches à toits de tuiles, cyprès, olivier ; la nuit, des fenêtres allumées. */
function Cite() {
  const maisons: ReadonlyArray<readonly [number, number, number, number, string, string]> = [
    [252, 152, 18, 14, R.rouge, marbre],
    [272, 148, 16, 12, R.rougeOmbre, crepi],
    [290, 142, 20, 15, R.rouge, marbre],
    [312, 136, 16, 13, R.rougeOmbre, marbre],
    [276, 158, 22, 13, R.rouge, crepi],
    [302, 156, 18, 12, R.rougeOmbre, marbre],
  ];
  return (
    <g>
      {maisons.map(([x, y, w, h, toit, mur], i) => (
        <Maison key={i} x={x} y={y} w={w} h={h} toit={toit} mur={mur} />
      ))}
      {/* portique ouvert sur la place basse (l'Agora), en regard du Parthénon en haut */}
      <g transform="translate(330 156)">
        <rect x={-16} y={-11} width={32} height={11} fill={mix(R.murOmbre, 45, marbre)} />
        <path d="M-14 0V-9h3V0ZM-6 0V-9h3V0ZM2 0V-9h3V0ZM10 0V-9h3V0Z" fill={marbre} />
        <path d="M-17 -11L0 -16L17 -11Z" fill={R.rouge} />
      </g>
      <Nuit>
        <path d={fenetres(maisons.map(([x, y, w, h]) => [x + w * 0.22, y - h * 0.62, w * 0.2, h * 0.3] as const))} fill={R.lumiere} />
      </Nuit>
      <g transform="translate(246 152) scale(0.9)">
        <Cypres />
      </g>
      <g transform="translate(324 138) scale(0.7)">
        <Cypres />
      </g>
    </g>
  );
}

/** Le port : deux colonnes brisées et un tambour posés sur la plage, une amphore, deux oliviers ; cadre le coin bas à droite. */
function Plage() {
  const r = hasard(9);
  return (
    <g>
      <path d={rugueux([[296, 164], [332, 158], [380, 156], [440, 152], [500, 148], [552, 146], [552, 210], [296, 210]], 1.2, r, { sub: 3 })} fill={mix(R.vert, 50, R.pierreClair)} />
      <path d={rugueux([[330, 184], [420, 172], [520, 164], [552, 164], [552, 210], [330, 210]], 1.2, r, { sub: 3 })} fill={mix(R.pierreOmbre, 40, R.vert)} />
      {/* les ruines : une colonne debout, une brisée, un tambour couché */}
      <g transform="translate(338 176)">
        <path d="M-12 0V-3.4H-2V0Z" fill={mix(R.murOmbre, 40, marbre)} />
        <rect x={-10.2} y={-26} width={6.8} height={23} fill={marbre} />
        <rect x={-6.8} y={-26} width={3.4} height={23} fill={mix(R.murOmbre, 55, marbre)} />
        <rect x={-12} y={-28.4} width={10} height={2.6} fill={marbre} />
        <path d="M2 0V-9L5 -11L8 -8L10 -10L12 -7V0Z" fill={marbre} />
        <path d="M8 -8L10 -10L12 -7V0H9Z" fill={mix(R.murOmbre, 55, marbre)} />
        <path d="M16 0Q15 -6 22 -6.4Q29 -6 28 0Z" fill={marbre} />
        <path d="M22 -6.4Q29 -6 28 0H24.6Q26 -4 22 -6.4Z" fill={mix(R.murOmbre, 55, marbre)} />
      </g>
      {/* l'amphore : panse en goutte, col, deux anses, bande de couleur */}
      <g transform="translate(386 180)">
        <path d="M-1 2Q-8 -2 -7 -10Q-6.4 -16 -2.6 -18V-22H2.6V-18Q6.4 -16 7 -10Q8 -2 1 2Z" fill={R.terre} />
        <path d="M2 -18Q6.4 -16 7 -10Q8 -2 1 2Q4.6 -4 3 -10Z" fill={mix(R.rocheOmbre, 45, R.terre)} />
        <path d="M-6.6 -9H7.2" stroke={R.rougeOmbre} strokeWidth={1.8} fill="none" />
        <path d="M-2.6 -19Q-9.4 -19 -7.8 -12M2.6 -19Q9.4 -19 8 -12" fill="none" stroke={mix(R.rocheOmbre, 45, R.terre)} strokeWidth={1.3} strokeLinecap="round" />
      </g>
      <g transform="translate(472 172) scale(1.5)">
        <Olivier graine={3} />
      </g>
      <g transform="translate(514 162) scale(1.1)">
        <Olivier graine={4} />
      </g>
      <g transform="translate(424 170) scale(1.05)">
        <Olivier graine={5} />
      </g>
      <Fin niveau={2}>
        <path d="M356 192h6M396 188h5M450 192h6M500 194h5" stroke={mix(R.pierreClair, 70, R.vert)} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      </Fin>
    </g>
  );
}

export function SceneHistoire({ fait }: SceneProps) {
  void fait;
  return (
    <g data-matiere="histoire">
      <Triere x={176} y={122} />
      <Acropole />
      <Cite />
      <Plage />
    </g>
  );
}
