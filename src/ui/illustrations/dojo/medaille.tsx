/**
 * Le fond peint d'une médaille de compétence (type `objet`, une dizaine d'éléments, 42 à 64 px) : le glyphe de la compétence est du HTML
 * posé par-dessus (une icône `lucide-react`) ; ici, la médaille elle-même.
 *
 * - acquise : un anneau à la teinte du niveau en trois valeurs (lumière en haut à gauche, base, ombre en bas à droite, contour fin), une
 *   face claire (la teinte douce du niveau : le glyphe s'y lit dans les trois thèmes), un reflet ;
 * - à tamponner : seulement l'anneau en pointillés (une silhouette), jamais grisée comme un échec.
 *
 * L'état se lit à la forme (anneau plein et reflet / anneau pointillé) autant qu'à la couleur.
 */

import { Decor, Fin, R, detailPour, mix, tonsDe, type Detail } from '../atelier';

export function MedailleArt({
  done,
  color,
  soft,
  px,
  detail,
  className,
}: {
  done: boolean;
  /** La teinte du niveau (anneau) et sa teinte douce (face) : posées par le cadre, qui connaît le niveau. */
  color: string;
  soft: string;
  px?: number;
  detail?: Detail;
  className?: string;
}) {
  const niveau = detail ?? (px ? detailPour(px) : 'complet');
  if (!done) {
    return (
      <Decor kind="objet" viewBox="0 0 48 48" detail={niveau} className={className} data={{ 'data-medaille': 'a-tamponner' }}>
        <circle cx={24} cy={24} r={21.4} fill="none" stroke={mix(R.encre, 36, R.papier)} strokeWidth={2.2} strokeDasharray="4.2 4.4" strokeLinecap="round" />
      </Decor>
    );
  }
  const t = tonsDe(color);
  const face = soft;
  return (
    <Decor kind="objet" viewBox="0 0 48 48" detail={niveau} className={className} data={{ 'data-medaille': 'acquise' }}>
      <circle cx={24.6} cy={25} r={22} fill={t.ombre} />
      <circle cx={24} cy={24} r={21.6} fill={t.base} stroke={t.creux} strokeWidth={0.9} />
      <path d="M7.6 17A18 18 0 0 1 20 6.4" fill="none" stroke={t.clair} strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={24} cy={24} r={16.6} fill={face} stroke={t.creux} strokeWidth={0.9} />
      <Fin>
        <circle cx={24} cy={24} r={19.3} fill="none" stroke={t.creux} strokeWidth={0.8} strokeDasharray="0.8 2.4" />
        <path d="M29 40.8Q36.4 38.2 40 30.8" fill="none" stroke={t.clair} strokeWidth={1} strokeLinecap="round" />
        <path d="M14 15.4A13 13 0 0 1 22 11" fill="none" stroke={mix(R.mur, 70, face)} strokeWidth={1.8} strokeLinecap="round" />
      </Fin>
    </Decor>
  );
}
