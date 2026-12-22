/**
 * Un brouillon d'outil est-il un TRAVAIL qui attend ? La carte « Ton travail t'attend » de l'accueil ne doit s'afficher que
 * pour du travail : un calcul posé, un texte collé, une figure, des nombres placés. Pas pour ce qui se garde sans être un
 * travail :
 * - des compétences gagnées et des préférences (voix choisie, réglages du lecteur : sans texte, rien à reprendre ; avec un
 *   texte, c'est `lecteur/texte` qui compte) ;
 * - l'onglet ou le mode qu'elle regardait (Comparer, Les durées, Lire un point, un défi ouvert) ;
 * - ce qu'elle a seulement regardé dans un outil de consultation : une case touchée dans le tableau des tables, une seule
 *   table affichée ;
 * - un simple réglage : le système d'unités ou l'unité de départ (« Masses »), le papier de la feuille, la forme d'une bande, une
 *   opération choisie sans nombre. Dans chaque outil, « Recommencer » est déjà grisé tant qu'elle n'a rien écrit, placé ou
 *   colorié : l'accueil dit la même chose que l'outil.
 */

import { isConjugationState } from './conjugaison/etat';
import { isMotList, isText } from './anglais/etat';
import { isString } from './lecteur/reglages';
import { isTableDraft } from './ConversionTable';
import { isDurationDraft } from './conversions/DurationTool';
import { isLineDraft, EMPTY_LINE } from './droite/model';
import { isCompareDraft, EMPTY_COMPARE } from './fractions/CompareTab';
import { isColorDraft } from './fractions/ColorTab';
import { isEqualDraft } from './fractions/EqualTab';
import { isFractionLineDraft, EMPTY_FRACTION_LINE } from './fractions/LineTab';
import { isQuantityDraft, EMPTY_QUANTITY } from './fractions/QuantityTab';
import { isProblemDraft } from './FunnelPanel';
import { isFeuilleDraft } from './geometrie/draft';
import { isOperationsDraft } from './operations/draft';
import { isTablesDraft } from './tables/draft';
import { isMapDraft, MAP_DRAFT_PREFIX } from './inventions/PersonalMapDraft';

/**
 * Vrai si ce brouillon est du travail à reprendre. Une valeur abîmée n'en est pas un : l'outil l'ignore et repart d'un
 * écran neuf (voir `useToolDraft`).
 */
export function isWorkDraft(key: string, value: unknown): boolean {
  if (key.startsWith(MAP_DRAFT_PREFIX)) {
    return isMapDraft(value) && Boolean(value.legend.trim() || value.source.trim());
  }
  if (key === 'tables/vue') {
    // Une partie de cache-cache commencée, ou des cases à revoir : oui. La vue, la case touchée, la table regardée : non.
    return isTablesDraft(value) && (value.hide !== null || value.review.length > 0);
  }
  if (key === 'droite/ligne') {
    // Des nombres placés, un point marqué, une échelle recopiée de son devoir : oui. Le seul choix de l'activité : non.
    return (
      isLineDraft(value) &&
      (value.points.length > 0 ||
        value.marked !== null ||
        value.typed !== '' ||
        value.zoom.length > 0 ||
        value.start !== EMPTY_LINE.start ||
        value.step !== EMPTY_LINE.step)
    );
  }
  // Ce qu'elle a tapé, posé, colorié ou tracé compte ; un réglage seul ne compte pas (voir plus haut).
  switch (key) {
    case 'lecteur/texte':
      return isString(value) && value.trim().length > 0;
    case 'anglais/saisie':
      return isText(value) && value.trim().length > 0;
    case 'anglais/mots':
      return isMotList(value) && value.length > 0;
    case 'conversions/tableau':
      return isTableDraft(value) && (value.value !== '' || value.answer !== '');
    case 'conversions/durees':
      return isDurationDraft(value) && (value.value !== '' || value.answer !== '' || Object.values(value.parts).some((part) => part !== ''));
    case 'conversions/probleme':
      return isProblemDraft(value) && (value.text !== '' || value.expr !== '' || value.sentence !== '' || value.extras.length > 0);
    case 'fractions/colorier':
      return isColorDraft(value) && value.colored.length > 0;
    case 'fractions/comparer':
      return (
        isCompareDraft(value) &&
        (value.guess !== null ||
          value.revealed ||
          value.a.n !== EMPTY_COMPARE.a.n ||
          value.a.d !== EMPTY_COMPARE.a.d ||
          value.b.n !== EMPTY_COMPARE.b.n ||
          value.b.d !== EMPTY_COMPARE.b.d)
      );
    case 'fractions/egales':
      return isEqualDraft(value) && value.chain.length > 1;
    case 'fractions/quantite':
      return (
        isQuantityDraft(value) &&
        (value.one !== '' ||
          value.all !== '' ||
          value.whole !== EMPTY_QUANTITY.whole ||
          value.f.n !== EMPTY_QUANTITY.f.n ||
          value.f.d !== EMPTY_QUANTITY.f.d)
      );
    case 'fractions/droite':
      return (
        isFractionLineDraft(value) &&
        (value.picked !== null ||
          value.revealed ||
          value.f.n !== EMPTY_FRACTION_LINE.f.n ||
          value.f.d !== EMPTY_FRACTION_LINE.f.d ||
          value.max !== EMPTY_FRACTION_LINE.max)
      );
    case 'operations/courante':
      return isOperationsDraft(value) && (value.entry.a !== '' || value.entry.b !== '' || value.posed !== null || value.previous !== null);
    case 'conjugaison/verbe':
      return isConjugationState(value) && (value.verbe !== '' || value.affiche !== '');
    default:
      // La feuille de géométrie (libre ou d'un défi) : des tracés, ou une feuille effacée qu'elle peut remettre.
      if (key === 'geometrie/feuille' || key.startsWith('geometrie/defi-')) {
        return isFeuilleDraft(value) && (value.ops.length > 0 || (value.backup?.length ?? 0) > 0);
      }
      return false;
  }
}
