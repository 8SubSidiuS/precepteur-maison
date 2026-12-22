/**
 * Les formes de la loutre, calculées UNE fois (le même dessin au rendu serveur et au rendu client : `hasard` est déterministe).
 *
 * Le contour des silhouettes est lissé (`lisse`), les ombres et les lumières du pelage ont des bords irréguliers tracés dans la
 * géométrie (`rugueux`, R8) et les touches de poil sont regroupées en UN tracé par teinte (une teinte = un élément). Deux
 * jeux : `NAV` (le Navigateur, 9-12 ans : l'étalon du chantier, copié depuis `atelier/cap/geometrie.ts`, qui reste l'étalon
 * de référence, gelé) et `MOUS` (le Moussaillon, 6-8 ans : la même loutre, tête et corps à égalité).
 *
 * Symétrie : x ↔ 120 − x. Boîte de 120 × 120 ; pieds à y = 112 ; ancres dans `geometry.ts`.
 */

import { eparpille, hasard, lisse, rugueux, touche, type Pt } from '../geometrie';

/** Une ellipse `[cx, cy, rx, ry]`. */
export type Ell = readonly [number, number, number, number];

/* -------------------------------------------------------------------------- */
/* Le Navigateur                                                               */
/* -------------------------------------------------------------------------- */

export const NAV_PTS: Record<'queue' | 'corps' | 'ventre' | 'tete' | 'museau', readonly Pt[]> = {
  queue: [[78, 97], [91, 97.5], [103, 94], [111, 87], [115, 79], [120, 82], [120.5, 92], [113, 103], [99, 109.5], [82, 110.5]],
  corps: [[47, 54], [41, 63], [37, 76], [34.5, 91], [36.5, 103], [44, 109.5], [60, 111.5], [76, 109.5], [83.5, 103], [85.5, 91], [83, 76], [79, 63], [73, 54], [60, 52]],
  ventre: [[52, 62], [60, 60], [68, 62], [73, 74], [75, 90], [70, 102], [60, 105.5], [50, 102], [45, 90], [47, 74]],
  tete: [[37, 27], [43, 18.5], [52, 14.5], [60, 13.2], [68, 14.5], [77, 18.5], [83, 27], [86, 36], [84, 45], [77, 52], [68, 55.5], [60, 56.6], [52, 55.5], [43, 52], [36, 45], [34, 36]],
  museau: [[47, 42], [51, 38], [56, 36.4], [60, 36], [64, 36.4], [69, 38], [73, 42], [73, 47], [69, 51], [60, 53], [51, 51], [47, 47]],
};

const r = hasard(17);
const rugu = (pts: readonly Pt[], amp = 0.7, sub = 2) => rugueux(pts, amp, r, { sub });

/** Les touches de poil du corps, regroupées par teinte. */
const touchesCorps = { ombre: [] as string[], clair: [] as string[], ventre: [] as string[] };
for (const [x, y] of eparpille(NAV_PTS.corps, 70, r, 1)) {
  const d = touche(x - 2.2, y - 1.6, x + 2.2, y + 2.6, 1, 0.5);
  if (x > 66) touchesCorps.ombre.push(d);
  else if (x < 52) touchesCorps.clair.push(d);
  else touchesCorps.ventre.push(d);
}
const touchesQueue = eparpille(NAV_PTS.queue, 14, r, 1).map(([x, y]) => touche(x - 3, y + 1, x + 3, y - 0.7, 1.1, 0.4));
const touchesTete = eparpille(NAV_PTS.tete, 40, r, 2)
  .filter(([x, y]) => y < 33 && y > 19 && Math.abs(x - 60) < 23)
  .map(([x, y]) => touche(x - 2, y + 1.2, x + 2.2, y - 1.2, 0.9, 0.3));

/** Les pores du museau (des points ronds : trois par côté). */
export const PORES: readonly Pt[] = [[52, 43.6], [55.4, 45.4], [52.4, 47.2], [68, 43.6], [64.6, 45.4], [67.6, 47.2]];

export const NAV = {
  /* silhouettes */
  queue: lisse(NAV_PTS.queue, true),
  corps: lisse(NAV_PTS.corps, true),
  tete: lisse(NAV_PTS.tete, true),
  museau: lisse(NAV_PTS.museau, true),
  /* le pelage : ombres, lumières, ventre, touches */
  queueClair: rugu([[80, 98], [91, 97], [103, 93.5], [111, 86.5], [115.5, 79.5], [118, 83], [111, 90], [100, 96], [88, 100]], 0.5),
  corpsMiOmbre: rugu([[60, 52], [100, 52], [100, 118], [38, 118], [48, 108], [58, 103], [64, 94], [65, 82], [63, 68]], 1, 3),
  corpsOmbre: rugu([[73, 52], [100, 52], [100, 118], [46, 118], [58, 111], [70, 105], [77, 96], [79, 83], [76, 68]], 0.9, 3),
  corpsLumiere: rugu([[28, 52], [52, 52], [49, 64], [45, 78], [44, 92], [47, 103], [42, 118], [28, 118]], 0.9, 3),
  corpsVentre: rugu(NAV_PTS.ventre, 0.9, 2),
  ombreMenton: lisse([[44, 59], [52, 66], [60, 68], [68, 66], [76, 59], [78, 52], [42, 52]], true),
  touchesCorps: { ombre: touchesCorps.ombre.join(''), clair: touchesCorps.clair.join(''), ventre: touchesCorps.ventre.join('') },
  touchesQueue: touchesQueue.join(''),
  touchesTete: touchesTete.join(''),
  teteLumiere: rugu([[26, 44], [38, 43], [38, 48], [36, 54], [32, 62], [26, 62]], 0.6, 2),
  teteOmbre: rugu([[86, 44], [96, 42], [96, 62], [66, 62], [78, 54], [84, 49]], 0.7, 2),
  museauLevre: rugu([[48, 47], [53, 51.6], [60, 53], [67, 51.6], [72, 47], [68, 49.6], [60, 51], [52, 49.6]], 0.3, 1),
  /* le visage */
  nez: 'M54.4 37.6C54.4 34.9 65.6 34.9 65.6 37.6C65.6 41.2 62.2 43.6 60 43.6C57.8 43.6 54.4 41.2 54.4 37.6Z',
  philtrum: 'M60 43.4V46.6',
  pores: PORES.map(([x, y]) => `M${x} ${y}h.01`).join(''),
  vibrissesG: ['M49.6 44.4Q39.8 40 29.8 40.4', 'M49 47Q36.8 45.8 27.8 48.6', 'M50.4 49.6Q39 50.8 31 56.6'],
  vibrissesD: ['M70.4 44.4Q80.4 40 90.6 39.8', 'M71 47Q82.6 45.5 92 48.6', 'M69.6 49.6Q80 51 88.8 56.3'],
  oeilG: [49.4, 31, 3.1, 2.9] as Ell,
  oeilD: [70.6, 31, 3.1, 2.9] as Ell,
  paupiereG: 'M44.6 29.2Q49.2 26.2 54 28.6',
  paupiereD: 'M66 28.6Q70.8 26.2 75.4 29.2',
  oreilleG: [35.6, 22.5, 4.6] as const,
  oreilleD: [84.4, 22.5, 4.6] as const,
  /* la bouche */
  sourire: 'M54 47.4Q57 50.2 60 46.8Q63 50.2 66 47.4',
  sourirePetit: 'M55 47.8Q57.6 50 60 47.2Q62.4 50 65 47.8',
  sourireLarge: 'M52.6 46.6Q56.6 52.6 60 47.4Q63.4 52.6 67.4 46.6',
  boucheOuverte: 'M53.4 46.6Q60 49.4 66.6 46.6Q66 55 60 55Q54 55 53.4 46.6Z',
  boucheParle: 'M55.4 46.8Q60 45.8 64.6 46.8Q63.8 52.6 60 52.6Q56.2 52.6 55.4 46.8Z',
  langue: 'M56.4 52.4Q60 49.6 63.6 52.4Q62.4 54.8 60 54.8Q57.6 54.8 56.4 52.4Z',
  boucheO: [60, 49.6, 2, 2.5] as Ell,
  boucheNeutre: 'M56.6 48.4Q60 49.8 63.4 48.4',
  boucheDort: 'M57.2 48.4Q60 50 62.8 48.4',
  /* yeux fermés */
  arcG: 'M44.4 32.6Q49.4 26.4 54.4 32.6',
  arcD: 'M65.6 32.6Q70.6 26.4 75.6 32.6',
  clin: 'M65.2 32Q70.8 26.4 76.4 32',
  dortG: 'M44.6 30Q49.4 34.4 54.2 30',
  dortD: 'M65.8 30Q70.6 34.4 75.4 30',
  /* sourcils */
  sourcils: {
    calme: ['M43.8 25.4Q49 22.2 54.6 24.2', 'M65.4 24.2Q71 22.2 76.2 25.4'],
    joie: ['M43.8 24.6Q49 21.4 54.6 23.4', 'M65.4 21.8Q71 19.4 76.4 22.8'],
    curieux: ['M43.6 22.4Q49 18.4 54.8 20.8', 'M65.6 25.4Q71 24.4 76.4 26'],
    fier: ['M43.8 24Q49 20.8 54.6 22.8', 'M65.4 22.8Q71 20.8 76.2 24'],
    ecoute: ['M43.8 22.6Q49 19.2 54.6 21.4', 'M65.4 21.4Q71 19.2 76.2 22.6'],
    soutien: ['M44 25.2Q49 22.8 54.6 24.4', 'M65.4 24.4Q71 22.8 76 25.2'],
    endormi: ['M44 25.6Q49 24 54.6 25.4', 'M65.4 25.4Q71 24 76 25.6'],
  },
  /* le corps assis */
  epauleG: [46.6, 64.4, 6, 7.6] as Ell,
  epauleD: [73.4, 64.4, 6, 7.6] as Ell,
  piedG: [41, 108.6, 12, 4.9, -8] as readonly number[],
  piedD: [79, 108.6, 12, 4.9, 8] as readonly number[],
  /* bras et pattes, par pose */
  brasG: 'M45.6 66.4C46.2 71.2 48.6 74.8 52 76.8',
  brasD: 'M74.4 66.4C73.8 71.2 71.4 74.8 68 76.8',
  patteG: [52.4, 77.4, 5.4, 4.6] as Ell,
  patteD: [67.6, 77.4, 5.4, 4.6] as Ell,
  brasSalut: 'M73.2 63C81 61.4 88.6 56.6 90.8 45',
  patteSalut: [91.4, 38.6, 5.8, 6.6] as Ell,
  brasPouce: 'M73.4 63.6C80 62.2 85 60 89.2 58.6',
  poingPouce: [94.6, 58.6, 7.6, 6.6] as Ell,
  pouce: 'M89.6 56.6L89.2 50.6Q89.2 46.6 92.8 46.6Q96.2 46.6 96.2 50.6L96.4 55.6',
  doigtsPouce: 'M93.4 58.2h8M93 61h8.6M94 63.6h6.6',
  brasTend: 'M73.4 64.4C81 66.6 88 67.6 93.4 66',
  brasHanche: 'M45.6 66.4C37.4 68.4 34.8 77.4 41.2 82.4',
  patteHanche: [42.2, 83.4, 5.2, 4.4] as Ell,
  patteTend: [95.6, 67.6, 4.6, 4.2] as Ell,
  brasLivreG: 'M45.8 66.4C43.8 73 45.6 79.4 49.8 83',
  brasLivreD: 'M74.2 66.4C76.2 73 74.4 79.4 70.2 83',
  patteLivreG: [50.6, 83.4, 5, 4.4] as Ell,
  patteLivreD: [69.4, 83.4, 5, 4.4] as Ell,
  /* le galet, selon la pose */
  galetCalme: [60, 75.8, 8, 5.8] as Ell,
  galetCuri: [62.2, 78.4, 7.8, 5.8] as Ell,
  galetBas: [57.2, 80.4, 7.6, 5.6] as Ell,
  galetTendu: [98.6, 64.6, 7.2, 5.4] as Ell,
  /* l'écharpe est posée par `cosmetics.tsx` dans le repère « cou » ; ombre au sol */
  ombreSol: [60, 111.8, 36, 3.6] as Ell,
};

/* -------------------------------------------------------------------------- */
/* Le Navigateur qui dort : sur le dos, sur une ligne de vague                  */
/* -------------------------------------------------------------------------- */

const R2 = hasard(53);
const rugu2 = (pts: readonly Pt[], amp = 0.7, sub = 2) => rugueux(pts, amp, R2, { sub });

export const NAV_DORT = {
  corps: lisse([[42, 72], [50, 64], [66, 60], [84, 61], [98, 64], [107, 70], [110, 79], [105, 88], [88, 93], [66, 93], [48, 89], [42, 81]], true),
  ventre: rugu2([[50, 69], [66, 64.6], [84, 65.4], [97, 69], [102.4, 75.6], [94, 82], [74, 84.4], [57, 82.4], [49, 76]], 0.7, 2),
  ombreBas: rugu2([[38, 80], [114, 80], [114, 98], [38, 98]], 0.8, 3),
  lumiereHaut: rugu2([[38, 54], [76, 54], [64, 61], [51, 65], [44, 71], [38, 74]], 0.7, 2),
  queue: lisse([[99, 85], [107, 83], [115, 79], [120.4, 82], [119.6, 91], [112, 96], [101, 95]], true),
  queueClair: rugu2([[101, 86], [108, 84.4], [115, 81.2], [118, 83.6], [112, 90], [103, 92]], 0.4, 1),
  /** Une patte arrière en nageoire : large en haut, étroite à la base (0, 0), les doigts palmés. */
  nageoire: 'M-3.4 0L-6.2 -9.4Q-6.6 -14.6 -2.8 -15Q0 -15.4 2.8 -15Q6.6 -14.6 6.2 -9.4L3.4 0Z',
  nageoireDoigts: 'M-2.2 -14.2V-10M2 -14.4V-10',
  piedA: [104.4, 69.4, 24] as readonly number[],
  piedB: [95, 67.4, 2] as readonly number[],
  brasA: 'M55 69.6C60 74.6 65.6 74.6 70.6 72',
  brasB: 'M57 77.6C62 81 68 80.2 72.6 77',
  patteA: [71.6, 71.6, 4.6, 4.2] as Ell,
  patteB: [73.6, 76.8, 4.6, 4.2] as Ell,
  galet: [75.4, 74.2, 7.2, 5.2] as Ell,
};

/* -------------------------------------------------------------------------- */
/* Le Moussaillon : la même tête (agrandie × 1,22 par `Moussaillon.tsx`), un autre regard, un corps tout rond */
/* -------------------------------------------------------------------------- */

/** Le facteur d'agrandissement de la tête du Moussaillon (tête ≈ corps) et son centre dans la boîte de 120 × 120. */
export const MOUS_K = 1.14;
export const MOUS_CENTRE = [60, 45.5] as const;

export const MOUS_TETE = {
  oeilG: [48.2, 31.6, 3.9, 4.4] as Ell,
  oeilD: [71.8, 31.6, 3.9, 4.4] as Ell,
  arcsJoie: 'M44 33.8Q48.2 26.8 52.4 33.8M67.6 33.8Q71.8 26.8 76 33.8',
  arcsFier: 'M44.2 33.4Q48.2 27.6 52.2 33.4M67.8 33.4Q71.8 27.6 75.8 33.4',
  arcsDort: 'M44.4 30.2Q48.2 34.8 52 30.2M68 30.2Q71.8 34.8 75.6 30.2',
  joueG: [39.6, 46.2, 4.6, 3] as Ell,
  joueD: [80.4, 46.2, 4.6, 3] as Ell,
  oreilleG: [35.4, 23.4, 5.2] as const,
  oreilleD: [84.6, 23.4, 5.2] as const,
  sourcils: {
    calme: '',
    joie: '',
    fier: '',
    ecoute: '',
    endormi: '',
    curieux: 'M43.6 22.4Q48.6 18.6 54 21.4M66.4 25.2Q72 24.2 77 25.6',
    soutien: 'M43.8 24Q48.6 21 54 23.8M66 23.8Q71.4 21 76.2 24',
  } as Record<string, string>,
};

const R3 = hasard(29);
const rugu3 = (pts: readonly Pt[], amp = 0.8, sub = 3) => rugueux(pts, amp, R3, { sub });

export const MOUS_PTS: Record<'queue' | 'corps' | 'ventre', readonly Pt[]> = {
  queue: [[82, 99], [94, 99.4], [104, 96], [111, 89], [114.4, 82], [120, 85], [121, 97], [114, 108], [102, 113], [86, 113.4]],
  corps: [[44, 72], [38, 80], [33.5, 91], [32.5, 101], [37, 109], [47, 113], [60, 114], [73, 113], [83, 109], [87.5, 101], [86.5, 91], [82, 80], [76, 72], [60, 69]],
  ventre: [[48, 80], [60, 77], [72, 80], [78, 92], [76, 103], [68, 110], [60, 111.4], [52, 110], [44, 103], [42, 92]],
};

const touchesMous = { ombre: [] as string[], clair: [] as string[], ventre: [] as string[] };
for (const [x, y] of eparpille(MOUS_PTS.corps, 46, R3, 1)) {
  const d = touche(x - 2.2, y - 1.6, x + 2.2, y + 2.6, 1, 0.5);
  if (x > 66) touchesMous.ombre.push(d);
  else if (x < 52) touchesMous.clair.push(d);
  else touchesMous.ventre.push(d);
}

export const MOUS = {
  queue: lisse(MOUS_PTS.queue, true),
  queueClair: rugu3([[83, 100.6], [94, 100.8], [104, 97.4], [111, 90.6], [114.8, 85.4], [118, 88.4], [118, 97], [111, 105.6], [100, 109.8], [87, 110.4]], 0.5, 1),
  corps: lisse(MOUS_PTS.corps, true),
  corpsMiOmbre: rugu3([[60, 70], [100, 70], [100, 120], [38, 120], [46, 111], [56, 106], [62, 97], [63, 86], [61, 77]]),
  corpsOmbre: rugu3([[73, 70], [100, 70], [100, 120], [46, 120], [58, 113], [70, 108], [77, 98], [79, 87], [76, 77]]),
  corpsLumiere: rugu3([[28, 70], [50, 70], [47, 80], [43.4, 92], [42.6, 103], [46, 111], [40, 120], [28, 120]]),
  corpsVentre: rugu3(MOUS_PTS.ventre, 0.9, 2),
  ombreMenton: lisse([[44, 74], [52, 80], [60, 82], [68, 80], [76, 74], [78, 70], [42, 70]], true),
  touchesCorps: { ombre: touchesMous.ombre.join(''), clair: touchesMous.clair.join(''), ventre: touchesMous.ventre.join('') },
  piedG: [41.4, 110.2, 10.6, 4.9, -9] as readonly number[],
  piedD: [78.6, 110.2, 10.6, 4.9, 9] as readonly number[],
  epauleG: [44.4, 82.6, 6.4, 8] as Ell,
  epauleD: [75.6, 82.6, 6.4, 8] as Ell,
  /* bras et pattes, par pose : courts et ronds */
  brasG: 'M43.8 85.6C44.6 90.4 47 93.8 51 95.6',
  brasD: 'M76.2 85.6C75.4 90.4 73 93.8 69 95.6',
  patteG: [52.6, 96.2, 5.6, 4.8] as Ell,
  patteD: [67.4, 96.2, 5.6, 4.8] as Ell,
  brasSalut: 'M75.8 81.4C84 80 91 75 93.4 63.6',
  patteSalut: [93.8, 56.6, 6.2, 7] as Ell,
  brasHautG: 'M44.2 81.4C35 80.4 25.6 74.6 22.6 62',
  brasHautD: 'M75.8 81.4C85 80.4 94.4 74.6 97.4 62',
  patteHautG: [22, 54.8, 6.2, 7] as Ell,
  patteHautD: [98, 54.8, 6.2, 7] as Ell,
  brasTend: 'M76 84C83 83.6 90 82 95.6 79',
  patteTend: [97.6, 80.2, 5, 4.6] as Ell,
  brasLivreG: 'M43.6 85.6C42 92.4 44 98 48.8 101',
  brasLivreD: 'M76.4 85.6C78 92.4 76 98 71.2 101',
  patteLivreG: [50, 101.6, 5.2, 4.6] as Ell,
  patteLivreD: [70, 101.6, 5.2, 4.6] as Ell,
  /* le galet, selon la pose */
  galetCalme: [60, 92.8, 8.8, 6.4] as Ell,
  galetBas: [58, 97.4, 8.4, 6.2] as Ell,
  galetTendu: [102, 76.4, 7.8, 5.8] as Ell,
  ombreSol: [60, 113.4, 36, 3.8] as Ell,
};

/* ---- le Moussaillon qui dort : la même loutre sur le dos, la tête agrandie ---- */

const R4 = hasard(71);
const rugu4 = (pts: readonly Pt[], amp = 0.7, sub = 2) => rugueux(pts, amp, R4, { sub });

export const MOUS_DORT = {
  corps: lisse([[46, 71], [53, 62], [68, 58], [86, 59.4], [100, 63], [109, 70], [112, 79], [107, 89], [90, 94], [68, 94], [51, 90], [45, 81]], true),
  ventre: rugu4([[52, 68], [67, 63.4], [86, 64.4], [99, 68.4], [104.4, 75.6], [96, 83], [76, 85.4], [59, 83.4], [51, 76.4]], 0.7, 2),
  ombreBas: rugu4([[40, 80], [116, 80], [116, 98], [40, 98]], 0.8, 3),
  lumiereHaut: rugu4([[40, 52], [78, 52], [66, 59], [53, 64], [46, 70], [40, 73]], 0.7, 2),
  queue: lisse([[101, 86], [109, 84], [116, 80], [120.4, 83], [119.6, 92], [112, 97], [102, 96]], true),
  queueClair: rugu4([[103, 87], [110, 85.4], [116, 82.4], [118.4, 85], [112, 91], [105, 93.6]], 0.4, 1),
  piedA: [106, 70.4, 24] as readonly number[],
  piedB: [96.6, 68.4, 2] as readonly number[],
  brasA: 'M56 70.4C61 75.4 66.6 75.4 71.6 72.8',
  brasB: 'M58 78.4C63 81.8 69 81 73.6 77.8',
  patteA: [72.6, 72.4, 4.8, 4.4] as Ell,
  patteB: [74.6, 77.6, 4.8, 4.4] as Ell,
  galet: [76.4, 75, 7.6, 5.4] as Ell,
};
