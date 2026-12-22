/**
 * ÉTALON — Cap, allure Navigateur (9-12 ans), humeurs `calme` et `joie` (type `mascotte`, 190 px dans « Moi », 60 px dans la bulle
 * de parole, 40 px en-tête sur téléphone). Pelage NATUREL de loutre (brun doré) ; la couleur préférée de l'enfant est sur l'écharpe.
 * Aucun couvre-chef par défaut. Image fixe : le moteur d'animation de `src/ui/mascotte/` se branche par `Part` (voir `CapForme`).
 *
 * Budget : ≤ 120 éléments, aucun filtre, aucun dégradé, aucun lavis (une petite ombre au sol).
 */

import { Decor } from '../Decor';
import { detailPour, type Detail } from '../budget';
import { CapForme, type CapFormeProps } from '../cap/CapForme';

export interface CapNavigateurProps extends Pick<CapFormeProps, 'mood' | 'echarpe' | 'Part'> {
  /** Taille d'affichage en px : elle choisit le niveau de détail (`complet` ≥ 90, `reduit` 54-90, `silhouette` ≤ 44). */
  px?: number;
  detail?: Detail;
  className?: string;
}

export function CapNavigateur({ px = 190, detail, className, ...forme }: CapNavigateurProps) {
  return (
    <Decor
      kind="mascotte"
      viewBox="0 0 120 120"
      overflow="visible"
      detail={detail ?? detailPour(px)}
      className={['il-cap', className].filter(Boolean).join(' ')}
      data={{ 'data-stage': 'navigateur' }}
    >
      <CapForme {...forme} />
    </Decor>
  );
}
