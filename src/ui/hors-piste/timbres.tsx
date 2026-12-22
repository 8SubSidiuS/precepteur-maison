/**
 * Le timbre d'univers (type `objet`, ≤ 60 éléments, ≈ 59 px) : un timbre-poste à bord denté qui porte le REPÈRE D'ÉTAPE de l'univers —
 * le phare, le cairn, la prise et sa dégaine, la planète à anneau, la balise de virage —, en deux ou trois formes sur le fond de la
 * scène. Même sujet que les bandeaux et que la marque d'univers du tampon (z-objets) : rien n'est importé de l'une à l'autre.
 * Posé sur la carte postale (registre C, D2) ; lui-même est une petite gouache, imprimée : trois valeurs, contour fin, rôles seulement.
 */

import { Cairn, Decor, type Detail, f, mix, Phare, R, traitDe, useIdLocal, voile } from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';
import { cn } from '@/ui/cn';

const AUCUN = 'none';

/** Le contour denté du timbre : `n` encoches demi-rondes sur chaque côté (un seul tracé), de (x, y) sur `t` de côté. */
function contourTimbre(x: number, y: number, t: number, n = 7, r = 1.5): string {
  const m = f((t / n - 2 * r) / 2);
  const mm = f(-(t / n - 2 * r) / 2);
  const arc = (dx: number, dy: number) => `a${r} ${r} 0 0 0 ${dx} ${dy}`;
  let d = `M${x} ${y}`;
  for (let i = 0; i < n; i += 1) d += `h${m}${arc(2 * r, 0)}h${m}`;
  for (let i = 0; i < n; i += 1) d += `v${m}${arc(0, 2 * r)}v${m}`;
  for (let i = 0; i < n; i += 1) d += `h${mm}${arc(-2 * r, 0)}h${mm}`;
  for (let i = 0; i < n; i += 1) d += `v${mm}${arc(0, -2 * r)}v${mm}`;
  return `${d}Z`;
}

export function TimbreUnivers({ univers, detail, className }: { univers: ResolvedUnivers; detail?: Detail; className?: string }) {
  return (
    <Decor kind="objet" viewBox="0 0 48 48" detail={detail} className={cn('block size-full', className)} data={{ 'data-decor': univers }}>
      <Timbre univers={univers} />
    </Decor>
  );
}

function Timbre({ univers }: { univers: ResolvedUnivers }) {
  const { id, url } = useIdLocal('image');
  const dent = contourTimbre(1, 1, 46);
  return (
    <g>
      <path d={dent} fill={R.feuille} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.8} strokeLinejoin="round" />
      <clipPath id={id}>
        <rect x={5.4} y={5.4} width={37.2} height={37.2} rx={1.2} />
      </clipPath>
      <g clipPath={url}>
        <Repere univers={univers} />
      </g>
      <rect x={5.4} y={5.4} width={37.2} height={37.2} rx={1.2} fill={AUCUN} stroke={traitDe(R.u1)} strokeWidth={0.7} />
    </g>
  );
}

function Repere({ univers }: { univers: ResolvedUnivers }) {
  switch (univers) {
    case 'traversee':
      return (
        <g>
          <rect x={5} y={5} width={38} height={22} fill={mix(R.cielHaut, 60, R.cielBas)} />
          <rect x={5} y={20} width={38} height={9} fill={R.horizon} />
          <circle cx={35} cy={14} r={4.2} fill={mix('white', 18, R.lumiere)} />
          <rect x={5} y={27} width={38} height={18} fill={R.mer2} />
          <path d="M5 35Q14 32 24 35T43 34V45H5Z" fill={R.mer3} />
          <path d="M8 31h6M30 33h7" stroke={R.ecume} strokeWidth={1} strokeLinecap="round" fill={AUCUN} />
          <Phare x={20} y={39} s={0.26} brume={0.01} graine={2} />
        </g>
      );
    case 'horizon':
      return (
        <g>
          <rect x={5} y={5} width={38} height={36} fill={mix(R.cielHaut, 56, R.cielBas)} />
          <rect x={5} y={20} width={38} height={10} fill={R.horizon} />
          <circle cx={34} cy={14} r={4.4} fill={mix('white', 18, R.lumiere)} />
          <path d="M5 30L13 22L20 27L28 20L43 30V45H5Z" fill={R.loin} />
          <path d="M5 36Q16 28 26 34T43 31V45H5Z" fill={voile(R.vert, 0.3)} />
          <path d="M5 42Q18 36 43 40V45H5Z" fill={R.vert} />
          <g transform="translate(21 41.4)">
            <Cairn s={0.6} />
          </g>
        </g>
      );
    case 'falaise': {
      const roche = mix(R.u1, 34, R.roche);
      return (
        <g>
          <rect x={5} y={5} width={38} height={38} fill={mix(R.cielHaut, 50, R.cielBas)} />
          <circle cx={36} cy={13} r={3.8} fill={mix('white', 18, R.lumiere)} />
          <path d="M5 45V8H24L33 22L43 30V45Z" fill={roche} />
          <path d="M5 45V8H14L12 28L9 45Z" fill={mix(R.rocheClair, 52, roche)} />
          <path d="M5 21L43 12V16L5 25ZM5 36L43 26V30L5 40Z" fill={mix(R.pierre, 48, roche)} />
          <path d="M33 22L43 30V45H34Z" fill={mix(R.rocheOmbre, 60, roche)} />
          <ellipse cx={22} cy={32} rx={4.4} ry={3.2} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.7} transform="rotate(-20 22 32)" />
          <path d="M24 29L27 22" stroke={R.metalClair} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
          <circle cx={27.6} cy={20.6} r={2.4} fill={AUCUN} stroke={R.metalClair} strokeWidth={1.4} />
          <path d="M28 18L33 9" stroke={R.feuille} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
        </g>
      );
    }
    case 'orbite': {
      const planete = mix(R.u1, 46, R.mer3);
      return (
        <g>
          <rect x={5} y={5} width={38} height={38} fill={mix(R.u1, 24, R.cielZenith)} />
          <path d="M8 12h.1M38 9h.1M33 22h.1M12 28h.1" stroke={R.lueur} strokeWidth={1.4} strokeLinecap="round" fill={AUCUN} />
          <circle cx={8} cy={52} r={21} fill={mix(R.ecume, 46, R.u4)} />
          <circle cx={8} cy={52} r={19.6} fill={planete} />
          <path d="M-9 52A19.6 19.6 0 0 1 8 32.4A19.6 19.6 0 0 0 -3 52Z" fill={mix(R.u1, 62, R.mer1)} />
          <g transform="translate(29 22) rotate(30)">
            <path d="M-4.4 -10Q0 -16 4.4 -10V4H-4.4Z" fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={0.8} strokeLinejoin="round" />
            <path d="M1 -13Q4 -10 4.4 -10V4H1Z" fill={R.murOmbre} />
            <rect x={-4.4} y={-3} width={8.8} height={3.6} fill={R.rouge} />
            <path d="M-3 4H3L4.6 8.4H-4.6Z" fill={R.metal} />
            <path d="M-2.4 8.4H2.4L0 15Z" fill={R.lumiere} />
          </g>
        </g>
      );
    }
    default:
      return (
        <g>
          <rect x={5} y={5} width={38} height={22} fill={mix(R.cielHaut, 56, R.cielBas)} />
          <rect x={5} y={20} width={38} height={8} fill={R.horizon} />
          <rect x={5} y={26} width={38} height={19} fill={R.vert} />
          <path d="M5 40Q16 34 28 33T43 26V35Q32 36 24 42T5 46Z" fill={mix(R.u1, 26, R.roche)} />
          <path d="M5 40Q16 34 28 33T43 26" stroke={R.rouge} strokeWidth={1.4} fill={AUCUN} />
          <path d="M5 40Q16 34 28 33T43 26" stroke={R.mur} strokeWidth={1.4} strokeDasharray="3 3" fill={AUCUN} />
          <path d="M31 44V30" stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} />
          <rect x={23} y={14} width={17} height={12} rx={1.4} fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={0.8} />
          <path d="M26 16.4L29.6 20L26 23.6M31 16.4L34.6 20L31 23.6" stroke={R.rouge} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill={AUCUN} />
          <path d="M31.4 26V30" stroke={R.metal} strokeWidth={1.8} fill={AUCUN} />
        </g>
      );
  }
}
