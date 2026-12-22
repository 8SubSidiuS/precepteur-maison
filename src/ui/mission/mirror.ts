/**
 * Miroir métacognitif (Why-Trace vue enfant) : quand l'écran change tout seul, on le dit en une phrase
 * simple et valorisante, sans jargon (ni « Bivouac », ni « Cas A », ni « crux »). Les textes du moteur
 * servent de repli ; ils sont alors nettoyés.
 */

import type { ContextualSenseMakingVerdict } from '@/engines/data-intelligence/contextual-zscore';
import { capitalize, personalize, stripEmoji } from './text';

export type MirrorDirective = ContextualSenseMakingVerdict['workspaceMutationDirective'];

const JARGON: Array<[RegExp, string]> = [
  [/mode\s+bivouac/giu, 'mode tout doux'],
  [/voix\s*\+\s*briques(?:\s+à\s+cliquer)?/giu, 'voix et étiquettes'],
  [/briques?\s+magn[ée]tiques?/giu, 'étiquettes'],
  [/\bcrux\b/giu, 'passage difficile'],
  [/\bprise\b/giu, 'étape'],
  [/plan\s+des\s+ponts\s+du\s+ferry/giu, 'un petit schéma'],
];

export function mirrorText(params: {
  directive: MirrorDirective;
  engineText: string;
  childName: string;
  /** Vrai si l'enfant grimpe : on peut alors parler de doigts « qui ont bien grimpé ». */
  climber: boolean;
}): string {
  const { directive, engineText, childName } = params;
  switch (directive) {
    case 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS':
      return 'Tu peux répondre à voix haute ou avec des étiquettes à cliquer. Tu peux aussi continuer au clavier.';
    case 'MUTATE_TO_BIVOUAC_LOW_CONSUMPTION':
      return 'On peut avancer tout doucement, une petite étape à la fois. Tu peux demander une pause.';
    case 'MUTATE_TO_VISUAL_ISOLATION_LOUPE':
      return 'L’énoncé contient plusieurs questions. Je t’en montre une seule à la fois. Tu peux toujours ouvrir l’énoncé complet.';
    case 'ACTIVATE_CONCEPTUAL_METAPHOR_SCAFFOLD':
      return 'Ce passage demande de réfléchir. Voici un coup de pouce pour commencer.';
    default: {
      let text = personalize(stripEmoji(engineText), childName);
      for (const [pattern, replacement] of JARGON) text = text.replace(pattern, replacement);
      text = text.trim();
      return text.length > 0 ? capitalize(text) : 'J’ai ajusté l’écran à ton rythme.';
    }
  }
}
