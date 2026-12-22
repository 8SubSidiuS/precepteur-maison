/**
 * Le kit partagé des illustrations (Tome 13, bible v1) : palette unique, géométrie, primitives, budget. Propriété du directeur
 * artistique : un illustrateur de zone qui a besoin d'une primitive la DEMANDE, il ne la recopie pas chez lui.
 *
 * Importer par ce fichier : `import { Decor, Defs, Mer, R, mix } from '@/ui/illustrations/atelier';`
 *
 * Le rangement d'intégration (2026-10-21) y a promu les primitives que les cinq zones avaient écrites chez elles : les objets posés
 * (`objets`), le papier et le registre C (`papier`), les chiffres tracés (`chiffres`), les pièces de décor (`decors`), le fond de carte
 * marine (`carte`) et le cadre des vignettes d'objet-indice (`cadre`).
 */

export { BUDGET, SCREEN_BUDGET, detailPour, type DecorBudget, type DecorKind, type Detail } from './budget';
export { CadreVignette, HAUTEUR_VIGNETTE, LARGEUR_VIGNETTE, fondDe, solDe } from './cadre';
export { MOUS, MOUS_CENTRE, MOUS_DORT, MOUS_K, MOUS_PTS, MOUS_TETE, NAV, NAV_DORT, NAV_PTS, type Ell } from './cap/formes';
export { PELAGE, bords, ellipse, traitEncre } from './cap/pelage';
export { BulleAstronaute, EcharpeCou, FrontDegrade, Nageoire, PouceLeve } from './cap/pieces';
export { SPOTS, spotTransform, type Spot } from './cap/repere';
export { ChartLines, CompassRose, FarIslet, FondDeCarte, chartSeaBackground, type ChartUnivers } from './carte';
export { tracesChiffres, tracesChiffresPlaces } from './chiffres';
export { Astre, Ciel, Etoiles, Filament, Nuage } from './ciel';
export { Decor, Defs, Fin, Jour, Nuit, useDecor, useDegrade, useIdLocal, type DegradeNom } from './Decor';
export {
  AnneauRond, BancDeBrume, Cairn, Damier, Fanion, IleSocle, Mat, PhareReduit, Port, Refuge, Station, Tribune, rubanChemin, terreDe,
  type FanionProps,
} from './decors';
export { Cretes, Frange, Mer, Reflet, VagueAvant } from './eau';
export {
  bandeOndulee, bloc, cheminCoeur, coin, creteOndulee, dedans, disque, eparpille, etincelle, f, fenetres, gerbe, graineDe, hasard, limbe, lisse,
  mouettes, onde, points, pointsCourbe, pointsEllipse, polygone, polyligne, rugueux, tache, touche, traitsHorizontaux, tremble, type Hasard, type Pt,
} from './geometrie';
export { Faisceaux, Lueur, OmbrePortee, ReflectionVerticale } from './lumiere';
export { Boite, Bulle, Crayon, Engrenage, Forme, Loupe, Maisonnette, Ombre, Sol, cheminBulle, cheminEngrenage } from './objets';
export {
  CachetPoste, ECHO, LAVIS, PAPIER, PAPIER_OMBRE, Ruban, bague, cerclePlume, griffe, petitesLignes, quadrillage,
} from './papier';
export {
  clairDe, contour, darken, lighten, matiere, mix, ombreDe, R, ROLES, ROLES_MATIERE, role, tint, tonsDe, traitDe, voile, type RoleNom, type Tons,
} from './palette';
export { Phare, type PhareProps } from './phare';
export { Cypres, Goemon, Ilot, Lointain, Maison, Olivier, Rocher, RocherAvant } from './terre';
export { Anneau, CadrePeint, Lisere, RouteAVenir, RouteFaite, courbeDeRoute } from './traits';
export { Voilier } from './voilier';
export { EtudePeinte, PaysagePeint } from './Peinture';
