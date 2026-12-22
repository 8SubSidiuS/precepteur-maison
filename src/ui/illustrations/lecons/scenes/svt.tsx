/**
 * La scène de SVT : l'îlot vivant. Une grande pousse au sommet d'une colline d'herbe, un récif de corail vu à travers l'eau claire
 * d'un lagon (on voit le fond de sable, les coraux, les poissons), des feuilles géantes au premier plan, des algues, des coquillages
 * et une étoile de mer. Le vert de la matière (`--il-mat`) est celui des feuilles.
 *
 * La nuit : des lucioles autour de la pousse et des reflets lumineux dans le lagon (les seuls éléments qui changent).
 */

import { Fin, Frange, hasard, limbe, lisse, mix, Nuit, points, polygone, type Pt, R, rugueux, tache } from '../../atelier';
import { type SceneProps } from './geometrie';

const sable = mix(R.lueur, 30, R.terre);
/**
 * L'herbe et les feuilles : le vert de la matière (`R.mat`) mêlé au vert du décor (`R.vert`, qui suit le thème), la lumière en haut à
 * gauche (`R.lueur` : le soleil le jour, la lune la nuit), le noir dans l'ombre. Aucun jaune de soleil dans la nuit.
 */
const feuillage = mix(R.mat, 52, R.vert);
const vert = {
  clair: mix(R.lueur, 40, mix(R.mat, 60, R.vert)),
  base: feuillage,
  ombre: mix('black', 30, feuillage),
  creux: mix('black', 46, feuillage),
};
const contour = mix('black', 40, feuillage);

/** Le lagon : un liseré d'eau peu profonde (clair, verdi), une eau plus profonde (turquoise), le fond de sable qui affleure. */
const peuProfond = mix(R.mat, 22, mix(R.mer1, 56, R.ecume));
const profond = mix(R.mat, 34, mix(R.mer2, 60, R.mer1));
const fond = mix(sable, 36, profond);
/** Une couleur vue à travers l'eau : tirée un peu vers le turquoise du lagon (le lagon est peu profond, le fond se voit bien). */
const sousEau = (c: string, pct = 86) => mix(c, pct, profond);

/** Le récif : un corail branchu, un cerveau, une table, un éventail, des éponges-tubes, des poissons, de l'herbe de mer. */
function Recif() {
  const r = hasard(61);
  const bord: readonly Pt[] = [[216, 146], [230, 130], [258, 122], [294, 120], [326, 126], [348, 138], [346, 156], [318, 167], [268, 169], [234, 163]];
  const dedans: readonly Pt[] = [[228, 146], [242, 134], [266, 128], [296, 127], [322, 133], [338, 143], [330, 157], [300, 163], [266, 163], [240, 157]];
  const orange = mix(R.rouge, 58, R.lumiere);
  const rose = mix(R.rougeClair, 62, R.mur);
  const violet = mix(R.rouge, 30, mix(R.mat, 58, R.mer3));
  const jaune = mix(R.lumiere, 76, R.terre);
  return (
    <g data-role="recif">
      <path d={rugueux(bord, 1.2, r, { sub: 2 })} fill={peuProfond} />
      <path d={rugueux(dedans, 1.2, r, { sub: 2 })} fill={profond} />
      <path d={rugueux([[240, 156], [262, 150], [300, 152], [330, 150], [326, 158], [300, 163], [266, 163]], 1, r, { sub: 2 })} fill={fond} />
      {/* l'herbe de mer */}
      <path d="M234 156Q236 148 233 142M240 158Q243 150 241 144M326 156Q324 148 328 143M332 154Q331 148 335 144" stroke={sousEau(vert.base, 80)} strokeWidth={2} strokeLinecap="round" fill="none" />
      {/* le corail branchu (orange) */}
      <path d="M250 161V150M250 154L243 145M250 154L257 146M243 145L240 138M243 145L246 139M257 146L255 139M257 146L261 140" stroke={sousEau(orange)} strokeWidth={3.6} strokeLinecap="round" fill="none" />
      {/* le cerveau (rose) */}
      <path d={tache(278, 156, 12, 7.4, r, 0.05, 9)} fill={sousEau(rose)} />
      <path d={tache(277, 154.4, 8.6, 4.2, r, 0.05, 8)} fill={sousEau(mix(R.lueur, 30, rose))} />
      <path d="M270 156Q273 152 276 156T283 156M272 159Q275 155 278 159T285 159" stroke={sousEau(mix(R.rougeOmbre, 36, rose), 76)} strokeWidth={1.1} strokeLinecap="round" fill="none" />
      {/* l'éponge-tube (jaune) */}
      <path d="M296 163V150Q296 147 299 147Q302 147 302 150V163ZM303 163V154Q303 151.4 305.6 151.4Q308 151.4 308 154V163Z" fill={sousEau(jaune)} />
      <path d="M297 149.4Q299 148 301 149.4M304 153Q305.6 151.8 307.2 153" stroke={sousEau(mix(R.lueur, 50, jaune), 90)} strokeWidth={1} strokeLinecap="round" fill="none" />
      {/* la table (violette) */}
      <path d="M322 164V154" stroke={sousEau(mix(violet, 70, R.rocheOmbre), 70)} strokeWidth={4} strokeLinecap="round" fill="none" />
      <path d={tache(322, 152, 16, 5.4, r, 0.05, 9)} fill={sousEau(violet)} />
      <path d={tache(321, 150.6, 11, 2.8, r, 0.05, 8)} fill={sousEau(mix(R.lueur, 28, violet))} />
      <Fin niveau={2}>
        {/* l'éventail de mer et des ondes de lumière */}
        <path d="M312 163L305 146M312 163L309 144M312 163L313 143M312 163L317 145M312 163L320 148" stroke={sousEau(mix(R.rouge, 60, R.mer3), 80)} strokeWidth={0.9} strokeLinecap="round" fill="none" />
        <path d="M238 138Q250 134 262 138M282 132Q296 128 312 132M310 142Q322 140 332 146" stroke={mix(R.ecume, 64, profond)} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      </Fin>
      {/* trois poissons */}
      <g fill={R.lumiere}>
        <path d="M262 136q6 -4 10.4 0q-4.4 4 -10.4 0ZM272.4 136l4.4 -3.4v6.8Z" />
        <path d="M290 142q4.6 -3.2 8.4 0q-4 3.2 -8.4 0ZM298.4 142l3.8 -2.8v5.6Z" />
        <path d="M244 150q4 -2.8 7 0q-3.4 2.8 -7 0ZM251 150l3.2 -2.4v4.8Z" fill={R.rougeClair} />
      </g>
      <Nuit>
        <path d={points([[254, 134], [274, 132], [302, 138], [326, 144], [286, 150], [246, 146]])} stroke={R.lueur} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      </Nuit>
    </g>
  );
}

/** Une touffe de fougères : trois frondes en éventail (des limbes étroits). Autour de (0, 0) = pied. */
function Fougere({ x, y, s }: { x: number; y: number; s: number }) {
  const frondes: ReadonlyArray<readonly [number, number, number]> = [[-15, -17, -5], [1, -23, 0], [16, -16, 5]];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {frondes.map(([dx, dy, c], i) => {
        const l = limbe([0, 0], [dx, dy], 5.4, { courbe: c, n: 10 });
        return (
          <g key={i}>
            <path d={polygone(l.gauche)} fill={vert.clair} stroke={contour} strokeWidth={0.7} strokeLinejoin="round" />
            <path d={polygone(l.droite)} fill={vert.ombre} stroke={contour} strokeWidth={0.7} strokeLinejoin="round" />
          </g>
        );
      })}
    </g>
  );
}

/** La colline : un dôme d'herbe qui se découpe sur le ciel (trois valeurs), des fougères, des fleurs, un fanion ; la plage et l'écume au pied. */
function Colline() {
  const r = hasard(67);
  const corps: readonly Pt[] = [[330, 166], [344, 148], [366, 126], [394, 104], [424, 90], [452, 84], [480, 88], [506, 100], [528, 118], [540, 132], [540, 168], [330, 170]];
  return (
    <g data-role="colline">
      <path d={rugueux([[322, 170], [346, 162], [400, 158], [470, 156], [540, 154], [540, 182], [322, 182]], 1.2, r, { sub: 3 })} fill={sable} />
      <path d={rugueux(corps, 1.3, r, { sub: 3 })} fill={vert.base} />
      <path d={rugueux([[330, 166], [344, 148], [366, 126], [394, 104], [424, 90], [452, 84], [440, 100], [420, 118], [394, 138], [364, 156], [340, 168]], 1, r, { sub: 2 })} fill={vert.clair} />
      <path d={rugueux([[480, 88], [506, 100], [528, 118], [540, 132], [540, 168], [514, 164], [494, 136], [476, 104]], 1, r, { sub: 2 })} fill={vert.ombre} />
      <Palmier x={376} y={150} />
      <Fougere x={418} y={124} s={0.85} />
      <Fougere x={492} y={132} s={0.95} />
      <Fin niveau={2}>
        <path d="M352 150l-2 -5M356 150l2 -6M384 134l-2 -5M388 134l2 -6M440 108l-2 -5M444 108l2 -6M470 112l-2 -5M474 112l2 -6" stroke={vert.ombre} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        <path d="M398 142h.01M404 148h.01M380 144h.01M430 118h.01" stroke={R.rougeClair} strokeWidth={3} strokeLinecap="round" fill="none" />
      </Fin>
      <Frange x1={324} x2={430} y={169} amp={3} graine={3} />
      <g data-role="fanion">
        <path d="M394 108V91" stroke={R.metal} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        <path d="M394.4 91L407 95.4L394.4 100Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>
    </g>
  );
}

/** Un palmier : un tronc courbe, une couronne de six palmes (limbes étroits, lumière à gauche, ombre à droite). Autour de (0, 0) = pied. */
function Palmier({ x, y }: { x: number; y: number }) {
  const palmes: ReadonlyArray<readonly [number, number, number]> = [[-31, -2, 6], [-23, -20, 4], [-4, -27, -2], [17, -22, -5], [31, -4, -6], [20, 8, -7]];
  return (
    <g data-role="palmier" transform={`translate(${x} ${y})`}>
      <path d="M2 0C-2 -14 -4 -26 -8 -40" fill="none" stroke={mix(R.rocheOmbre, 60, R.terre)} strokeWidth={4.4} strokeLinecap="round" />
      <path d="M0.4 0C-3 -14 -5 -26 -9.2 -40" fill="none" stroke={mix(R.lueur, 26, R.terre)} strokeWidth={1.3} strokeLinecap="round" />
      <g transform="translate(-8 -41)">
        {palmes.map(([dx, dy, c], i) => {
          const l = limbe([0, 0], [dx, dy], 5.6, { courbe: c, n: 10 });
          return (
            <g key={i}>
              <path d={polygone(l.gauche)} fill={vert.clair} stroke={contour} strokeWidth={0.7} strokeLinejoin="round" />
              <path d={polygone(l.droite)} fill={vert.ombre} stroke={contour} strokeWidth={0.7} strokeLinejoin="round" />
            </g>
          );
        })}
        <circle cx={0} cy={0.6} r={2.2} fill={mix(R.rocheOmbre, 50, R.terre)} />
      </g>
    </g>
  );
}

/** Un limbe en deux demi-feuilles (lumière à gauche, ombre à droite), sa nervure, son contour fin. */
function Limbe({ bas, haut, demi, courbe, clair = vert.clair, ombre = vert.base, pic = 0.8 }: { bas: Pt; haut: Pt; demi: number; courbe: number; clair?: string; ombre?: string; pic?: number }) {
  const l = limbe(bas, haut, demi, { courbe, pic });
  return (
    <g>
      <path d={polygone(l.gauche)} fill={clair} stroke={contour} strokeWidth={0.9} strokeLinejoin="round" />
      <path d={polygone(l.droite)} fill={ombre} stroke={contour} strokeWidth={0.9} strokeLinejoin="round" />
      <path d={lisse(l.axe, false)} stroke={vert.creux} strokeWidth={1.1} strokeLinecap="round" fill="none" />
    </g>
  );
}

/** La grande pousse : racines visibles dans la terre, tige courbe, deux cotylédons, un bourgeon ; la nuit, des lucioles. */
function Pousse() {
  return (
    <g data-role="pousse" transform="translate(452 88) scale(0.86)">
      <ellipse cx={0} cy={4} rx={18} ry={5} fill={mix(R.terre, 78, R.rocheOmbre)} />
      <path d="M0 2Q-6 9 -14 14M0 3Q1 11 -3 17M0 2Q7 9 15 13" fill="none" stroke={mix(R.lueur, 45, R.terre)} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M0 2C-3 -14 4 -30 0 -52" fill="none" stroke={vert.ombre} strokeWidth={5.4} strokeLinecap="round" />
      <path d="M-1.4 0C-4 -14 2.6 -30 -1.4 -50" fill="none" stroke={vert.clair} strokeWidth={1.5} strokeLinecap="round" />
      <Limbe bas={[0, -52]} haut={[-58, -64]} demi={19} courbe={-9} />
      <Limbe bas={[0, -52]} haut={[56, -66]} demi={18} courbe={9} clair={vert.base} ombre={vert.ombre} />
      <Limbe bas={[0, -52]} haut={[3, -94]} demi={11} courbe={4} clair={mix(R.lueur, 24, vert.clair)} ombre={vert.clair} />
      <Nuit>
        <path d={points([[-30, -30], [32, -34], [-14, -78], [24, -86], [-44, -52], [48, -52]])} stroke={R.lueur} strokeWidth={2.8} strokeLinecap="round" fill="none" />
      </Nuit>
    </g>
  );
}

/** Les feuilles géantes, au premier plan à droite : deux limbes en arc, leurs nervures. Claires, pour se détacher de l'ombre de la colline. */
function FeuillesGeantes() {
  return (
    <g data-role="feuilles-geantes">
      <Limbe bas={[506, 186]} haut={[480, 112]} demi={17} courbe={-14} pic={0.7} clair={mix(R.lueur, 18, vert.clair)} ombre={vert.clair} />
      <Limbe bas={[514, 188]} haut={[530, 128]} demi={13} courbe={8} pic={0.7} clair={vert.clair} ombre={vert.base} />
      <Fin niveau={2}>
        <path d="M498 156L487 148M495 140L484 130M492 124L484 118M520 156L528 148M523 144L530 138" stroke={vert.ombre} strokeWidth={0.9} strokeLinecap="round" fill="none" />
      </Fin>
    </g>
  );
}

/** Un coquillage (peigne : un éventail strié), un bigorneau, une étoile de mer, des algues : le premier plan de sable. */
function Plage() {
  const r = hasard(71);
  const etoile: Pt[] = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 === 0 ? 9 : 3.8;
    return [Math.cos(a) * k, Math.sin(a) * k];
  });
  const coquille = mix(R.rougeOmbre, 40, R.terre);
  return (
    <g data-role="plage">
      <path d={rugueux([[290, 186], [340, 180], [420, 182], [500, 180], [540, 178], [540, 210], [290, 210]], 1.2, r, { sub: 3 })} fill={mix(R.rocheOmbre, 26, sable)} />
      <g transform="translate(372 192)">
        <path d="M-10 0Q-12 -11 0 -14.4Q12 -11 10 0Q0 3.4 -10 0Z" fill={mix(R.rougeClair, 60, R.mur)} stroke={coquille} strokeWidth={0.8} strokeLinejoin="round" />
        <path d="M-5.6 -1L-3.4 -12M0 0V-13.4M5.6 -1L3.4 -12" stroke={coquille} strokeWidth={0.8} strokeLinecap="round" fill="none" />
        <path d="M-3.4 2.8h6.8v2.2h-6.8Z" fill={coquille} />
      </g>
      <g transform="translate(420 193)">
        <path d="M-9 0Q-9 -7 -2 -8Q5 -8 7 -2Q9 0 9 2Q0 4.6 -9 0Z" fill={mix(R.mur, 70, R.terre)} stroke={mix(R.terre, 60, R.rocheOmbre)} strokeWidth={0.8} strokeLinejoin="round" />
        <path d="M-6 -2.4Q0 -6 5 -2.4M-6 1Q0 -1.8 7 0.4" stroke={mix(R.terre, 60, R.rocheOmbre)} strokeWidth={0.8} strokeLinecap="round" fill="none" />
      </g>
      <g transform="translate(332 190) rotate(-12)">
        <path d={polygone(etoile)} fill={R.rougeClair} stroke={R.rougeOmbre} strokeWidth={0.8} strokeLinejoin="round" />
      </g>
      <path d="M452 194Q456 182 450 172M458 196Q466 184 464 170M464 195Q472 186 476 176" fill="none" stroke={vert.ombre} strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

export function SceneSvt({ fait }: SceneProps) {
  void fait;
  return (
    <g data-matiere="svt">
      <Recif />
      <Colline />
      <Pousse />
      <Plage />
      <FeuillesGeantes />
    </g>
  );
}
