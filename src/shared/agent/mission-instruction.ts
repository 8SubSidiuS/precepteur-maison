import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { consigneVerbMatchAt } from '@/engines/scaffolding-6e/action-verbs';

/** Highlight an instruction at the start of a clause, leaving quoted dialogue and questions intact. */
export function agentInstructionVerb(instruction: string): string | null {
  const text = instruction.normalize('NFC').replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu, ' ');
  for (const clause of text.split(/[.?!,:;\n]/u)) {
    const start = clause.trimStart();
    const match = consigneVerbMatchAt(start, 0);
    if (match) return start.slice(0, match.end);
  }
  return null;
}

/** Older MCP deliveries labelled the first word, including « Dans » or « Quelle », as an action. */
export function normalizeAgentMissionInstructions(mission: SlicedHomeworkMission): SlicedHomeworkMission {
  if (mission.aidsSource !== 'agent' || mission.homeworkMode === 'organize_only') return mission;
  const steps = mission.steps.map(step => {
    const action = agentInstructionVerb(step.planAHighEnergy.instructionLine) ?? 'Réponds';
    return action === step.actionVerbDetected ? step : { ...step, actionVerbDetected: action };
  });
  const verbs = steps.map(step => step.actionVerbDetected);
  if (steps.every((step, i) => step === mission.steps[i]) && verbs.length === mission.detectedActionVerbs.length &&
      verbs.every((verb, i) => verb === mission.detectedActionVerbs[i])) return mission;
  return { ...mission, steps, detectedActionVerbs: verbs };
}
