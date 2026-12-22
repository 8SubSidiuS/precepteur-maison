import { fractionFormConflict, invalidFraction, sameNumber } from '@/engines/numbers/verified-quantity';
import { cardChoices, type VisualCard, type VisualCards } from './visual-cards';

// Only infer an answer for a direct reading. A fraction drawing may also illustrate
// a calculation, a comparison or a classification with entirely different answers.
const whichPart = /^quelle (?:fraction|part|proportion)(?: de (?:la |cette )?(?:bande|figure|surface|barre)| du (?:rectangle|tout|disque))? (?:est(?:-elle)? |(?:correspond à|représente) la partie )((?:non |pas )?(?:hachurée|coloriée|colorée)|blanche|vide)(?: sur (?:la |cette )?bande)?\s*[?.!]?$/u;

function numericLabel(text: string) {
  // NFKC expands individual fraction glyphs (½) but would turn a mixed number (1½) into 11⁄2.
  const label = text.trim();
  const value = (label.length === 1 ? label.normalize('NFKC') : label).replaceAll('∕', '/');
  return /^[+−-]?\d+\s*[/⁄]\s*[+−-]?\d+$/u.test(value) ? value : undefined;
}

export function readBand({ graphic, clue, label }: VisualCard) {
  if (graphic?.type !== 'fraction') return;
  const fraction = numericLabel(label);
  const prompt = clue.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/n['’]est(-elle)? pas /u, 'est non ');
  const part = whichPart.exec(prompt)?.[1];
  if (!fraction || !part) return;
  const blank = /^(?:non |pas |blanche|vide)/u.test(part);
  const count = blank ? graphic.parts - graphic.filled : graphic.filled;
  const expected = count + '/' + graphic.parts;
  return { expected, blank, fraction, matches: sameNumber(expected, fraction) };
}

export function bandErrors(activity: VisualCards) {
  return activity.cards.flatMap((card, index) => {
    if (card.graphic?.type !== 'fraction') return [];
    const reading = readBand(card);
    if (!reading || reading.matches) return [];
    if (invalidFraction(reading.fraction)) return [{ index, message: 'Le dénominateur d’une fraction ne peut pas être zéro.' }];
    const part = reading.blank ? 'non hachurée' : 'hachurée';
    return [{ index, message: 'La partie ' + part + ' représente ' + reading.expected + ' de la bande. Vérifier le dessin ou remplacer « ' +
      card.label + ' » par une fraction de même valeur que ' + reading.expected + '.' }];
  });
}

export function bandChoice(card: VisualCard, choice: string, instruction: string) {
  if (choice === card.label) return 'correct';
  const reading = readBand(card);
  const value = numericLabel(choice);
  if (!reading?.matches || !value || !sameNumber(reading.expected, value)) return 'retry';
  if (fractionFormConflict(reading.fraction, value, instruction.replace(/\bconsignes?\b/giu, '')) ||
    /(?:garde|respecte|reprends|conserve).*(?:nombre (?:total )?de parts|découpage|en bas)|sans (?:réduire|simplifier)/iu.test(instruction)) return 'form';
  return 'equivalent';
}

export function acceptedLabels(card: VisualCard, choices: string[], instruction: string) {
  return choices.filter(label => ['correct', 'equivalent'].includes(bandChoice(card, label, instruction)));
}

export function equivalentChoices(activity: VisualCards, instruction: string) {
  const choices = cardChoices(activity);
  for (const card of activity.cards) {
    const labels = acceptedLabels(card, choices, instruction);
    if (labels.length > 1) return labels;
  }
}
