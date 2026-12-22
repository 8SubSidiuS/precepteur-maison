/**
 * Les pièces de Cap que plusieurs dessins se partagent : le pouce levé, la nageoire d'une patte arrière (la loutre qui dort sur le dos),
 * l'écharpe dans le repère « cou » et la bulle d'astronaute dans le repère « tête ». Promues dans le kit depuis `mascotte/Navigateur.tsx` et
 * `carnet/cosmetics.tsx` (rangement d'intégration, 2026-10-21), avec leurs données (`NAV`, `NAV_DORT`).
 *
 * Tout est en rôles et en aplats opaques ; chaque pièce est cernée de la teinte d'ombre de sa couleur (R5, R7).
 */

import { etincelle, f, lisse, points, type Pt } from '../geometrie';
import { darken, mix, R } from '../palette';
import { NAV, NAV_DORT } from './formes';
import { bords, ellipse, PELAGE } from './pelage';

/**
 * Le pelage de la tête : un dégradé de valeur DOUX, du pelage sombre du crâne (en haut et sur les côtés) au visage clair (au centre,
 * autour du museau). Les lignes d'égale valeur sont des arcs qui suivent le dôme de la tête : pas de bord, pas de pointe médiane. Avant
 * (QA-05) un zigzag net coupait le haut du front et se lisait comme une frange, une « coupe au bol ». UN seul dégradé radial partagé par
 * la tête (budget mascotte : 4 au plus), en rôles ; à remplir en `fill="url(#id)"` sur la silhouette de la tête (repère du Navigateur :
 * centre (60, 35), museau (60, 44)). `id` : un identifiant propre au dessin.
 */
export function FrontDegrade({ id }: { id: string }) {
  return (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="60" cy="50" r="34" gradientTransform="translate(60 50) scale(1.5 1) translate(-60 -50)">
      <stop offset="0" stopColor={R.pelageVisage} />
      <stop offset="0.48" stopColor={R.pelageVisage} />
      <stop offset="0.78" stopColor={mix(R.pelage, 50, R.pelageVisage)} />
      <stop offset="1" stopColor={R.pelage} />
    </radialGradient>
  );
}

/** Le poing et le pouce levé : un poing rond, un pouce court et épais. Jamais un doigt isolé. */
export function PouceLeve() {
  return (
    <g>
      <ellipse {...ellipse(NAV.poingPouce)} fill={PELAGE.base} {...bords()} />
      <path d={NAV.pouce} fill={PELAGE.base} stroke={PELAGE.contour} strokeWidth={0.95} strokeLinejoin="round" strokeLinecap="round" />
      <path d={NAV.doigtsPouce} fill="none" stroke={PELAGE.contour} strokeWidth={0.8} strokeLinecap="round" />
    </g>
  );
}

/**
 * Une patte arrière en nageoire (la loutre qui flotte sur le dos) : large en haut, étroite à la base, deux traits de doigts palmés.
 * `e` = `[x, y, rotation]` : la base de la nageoire et son inclinaison en degrés (`NAV_DORT.piedA`, `NAV_DORT.piedB`).
 */
export function Nageoire({ e }: { e: readonly number[] }) {
  return (
    <g transform={`translate(${e[0]} ${e[1]}) rotate(${e[2]})`}>
      <path d={NAV_DORT.nageoire} fill={PELAGE.ombre} {...bords()} />
      <path d={NAV_DORT.nageoireDoigts} fill="none" stroke={PELAGE.contour} strokeWidth={0.8} strokeLinecap="round" />
    </g>
  );
}

/** Le motif peint sur l'écharpe (ou sur l'anneau du Hublot) : un extra du carnet, au palier de 4 tampons (Tome 14, C-01, K6). */
export type MotifEcharpe = 'aucune' | 'rayures' | 'pois' | 'vagues' | 'etoiles';

/** Le motif se peint en crème : la couleur de l'enfant mêlée de blanc, donc toujours plus claire qu'elle, de jour comme de nuit. */
const creme = (couleur: string): string => mix('white', 68, couleur);

/** Le centre de la bande à t (0 à 1), et sa normale unitaire : la bande est la courbe `M-23.6 3.3 Q0 17.5 23.6 3.3`. */
function surBande(t: number): { p: Pt; n: Pt } {
  const x = 23.6 * (2 * t - 1);
  const y = 3.3 * ((1 - t) ** 2 + t ** 2) + 35 * t * (1 - t);
  const dy = 28.4 - 56.8 * t;
  const long = Math.hypot(47.2, dy);
  return { p: [x, y], n: [-dy / long, 47.2 / long] };
}

/** Les vagues le long de la bande : une ligne qui ondule de part et d'autre du centre (cinq ondes). */
const VAGUES_BANDE = lisse(
  Array.from({ length: 41 }, (_, i): Pt => {
    const t = 0.02 + (i / 40) * 0.96;
    const { p, n } = surBande(t);
    const a = 2.6 * Math.sin(t * Math.PI * 2 * 5);
    return [p[0] + n[0] * a, p[1] + n[1] * a];
  })
);

/** Le bout qui pend est un peu de travers : ses bords à la hauteur y. */
const bordGauche = (y: number): number => -17.2 + (y - 13.2) * (-2.2 / 13.8);
const bordDroit = (y: number): number => -8.4 + (y - 14.8) * (-1.2 / 12.2);

/**
 * Le motif d'une écharpe, peint EN CRÈME par-dessus la couleur, sur la bande et sur le bout qui pend. Chacun tient en 2 éléments (le
 * budget de Cap habillé : 140). Rayures : des bandes en travers (un trait pointillé à bouts droits). Pois : une rangée de ronds (un trait
 * pointillé à bouts ronds). Vagues : une ligne qui ondule. Étoiles : des étincelles à quatre branches.
 */
function MotifBande({ motif, band, base }: { motif: Exclude<MotifEcharpe, 'aucune'>; band: string; base: string }) {
  const teinteMotif = creme(base);
  switch (motif) {
    case 'rayures': {
      const rang = (y: number) => `M${f(bordGauche(y) + 0.6)} ${f(y)}L${f(bordDroit(y + 1.6) - 0.6)} ${f(y + 1.6)}`;
      return (
        <g data-motif="rayures" fill="none" stroke={teinteMotif} strokeLinecap="butt">
          <path d={band} strokeWidth={11.6} strokeDasharray="3.4 4.6" strokeDashoffset={-1.2} />
          <path d={`${rang(17.4)}${rang(22.6)}`} strokeWidth={2.3} />
        </g>
      );
    }
    case 'pois':
      return (
        <g data-motif="pois" fill="none" stroke={teinteMotif} strokeLinecap="round">
          <path d={band} strokeWidth={4.6} strokeDasharray="0.01 7.6" strokeDashoffset={-2.6} />
          <path d={points([[-14.4, 18.6], [-11.6, 23.2], [-15.2, 25.2]])} strokeWidth={3.6} />
        </g>
      );
    case 'vagues':
      return (
        <g data-motif="vagues" fill="none" stroke={teinteMotif} strokeLinecap="round" strokeLinejoin="round">
          <path d={VAGUES_BANDE} strokeWidth={1.9} />
          <path d="M-17.6 18.4q2.2-2.4 4.4 0t4.4 0M-18.4 23.6q2.2-2.4 4.4 0t4.4 0" strokeWidth={1.7} />
        </g>
      );
    case 'etoiles':
      return (
        <g data-motif="etoiles" fill={teinteMotif} stroke="none">
          <path d={[etincelle(-14.6, 5.6, 3.6), etincelle(0, 13.6, 3.9), etincelle(14.6, 5.6, 3.6), etincelle(-7.4, 9.4, 2), etincelle(7.4, 9.4, 2), etincelle(-13.4, 21.6, 3.2)].join('')} />
        </g>
      );
  }
}

/**
 * L'écharpe, dans le repère « cou » : 47 de large, centrée en 0, la bande passe à y = 3 (bords) et 10 (milieu) sous le menton. À poser
 * dans un `<g transform={spotTransform(spot)}>` (`SPOTS.navigateur.sit.neck`…) : elle suit alors le cou. Nouée autour du cou, avec un bout
 * qui pend sur le ventre : la couleur de l'enfant, peinte en trois valeurs (lumière, base, ombre) et CERNÉE de son ombre (R5, R7) pour se
 * lire dans les trois thèmes. `motif` : le motif choisi au carnet (rayures, pois, vagues, étoiles), peint en crème sur la couleur ;
 * `aucune` : l'écharpe unie, qui a la seule couleur du compagnon.
 */
export function EcharpeCou({ couleur, motif = 'aucune' }: { couleur: string; motif?: MotifEcharpe }) {
  const base = couleur;
  const clair = mix('white', 34, base);
  const ombre = mix('black', 34, base);
  const band = 'M-23.6 3.3Q0 17.5 23.6 3.3';
  return (
    <>
      {/* les deux bouts qui pendent sur le ventre : le long (devant) et le court (derrière, dans l'ombre) */}
      <path d="M-9 14.6L-1.6 16L-2.2 25.6L-3.8 24.6L-5.2 26.6L-6.8 24.8L-9.2 26Z" fill={ombre} />
      <path d="M-17.2 13.2L-8.4 14.8L-9.6 27L-10.8 30L-12.6 28.2L-14 30.4L-15.8 28L-18 29.4L-19.4 27Z" fill={base} stroke={ombre} strokeWidth={1.3} strokeLinejoin="round" />
      <path d="M-18.4 21.2L-9.8 22.8M-18.4 24.6L-9.8 26" fill="none" stroke={clair} strokeWidth={1.3} strokeLinecap="round" />
      {/* la bande tricotée : cerne d'ombre, couleur, motif, lumière sur le dessus, rangs de mailles */}
      <path d={band} fill="none" stroke={ombre} strokeWidth={14.4} strokeLinecap="round" />
      <path d={band} fill="none" stroke={base} strokeWidth={11.6} strokeLinecap="round" />
      {motif !== 'aucune' ? <MotifBande motif={motif} band={band} base={base} /> : null}
      <path d="M-22.2 0.9Q0 14.2 22.2 0.9" fill="none" stroke={mix(clair, 70, base)} strokeWidth={3.2} strokeLinecap="round" />
      <path d={band} fill="none" stroke={mix(clair, 35, base)} strokeWidth={11.6} strokeDasharray="1.4 7.5" />
      {/* le nœud : un petit rouleau posé de travers, avec son pli */}
      <rect x={-17.6} y={5.8} width={11.6} height={10} rx={4} transform="rotate(-12 -11.8 10.8)" fill={base} stroke={ombre} strokeWidth={1.3} />
      <path d="M-15.4 8.6Q-11.8 11.4 -8.6 8.8" fill="none" stroke={ombre} strokeWidth={1} strokeLinecap="round" />
    </>
  );
}

/**
 * Le motif sur l'ANNEAU du Hublot (13 ans et plus : pas d'écharpe, l'anneau en tient lieu) : le même motif, peint en crème sur le trait de la
 * couleur. `r` = le rayon du trait, `largeur` son épaisseur. Un élément (deux pour les pois) : le Hublot reste sous 120 éléments.
 */
export function MotifAnneau({ motif, cx, cy, r, largeur, couleur }: { motif: MotifEcharpe; cx: number; cy: number; r: number; largeur: number; couleur: string }) {
  if (motif === 'aucune') return null;
  const tour = 2 * Math.PI * r;
  const teinte = creme(couleur);
  switch (motif) {
    case 'rayures': {
      // 24 rayons : la période divise le tour, la dernière rayure n'est pas coupée
      const periode = tour / 24;
      return (
        <circle data-motif="anneau" cx={cx} cy={cy} r={r} fill="none" stroke={teinte} strokeWidth={largeur} strokeDasharray={`${f(periode * 0.42)} ${f(periode * 0.58)}`} strokeDashoffset={f(periode * 0.1)} />
      );
    }
    case 'pois': {
      const periode = tour / 12;
      return (
        <circle data-motif="anneau" cx={cx} cy={cy} r={r} fill="none" stroke={teinte} strokeWidth={largeur * 0.42} strokeLinecap="round" strokeDasharray={`0.01 ${f(periode - 0.01)}`} strokeDashoffset={f(periode * 0.3)} />
      );
    }
    case 'vagues': {
      const pts = Array.from({ length: 73 }, (_, i): Pt => {
        const a = (i / 72) * Math.PI * 2;
        const rr = r + 2.1 * Math.sin(a * 12);
        return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
      });
      return <path data-motif="anneau" d={lisse(pts, true)} fill="none" stroke={teinte} strokeWidth={1.7} strokeLinecap="round" />;
    }
    case 'etoiles': {
      const etoiles = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2 + 0.3;
        return etincelle(cx + r * Math.cos(a), cy + r * Math.sin(a), 3.6);
      });
      return <path data-motif="anneau" d={etoiles.join('')} fill={teinte} stroke="none" />;
    }
  }
}

/** Le contour d'une pièce : l'ombre de sa propre couleur, fin (R7). */
const cerne = (couleur: string, w = 1.1) => ({ stroke: darken(couleur, 42), strokeWidth: w, strokeLinejoin: 'round' as const });

/**
 * La bulle d'astronaute, dans le repère « tête » (ellipse de 30 × 28 centrée en 0, sommet du crâne en y = -28) : une bulle de verre (un
 * anneau, pas de teinte : le visage et l'écharpe restent francs), ses reflets, une petite antenne. Le casque de l'astronaute de la tenue.
 */
export function BulleAstronaute() {
  return (
    <>
      <circle cx={0} cy={-1} r={36} fill="none" stroke={R.metal} strokeWidth={3.8} />
      <circle cx={0} cy={-1} r={36} fill="none" stroke={R.metalClair} strokeWidth={1.8} />
      <path d="M-25 -21A31.5 31.5 0 0 1 -9 -32.6" fill="none" stroke={R.ecume} strokeWidth={3.6} strokeLinecap="round" />
      <path d="M-30 -12.4A31.5 31.5 0 0 1 -28.4 -17" fill="none" stroke={R.ecume} strokeWidth={3.6} strokeLinecap="round" />
      <path d="M22 -29L28.6 -41.6" fill="none" stroke={R.metal} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx={29} cy={-43} r={4.2} fill={R.rouge} {...cerne(R.rouge)} />
    </>
  );
}
