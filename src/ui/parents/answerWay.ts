/**
 * « Façon de répondre » des Signaux de ce soir : ce que l'écran de l'enfant fait vraiment de la saisie, lu dans la
 * disposition d'écran (`sduiLayoutDirective`), la même que celle du Laboratoire.
 *
 * L'ancien texte venait de l'arbitrage de la double tâche (`dualTaskArbitration`), que NI l'écran de l'enfant NI aucune
 * autre page ne lit : calculé à partir d'une difficulté de 0,65 posée d'office et d'une énergie « moyenne » supposée, il
 * concluait « Voix et boutons à cliquer, pour ménager les mains / Notion exigeante » pour tous les enfants, tous les soirs,
 * pendant que la disposition d'écran du Laboratoire disait « Clavier et souris, comme d'habitude ».
 */

import type { WorkspaceLayoutDirective } from '@/ai/schemas/sdui.schema';
import { plainText } from './format';
import { motorModeText } from './labels';

export interface AnswerWayLines {
  headline: string;
  why: string;
  /** Rien n'est adapté : la carte reste calme. */
  calm: boolean;
}

/**
 * Les adaptations qui touchent à la façon de répondre : saisie au clavier ou à la voix, boutons à cliquer, amorce posée, cibles
 * plus grandes. Les autres (loupe sur un énoncé chargé, aide à la lecture, mono-focus) ne changent rien à la saisie et ont leur
 * place ailleurs (« À l’écran ») : sous le titre « Clavier et souris, comme d'habitude », la ligne d'une loupe
 * (« Visuo-Spatiale Auto… Loupe Cognitive Dynamique ») répondait à une autre question, dans le jargon du moteur.
 */
const INPUT_MUTATION = /^Mutation (?:Motrice|Télégraphe|Loi de Fitts|Télécommande F3|Filet de Sécurité)/u;

export function answerWayLines(
  directive: Pick<WorkspaceLayoutDirective, 'motorInputMode' | 'activeMutationsList' | 'whyTraceParentAudit'>,
  childName: string
): AnswerWayLines {
  const nominal = directive.activeMutationsList.length === 0;
  const input = directive.activeMutationsList.filter((line) => INPUT_MUTATION.test(line));
  // Cette carte ne parle que de la réponse : « Rien n’est adapté : l’écran reste comme d’habitude » y contredisait la carte voisine
  // « À l’écran : Un premier indice déjà ouvert », car cette adaptation-là n’est pas dans la disposition d’écran.
  const why = nominal && directive.motorInputMode !== 'HYBRID_KEYBOARD_NOMINAL'
    ? plainText(directive.whyTraceParentAudit, childName)
    : input.length > 0
      ? input.map((line) => plainText(line, childName)).join(' · ')
      : 'Rien ne change dans la façon de répondre.';
  return {
    headline: motorModeText(directive.motorInputMode),
    // Une ligne du moteur n'a pas de point final ; la carte écrit une autre phrase à la suite.
    why: /[.!?…]$/u.test(why) ? why : `${why}.`,
    calm: input.length === 0 && directive.motorInputMode === 'HYBRID_KEYBOARD_NOMINAL',
  };
}
