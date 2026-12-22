'use client';

/**
 * Les deux objets posés du hub du Hors-piste, à côté des deux portes peintes : le coffre à pépites et le carnet de créations. Avant
 * (Tome 14, C-13), ces deux cartes portaient une icône d'interface (un diamant, un livre-cœur) à côté de la gouache des portes, et le
 * « coffre » ne montrait aucun coffre. Ici, chaque carte montre ce qu'elle nomme.
 *
 * Gouache économe du Tome 13 : une seule lumière en haut à gauche, trois valeurs par volume, contour fin de la teinte d'ombre, ombre posée
 * au sol, rôles du kit seulement. Type `objet` (≤ 60 éléments, ≤ 120 px), décoratif : `aria-hidden`, le texte de la carte porte le sens.
 * Boîte 120 × 120.
 */

import { cn } from '@/ui/cn';
import { Boite, Crayon, Decor, detailPour, etincelle, f, Fin, Forme, lighten, mix, R, Sol, traitDe } from '@/ui/illustrations/atelier';

const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Une pépite taillée : un losange à facettes (la lumière en haut à gauche), trois valeurs. `(cx, cy)` = son centre. */
function Pepite({ cx, cy, r, couleur }: { cx: number; cy: number; r: number; couleur: string }) {
  const haut = cy - r;
  const bas = cy + r * 1.1;
  const gauche = cx - r;
  const droite = cx + r;
  const milieu = cy - r * 0.18;
  return (
    <g>
      <path d={`M${f(cx)} ${f(haut)}L${f(droite)} ${f(milieu)}L${f(cx)} ${f(bas)}L${f(gauche)} ${f(milieu)}Z`} fill={couleur} stroke={traitDe(couleur)} strokeWidth={0.9} {...ROND} />
      <path d={`M${f(cx)} ${f(haut)}L${f(gauche)} ${f(milieu)}L${f(cx - r * 0.08)} ${f(milieu + r * 0.1)}Z`} fill={lighten(couleur, 38)} />
      <path d={`M${f(cx)} ${f(haut)}L${f(droite)} ${f(milieu)}L${f(cx + r * 0.1)} ${f(milieu + r * 0.1)}Z`} fill={lighten(couleur, 16)} />
      <path d={`M${f(gauche)} ${f(milieu)}H${f(droite)}L${f(cx)} ${f(bas)}Z`} fill={mix('black', 20, couleur)} />
    </g>
  );
}

/** Le coffre à pépites : un coffre de bois cerclé de métal, son couvercle relevé, trois pépites qui brillent. */
export function VignetteCoffre({ px, className }: { px?: number; className?: string }) {
  const bois = R.bois;
  const acier = mix(R.metalClair, 46, R.metal);
  return (
    <Decor kind="objet" viewBox="0 0 120 120" detail={px ? detailPour(px) : undefined} className={cn('block h-auto w-full', className)} data={{ 'data-objet': 'coffre-pepites' }}>
      <Sol cx={60} cy={106} rx={44} ry={6} />
      {/* le couvercle, relevé derrière : l'intérieur sombre */}
      <Forme d="M24 62L31 27Q60 19 89 27L96 62Z" couleur={mix(bois, 70, R.rocheOmbre)} clair="M31 27Q45 23 58 22L52 62H24Z" />
      <path d="M33 31Q60 24 87 31L92 58L28 58Z" fill={mix(R.rocheOmbre, 80, R.encre)} />
      {/* le fond du coffre et les pépites qui en débordent */}
      <Pepite cx={44} cy={52} r={9} couleur={R.objetBleu} />
      <Pepite cx={76} cy={51} r={8} couleur={R.rouge} />
      <Pepite cx={60} cy={46} r={11} couleur={R.lumiere} />
      {/* le corps du coffre : trois valeurs, deux cerclages de métal, la serrure */}
      <Boite x={22} y={60} w={76} h={40} r={5} couleur={bois} />
      <rect x={36} y={60} width={7} height={40} fill={acier} stroke={traitDe(acier)} strokeWidth={0.8} />
      <rect x={77} y={60} width={7} height={40} fill={acier} stroke={traitDe(acier)} strokeWidth={0.8} />
      <path d="M22 70H98" stroke={traitDe(bois)} strokeWidth={0.9} fill="none" />
      <rect x={53} y={68} width={14} height={16} rx={3} fill={acier} stroke={traitDe(acier)} strokeWidth={0.9} />
      <circle cx={60} cy={75} r={2.4} fill={R.encre} />
      <path d="M60 76V80" stroke={R.encre} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <Fin>
        <path d="M39 64h.1M39 95h.1M80 64h.1M80 95h.1" stroke={R.metalClair} strokeWidth={2} strokeLinecap="round" fill="none" />
      </Fin>
      {/* l'éclat des pépites */}
      <path d={etincelle(88, 30, 7, 0.2) + etincelle(30, 38, 5, 0.2)} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.7} strokeLinejoin="round" />
    </Decor>
  );
}

/** Le carnet de créations : une carte postale posée de travers (son timbre, son cachet, ses lignes) et le crayon qui l'a écrite. */
export function VignetteCarnet({ px, className }: { px?: number; className?: string }) {
  const papier = R.papierChaud;
  const bord = R.papierChaudOmbre;
  return (
    <Decor kind="objet" viewBox="0 0 120 120" detail={px ? detailPour(px) : undefined} className={cn('block h-auto w-full', className)} data={{ 'data-objet': 'carnet-creations' }}>
      <Sol cx={60} cy={104} rx={46} ry={6} />
      <g transform="rotate(-7 60 62)">
        <rect x={13} y={26} width={94} height={64} rx={4} fill={bord} transform="translate(2 2.4)" />
        <rect x={13} y={26} width={94} height={64} rx={4} fill={papier} stroke={traitDe(bord)} strokeWidth={0.9} />
        {/* le trait qui sépare le message de l'adresse */}
        <path d="M62 36V80" stroke={mix(R.trait, 40, papier)} strokeWidth={1} strokeDasharray="2 3" fill="none" />
        {/* le message : des lignes, et un cœur dessiné à la main */}
        <path d="M21 40Q25 37.6 29 40T37 40T45 40T53 40M21 49Q25 46.6 29 49T37 49T45 49M21 58Q25 55.6 29 58T37 58T45 58T53 58" stroke={mix(R.trait, 50, papier)} strokeWidth={1.7} {...ROND} fill="none" />
        <path d="M30 76C26 72 22 69.6 22 65.8C22 63 26.8 62.4 30 66C33.2 62.4 38 63 38 65.8C38 69.6 34 72 30 76Z" fill={R.rougeClair} stroke={traitDe(R.rouge)} strokeWidth={0.8} strokeLinejoin="round" />
        {/* le timbre dentelé, en haut à droite, et son cachet */}
        <rect x={80} y={33} width={21} height={25} rx={1.6} fill={R.papier} stroke={traitDe(bord)} strokeWidth={0.9} strokeDasharray="2.2 1.6" />
        <rect x={83.4} y={36.4} width={14.2} height={18.2} rx={1} fill={R.objetBleu} />
        <path d="M84 52L90 44L94 48L97 45V52Z" fill={mix(R.objetBleu, 55, R.papier)} />
        <circle cx={92} cy={41.4} r={2.2} fill={R.lumiere} />
        <path d="M68 49q3-2.6 6 0t6 0t6 0M68 55q3-2.6 6 0t6 0t6 0" stroke={R.encre} strokeWidth={1.3} {...ROND} fill="none" />
        {/* quelques lignes d'adresse */}
        <path d="M68 66H98M68 73H92" stroke={mix(R.trait, 45, papier)} strokeWidth={1.7} strokeLinecap="round" fill="none" />
      </g>
      <Crayon x={20} y={98} rot={-14} longueur={40} />
      <path d={etincelle(104, 22, 6, 0.2)} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.7} strokeLinejoin="round" />
    </Decor>
  );
}
