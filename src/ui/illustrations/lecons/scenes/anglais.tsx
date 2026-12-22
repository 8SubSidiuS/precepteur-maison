/**
 * La scène d'anglais : le port d'ailleurs. Un quai de pierre aux arches, une cabine téléphonique rouge, une tour de l'horloge, une
 * rangée de maisons de brique, des lampadaires (allumés la nuit), un mât au fanion, un vapeur à cheminée rouge qui s'éloigne, des
 * bouées. Le violet de la matière (`--il-mat`) teinte la pierre du quai et de la tour.
 *
 * Aucun mot ni chiffre : l'horloge est un cadran sans chiffres, deux aiguilles. Besoin : `lueur` (déclaré par la vignette).
 */

import { disque, f, fenetres, Fin, Frange, hasard, Lueur, mix, Nuit, polygone, R, rugueux } from '../../atelier';
import { type SceneProps } from './geometrie';

const pierre = {
  clair: mix(R.lueur, 14, R.pierreClair),
  base: R.pierre,
  ombre: R.pierreOmbre,
  creux: mix('black', 20, R.pierreOmbre),
};
const brique = [mix(R.rougeOmbre, 24, R.rouge), mix(R.rouge, 70, R.terre), mix(R.rougeOmbre, 40, R.rouge), mix(R.rouge, 56, R.rougeClair)];
const ardoise = mix(R.murOmbre, 40, R.rocheOmbre);
const vitre = mix(R.metal, 46, R.ecume);

/** Le quai : sa face de pierre à joints et arches, sa dalle de dessus, les marches où arrive la route, les bittes d'amarrage. */
function Quai() {
  const r = hasard(81);
  const arches = Array.from({ length: 9 }, (_, i) => {
    const x = 300 + i * 28;
    return `M${f(x)} 174V166Q${f(x)} 160 ${f(x + 7)} 160Q${f(x + 14)} 160 ${f(x + 14)} 166V174Z`;
  }).join('');
  return (
    <g data-role="quai">
      <path d={polygone([[272, 150], [272, 174], [540, 174], [540, 150]])} fill={pierre.base} />
      <path d={polygone([[272, 150], [272, 174], [300, 174], [300, 150]])} fill={pierre.clair} />
      <path d={arches} fill={pierre.creux} />
      <path d="M284 156V152M312 156V152M340 156V152M368 156V152M396 156V152M424 156V152M452 156V152M480 156V152M508 156V152" stroke={pierre.ombre} strokeWidth={0.9} fill="none" />
      <path d="M272 156H540" stroke={pierre.ombre} strokeWidth={0.9} fill="none" />
      <path d={polygone([[272, 150], [282, 142], [540, 142], [540, 150]])} fill={mix(R.lueur, 22, R.pierreClair)} />
      <path d="M278 146H540" stroke={pierre.ombre} strokeWidth={0.8} fill="none" opacity={0.5} />
      {/* les marches et la passerelle d'embarquement où la route accoste */}
      <path d={polygone([[272, 174], [272, 162], [284, 162], [284, 168], [292, 168], [292, 174]])} fill={pierre.ombre} />
      <path d={polygone([[272, 162], [284, 162], [284, 164], [272, 164]])} fill={pierre.clair} />
      <path d={polygone([[284, 168], [292, 168], [292, 170], [284, 170]])} fill={pierre.clair} />
      <path d="M254 166L274 152M254 161L274 147" stroke={R.metalClair} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      {/* les bittes d'amarrage */}
      <path d="M330 150Q330 144 334 144Q338 144 338 150ZM434 150Q434 144 438 144Q442 144 442 150Z" fill={R.encre} />
      <path d={rugueux([[268, 176], [300, 180], [380, 181], [460, 180], [540, 179], [540, 176]], 0.8, r, { sub: 3 })} fill={mix(R.mer4, 56, R.mer2)} />
      <Frange x1={276} x2={540} y={175} amp={2} graine={5} />
    </g>
  );
}

/** Une rangée de maisons de brique à toits d'ardoise, cheminées et fenêtres ; la nuit, les fenêtres s'allument. */
function Maisons() {
  const lots: ReadonlyArray<readonly [number, number, number, number]> = [[398, 34, 40, 0], [432, 34, 46, 1], [466, 34, 38, 2], [500, 40, 44, 3]];
  const fronts = lots.map(([x, w, h, c]) => ({ x, w, h, c }));
  const toits = fronts.map(({ x, w, h }) => `M${f(x - 1.4)} ${142 - h}L${f(x + w / 2)} ${142 - h - 13}L${f(x + w + 1.4)} ${142 - h}Z`).join('');
  const cheminees = fronts.map(({ x, w, h }) => `M${f(x + w * 0.7)} ${142 - h - 8}h4v${f(-8)}h-4Z`).join('');
  const portes = fronts.map(({ x, w }) => `M${f(x + w / 2 - 3)} 142v-11h6v11Z`).join('');
  const vitres = fronts
    .flatMap(({ x, w, h }) => [[x + w * 0.16, 142 - h + 7], [x + w * 0.66, 142 - h + 7], [x + w * 0.16, 142 - h + 21], [x + w * 0.66, 142 - h + 21]])
    .map(([x, y]) => [x, y, 5.4, 7.4] as const);
  return (
    <g data-role="maisons">
      {fronts.map(({ x, w, h, c }, i) => (
        <g key={i}>
          <rect x={x} y={142 - h} width={w} height={h} fill={brique[c]} />
          <rect x={x + w - 6} y={142 - h} width={6} height={h} fill={mix(R.rougeOmbre, 36, brique[c])} />
        </g>
      ))}
      <path d={cheminees} fill={mix(R.rougeOmbre, 50, R.pierreOmbre)} />
      <path d={toits} fill={ardoise} />
      <path d={fronts.map(({ x, w, h }) => `M${f(x - 1.4)} ${142 - h}L${f(x + w / 2)} ${142 - h - 13}L${f(x + w / 2)} ${142 - h}Z`).join('')} fill={mix(R.lueur, 16, ardoise)} />
      <path d={portes} fill={R.encre} />
      <path d={fenetres(vitres)} fill={vitre} />
      <Nuit>
        <path d={fenetres(vitres)} fill={R.lumiere} />
      </Nuit>
      <Fin niveau={2}>
        <path d={fronts.map(({ x, w, h }) => `M${f(x)} ${142 - h + 16}H${f(x + w)}M${f(x)} ${142 - h + 30}H${f(x + w)}`).join('')} stroke={mix(R.rougeOmbre, 40, R.rouge)} strokeWidth={0.8} fill="none" />
      </Fin>
    </g>
  );
}

/** La tour de l'horloge : un fût de pierre (deux faces), un beffroi à abat-sons, un toit en pyramide, un cadran sans chiffres. */
function Tour() {
  return (
    <g data-role="tour" transform="translate(356 146)">
      <rect x={-13} y={-4} width={26} height={4} fill={pierre.ombre} />
      <path d={polygone([[-11, -4], [-11, -74], [0, -74], [0, -4]])} fill={pierre.clair} />
      <path d={polygone([[0, -4], [0, -74], [11, -74], [11, -4]])} fill={pierre.ombre} />
      <rect x={-13} y={-78} width={26} height={4} fill={mix(R.lueur, 10, pierre.base)} />
      {/* le cadran : un anneau, un fond clair, deux aiguilles, douze repères sans chiffre */}
      <circle cx={0} cy={-56} r={9.4} fill={R.metal} />
      <circle cx={0} cy={-56} r={7.6} fill={R.mur} />
      <Nuit>
        <circle cx={0} cy={-56} r={7.6} fill={R.lumiere} />
        <g transform="translate(0 -56)">
          <Lueur r={22} />
        </g>
      </Nuit>
      <path d="M0 -56V-62M0 -56L4.6 -53.4" stroke={R.encre} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <path d="M0 -63.4v1.2M7.4 -56h-1.2M0 -48.6v-1.2M-7.4 -56h1.2" stroke={R.encre} strokeWidth={0.9} strokeLinecap="round" fill="none" />
      {/* le beffroi : deux faces, des abat-sons */}
      <path d={polygone([[-9, -78], [-9, -96], [0, -96], [0, -78]])} fill={mix(R.lueur, 10, pierre.base)} />
      <path d={polygone([[0, -78], [0, -96], [9, -96], [9, -78]])} fill={pierre.ombre} />
      <path d="M-5.6 -92V-82M-1.8 -92V-82M3.4 -92V-82M7 -92V-82" stroke={R.encre} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <path d={polygone([[-11, -96], [0, -118], [0, -96]])} fill={mix(R.lueur, 20, ardoise)} />
      <path d={polygone([[0, -96], [0, -118], [11, -96]])} fill={mix('black', 20, ardoise)} />
      <path d="M0 -118V-128" stroke={R.metal} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <circle cx={0} cy={-129} r={1.6} fill={R.lumiere} />
    </g>
  );
}

/** La cabine téléphonique rouge : une caisse à quatre fenêtres, une couronne, une face dans l'ombre ; la nuit, ses vitres s'allument. */
function Cabine() {
  const vitres = [[302.4, 126], [307.4, 126], [302.4, 133], [307.4, 133], [302.4, 140], [307.4, 140]].map(([x, y]) => [x, y, 3.8, 5.4] as const);
  return (
    <g data-role="cabine" transform="translate(306 149) scale(1.5) translate(-306 -149)">
      <path d="M299 149V123Q299 120 302 120H311Q313 120 313 123V149Z" fill={R.rouge} stroke={R.rougeOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M309 149V120H313V149Z" fill={R.rougeOmbre} />
      <path d="M299 120.4Q306 116 313 120.4Z" fill={R.rougeClair} />
      <path d={fenetres(vitres)} fill={vitre} />
      <Nuit>
        <path d={fenetres(vitres)} fill={R.lumiere} />
      </Nuit>
    </g>
  );
}

/** Un lampadaire : un fût fin, une lanterne ; la nuit, sa lueur. Autour de (0, 0) = pied. */
function Lampadaire({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0V-32" stroke={R.encre} strokeWidth={2} strokeLinecap="round" fill="none" />
      <path d="M-3 0H3M-1.6 -4H1.6" stroke={R.encre} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <path d="M-4.4 -32L-3.2 -40H3.2L4.4 -32Z" fill={R.mur} stroke={R.encre} strokeWidth={0.9} strokeLinejoin="round" />
      <path d="M-5.4 -40.6L0 -45L5.4 -40.6Z" fill={R.encre} />
      <Nuit>
        <path d="M-3 -33L-2.4 -39H2.4L3 -33Z" fill={R.lumiere} />
        <g transform="translate(0 -36)">
          <Lueur r={26} />
        </g>
      </Nuit>
    </g>
  );
}

/** Le mât du quai et son fanion à l'accent. */
function Mat() {
  return (
    <g data-role="mat">
      <g data-role="fanion">
      <path d="M336 148V96" stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <circle cx={336} cy={95} r={1.6} fill={R.lumiere} />
      <path d="M336.6 98Q346 94 356 99Q346 101.4 336.6 106Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>
    </g>
  );
}

/** Le vapeur qui s'éloigne : une coque à liseré, une cabine blanche, une cheminée rouge, un panache de fumée, un sillage. Autour de (0, 0) = flottaison. */
function Vapeur({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={4} cy={9} rx={26} ry={3.4} fill={mix(R.mer4, 40, R.mer2)} />
      <path d="M26 7Q30 7 34 7M20 10Q30 11 42 10" stroke={R.ecume} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <path d="M-26 -6L-22 4Q-18 7 -8 7H20Q28 5 31 -6Z" fill={mix(R.metal, 50, R.rougeOmbre)} />
      <path d="M-25 -6H31L30 -3H-24Z" fill={R.rouge} />
      <path d="M-16 -6V-14H8V-6Z" fill={R.mur} />
      <path d="M0 -6V-14H8V-6Z" fill={R.murOmbre} />
      <path d="M-13 -12h3v3h-3ZM-7 -12h3v3h-3ZM-1 -12h3v3h-3Z" fill={vitre} />
      <path d="M-4 -14V-24H4V-14Z" fill={R.rouge} />
      <path d="M-4 -24H4V-22H-4Z" fill={R.encre} />
      <path d="M14 -6V-18" stroke={R.metal} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <path d={`${disque(10, -29, 3.6)}${disque(16, -34, 4.6)}${disque(23, -38, 3.8)}`} fill={R.nuage} />
    </g>
  );
}

/** Deux bouées rouge et blanc, au pied du quai. */
function Bouees() {
  return (
    <g>
      {[[262, 178], [498, 184]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <ellipse cx={0} cy={2} rx={8} ry={2.2} fill={mix(R.mer4, 40, R.mer2)} />
          <path d="M-5 2Q-5 -7 0 -7Q5 -7 5 2Z" fill={R.rouge} />
          <path d="M-5 -1H5L4.6 -3.6H-4.6Z" fill={R.mur} />
        </g>
      ))}
    </g>
  );
}

export function SceneAnglais({ fait }: SceneProps) {
  void fait;
  return (
    <g data-matiere="anglais">
      <Vapeur x={196} y={124} />
      <Maisons />
      <Tour />
      <Quai />
      <Mat />
      <Cabine />
      <Lampadaire x={382} y={149} />
      <Lampadaire x={474} y={149} />
      <Bouees />
    </g>
  );
}
