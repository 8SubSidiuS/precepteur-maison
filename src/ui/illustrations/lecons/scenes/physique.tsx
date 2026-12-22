/**
 * La scène de Physique-Chimie : l'île du laboratoire. Une paillasse de pierre au bord du quai, une grande fiole
 * d'Erlenmeyer graduée avec bulles en réaction, un circuit électrique fermé (pile + fils + lampe qui s'allume), un mât à
 * fanion et une chaloupe d'exploration scientifique. L'orange cuivré de la matière (`--il-mat`) teinte le liquide et le filament.
 */
import { Fin, Frange, hasard, Lueur, mix, Nuit, polygone, R, rugueux } from '../../atelier';
import type { SceneProps } from './geometrie';

const pierre = {
  clair: mix(R.lueur, 18, R.pierreClair),
  base: R.pierre,
  ombre: R.pierreOmbre,
};

function Chaloupe({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={9} rx={21} ry={3.2} fill={mix(R.mer4, 40, R.mer2)} />
      <path d="M-21 -3Q-19 5 -8 6H14Q24 4 28 -6L20 -4Q10 -3 -4 -3Z" fill={mix(R.mat, 55, R.rocheOmbre)} />
      <path d="M-20 -3L28 -6L27 -3L-19 0Z" fill={R.mur} />
      <path d="M2 -3V-40" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <path d="M3.4 -6V-38L24 -12Q14 -6 3.4 -6Z" fill={mix(R.mur, 88, R.mat)} stroke={pierre.ombre} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M9 -26L14 -26L10.5 -19L15.5 -19L8.5 -11" fill="none" stroke={R.mat} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function ScenePhysique({ fait }: SceneProps) {
  void fait;
  const r = hasard(91);
  const shadow = mix(R.mat, 45, R.rocheOmbre);
  const glass = mix(R.mat, 14, R.mur);
  const wire = mix(R.encre, 75, R.metal);
  return (
    <g data-matiere="physique">
      <Chaloupe x={188} y={124} />
      {/* Socle rocheux et marches d'accostage */}
      <path d={rugueux([[274, 176], [292, 156], [344, 148], [430, 146], [540, 144], [540, 210], [274, 210]], 1.1, r, { sub: 2 })} fill={R.rocheOmbre} />
      <path d={rugueux([[280, 170], [304, 152], [358, 146], [448, 144], [540, 142], [540, 192], [320, 190]], 1, r, { sub: 2 })} fill={R.rocheClair} />
      <path d={polygone([[274, 174], [274, 164], [286, 164], [286, 156], [298, 156], [298, 174]])} fill={pierre.clair} />
      <Frange x1={272} x2={520} y={180} amp={2.4} graine={8} />

      {/* Paillasse d'expérience : plateau clair et pieds solides */}
      <path d={polygone([[316, 134], [328, 126], [504, 126], [496, 134]])} fill={pierre.clair} />
      <rect x={316} y={134} width={180} height={10} rx={1.5} fill={pierre.base} />
      <path d="M332 144V168M480 144V168" stroke={shadow} strokeWidth={7} strokeLinecap="round" />

      {/* Mât et fanion d'accent */}
      <g data-role="fanion">
        <path d="M326 128V68" stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <path d="M326.5 68L342 73L326.5 78Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>

      {/* Fiole d'Erlenmeyer graduée (chimie / états de la matière) */}
      <path d="M366 64H388V86L412 122Q415 129 406 129H348Q339 129 342 122L366 86Z" fill={glass} stroke={shadow} strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M353 105H401L411 122Q413 127 405 127H349Q341 127 343 122Z" fill={R.mat} />
      <path d="M362 64H392" stroke={shadow} strokeWidth={3.6} strokeLinecap="round" />
      <circle cx={368} cy={116} r={3.2} fill={R.lueur} />
      <circle cx={384} cy={112} r={2.4} fill={R.lueur} />
      <circle cx={376} cy={98} r={2} fill={mix(R.lueur, 60, R.mat)} />
      <Fin>
        <path d="M362 118H370M365 110H372M368 102H374" stroke={R.mur} strokeWidth={1.1} strokeLinecap="round" fill="none" />
      </Fin>

      {/* Circuit électrique fermé : pile + fils conducteurs + lampe allumée */}
      <rect x={428} y={106} width={24} height={22} rx={2} fill={pierre.ombre} stroke={shadow} strokeWidth={1.2} />
      <rect x={428} y={106} width={24} height={7} rx={1.5} fill={R.mat} />
      <path d="M434 106V101M446 106V101" stroke={R.metal} strokeWidth={2.6} strokeLinecap="round" />
      <path d="M434 101V86H468M446 101V94H482V106" fill="none" stroke={wire} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <rect x={470} y={96} width={10} height={10} rx={1.5} fill={R.metal} />
      <circle cx={475} cy={84} r={12} fill={mix(R.lumiere, 70, glass)} stroke={shadow} strokeWidth={1.4} />
      <path d="M471 92V84L475 79L479 84V92" fill="none" stroke={R.mat} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <Fin>
        <path d="M475 66V61M490 74L494 71M460 74L456 71M493 84H498" stroke={R.lumiere} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      </Fin>
      <Nuit>
        <circle cx={475} cy={84} r={8.5} fill={R.lumiere} />
        <g transform="translate(475 84)">
          <Lueur r={26} />
        </g>
      </Nuit>
    </g>
  );
}
