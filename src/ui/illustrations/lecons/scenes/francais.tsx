/**
 * La scène de français : l'île-bibliothèque. Une tour de livres empilés qui sert de phare (la lanterne s'allume la nuit), une
 * grande plume plantée dans un encrier-rocher, un bateau aux voiles-pages, des rouleaux de parchemin sur la plage et des pages
 * qui s'envolent. Le bleu de la matière (`--il-mat`) est celui des reliures.
 *
 * Besoin : `Defs noms={['faisceau']}` (déclaré ici), `lueur` (déclaré par la vignette).
 */

import { Defs, f, Faisceaux, fenetres, Fin, hasard, Lueur, mix, Nuit, polygone, type Pt, R, rugueux } from '../../atelier';
import { type SceneProps } from './geometrie';

const papier = mix(R.mat, 8, R.mur);
const papierOmbre = mix(R.murOmbre, 55, papier);
const encre = mix(R.mat, 22, R.encre);
const sable = mix(R.lueur, 30, R.terre);

/** Les reliures : des teintes de la bibliothèque (le bleu de la matière domine, du rouge, de l'ocre, du vert). */
const RELIURES: readonly string[] = [
  mix(R.rougeOmbre, 70, R.rouge),
  R.mat,
  mix(R.lumiere, 58, R.terre),
  mix(R.vert, 80, R.mat),
  mix(R.mat, 60, R.mur),
  R.rouge,
  mix(R.mat, 70, R.encre),
  mix(R.vert, 70, R.terre),
];

/** La tour de livres : onze livres à plat, de plus en plus étroits, un peu décalés. Centrée en x = 0, le pied en y = 0. */
function TourDeLivres() {
  const r = hasard(23);
  const livres = Array.from({ length: 9 }, (_, i) => {
    const h = 8 + (i % 3) * 1.3;
    const w = 64 - i * 3.3;
    const dx = i === 0 ? 0 : r.soft() * 3.2;
    return { w, h, dx, c: RELIURES[i % RELIURES.length], pages: i % 3 === 1 };
  });
  let y = 0;
  const rects: Array<{ x: number; y: number; w: number; h: number; c: string; pages: boolean }> = [];
  for (const l of livres) {
    y -= l.h;
    rects.push({ x: -l.w / 2 + l.dx, y, w: l.w, h: l.h, c: l.c, pages: l.pages });
  }
  const haut = y;
  const clairs = rects.filter((b) => !b.pages).map((b) => `M${f(b.x)} ${f(b.y)}h${f(b.w * 0.14)}v${f(b.h)}h${f(-b.w * 0.14)}Z`).join('');
  const sombres = rects.map((b) => `M${f(b.x + b.w * 0.82)} ${f(b.y)}h${f(b.w * 0.18)}v${f(b.h)}h${f(-b.w * 0.18)}Z`).join('');
  const bandes = rects
    .filter((b) => !b.pages)
    .map((b) => `M${f(b.x + b.w * 0.2)} ${f(b.y)}h1.6v${f(b.h)}h-1.6ZM${f(b.x + b.w * 0.74)} ${f(b.y)}h1.6v${f(b.h)}h-1.6Z`)
    .join('');
  const etiquettes = rects
    .filter((b) => !b.pages)
    .map((b) => `M${f(b.x + b.w * 0.34)} ${f(b.y + b.h * 0.28)}h${f(b.w * 0.26)}v${f(b.h * 0.44)}h${f(-b.w * 0.26)}Z`)
    .join('');
  const feuillets = rects
    .filter((b) => b.pages)
    .map((b) => `M${f(b.x + 3)} ${f(b.y + b.h * 0.34)}H${f(b.x + b.w - 3)}M${f(b.x + 3)} ${f(b.y + b.h * 0.64)}H${f(b.x + b.w - 3)}`)
    .join('');
  const tranches = rects
    .filter((b) => b.pages)
    .map((b) => `M${f(b.x)} ${f(b.y + 0.5)}h${f(b.w)}M${f(b.x)} ${f(b.y + b.h - 0.5)}h${f(b.w)}`)
    .join('');
  return (
    <g>
      {rects.map((b, i) => (
        <rect key={i} x={f(b.x)} y={f(b.y)} width={f(b.w)} height={f(b.h)} rx={1.2} fill={b.pages ? papier : b.c} />
      ))}
      <path d={clairs} fill={mix(R.lueur, 26, R.mur)} opacity={0.34} />
      <path d={sombres} fill={mix(R.encre, 36, R.rocheOmbre)} opacity={0.38} />
      <path d={bandes} fill={mix(R.lumiere, 80, R.terre)} />
      <path d={etiquettes} fill={mix(R.mur, 80, R.lumiere)} />
      <Fin niveau={2}>
        <path d={feuillets} stroke={papierOmbre} strokeWidth={0.9} fill="none" />
        <path d={tranches} stroke={mix(R.encre, 60, R.rocheOmbre)} strokeWidth={1} fill="none" />
      </Fin>
      {/* les fenêtres : percées dans la reliure, allumées la nuit */}
      <path d={fenetres([[-4, -22.5, 3.4, 4.6], [3, -22.5, 3.4, 4.6], [-3.4, -53, 3.4, 4.6], [3.6, -53, 3.4, 4.6]])} fill={encre} />
      <Nuit>
        <path d={fenetres([[-4, -22.5, 3.4, 4.6], [3, -22.5, 3.4, 4.6], [-3.4, -53, 3.4, 4.6], [3.6, -53, 3.4, 4.6]])} fill={R.lumiere} />
      </Nuit>
      <TeteDeTour y={haut} />
    </g>
  );
}

/** La lanterne au sommet de la tour : galerie, verre allumé, toit, fanion à l'accent ; faisceaux et lueur (plus forts la nuit). */
function TeteDeTour({ y }: { y: number }) {
  return (
    <g transform={`translate(0 ${f(y)})`}>
      <rect x={-18} y={-3.2} width={36} height={3.6} rx={1.4} fill={R.metal} />
      <path d="M-16.6 -7H16.6" stroke={R.metal} strokeWidth={4.4} strokeDasharray="1.2 2.4" fill="none" />
      <rect x={-8} y={-22} width={16} height={15} rx={1.6} fill={R.lumiere} />
      <rect x={-4.6} y={-19} width={5} height={9} rx={1.6} fill={R.lueur} />
      <path d="M-2.6 -22V-7M2.6 -22V-7" stroke={R.metal} strokeWidth={1.1} fill="none" />
      <path d="M-11 -22Q0 -35 11 -22Z" fill={R.rougeOmbre} />
      <g data-role="fanion">
        <path d="M0 -33V-44" stroke={R.metal} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        <path d="M0.4 -44L13 -40L0.4 -36Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>
      <g transform="translate(0 -14.5)">
        <Faisceaux longueur={150} demi={12} />
        <Lueur r={32} />
      </g>
    </g>
  );
}

/** La grande plume, plantée dans l'encrier-rocher : une tige, deux barbes (lumière, ombre) aux bords dentés, le tuyau nu. */
function Plume({ x, y }: { x: number; y: number }) {
  const bas: Pt = [x, y];
  const haut: Pt = [x + 30, y - 98];
  const n = 26;
  const dx = haut[0] - bas[0];
  const dy = haut[1] - bas[1];
  const long = Math.hypot(dx, dy);
  const nx = -dy / long;
  const ny = dx / long;
  const P = (t: number): Pt => [bas[0] + dx * t, bas[1] + dy * t - 0];
  const demi = (t: number): number => (t < 0.18 ? 0 : 16 * Math.pow(Math.max(0, Math.sin(((t - 0.18) / 0.82) * Math.PI)), 0.7) * (1 - 0.1 * t));
  const bord = (cote: 1 | -1): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const scie = i % 2 === 0 ? 1 : 0.84;
      const w = demi(t) * scie * (cote === 1 ? 1 : 0.94);
      const p = P(t);
      return [p[0] + nx * w * cote, p[1] + ny * w * cote] as Pt;
    });
  const axe = Array.from({ length: n + 1 }, (_, i) => P(i / n));
  const gauche = [...axe.slice(5), ...bord(-1).slice(5).reverse()];
  const droite = [...axe.slice(5), ...bord(1).slice(5).reverse()];
  const barbes = Array.from({ length: 9 }, (_, i) => {
    const t = 0.26 + i * 0.07;
    const p = P(t);
    const w = demi(t);
    return `M${f(p[0])} ${f(p[1])}L${f(p[0] - nx * w * 0.9 + dx * 0.012 * 9)} ${f(p[1] - ny * w * 0.9 - 4)}M${f(p[0])} ${f(p[1])}L${f(p[0] + nx * w * 0.9 + dx * 0.012 * 9)} ${f(p[1] + ny * w * 0.9 - 4)}`;
  }).join('');
  return (
    <g>
      <path d={polygone(gauche)} fill={mix(R.mur, 90, R.mat)} stroke={mix(R.mat, 50, R.encre)} strokeWidth={0.9} strokeLinejoin="round" />
      <path d={polygone(droite)} fill={mix(R.mat, 46, R.mur)} stroke={mix(R.mat, 50, R.encre)} strokeWidth={0.9} strokeLinejoin="round" />
      <Fin niveau={2}>
        <path d={barbes} stroke={papierOmbre} strokeWidth={0.8} strokeLinecap="round" fill="none" />
      </Fin>
      <path d={`M${f(axe[3][0])} ${f(axe[3][1])}L${f(axe[n - 2][0])} ${f(axe[n - 2][1])}`} stroke={mix(R.murOmbre, 70, R.metal)} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      <path d={`M${f(bas[0])} ${f(bas[1])}L${f(axe[5][0])} ${f(axe[5][1])}`} stroke={mix(R.murOmbre, 60, papier)} strokeWidth={2.6} strokeLinecap="round" fill="none" />
    </g>
  );
}

/** L'encrier-rocher : un rocher en forme d'encrier (panse, col, lèvre), sa surface d'encre et un reflet. */
function Encrier({ x, y }: { x: number; y: number }) {
  const r = hasard(31);
  const corps: readonly Pt[] = [[-21, 0], [-23, -8], [-17, -17], [-9, -21], [-8, -26], [8, -26], [9, -21], [17, -17], [23, -8], [21, 0], [8, 4], [-8, 4]];
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={2} cy={4} rx={28} ry={4.4} fill={mix(R.rocheOmbre, 40, sable)} />
      <path d={rugueux(corps, 0.9, r, { sub: 2 })} fill={mix(encre, 50, R.rocheOmbre)} stroke={mix(R.encre, 50, R.rocheOmbre)} strokeWidth={0.8} strokeLinejoin="round" />
      <path d={rugueux([[-21, 0], [-23, -8], [-17, -17], [-9, -21], [-8, -26], [-4, -26], [-6, -18], [-13, -12], [-15, -4]], 0.7, r, { sub: 1 })} fill={mix(R.mat, 30, R.rocheClair)} />
      <ellipse cx={0} cy={-26} rx={9} ry={2.6} fill={R.encre} />
      <path d="M-5 -26.6Q-2.4 -28.2 0 -27.4" stroke={mix(R.lueur, 60, R.mat)} strokeWidth={0.9} strokeLinecap="round" fill="none" />
    </g>
  );
}

/** Le bateau aux voiles-pages : une coque sombre, une page en grand-voile (coin plié, lignes écrites), une plus petite. */
function BateauPages({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={10} rx={21} ry={3.4} fill={mix(R.mer4, 40, R.mer2)} />
      <path d="M-22 -2Q-20 6 -8 7H15Q25 5 29 -6L22 -4Q12 -3 -4 -3Z" fill={mix(R.mat, 50, R.rougeOmbre)} />
      <path d="M-21 -2L29 -6L28 -3L-20 0Z" fill={R.mur} />
      <path d="M2 -3V-46" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      <path d="M-15 -6V-30H0V-6Q-7 -3 -15 -6Z" fill={papier} stroke={papierOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M4 -6V-44H22L24 -42V-10Q14 -3 4 -6Z" fill={papier} stroke={papierOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M22 -44L24 -42H22Z" fill={papierOmbre} />
      <path d="M16.6 -44V-38.4H24" fill={mix(R.murOmbre, 60, papier)} stroke={papierOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      <Fin>
        <path d="M-12 -24Q-8 -26 -3 -24M-12 -19Q-8 -21 -3 -19M-12 -14Q-9 -15.4 -5 -14M7 -34Q12 -36 18 -34M7 -29Q13 -31 21 -29M7 -24Q12 -26 20 -24M7 -19Q11 -21 17 -19" stroke={encre} strokeWidth={1} strokeLinecap="round" fill="none" opacity={0.7} />
      </Fin>
    </g>
  );
}

/**
 * Un rouleau de parchemin couché sur la plage : un cylindre à deux valeurs (dessus éclairé, dessous dans l'ombre), le bout enroulé en
 * spirale, un ruban rouge noué autour, un coin de feuille qui s'en échappe. Autour de (0, 0) = centre.
 */
function Rouleau({ x, y }: { x: number; y: number }) {
  const contour = mix(R.encre, 30, papierOmbre);
  return (
    <g transform={`translate(${x} ${y}) rotate(-6)`}>
      <ellipse cx={2} cy={7} rx={21} ry={3} fill={mix(R.rocheOmbre, 34, sable)} />
      <path d="M14 3Q26 4 30 8Q22 8 14 7Z" fill={papier} stroke={contour} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M-14 -7H14V6H-14Z" fill={papier} stroke={contour} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M-14 0H14V6H-14Z" fill={papierOmbre} />
      <path d="M-14 -7H14V-4H-14Z" fill={mix(R.lueur, 30, papier)} />
      <ellipse cx={-14} cy={-0.5} rx={3.6} ry={6.5} fill={mix(R.murOmbre, 36, papier)} stroke={contour} strokeWidth={0.8} />
      <path d="M-14.8 -0.5Q-13.4 -4 -12.2 -0.5Q-13.4 2.6 -14.8 -0.5Z" fill="none" stroke={contour} strokeWidth={0.8} />
      <ellipse cx={14} cy={-0.5} rx={3.6} ry={6.5} fill={mix(R.lueur, 20, papier)} stroke={contour} strokeWidth={0.8} />
      <path d="M-3 -7.4H2V6.4H-3Z" fill={R.rouge} stroke={R.rougeOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M-0.4 -7L-3.4 -11.6M0.4 -7L3.6 -11" stroke={R.rougeOmbre} strokeWidth={1.2} strokeLinecap="round" fill="none" />
    </g>
  );
}

/** Des pages qui s'envolent : de petits quadrilatères de papier, inclinés (détail fin). */
function PagesVolantes() {
  const pages: ReadonlyArray<readonly [number, number, number]> = [[352, 52, -22], [492, 44, 18], [520, 84, -12], [330, 100, 12]];
  return (
    <Fin niveau={2}>
      {pages.map(([x, y, a], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
          <path d="M-6 -4L6 -5L5 5L-7 4Z" fill={papier} stroke={papierOmbre} strokeWidth={0.7} strokeLinejoin="round" />
          <path d="M-3.6 -1.6H3M-3.6 1H2" stroke={encre} strokeWidth={0.7} strokeLinecap="round" fill="none" opacity={0.6} />
        </g>
      ))}
    </Fin>
  );
}

/** La terre : une plage, un monticule d'herbe, des brins (détail moyen) ; cadre le coin bas à droite. */
function Terre() {
  const r = hasard(41);
  return (
    <g>
      <path d={rugueux([[290, 168], [320, 160], [360, 156], [420, 153], [480, 150], [540, 147], [540, 210], [290, 210]], 1.2, r, { sub: 3 })} fill={sable} />
      <path d={rugueux([[318, 170], [350, 160], [400, 155], [460, 151], [540, 148], [540, 186], [470, 184], [400, 182], [350, 184]], 1.4, r, { sub: 3 })} fill={mix(R.vert, 56, R.terre)} />
      <path d={rugueux([[430, 156], [470, 152], [540, 150], [540, 166], [470, 168], [430, 164]], 1, r, { sub: 2 })} fill={mix(R.vert, 80, R.terre)} />
      <path d={rugueux([[300, 192], [380, 186], [470, 188], [540, 184], [540, 210], [300, 210]], 1.2, r, { sub: 3 })} fill={mix(R.rocheOmbre, 26, sable)} />
      <Fin niveau={2}>
        <path d="M352 178l-2 -6M356 178l2 -7M388 174l-2 -6M392 174l2 -7M488 172l-2 -6M492 172l2 -7M512 170l-2 -6" stroke={R.vertOmbre} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      </Fin>
    </g>
  );
}

/** Une petite pile de livres sur la plage et un livre ouvert à plat. */
function Pile({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-13} y={-6} width={26} height={6} rx={1} fill={RELIURES[0]} />
      <rect x={-11} y={-12} width={22} height={6} rx={1} fill={RELIURES[3]} />
      <rect x={-9} y={-18} width={19} height={6} rx={1} fill={RELIURES[2]} />
      <path d="M-13 -6h26M-11 -12h22M-9 -18h19" stroke={mix(R.encre, 36, R.rocheOmbre)} strokeWidth={0.8} fill="none" opacity={0.5} />
      <path d="M8 -6V0M8 -12V-6M10 -18V-12" stroke={mix(R.encre, 36, R.rocheOmbre)} strokeWidth={4} fill="none" opacity={0.3} />
      {/* livre grand ouvert au sommet de la pile */}
      <path d="M0 -18Q-6 -22 -13 -20V-27Q-6 -29 0 -25Q6 -29 13 -27V-20Q6 -22 0 -18Z" fill={papier} stroke={papierOmbre} strokeWidth={0.8} strokeLinejoin="round" />
    </g>
  );
}

/** Le rocher de la tour : un pied de roche sombre sur lequel les livres reposent. */
function Pied({ x, y }: { x: number; y: number }) {
  const r = hasard(53);
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={rugueux([[-44, 6], [-40, -4], [-28, -9], [-6, -11], [20, -10], [38, -5], [46, 6], [30, 11], [-30, 11]], 1.1, r, { sub: 2 })} fill={R.rocheOmbre} />
      <path d={rugueux([[-40, 0], [-30, -7], [-8, -10], [4, -10], [-6, -2], [-24, 4]], 0.9, r, { sub: 1 })} fill={R.roche} />
      <path d={rugueux([[-40, 0], [-32, -6], [-20, -8], [-24, -1], [-34, 4]], 0.7, r, { sub: 1 })} fill={R.rocheClair} />
    </g>
  );
}

export function SceneFrancais({ fait }: SceneProps) {
  void fait;
  return (
    <g data-matiere="francais">
      <Defs noms={['faisceau']} />
      <BateauPages x={200} y={124} />
      <Terre />
      <Pied x={448} y={154} />
      <g transform="translate(448 150)">
        <TourDeLivres />
      </g>
      <PagesVolantes />
      <Pile x={308} y={184} />
      <Plume x={378} y={172} />
      <Encrier x={378} y={178} />
      <Rouleau x={420} y={188} />
    </g>
  );
}
