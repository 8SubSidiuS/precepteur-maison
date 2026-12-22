import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { isEngineVariant, withEngineVariant } from '@/shared/agent/engine-variant';
import { FLASH_VALIDATION_15S_CATALOG } from '@/engines/scaffolding-6e/flash-validation-15s';
import { isRecord } from './persistedShape';

/** Un Flash est une observation située, jamais à lui seul une maîtrise de la matière. */
export type FlashEvidenceScope = 'method' | 'disciplinary-check' | 'legacy-unverified';
export interface FlashEvidence {
  scope: FlashEvidenceScope;
  source: 'current-flash' | 'legacy-history';
  passed: boolean;
  /** Les anciens événements n'ont pas de date fiable : ne pas en inventer. */
  observedAt?: string;
}

export const FLASH_EVIDENCE_LABELS: Record<FlashEvidenceScope, string> = {
  method: 'Question sur la façon de travailler',
  'disciplinary-check': 'Question sur une notion du devoir',
  'legacy-unverified': 'Ancien résultat : on ne sait pas ce qu’il vérifiait',
};

/** La portée se déduit du contenu effectivement livré, jamais de la matière ou du seul libellé. */
export function flashEvidenceScope(missionId: string, mission?: unknown): FlashEvidenceScope {
  if (Object.hasOwn(FLASH_VALIDATION_15S_CATALOG, missionId)) return 'disciplinary-check';
  if (isRecord(mission) && mission.missionId === missionId && mission.answerMode === 'self_check' &&
      isEngineVariant(mission as SlicedHomeworkMission)) return 'disciplinary-check';
  if (!isRecord(mission) || mission.missionId !== missionId || mission.aidsSource !== 'agent' ||
      mission.provenance !== 'parent_reviewed_agent' || mission.answerMode !== 'verified_key' ||
      mission.homeworkMode === 'organize_only' || !Array.isArray(mission.steps)) return 'method';
  const flash = mission.flashValidation15s;
  if (!isRecord(flash) || typeof flash.transferStep !== 'number' || !Number.isInteger(flash.transferStep)) return 'method';
  const step = mission.steps[flash.transferStep - 1];
  return isRecord(step) && step.stepKind === 'answer' && typeof step.notion === 'string' && step.notion.trim() &&
    Array.isArray(flash.options) && flash.options.length >= 2 && flash.options.filter(o => isRecord(o) && o.isCorrect === true).length === 1
    ? 'disciplinary-check' : 'method';
}

/** La vue adapte aussi les anciens devoirs. Ne jamais requalifier les résultats passés. */
export function currentFlashScope(id: string, m?: SlicedHomeworkMission) {
  return flashEvidenceScope(id, m && withEngineVariant(m));
}

/** Migration pure partagée par relecture locale, export, import fichier et coffre. */
export function migrateLearningEvidence(progress: Record<string, unknown>): Record<string, unknown> {
  const raw = isRecord(progress.flashEvidenceMap) ? progress.flashEvidenceMap : {};
  const missions = new Map((Array.isArray(progress.ferryHoldMissions) ? progress.ferryHoldMissions : [])
    .filter(isRecord).map(m => [m.missionId, m]));
  const evidence: Record<string, FlashEvidence> = Object.create(null);
  for (const [id, entry] of Object.entries(raw)) {
    if (!isRecord(entry) || typeof entry.passed !== 'boolean') continue;
    const current = entry.source === 'current-flash' && progress.learningEvidenceVersion === 1;
    const scope: FlashEvidenceScope = current
      ? flashEvidenceScope(id, missions.get(id))
      : entry.scope === 'method' ? 'method' : 'legacy-unverified';
    evidence[id] = {
      scope, source: current ? 'current-flash' : 'legacy-history', passed: entry.passed,
      ...(typeof entry.observedAt === 'string' && Number.isFinite(Date.parse(entry.observedAt))
        ? { observedAt: entry.observedAt } : {}),
    };
  }
  if (isRecord(progress.flashValidationPassedMap)) {
    for (const [id, passed] of Object.entries(progress.flashValidationPassedMap)) {
      if (passed !== true || evidence[id]) continue;
      const mission = missions.get(id);
      const flash = isRecord(mission) && isRecord(mission.flashValidation15s) ? mission.flashValidation15s : null;
      const recognizableMethod = Array.isArray(flash?.options) &&
        flash.options.some((o) => isRecord(o) && o.id === 'flash_relire') &&
        flash.options.some((o) => isRecord(o) && o.id === 'flash_vite');
      // Le contenu conservé permet parfois d'identifier la relecture. Le seul nom de la mission
      // ou la matière ne suffit pas : un booléen historique ne décrit pas la question posée.
      evidence[id] = {
        scope: recognizableMethod ? 'method' : 'legacy-unverified',
        source: 'legacy-history', passed: true,
      };
    }
  }
  return {
    ...progress,
    learningEvidenceVersion: 1,
    flashEvidenceMap: evidence,
    // Un ancien compteur « victoires authentiques » ne constitue pas une preuve de transfert.
    consecutiveAuthenticWinsAtCran: 0,
  };
}
