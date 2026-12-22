/**
 * Le cadre commun des vignettes d'objet-indice (120 × 90) : un papier peint teinté de la matière (`--il-mat`, recette 7 de la bible), une
 * tache de lumière en haut à gauche, deux collines dans la brume, un sol. Promu dans le kit depuis `hors-piste/atelier-local.tsx` (rangement
 * d'intégration, 2026-10-21) : les douze vignettes du Hors-piste ont ainsi la même lumière et la même ombre.
 */

import type { ReactNode } from 'react';
import { Fin } from './Decor';
import { eparpille, hasard, rugueux, tache, touche, type Pt } from './geometrie';
import { darken, lighten, mix, R } from './palette';
import { CadrePeint } from './traits';


export const LARGEUR_VIGNETTE = 120;
export const HAUTEUR_VIGNETTE = 90;

/** Le fond d'une vignette : un papier teinté de la matière du dossier. */
export const fondDe = (): string => mix(R.mat, 20, R.papier);
/** Le sol (la table, la colline) sur lequel l'objet est posé. */
export const solDe = (): string => mix(R.mat, 40, mix(R.terre, 42, R.papier));

/**
 * Le cadre commun : un papier peint dont les bords sont irréguliers, une grande tache de lumière en haut à gauche, deux collines douces
 * dans la brume (`rugueux`), un sol à peine plus sombre. Repensé UNE fois : les douze vignettes ont la même lumière, la même ombre.
 * `sol` remplace la table (la mer, la paroi) ; `astre` : une petite pierre précieuse de lumière en haut à droite (une étincelle).
 */
export function CadreVignette({ graine = 1, sol, children }: { graine?: number; sol?: ReactNode; children: ReactNode }) {
  const r = hasard(graine * 7 + 3);
  const fond = fondDe();
  return (
    <CadrePeint w={LARGEUR_VIGNETTE} h={HAUTEUR_VIGNETTE} marge={3.2} amp={0.9} graine={graine + 20}>
      <rect width={LARGEUR_VIGNETTE} height={HAUTEUR_VIGNETTE} fill={fond} />
      <path d={tache(24, 12, 54, 36, r, 0.05, 10)} fill={lighten(fond, 16)} />
      <path d={tache(18, 4, 30, 18, r, 0.06, 9)} fill={lighten(fond, 32)} />
      <path d={rugueux([[-4, 66], [14, 58], [38, 62], [62, 55], [88, 61], [112, 54], [124, 58], [124, 96], [-4, 96]], 1, r, { sub: 2 })} fill={mix(R.mat, 24, R.papier)} />
      {sol ?? (
        <>
          <path d={rugueux([[-4, 72], [30, 67], [70, 71], [124, 66], [124, 96], [-4, 96]], 0.9, r, { sub: 2 })} fill={mix(R.mat, 32, R.papier)} />
          <path d={rugueux([[-4, 79], [40, 76], [84, 79], [124, 75], [124, 96], [-4, 96]], 0.8, r, { sub: 2 })} fill={solDe()} />
          <MatiereDuSol graine={graine} />
        </>
      )}
      {children}
    </CadrePeint>
  );
}

/**
 * La matière du sol : des traces de pinceau (claires et sombres, un seul tracé par teinte, R8) semées dans la colline et la table.
 * Détail moyen : à petite taille, le sol reste un aplat.
 */
function MatiereDuSol({ graine }: { graine: number }) {
  const r = hasard(graine * 31 + 5);
  const zone: Pt[] = [[-4, 70], [30, 66], [70, 70], [124, 65], [124, 96], [-4, 96]];
  const claires: string[] = [];
  const sombres: string[] = [];
  eparpille(zone, 26, r, 2).forEach(([x, y], i) => {
    const longueur = 8 + r() * 15;
    const trace = touche(x - longueur / 2, y, x + longueur / 2, y + (r() - 0.5) * 1.6, 0.9 + r() * 1.5, (r() - 0.5) * 0.8);
    (i % 2 ? claires : sombres).push(trace);
  });
  return (
    <Fin niveau={2}>
      <path d={claires.join('')} fill={lighten(solDe(), 16)} />
      <path d={sombres.join('')} fill={darken(solDe(), 9)} />
      <path d="M-4 79.4Q40 76.4 84 79.4T124 75.4" stroke={lighten(solDe(), 22)} strokeWidth={0.9} strokeLinecap="round" fill="none" />
    </Fin>
  );
}
