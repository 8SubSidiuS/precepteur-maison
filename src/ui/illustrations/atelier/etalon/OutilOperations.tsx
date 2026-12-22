/**
 * ÉTALON — l'objet-outil « Opérations posées » (type `outil`, 174 × 108 px au centre d'une carte d'outil) : un cahier à petits
 * carreaux et un crayon. Le calcul est écrit en GRIBOUILLAGE de crayon : aucun chiffre lisible dans le dessin (bible § 2.9).
 * Le crayon prend l'ACCENT de l'enfant ; la feuille reste claire la nuit (c'est un papier, pas un écran), le trait reste foncé.
 *
 * Budget : ≤ 150 éléments, ≤ 4 dégradés (aucun ici), 0 motif (le quadrillage est UN tracé de lignes découpé par la page),
 * 0 lavis (tout est opaque ; l'ombre au sol est une seule petite ellipse). Aucun filtre.
 */

import { EtudePeinte } from '../Peinture';
import { Decor, useIdLocal } from '../Decor';
import { f, hasard, lisse, rugueux, type Hasard, type Pt } from '../geometrie';
import { mix, R } from '../palette';
import type { Detail } from '../budget';

/** Un « chiffre » griffonné : un trait lissé à travers cinq points, penché comme une écriture d'écolier. */
function griffonnage(x: number, y: number, w: number, h: number, r: Hasard): string {
  const pts: Pt[] = Array.from({ length: 5 }, (_, i) => [x + r.range(0.05, 0.95) * w + (1 - i / 4) * 1.6, y + (i / 4) * h + r.range(-0.06, 0.06) * h]);
  return lisse(pts);
}

export function OutilOperations({ detail, className }: { detail?: Detail; className?: string }) {
  const r = hasard(53);
  const { id, url } = useIdLocal('page');
  // le quadrillage : un seul tracé de lignes tous les 8, découpé par la page
  const lignes: string[] = [];
  for (let k = 0; k <= 150; k += 8) lignes.push(`M${k} 0V146`);
  for (let k = 0; k <= 146; k += 8) lignes.push(`M0 ${k}H150`);
  const ecritureHaut = griffonnage(66, 34, 6, 12, r) + griffonnage(88, 34, 6, 12, r) + griffonnage(66, 56, 6, 12, r) + griffonnage(88, 56, 6, 12, r);
  const resultat = griffonnage(66, 88, 6, 12, r) + griffonnage(88, 88, 6, 12, r);
  const surligneur = rugueux([[84, 8], [110, 7], [111, 138], [85, 140]], 0.9, r, { sub: 6 });
  const retenue = griffonnage(60, 24, 3.4, 6, r);
  return (
    <Decor kind="outil" viewBox="0 0 300 200" detail={detail} className={className} data={{ 'data-outil': 'operations' }}>
      <EtudePeinte nom="bois" width={300} height={200} />
      <ellipse cx={120} cy={177} rx={108} ry={8} fill={R.solOmbre} />
      <g transform="translate(42 22) rotate(-4 75 74)">
        <clipPath id={id}>
          <rect x={0} y={0} width={150} height={146} rx={2} />
        </clipPath>
        {/* la couverture, le dos, l'épaisseur des pages */}
        <rect x={-6} y={-3} width={161} height={156} rx={4} fill={mix(R.mer4, 45, R.mer3)} />
        <rect x={-6} y={4} width={5} height={146} fill={R.metal} />
        <rect x={2} y={3} width={150} height={146} rx={2} fill={R.feuilleOmbre} />
        <rect x={0} y={0} width={150} height={146} rx={2} fill={R.feuille} />
        <EtudePeinte nom="papier" x={2} y={2} width={146} height={142} />
        {/* le surligneur sous le quadrillage, le quadrillage découpé par la page */}
        <path d={surligneur} fill={R.surligneur} />
        <path d={lignes.join('')} stroke={R.quadrillage} strokeWidth={0.8} fill="none" clipPath={url} />
        {/* la ligne de titre griffonnée, le calcul posé : deux nombres, un signe plus, une barre, un résultat */}
        <path d="M10 18q3-5 6 0t6 0t6 0t6 0t6 0t6 0M10 24H64" fill="none" stroke={mix(R.trait, 68, R.feuille)} strokeWidth={1.3} strokeLinecap="round" />
        <path d={ecritureHaut} fill="none" stroke={R.trait} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        <path d="M40 62h10M45 57v10" fill="none" stroke={R.acc} strokeWidth={2.8} strokeLinecap="round" />
        <path d={retenue} fill="none" stroke={mix(R.trait, 80, R.feuille)} strokeWidth={1.3} strokeLinecap="round" />
        <path d="M38 78H112" fill="none" stroke={R.stylo} strokeWidth={2.4} strokeLinecap="round" />
        <path d={resultat} fill="none" stroke={R.traitVert} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 116q3-4 6 0t6 0t6 0t6 0M12 126q3-4 6 0t6 0t6 0t6 0t6 0t6 0" fill="none" stroke={mix(R.trait, 38, R.feuille)} strokeWidth={1.1} strokeLinecap="round" />
        <path d="M146 6V142M142 8V142" fill="none" stroke={mix(R.feuilleOmbre, 80, R.feuille)} strokeWidth={0.9} />
        {/* l'ombre du crayon sur la page : un tracé opaque, découpé par la page */}
        <path d="M118 112L196 62L202 74L124 124Z" fill={R.feuilleOmbre} clipPath={url} />
      </g>
      {/* le crayon : pointe en bas à gauche, posé sur la feuille, à l'accent de l'enfant */}
      <g transform="translate(158 136) rotate(-30)">
        <path d="M0 0L20 -6.4H110V6.4H20Z" fill={R.bois} />
        <path d="M0 0L20 6.4V0Z" fill={mix('black', 14, R.bois)} />
        <path d="M0 0L7 -2.2V2.2Z" fill={R.stylo} />
        <path d="M20 -6.4H110V-2.2H20Z" fill={R.accClair} />
        <path d="M20 -2.2H110V2.4H20Z" fill={R.acc} />
        <path d="M20 2.4H110V6.4H20Z" fill={R.accOmbre} />
        <path d="M24 -5.2H108" stroke={mix('white', 45, R.accClair)} strokeWidth={1} strokeLinecap="round" fill="none" />
        <path d="M110 -6.4H124V6.4H110Z" fill={R.metalClair} />
        <path d="M113 -6.4V6.4M118 -6.4V6.4M122 -6.4V6.4" stroke={R.metal} strokeWidth={1.2} fill="none" />
        <path d="M124 -5.8H134Q138 -5.8 138 0Q138 5.8 134 5.8H124Z" fill={R.gomme} />
      </g>
      <path d={`M176 154q6-8 14-2q-4 6-10 6Z`} fill={R.bois} />
      <path d={`M${f(178)} 154q4-3 9-1`} fill="none" stroke={R.feuilleOmbre} strokeWidth={0.8} />
    </Decor>
  );
}
