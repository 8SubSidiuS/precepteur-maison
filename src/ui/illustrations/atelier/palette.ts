/**
 * La fabrique de palette UNIQUE des illustrations (elle remplace `route/tokens.ts`, `lecons/palette.ts` et `objets/palette.ts` :
 * chaque zone migre vers celle-ci).
 *
 * Deux outils : le mélange (`mix`, `tint`, `lighten`, `darken`) et les RÔLES (`R`, des `var(--il-…)` définis dans `tokens.css`).
 * Règle : un dessin parle de rôles ; il ne mélange à la main que pour une nuance locale (`mix(R.brume, 40, R.mer1)`),
 * jamais deux jetons bruts. `white` et `black` ne servent que de bout de mélange : jamais une couleur posée seule.
 *
 * « Des valeurs, pas de l'alpha » : une nuance se pose avec un mélange opaque (`mix(R.mer1, 30, R.mer2)`), pas avec `opacity`
 * (les lavis translucides sont comptés par le budget de rendu : 12 par bandeau, 6 par vignette, 0 pour Cap et les outils).
 */

/** `a` à `pct` %, complété par `b`, en oklab. */
export const mix = (a: string, pct: number, b: string): string => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/** `c` à `pct` % d'opacité : la teinte seule, qui se pose sur n'importe quel fond (compte comme un lavis). */
export const tint = (c: string, pct: number): string => mix(c, pct, 'transparent');

/** Éclaircit vers le blanc (`pct` % de blanc). */
export const lighten = (c: string, pct = 30): string => mix('white', pct, c);

/** Assombrit vers le noir (`pct` % de noir). */
export const darken = (c: string, pct = 25): string => mix('black', pct, c);

/** Un rôle de la palette d'atelier : `role('brume')` → `var(--il-brume)`. */
export const role = (nom: RoleNom): string => `var(--il-${nom})`;

/** Les noms de rôles (sans le préfixe `--il-`). `tokens.test.ts` vérifie qu'ils sont tous définis, de jour et de nuit. */
export const ROLES = [
  'nuit',
  // la palette de l'univers (scènes propres à un univers seulement)
  'u-1', 'u-2', 'u-3', 'u-4',
  // papier et feuille
  'papier', 'feuille', 'feuille-ombre', 'papier-chaud', 'papier-chaud-ombre', 'quadrillage', 'trait', 'trait-vert', 'stylo', 'surligneur',
  // ciel, brume, lointain
  'ciel-haut', 'ciel-zenith', 'ciel-bas', 'horizon', 'brume', 'loin', 'cote', 'nuage', 'nuage-ombre',
  // mer
  'mer-1', 'mer-2', 'mer-3', 'mer-4', 'ecume',
  // lumière
  'lumiere', 'lueur',
  // murs et rouges
  'mur', 'mur-mi', 'mur-ombre', 'rouge', 'rouge-clair', 'rouge-ombre',
  // roche, métal, encre
  'roche', 'roche-clair', 'roche-ombre', 'metal', 'encre',
  // végétation, terre
  'vert', 'vert-ombre', 'terre',
  // accent de l'enfant
  'acc', 'acc-clair', 'acc-ombre', 'lisere',
  // objets de bureau
  'bois', 'gomme', 'metal-clair', 'objet-vert', 'objet-bleu',
  // les encres d'un tampon
  'encre-kelp', 'encre-cap', 'encre-lilac', 'encre-buoy', 'encre-wax', 'encre-wax-texte',
  // Cap
  'pelage-base', 'pelage', 'pelage-clair', 'pelage-ombre', 'pelage-creux', 'pelage-visage', 'pelage-museau', 'cap-encre',
  'galet', 'galet-clair', 'galet-ombre', 'langue', 'vibrisse', 'sol-ombre',
  // le bord sombre d'une carte
  'ombre-bord',
] as const;

/** Les rôles déclarés sur `.il` (ils dépendent de `--il-mat`, posé par le dessin). */
export const ROLES_MATIERE = ['mat', 'pierre', 'pierre-clair', 'pierre-ombre'] as const;

export type RoleNom = (typeof ROLES)[number] | (typeof ROLES_MATIERE)[number];

/** Tous les rôles, prêts à l'emploi : `R.brume`, `R.mer1`… (les tirets deviennent des chiffres accolés ou des majuscules). */
export const R = {
  u1: role('u-1'),
  u2: role('u-2'),
  u3: role('u-3'),
  u4: role('u-4'),
  papier: role('papier'),
  feuille: role('feuille'),
  feuilleOmbre: role('feuille-ombre'),
  papierChaud: role('papier-chaud'),
  papierChaudOmbre: role('papier-chaud-ombre'),
  quadrillage: role('quadrillage'),
  trait: role('trait'),
  traitVert: role('trait-vert'),
  stylo: role('stylo'),
  surligneur: role('surligneur'),
  cielHaut: role('ciel-haut'),
  cielZenith: role('ciel-zenith'),
  cielBas: role('ciel-bas'),
  horizon: role('horizon'),
  brume: role('brume'),
  loin: role('loin'),
  cote: role('cote'),
  nuage: role('nuage'),
  nuageOmbre: role('nuage-ombre'),
  mer1: role('mer-1'),
  mer2: role('mer-2'),
  mer3: role('mer-3'),
  mer4: role('mer-4'),
  ecume: role('ecume'),
  lumiere: role('lumiere'),
  lueur: role('lueur'),
  mur: role('mur'),
  murMi: role('mur-mi'),
  murOmbre: role('mur-ombre'),
  rouge: role('rouge'),
  rougeClair: role('rouge-clair'),
  rougeOmbre: role('rouge-ombre'),
  roche: role('roche'),
  rocheClair: role('roche-clair'),
  rocheOmbre: role('roche-ombre'),
  metal: role('metal'),
  encre: role('encre'),
  vert: role('vert'),
  vertOmbre: role('vert-ombre'),
  terre: role('terre'),
  acc: role('acc'),
  accClair: role('acc-clair'),
  accOmbre: role('acc-ombre'),
  lisere: role('lisere'),
  bois: role('bois'),
  gomme: role('gomme'),
  metalClair: role('metal-clair'),
  objetVert: role('objet-vert'),
  objetBleu: role('objet-bleu'),
  encreKelp: role('encre-kelp'),
  encreCap: role('encre-cap'),
  encreLilac: role('encre-lilac'),
  encreBuoy: role('encre-buoy'),
  encreWax: role('encre-wax'),
  encreWaxTexte: role('encre-wax-texte'),
  pelageBase: role('pelage-base'),
  pelage: role('pelage'),
  pelageClair: role('pelage-clair'),
  pelageOmbre: role('pelage-ombre'),
  pelageCreux: role('pelage-creux'),
  pelageVisage: role('pelage-visage'),
  pelageMuseau: role('pelage-museau'),
  capEncre: role('cap-encre'),
  galet: role('galet'),
  galetClair: role('galet-clair'),
  galetOmbre: role('galet-ombre'),
  langue: role('langue'),
  vibrisse: role('vibrisse'),
  solOmbre: role('sol-ombre'),
  ombreBord: role('ombre-bord'),
  mat: role('mat'),
  pierre: role('pierre'),
  pierreClair: role('pierre-clair'),
  pierreOmbre: role('pierre-ombre'),
} as const;

/** Les trois valeurs d'une teinte quelconque (une couleur de matière, un accent) : lumière, base, ombre, creux. */
export interface Tons {
  clair: string;
  base: string;
  ombre: string;
  creux: string;
}

export function tonsDe(couleur: string): Tons {
  return { clair: lighten(couleur, 34), base: couleur, ombre: darken(couleur, 20), creux: darken(couleur, 40) };
}

/**
 * Perspective atmosphérique : `couleur` tirée vers la brume de `voile` (0 = net, 1 = fondu dans la brume).
 * C'est ainsi que « pas encore » se voit : l'escale à faire est plus loin, plus pâle, jamais en contour pointillé.
 */
export const voile = (couleur: string, v: number): string => (v > 0 ? mix(R.brume, Math.round(v * 100), couleur) : couleur);

/** Le contour fin d'une teinte : sa teinte d'ombre, jamais noire (R7). */
export const contour = (couleur: string, pct = 40): string => darken(couleur, pct);

/** Les valeurs d'une matière d'objet : `tonsDe` (lumière, base, ombre, creux) et le trait de contour, plus sombre que le creux. */
export const matiere = (base: string): Tons & { trait: string } => ({ ...tonsDe(base), trait: darken(base, 46) });

/** Le trait fin d'une forme du Hors-piste : l'ombre de SA couleur à 42 %, mêlée à elle (R7), jamais noir, jamais un brun épais. */
export const traitDe = (couleur: string): string => mix(darken(couleur, 42), 55, couleur);

/** Une couleur plus claire (la lumière, en haut à gauche) et plus profonde (le côté sombre) : les deux valeurs d'un volume à trois valeurs. */
export const clairDe = (couleur: string): string => lighten(couleur, 30);
export const ombreDe = (couleur: string): string => darken(couleur, 22);
