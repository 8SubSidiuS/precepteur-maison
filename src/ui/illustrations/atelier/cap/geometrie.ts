/**
 * Cap, allure Navigateur (9-12 ans) : la géométrie de l'étalon, dans la boîte de 120 × 120 des repères du Tome 11
 * (`src/ui/mascotte/geometry.ts` : tête centrée en (60, 33), cou en (60, 55), pieds à y = 112), pour que les accessoires du carnet
 * restent ancrés. Une seule identité : la loutre de mer, son galet porte-bonheur, son écharpe.
 *
 * Les silhouettes disent « loutre » avant le visage : tête large et aplatie, museau en coussinet, cou épais, corps en poire, bras
 * courts tenant le galet contre la poitrine, larges pattes arrière, queue épaisse en pagaie. Symétrie : x ↔ 120 − x.
 */

import { lisse, type Pt } from '../geometrie';
import { NAV, NAV_PTS, PORES } from './formes';

/** Les points des silhouettes : ceux de `formes.ts` (le Navigateur de l'application et l'étalon dessinent la MÊME loutre). */
export const CAP_PTS: Record<'queue' | 'corps' | 'ventre' | 'tete' | 'museau', readonly Pt[]> = {
  queue: NAV_PTS.queue,
  corps: NAV_PTS.corps,
  ventre: NAV_PTS.ventre,
  tete: NAV_PTS.tete,
  museau: NAV_PTS.museau,
};

/**
 * Les tracés de l'étalon (calme et joie) : tous lus dans `NAV` (`formes.ts`), la source unique. L'écharpe, elle, est `EcharpeCou` (`pieces.tsx`),
 * dans le repère « cou » (`repere.ts`), comme dans le moteur.
 */
export const CAP = {
  queue: NAV.queue,
  corps: NAV.corps,
  ventre: lisse(CAP_PTS.ventre, true),
  tete: NAV.tete,
  museau: NAV.museau,
  nez: NAV.nez,
  philtrum: NAV.philtrum,
  sourire: NAV.sourire,
  boucheOuverte: NAV.boucheOuverte,
  langue: NAV.langue,
  vibrissesG: NAV.vibrissesG,
  vibrissesD: NAV.vibrissesD,
  pores: PORES,
  sourcilG: NAV.sourcils.calme[0],
  sourcilD: NAV.sourcils.calme[1],
  sourcilsJoie: NAV.sourcils.joie.join(''),
  paupiereG: NAV.paupiereG,
  paupiereD: NAV.paupiereD,
  oeilG: NAV.oeilG,
  oeilD: NAV.oeilD,
  clin: NAV.clin,
  oreilleG: NAV.oreilleG,
  oreilleD: NAV.oreilleD,
  brasG: NAV.brasG,
  brasD: NAV.brasD,
  brasDSalut: NAV.brasSalut,
  epauleG: NAV.epauleG,
  epauleD: NAV.epauleD,
  patteG: NAV.patteG,
  patteD: NAV.patteD,
  patteSalut: NAV.patteSalut,
  galetCalme: NAV.galetCalme,
  galetJoie: NAV.galetBas,
  piedG: NAV.piedG,
  piedD: NAV.piedD,
  ombreSol: NAV.ombreSol,
} as const;

/**
 * Les points d'ancrage de chaque partie animable (`data-part`), dans la boîte de 120 × 120 : ce que le moteur d'animation de
 * `src/ui/mascotte/` donne à `Part` (`at`) pour que la rotation, l'échelle ou la translation se fassent autour du bon point.
 * Mêmes noms de parties que le Navigateur actuel : le moteur n'a rien à changer.
 */
export const ANCRES = {
  corps: [60, 112],
  respiration: [60, 112],
  tail: [80, 101],
  // le centre du galet (celui de la pose calme de `formes.ts`), autour duquel il tourne et se lance : le moteur l'ancre au même point
  galet: [60, 75.8],
  brasG: [46, 60],
  brasD: [74, 60],
  tete: [60, 55],
  oreilleG: [39, 28],
  oreilleD: [81, 28],
  yeux: [60, 33],
  paupieres: [60, 33],
  bouche: [60, 46],
} as const satisfies Record<string, readonly [number, number]>;

export type PartieCap = keyof typeof ANCRES;
