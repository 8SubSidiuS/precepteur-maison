'use client';

/**
 * Le visage de Cap en petit, pour la carte « Mon compagnon » de Mon espace (et sa ligne « Et aussi ») : son vrai dessin, plus un smiley
 * (Tome 14, C-13 : Cap est une loutre peinte, un smiley la désigne mal). C'est la scène `focus` de Cap (il lit, presque immobile) :
 * l'aperçu vivant de la page « Mon compagnon » reste le seul Cap qui bouge. Lisible dès 40 px (niveau de détail `reduit`).
 */

import { Companion } from '@/ui/kit';

export function MiniCap({ size = 44 }: { size?: number }) {
  return (
    // Le nom que lit le lecteur d'écran est celui du titre de la carte : le dessin est décoratif.
    <span aria-hidden="true" className="flex items-center justify-center">
      <Companion mood="calme" scene="focus" size={size} title="" />
    </span>
  );
}
