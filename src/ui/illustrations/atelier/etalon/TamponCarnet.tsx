/**
 * ÉTALON — un tampon d'escale en REGISTRE C « Carnet » (type `outil`, 108 px dans la grille du carnet, 200 px au zoom).
 *
 * Le registre C est réservé aux pages du carnet (tampons, cartes postales, croquis de l'enfant) : trait d'encre à la plume, doublé d'un
 * écho plus fin ; lavis de la couleur du tampon, légèrement décalé du trait ; papier réservé ; cercles que la main ne ferme jamais tout à
 * fait. Tout vient de la forme : aucun filtre, aucune transparence (le lavis est un mélange opaque de la couleur et du papier).
 *
 * Le mot et la date sont du TEXTE, voulu : le tampon est le document de l'enfant, doublé en HTML et en `aria-label` à côté du dessin
 * (bible § 2.9). Un tampon pas encore obtenu est une silhouette pointillée, sans texte.
 *
 * Budget : ≤ 150 éléments ; 0 dégradé ; 0 motif.
 */

import { Decor, useIdLocal } from '../Decor';
import { f, hasard, lisse, pointsEllipse, tremble, type Hasard, type Pt } from '../geometrie';
import { mix, R } from '../palette';

export interface TamponCarnetProps {
  /** Le mot du tampon (« PHARE », « ESCALE »…), court : il s'écrit en arc. */
  mot?: string;
  /** La date, en arc sous le motif (« 21 OCT. 2026 »). */
  date?: string;
  /** La couleur du lavis et de l'arc : un rôle ou un jeton (par défaut l'accent de l'enfant). */
  couleur?: string;
  etat?: 'obtenu' | 'silhouette';
  /** Inclinaison en degrés (la main n'appuie jamais droit). */
  rotation?: number;
  className?: string;
}

const C = 60;

/** Un cercle de plume : points à peine déplacés, lissés ; ne se referme pas tout à fait (un trou d'encre). */
function cercle(rayon: number, r: Hasard, amp = 0.5): string {
  const pts: Pt[] = tremble(pointsEllipse(C, C, rayon, rayon, 28), amp, r, { sub: 1 });
  return lisse(pts, true);
}

function arc(rayon: number, haut: boolean): string {
  return `M${f(C - rayon)} ${C}A${rayon} ${rayon} 0 0 ${haut ? 1 : 0} ${f(C + rayon)} ${C}`;
}

export function TamponCarnet({ mot = 'PHARE', date = '21 OCT. 2026', couleur = R.acc, etat = 'obtenu', rotation = 3, className }: TamponCarnetProps) {
  const r = hasard(97);
  const haut = useIdLocal('arc-haut');
  const bas = useIdLocal('arc-bas');
  const lavis = mix(couleur, 24, R.papier);
  const lavisFort = mix(couleur, 42, R.papier);
  const encre = R.encre;
  const OFF = 'translate(-1.1 0.9)';

  if (etat === 'silhouette') {
    return (
      <Decor kind="outil" viewBox="0 0 120 120" className={className} data={{ 'data-stamp': 'silhouette' }}>
        <g transform={`rotate(${rotation} 60 60)`} fill="none" stroke={mix(R.encre, 40, R.papier)} strokeLinecap="round">
          <circle cx={60} cy={60} r={54} strokeWidth={3} strokeDasharray="0.1 6.18" />
          <circle cx={60} cy={60} r={36} strokeWidth={2.2} strokeDasharray="0.1 5.56" />
        </g>
      </Decor>
    );
  }

  const exterieur = cercle(54, r);
  const interieur = cercle(33, r);
  const bague = `${exterieur}${interieur}`;
  const echo = `${cercle(54.6, r, 0.7)}${cercle(32.4, r, 0.7)}`;
  return (
    <Decor kind="outil" viewBox="0 0 120 120" className={className} data={{ 'data-stamp': 'obtenu' }}>
      <g transform={`rotate(${rotation} 60 60)`}>
        <defs>
          <path id={haut.id} d={arc(42.5, true)} />
          <path id={bas.id} d={arc(49.6, false)} />
        </defs>
        {/* le lavis de la bague, décalé du trait (« hors-trait ») ; le papier réservé au centre */}
        <path d={bague} fill={lavis} fillRule="evenodd" transform={OFF} />
        <circle cx={60} cy={60} r={32} fill={R.papier} />
        {/* le motif : un phare croqué, lavé, au milieu de la bague */}
        <g>
          <path d="M18 78Q36 72 60 76T102 74" fill="none" stroke={mix(couleur, 50, R.papier)} strokeWidth={5} strokeLinecap="round" />
          <circle cx={78} cy={46} r={9} fill={lavisFort} transform={OFF} />
          <path d="M52 80L56 46H64L68 80Z" fill={R.papier} />
          <path d="M53.4 66L54.6 58H65.4L66.6 66Z" fill={mix(R.rouge, 60, R.papier)} transform={OFF} />
          <path d="M55.4 54L56.2 46H63.8L64.6 54Z" fill={mix(R.rouge, 60, R.papier)} transform={OFF} />
          <rect x={56.6} y={38} width={6.8} height={8} fill={mix(R.lumiere, 70, R.papier)} />
          <path d="M55 38Q60 30 65 38Z" fill={mix(R.rougeOmbre, 60, R.papier)} />
        </g>
        {/* le trait à la plume : cercles, phare, vagues, soleil, et leur écho plus fin */}
        <path d={echo} fill="none" stroke={encre} strokeWidth={0.7} transform="translate(0.7 0.6)" />
        <path d={bague} fill="none" stroke={encre} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
        <g fill="none" stroke={encre} strokeLinecap="round" strokeLinejoin="round">
          <path d="M52 80L56 46H64L68 80ZM53.4 66H66.6M55.4 54H64.6" strokeWidth={1.5} />
          <path d="M56 46V38H64V46M55 38Q60 30 65 38ZM60 30V26" strokeWidth={1.4} />
          <path d="M22 80q4-4 8 0t8 0M82 82q4-4 8 0t8 0M70 88q4-4 8 0t8 0" strokeWidth={1.3} />
          <path d="M69 44A9 9 0 0 1 80 37M86 46A9 9 0 0 1 84 53" strokeWidth={1.1} />
        </g>
        {/* le mot et la date en arc */}
        <text fontFamily="system-ui, sans-serif" fontSize={9.4} fontWeight={800} letterSpacing={1.6} fill={mix(couleur, 70, R.encre)} textAnchor="middle">
          <textPath href={`#${haut.id}`} startOffset="50%">
            {mot}
          </textPath>
        </text>
        <text fontFamily="system-ui, sans-serif" fontSize={7.4} fontWeight={700} letterSpacing={1.2} fill={mix(couleur, 70, R.encre)} textAnchor="middle">
          <textPath href={`#${bas.id}`} startOffset="50%">
            {date}
          </textPath>
        </text>
      </g>
    </Decor>
  );
}
