/**
 * Textes d'une escale du radar d'horizon, dits au parent (fonctions pures, testées).
 */

import type { HorizonMicroStopover, MicroStopoverStage } from '@/engines/daily-life/horizon-radar';
import { STAGE_TIMING_HINT } from '@/ui/lecons/radar';
import { plainText, stripEmoji } from '../format';
import { ESCALE_MODALITY_LABELS } from '../labels';

/** Une adresse stable pour une fiche, même si deux contrôles portent le même titre. */
export const examHeadingId = (examId: string) => `controle-${examId}`;

/** « 🗺️ Visuel Zéro Écrit » devient « Carte à retenir, sans écrire » ; un libellé inconnu garde ses mots, sans emoji. */
export function escaleModality(badge: string): string {
  const clean = stripEmoji(badge);
  return ESCALE_MODALITY_LABELS[clean] ?? clean;
}

/** Ce que l'enfant fait vraiment à chaque étape (`ui/lecons/ExamSession`) : la consigne du moteur parle de « brouillard » et de « 2 fluos ». */
const STAGE_INSTRUCTIONS: Record<MicroStopoverStage, string> = {
  J_MINUS_3_SPATIAL_MAP_ZERO_PEN: 'Regarder l’essentiel de la leçon, puis le retrouver de mémoire.',
  J_MINUS_2_STANDING_ORAL_PING_PONG: 'Répondre à voix haute à quelques questions sur le cours.',
  J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS: 'Une question, puis une explication avec ses mots. Le cahier suffit aussi.',
};

/** Une étape enregistrée par une autre version peut porter un nom inconnu : on montre alors son propre texte. */
export function escaleInstruction(stopover: Pick<HorizonMicroStopover, 'stage' | 'activityInstructionFr'>): string {
  return STAGE_INSTRUCTIONS[stopover.stage] ?? plainText(stopover.activityInstructionFr, '');
}

/** « 3 jours avant », « La veille » : jamais « J-3 ». */
export function stageTiming(stopover: Pick<HorizonMicroStopover, 'stage' | 'dayOffsetLabel'>): string {
  const hint = STAGE_TIMING_HINT[stopover.stage] ?? stopover.dayOffsetLabel;
  return hint.charAt(0).toUpperCase() + hint.slice(1);
}

export function readinessNote(): string {
  return 'Les coches disent qu’une étape a été faite, pas qu’elle est réussie. Les réponses aux questions apparaissent plus bas, dans « Notions travaillées », dès qu’il y en a.';
}
