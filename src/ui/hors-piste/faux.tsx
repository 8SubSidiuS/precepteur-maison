/**
 * Les décors des « faux fabriqués » du dossier Magicien (type `vignette`, 320 × 150, ≤ 300 éléments) : l'IMAGE d'une publication qui
 * circule. Deux recettes : la vague géante qui s'abat sur un ferry (`vague`) et le parchemin d'Ulysse, une tablette de pierre gravée
 * (`tablette`). `passagers` = la deuxième couche du faux (les passagers sur le pont ; les marins gravés sur la tablette).
 *
 * Aucun mot, aucun nombre : la tablette est gravée de coins et de dessins (une écriture qui n'en est pas une), pas de lettres. La vague,
 * la nuit, est éclairée par la lune (`Astre`) ; la tablette, de nuit, par sa lampe (`Lueur`). Un seul dessin pour les trois thèmes (R6).
 */

import {
  Astre,
  Ciel,
  coin,
  Cretes,
  darken,
  Decor,
  Defs,
  eparpille,
  Etoiles,
  f,
  Fin,
  hasard,
  lighten,
  Lointain,
  Lueur,
  Mer,
  mix,
  Nuage,
  PAPIER,
  points,
  type Pt,
  R,
  rugueux,
  tache,
  tonsDe,
  touche,
  traitDe,
  VagueAvant,
} from '@/ui/illustrations/atelier';
import { cn } from '@/ui/cn';

const W = 320;
const H = 150;
const AUCUN = 'none';
const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const sx = (pts: ReadonlyArray<readonly [number, number]>): Pt[] => pts.map(([x, y]) => [x, y] as Pt);

/** Une silhouette de passager : une tête et des épaules, à l'encre fixe. */
const passager = (x: number, y: number): string => `M${f(x + 3.2)} ${f(y)}a3.2 3.2 0 1 0 -6.4 0a3.2 3.2 0 1 0 6.4 0ZM${f(x - 4.4)} ${f(y + 11)}V${f(y + 7)}q0 -3.6 4.4 -3.6q4.4 0 4.4 3.6V${f(y + 11)}Z`;

function Vague({ passagers }: { passagers: boolean }) {
  const HZ = 86;
  const r = hasard(71);
  const mer = tonsDe(R.mer3);
  // le polygone de la vague : on y sème des touches de pinceau, claires sur la face éclairée, sombres vers le creux
  const corps: Pt[] = sx([[10, 118], [28, 74], [62, 38], [112, 18], [164, 18], [204, 34], [214, 52], [190, 62], [186, 86], [130, 82], [74, 100], [62, 118]]);
  const clairs: string[] = [];
  const sombres: string[] = [];
  eparpille(corps, 26, r, 4).forEach(([x, y], i) => {
    const longueur = 12 + r() * 16;
    const pente = -0.5 + (x - 90) / 220;
    const t = touche(x - longueur / 2, y - pente * 4, x + longueur / 2, y + pente * 4, 2 + r() * 2.2, (r() - 0.5) * 1.6);
    (x < 110 + y * 0.2 && i % 3 !== 0 ? clairs : sombres).push(t);
  });
  // l'écume de la crête : des griffes qui s'allongent vers le bas (un seul tracé)
  const griffes: string[] = [];
  for (let i = 0; i < 9; i += 1) {
    const t = Math.min(1, (i + r() * 0.8) / 9);
    const x = 98 + t * 118;
    const y = 18 + Math.pow(t, 2.2) * 32 - Math.sin(t * Math.PI) * 3;
    griffes.push(coin(x, y + 4 + r() * 5, x + r() * 3, y - 1, 3.4 + r() * 2.4));
  }
  return (
    <>
      <Defs noms={['ciel', 'mer', 'halo']} />
      <Ciel w={W} hz={HZ} />
      <Etoiles w={W} hauteur={HZ - 12} nombre={26} graine={31} />
      <Astre cx={266} cy={32} r={14} halo={84} graine={4} />
      <Nuage cx={64} cy={24} w={96} h={20} graine={3} />
      <Nuage cx={226} cy={14} w={66} h={13} graine={5} />
      <Lointain pts={sx([[-4, HZ + 1], [-4, 78], [26, 74], [50, 79], [78, HZ + 1]])} plan="loin" graine={4} amp={0.8} />
      <Mer w={W} hz={HZ} bas={H} densite={34} graine={13} />
      <Cretes w={W} hz={HZ} bas={H} nombre={7} graine={5} />
      {/* la vague : un mur d'eau, sa face éclairée à gauche, le creux sombre sous la lèvre, des touches, l'écume */}
      <path d="M6 118C32 52 92 8 154 14C192 18 216 34 218 54C198 46 182 58 188 88C150 78 98 82 68 118Z" fill={mer.base} stroke={mer.creux} strokeWidth={1.1} {...ROND} />
      <path d="M6 118C32 56 88 14 148 14C108 26 72 64 50 118Z" fill={mix(R.mer1, 66, R.mer2)} />
      <path d={clairs.join('')} fill={mix(R.ecume, 30, R.mer1)} />
      <path d={sombres.join('')} fill={mix(R.mer4, 30, R.mer3)} />
      <path d="M188 88C182 58 198 46 218 54C208 64 202 76 206 90Z" fill={mix(R.mer4, 68, R.mer3)} />
      <path d="M96 26C118 14 150 12 176 22C198 30 212 42 218 54" stroke={R.ecume} strokeWidth={4.6} strokeLinecap="round" fill={AUCUN} />
      <path d={griffes.join('')} fill={R.ecume} />
      <path d="M150 14C168 12 190 18 206 30" stroke={lighten(R.ecume, 40)} strokeWidth={2} strokeLinecap="round" fill={AUCUN} />
      <path d={tache(176, 20, 14, 5, r, 0.2, 7) + tache(204, 40, 11, 4.6, r, 0.2, 7) + tache(130, 16, 11, 4, r, 0.2, 7)} fill={R.ecume} />
      <path d={points([[96, 38], [214, 62], [222, 46], [168, 8], [206, 20], [226, 60], [120, 8], [74, 56], [226, 34], [190, 6]])} stroke={R.ecume} strokeWidth={3.2} strokeLinecap="round" fill={AUCUN} />
      {/* le ferry, devant : coque, pont blanc, hublots allumés, cheminée ; les passagers sur le pont (deuxième couche) */}
      <g transform="translate(238 98)">
        <ellipse cx={36} cy={21} rx={44} ry={4.2} fill={darken(R.mer3, 28)} />
        <path d="M-2 4H78L66 21H10Z" fill={R.mer4} stroke={traitDe(R.mer4)} strokeWidth={0.9} {...ROND} />
        <path d="M-2 4H30L24 21H10Z" fill={mix(R.mer3, 60, R.mer4)} />
        <path d="M0 8H77L73.6 12.6H3Z" fill={R.rouge} />
        <rect x={8} y={-12} width={60} height={16} rx={3} fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={0.9} />
        <rect x={9} y={-11} width={14} height={14} rx={2} fill={lighten(R.mur, 20)} />
        <rect x={54} y={-11} width={13} height={14} rx={2} fill={R.murOmbre} />
        <path d="M16 -5h5v5h-5ZM28 -5h5v5h-5ZM40 -5h5v5h-5ZM52 -5h5v5h-5Z" fill={R.lumiere} />
        <rect x={22} y={-24} width={32} height={12} rx={2.6} fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={0.9} />
        <rect x={33} y={-36} width={11} height={12} rx={2} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.9} />
        <rect x={33} y={-32} width={11} height={3.4} fill={R.lumiere} />
        {passagers ? <path d={[14, 25, 36, 48, 60].map((x) => passager(x, -25 + (x % 3))).join('')} fill={R.stylo} /> : null}
      </g>
      <VagueAvant x0={-12} x1={W + 12} y={142} bas={H + 4} />
    </>
  );
}

/**
 * La tablette d'Ulysse : une dalle d'argile gravée (rangées de coins, un bateau, un soleil spirale) sous la lampe d'un musée.
 * Le fond est sombre : la dalle, éclairée à gauche, est le sujet (R3).
 */
function Tablette({ passagers }: { passagers: boolean }) {
  const r = hasard(81);
  const mur = mix(R.mer4, 52, R.terre);
  const argile = tonsDe(mix(R.lumiere, 36, R.pierre));
  const plateau = mix(R.bois, 50, mur);
  const dessus = rugueux(sx([[50, 22], [120, 17], [200, 19], [266, 16], [272, 52], [268, 100], [200, 104], [120, 102], [54, 106], [48, 62]]), 2.4, r, { sub: 3 });
  const epaisseur = rugueux(sx([[50, 100], [120, 102], [200, 104], [268, 100], [272, 112], [200, 118], [120, 116], [52, 118]]), 1.4, r, { sub: 3 });
  // des coins (écriture cunéiforme) : une rangée = des signes de deux ou trois coins, sans aucune lettre
  const rangee = (y: number, x0: number, x1: number): string => {
    const d: string[] = [];
    let x = x0;
    while (x < x1) {
      const n = 2 + Math.floor(r() * 2);
      for (let k = 0; k < n; k += 1) d.push(coin(x + k * 3.2, y - 4 + k * 0.6, x + k * 3.2 + (r() - 0.5) * 2, y + 4 + k * 0.6, 2.8));
      d.push(coin(x - 1, y + 1, x + 5, y + 1.6, 2.4));
      x += 9 + r() * 6;
    }
    return d.join('');
  };
  return (
    <>
      <Defs noms={['halo', 'lueur']} />
      <rect width={W} height={H} fill={mur} />
      <path d={tache(60, 40, 120, 66, r, 0.05, 10)} fill={lighten(mur, 16)} />
      <path d={tache(70, 50, 74, 40, r, 0.05, 9)} fill={lighten(mur, 30)} />
      <path d={`M0 118H${W}V${H}H0Z`} fill={plateau} />
      <path d={`M0 118H${W}`} stroke={lighten(plateau, 22)} strokeWidth={2} fill={AUCUN} />
      <ellipse cx={162} cy={124} rx={118} ry={7} fill={darken(plateau, 30)} />
      {/* la dalle : l'épaisseur, la face (lumière à gauche, ombre à droite), les éclats du bord */}
      <path d={epaisseur} fill={argile.creux} stroke={argile.creux} strokeWidth={0.8} {...ROND} />
      <path d={dessus} fill={argile.base} stroke={argile.creux} strokeWidth={1.1} {...ROND} />
      <path d={rugueux(sx([[50, 22], [90, 19], [100, 60], [92, 104], [54, 106], [48, 62]]), 1.2, r, { sub: 2 })} fill={argile.clair} />
      <path d={rugueux(sx([[266, 16], [272, 52], [268, 100], [232, 103], [238, 56], [240, 18]]), 1.2, r, { sub: 2 })} fill={argile.ombre} />
      {/* les gravures : des coins en rangées, un bateau à voile carrée, un soleil spirale */}
      <g fill={argile.creux}>
        <path d={rangee(34, 64, 196)} />
        <path d={rangee(48, 70, 188)} />
        <path d={rangee(62, 64, 176)} />
      </g>
      <g fill={AUCUN} stroke={argile.creux} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M204 86Q214 98 262 86L258 80Q232 88 208 80Z" fill={argile.creux} />
        <path d="M232 82V56M232 58h14v16h-14Z" />
        <path d="M206 98q8-4 16 0t16 0t16 0" />
        <path d="M224 38a9 9 0 1 0 13 5M227.6 38.6a4.4 4.4 0 1 1 5 3" />
      </g>
      {passagers ? (
        <g fill={AUCUN} stroke={argile.creux} strokeWidth={2} strokeLinecap="round">
          <path d="M216 80v-8M226 80v-8M240 80v-8M252 80v-8" />
          <path d={points([[216, 69], [226, 69], [240, 69], [252, 69]])} strokeWidth={4} />
        </g>
      ) : null}
      <Fin niveau={2}>
        <path d="M56 28l5 3M266 70l-5 3M64 98l5-2M250 24l5 3" stroke={argile.creux} strokeWidth={1.2} strokeLinecap="round" fill={AUCUN} />
      </Fin>
      {/* la lampe d'étude (en haut à gauche) : le seul point chaud ; sa lumière tombe sur la dalle */}
      <path d="M22 0V10" stroke={R.metal} strokeWidth={2} fill={AUCUN} />
      <path d="M8 24Q10 9 26 9Q42 9 44 24Z" fill={R.u3} stroke={traitDe(R.u3)} strokeWidth={0.9} />
      <path d="M8 24Q10 9 26 9L22 24Z" fill={lighten(R.u3, 30)} />
      <ellipse cx={26} cy={24} rx={16} ry={3.4} fill={R.lumiere} />
      <circle cx={26} cy={27} r={4} fill={R.lueur} />
      <Lueur cx={28} cy={32} r={64} />
      {/* une fiche blanche, sans un mot, devant la dalle */}
      <rect x={226} y={126} width={44} height={19} rx={1.6} fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} transform="rotate(-2 248 135)" />
      <path d="M232 134h22M232 140h14" stroke={mix(R.trait, 42, R.feuille)} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} transform="rotate(-2 248 135)" />
    </>
  );
}

export function DecorFaux({ scene, passagers = false, className }: { scene: 'vague' | 'tablette'; passagers?: boolean; className?: string }) {
  const peinture = scene === 'vague'
    ? (passagers ? 'vague-passagers' : 'vague')
    : (passagers ? 'tablette-marins' : 'tablette');
  return (
    <Decor kind="vignette" viewBox={`0 0 ${W} ${H}`} className={cn('block h-auto w-full', className)} data={{ 'data-scene': scene }}>
      {scene === 'vague' ? <Vague passagers={passagers} /> : <Tablette passagers={passagers} />}
      <image href={`/illustrations/gouache-v1/hp-${peinture}.webp`} width={W} height={H} preserveAspectRatio="none" />
      {scene === 'vague' && <rect className="il-n" width={W} height={H} fill={R.mer4} opacity={.24} pointerEvents="none" />}
    </Decor>
  );
}
