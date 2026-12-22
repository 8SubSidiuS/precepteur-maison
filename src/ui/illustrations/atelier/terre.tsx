/**
 * La terre : lointain dans la brume, rochers, îlots à cairn, arbres, maisons. Toutes les formes sont opaques ; les bords
 * irréguliers sont tracés dans les points (`rugueux`), jamais par un filtre. Aucun dégradé requis.
 */

import { EtudePeinte } from './Peinture';
import { Fin } from './Decor';
import { hasard, rugueux, tache, type Pt } from './geometrie';
import { mix, R, voile } from './palette';

/** Une terre lointaine : un relief posé sur l'horizon, dans la brume (`plan` : `loin` le plus pâle, `cote` un peu plus net). */
export function Lointain({ pts, plan = 'loin', graine = 1, amp = 1.2 }: { pts: readonly Pt[]; plan?: 'loin' | 'cote'; graine?: number; amp?: number }) {
  const r = hasard(graine);
  return <path d={rugueux(pts, amp, r, { sub: 2 })} fill={plan === 'loin' ? R.loin : R.cote} />;
}

const ROCHE: readonly Pt[] = [[-46, 12], [-42, 0], [-32, -8], [-20, -13], [-6, -15], [10, -14], [26, -9], [38, -2], [46, 8], [42, 16], [22, 19], [-6, 20], [-34, 18]];
const ROCHE_CLAIR: readonly Pt[] = [[-40, 3], [-30, -5], [-18, -9], [-6, -12], [2, -12], [-6, -4], [-20, 2], [-34, 8]];
const ROCHE_OMBRE: readonly Pt[] = [[44, 8], [36, -1], [24, -8], [12, -3], [20, 6], [30, 12], [40, 15]];

/**
 * Un rocher dans l'eau : trois valeurs (lumière en haut à gauche, base, ombre à droite), deux fissures, une frange d'écume
 * au pied. Dessiné autour de (0, 0) = sommet du rocher, 92 de large ; à poser dans un `<g transform>`.
 * `brume` : 0 net … 1 fondu dans la brume (perspective atmosphérique).
 */
export function Rocher({ graine = 1, brume = 0 }: { graine?: number; brume?: number }) {
  const r = hasard(graine);
  const c = (couleur: string) => voile(couleur, brume);
  return (
    <g>
      <ellipse cx={2} cy={16} rx={50} ry={6.4} fill={mix(R.mer4, 40, R.mer2)} />
      <path d={rugueux(ROCHE, 1.1, r, { sub: 2 })} fill={c(R.roche)} />
      <path d={rugueux(ROCHE_CLAIR, 0.8, r, { sub: 1 })} fill={c(R.rocheClair)} />
      <path d={rugueux(ROCHE_OMBRE, 0.8, r, { sub: 1 })} fill={c(R.rocheOmbre)} />
      <Fin niveau={2}>
        <path d="M-30 -2L-22 6M10 -9L18 -3M24 2L30 10" stroke={c(mix(R.rocheOmbre, 80, R.roche))} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      </Fin>
      <path d="M-46 14Q-30 21-8 20.5T32 19T48 11" fill="none" stroke={R.ecume} strokeWidth={3.2} strokeLinecap="round" strokeDasharray="6 5" />
    </g>
  );
}

/**
 * Un îlot de carte : un petit rocher, un cairn de trois pierres, sa frange d'écume. `brume` plus haut = escale pas encore ouverte
 * (la perspective atmosphérique dit « pas encore » : plus loin, plus pâle, jamais un contour pointillé). Autour de (0, 0), 48 de large.
 */
export function Ilot({ brume = 0, graine = 1 }: { brume?: number; graine?: number }) {
  const r = hasard(graine);
  const c = (couleur: string) => voile(couleur, brume);
  const pierres: ReadonlyArray<readonly [number, number, number, number, string]> = [
    [0, -7, 5.4, 2.6, R.rocheOmbre],
    [0.6, -11, 4, 2.2, R.roche],
    [0.2, -14.4, 2.6, 1.7, R.rocheClair],
  ];
  return (
    <g>
      <ellipse cx={2} cy={8} rx={24} ry={4.6} fill={mix(R.mer4, 36, R.mer2)} />
      <EtudePeinte nom={brume ? 'cairn-brume' : 'cairn'} x={-18} y={-18} width={36} height={27} preserveAspectRatio="none">
        <path d={rugueux([[-17, 4], [-12, -3], [-4, -6], [6, -5], [14, -1], [18, 4], [8, 8], [-8, 8]], 0.7, r, { sub: 2 })} fill={c(R.roche)} />
        <path d="M-12 -2L-4 -6L4 -5.4L-2 -1Z" fill={c(R.rocheClair)} />
        <path d="M18 4L14 -1L8 -2L10 4L6 8L8 8Z" fill={c(R.rocheOmbre)} />
        {pierres.map(([x, y, rx, ry, col], i) => (
          <ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} fill={c(col)} />
        ))}
      </EtudePeinte>
      <path d="M-22 6Q-10 10 2 9T24 6" fill="none" stroke={c(R.ecume)} strokeWidth={1.6} strokeLinecap="round" strokeDasharray="5 4" />
    </g>
  );
}

/** Un cyprès : une goutte sombre et sa lumière à gauche. Autour de (0, 0) = pied ; 34 de haut à l'échelle 1. */
export function Cypres() {
  return (
    <g>
      <path d="M0 0C-5 -2 -6 -16 0 -34C6 -16 5 -2 0 0Z" fill={mix('black', 22, R.vert)} />
      <path d="M-1 -2C-4.4 -6 -4.4 -17 -0.6 -31C-2.6 -18 -2.6 -8 -1 -2Z" fill={mix(R.lueur, 14, R.vert)} />
    </g>
  );
}

/** Un olivier : deux troncs, un feuillage en trois taches (lumière, base, ombre). Autour de (0, 0) = pied. */
export function Olivier({ graine = 1 }: { graine?: number }) {
  const r = hasard(graine);
  const base = mix(R.vert, 62, mix(R.mur, 50, R.roche));
  return (
    <g>
      <path d="M-1.6 0C-1.4 -5 -3 -8 -4.4 -11M1.6 0C1.4 -5 2.8 -8 4.6 -11" fill="none" stroke={R.rocheOmbre} strokeWidth={2.4} strokeLinecap="round" />
      <path d={tache(0, -15, 12, 8.4, r, 0.12, 9)} fill={base} />
      <path d={tache(-3.4, -17, 7.4, 5, r, 0.12, 8)} fill={mix(R.lueur, 18, mix(R.vert, 70, R.mur))} />
      <path d={tache(4.6, -13, 6.6, 4.2, r, 0.12, 8)} fill={mix(mix('black', 24, R.vert), 45, base)} />
    </g>
  );
}

/** Une maison blanche à toit de tuiles : mur, ombre à droite, toit, fenêtre. `(x, y)` = pied à gauche. Opaque. */
export function Maison({ x, y, w, h, toit = R.rouge, mur = R.mur }: { x: number; y: number; w: number; h: number; toit?: string; mur?: string }) {
  return (
    <g>
      <rect x={x} y={y - h} width={w} height={h} fill={mur} />
      <rect x={f2(x + w * 0.64)} y={y - h} width={f2(w * 0.36)} height={h} fill={mix(R.murOmbre, 50, mur)} />
      <rect x={f2(x - 0.8)} y={f2(y - h - 2.2)} width={f2(w + 1.6)} height={2.6} fill={toit} />
      <rect x={f2(x + w * 0.22)} y={f2(y - h * 0.62)} width={f2(w * 0.2)} height={f2(h * 0.3)} rx={0.5} fill={mix(R.metal, 70, mur)} />
    </g>
  );
}

const f2 = (n: number): number => Math.round(n * 10) / 10;

/** Un rocher sombre de premier plan (cadre le coin du bas) : trois valeurs, avec ses reflets de lumière. */
export function RocherAvant({ pts, graine = 4 }: { pts: readonly Pt[]; graine?: number }) {
  const r = hasard(graine);
  const [x0, y0] = pts[0];
  return (
    <g>
      <path d={rugueux(pts, 1.5, r, { sub: 2 })} fill={R.rocheOmbre} />
      <path d={rugueux([[x0, y0 + 4], [x0 + 22, y0 - 6], [x0 + 46, y0 + 2], [x0 + 60, y0 + 12], [x0 + 32, y0 + 18], [x0 + 8, y0 + 22]], 1, r, { sub: 1 })} fill={R.roche} />
      <path d={rugueux([[x0, y0 + 4], [x0 + 20, y0 - 4], [x0 + 32, y0 + 1], [x0 + 16, y0 + 12], [x0, y0 + 16]], 0.8, r, { sub: 1 })} fill={R.rocheClair} />
    </g>
  );
}

/** Herbes et goémon : de longues feuilles courbes (traits, détail moyen). */
export function Goemon({ x, y, hauteur = 56 }: { x: number; y: number; hauteur?: number }) {
  const d = (dx: number, h: number) => `M${f2(x + dx)} ${y}Q${f2(x + dx + 6)} ${f2(y - h * 0.4)} ${f2(x + dx - 2)} ${f2(y - h * 0.75)}Q${f2(x + dx - 6)} ${f2(y - h * 0.9)} ${f2(x + dx + 2)} ${f2(y - h)}`;
  return (
    <Fin niveau={2}>
      <path d={d(0, hauteur) + d(22, hauteur * 0.9)} fill="none" stroke={R.vertOmbre} strokeWidth={3.6} strokeLinecap="round" />
    </Fin>
  );
}
