import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { CompetencyId } from './competencies';

export interface DecompositionItem { id: string; label: string; kind: 'action' | 'data' }
export interface DecompositionPlan {
  version: 1;
  sourceText: string;
  items: DecompositionItem[];
  steps: { id: string; actionIds: string[] }[];
  selectedDataIds: string[];
  explanation: string;
  usedProposal: boolean;
}
export interface SavedDecomposition { plan: DecompositionPlan; savedAt: string }
export interface DecompositionActivity {
  version: 1;
  sourceText: string;
  competencyIds: readonly CompetencyId[];
  items: DecompositionItem[];
  reference: null | {
    requiredActionIds: string[];
    requiredDataIds: string[];
    dependencies: { before: string; after: string; explanation: string }[];
  };
}
export interface DecompositionFeedback {
  status: 'coherent' | 'to-adjust' | 'not-evaluated';
  messages: string[];
}

const CONVERSION_STATEMENT = 'Un navire parcourt 4,5 km le long de la côte puis encore 200 m pour accoster au quai. 1) Convertis 4,5 km en mètres. 2) Calcule la distance totale parcourue en mètres.';

/** Une référence est liée au texte exact, jamais au seul ID d'une mission importée. */
export function decompositionActivity(mission: Pick<SlicedHomeworkMission, 'missionId' | 'rawStatementText' | 'steps' | 'highlightedDataTokens'>): DecompositionActivity {
  const common = { version: 1 as const, sourceText: mission.rawStatementText, competencyIds: ['COMP-02', 'COMP-03', 'COMP-20'] as const };
  if (mission.missionId === 'mission_6e_conversions_piege_03' && mission.rawStatementText === CONVERSION_STATEMENT) {
    return {
      ...common,
      items: [
        { id: 'distance', kind: 'action', label: 'Repérer la distance en kilomètres' },
        { id: 'approche', kind: 'action', label: 'Repérer la distance finale en mètres' },
        { id: 'convertir', kind: 'action', label: 'Convertir les kilomètres en mètres' },
        { id: 'additionner', kind: 'action', label: 'Additionner les deux distances en mètres' },
        { id: 'km', kind: 'data', label: '4,5 km' },
        { id: 'm', kind: 'data', label: '200 m' },
      ],
      reference: {
        requiredActionIds: ['distance', 'approche', 'convertir', 'additionner'], requiredDataIds: ['km', 'm'],
        dependencies: [
          { before: 'distance', after: 'convertir', explanation: 'Repère d’abord la distance en kilomètres avant de la convertir.' },
          { before: 'convertir', after: 'additionner', explanation: 'Convertis d’abord les kilomètres en mètres : les deux distances doivent avoir la même unité.' },
          { before: 'approche', after: 'additionner', explanation: 'Repère d’abord les 200 m de la fin du trajet avant de les ajouter.' },
        ],
      },
    };
  }
  return {
    ...common,
    items: [
      ...mission.steps.slice(0, 20).map((step, index): DecompositionItem => ({ id: `action-${index}`, kind: 'action', label: step.planAHighEnergy.instructionLine.slice(0, 300) })),
      ...mission.highlightedDataTokens.slice(0, 20).map((label, index): DecompositionItem => ({ id: `data-${index}`, kind: 'data', label: label.slice(0, 300) })),
    ],
    reference: null,
  };
}

export function emptyDecomposition(activity: DecompositionActivity): DecompositionPlan {
  return { version: 1, sourceText: activity.sourceText, items: activity.items.map((item) => ({ ...item })), steps: [], selectedDataIds: [], explanation: '', usedProposal: false };
}

export function proposeDecomposition(activity: DecompositionActivity): DecompositionPlan {
  return {
    ...emptyDecomposition(activity), usedProposal: true,
    steps: activity.items.filter((item) => item.kind === 'action').map((item) => ({ id: `step-${item.id}`, actionIds: [item.id] })),
    selectedDataIds: activity.items.filter((item) => item.kind === 'data').map((item) => item.id),
  };
}

export function decompositionStepLabels(plan: DecompositionPlan): string[][] {
  const items = new Map(plan.items.map(({ id, label }) => [id, label.replace(/^Étape\s+(?:[①-⑳]|\d+)(?:\s+\([^)]*\))?\s*:\s*/iu, '')]));
  return plan.steps.map(({ actionIds }) => actionIds.map((id) => items.get(id)!));
}

export function decompositionProposalStepsText(activity: DecompositionActivity, plan = proposeDecomposition(activity)): string {
  return decompositionStepLabels(plan).map((labels, index) => {
    const actions = labels.map((label) => /[.!?…]$/u.test(label) ? label : `${label}.`);
    return `Étape ${index + 1}. ${actions.join(' ')}`;
  }).join(' ');
}

/** L'ordre est partiel : seules les dépendances publiées sont imposées. Pas de note ni de maîtrise déduite. */
export function evaluateDecomposition(activity: DecompositionActivity, plan: DecompositionPlan): DecompositionFeedback {
  const reference = activity.reference;
  const known = new Map(activity.items.map((item) => [item.id, item]));
  const selected = [...plan.steps.flatMap((step) => step.actionIds), ...plan.selectedDataIds];
  const changedSelection = selected.some((id) => {
    const original = known.get(id);
    const item = plan.items.find((candidate) => candidate.id === id);
    return !original || original.label !== item?.label || original.kind !== item.kind;
  });
  if (!reference || plan.sourceText !== activity.sourceText || changedSelection) {
    return { status: 'not-evaluated', messages: ['Ton plan est prêt. Ici, Précepteur ne peut pas te dire s’il est juste ou faux. Relis tes étapes et vérifie leur ordre.'] };
  }
  const actions = plan.steps.flatMap((step) => step.actionIds);
  const messages: string[] = [];
  for (const id of reference.requiredActionIds) if (!actions.includes(id)) messages.push(`Il manque une action utile : ${known.get(id)!.label}.`);
  for (const id of reference.requiredDataIds) if (!plan.selectedDataIds.includes(id)) messages.push(`Pense aussi au nombre « ${known.get(id)!.label} ».`);
  for (const dependency of reference.dependencies) {
    if (actions.includes(dependency.before) && actions.includes(dependency.after) && actions.indexOf(dependency.before) > actions.indexOf(dependency.after)) messages.push(dependency.explanation);
  }
  return messages.length
    ? { status: 'to-adjust', messages }
    : { status: 'coherent', messages: ['Cet ordre fonctionne : chaque calcul arrive après les nombres dont il a besoin. Au début, tu peux repérer les deux distances dans l’ordre que tu veux.'] };
}

export function toggleDecompositionItem(plan: DecompositionPlan, id: string): DecompositionPlan {
  const item = plan.items.find((entry) => entry.id === id);
  if (!item) return plan;
  if (item.kind === 'data') return { ...plan, selectedDataIds: plan.selectedDataIds.includes(id) ? plan.selectedDataIds.filter((entry) => entry !== id) : [...plan.selectedDataIds, id] };
  const selected = plan.steps.some((step) => step.actionIds.includes(id));
  return {
    ...plan,
    steps: selected
      ? plan.steps.map((step) => ({ ...step, actionIds: step.actionIds.filter((entry) => entry !== id) })).filter((step) => step.actionIds.length).map((step) => ({ ...step, id: `step-${step.actionIds[0]}` }))
      : [...plan.steps, { id: `step-${id}`, actionIds: [id] }],
  };
}

export function moveDecompositionStep(plan: DecompositionPlan, id: string, direction: -1 | 1): DecompositionPlan {
  const index = plan.steps.findIndex((step) => step.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= plan.steps.length) return plan;
  const steps = [...plan.steps];
  [steps[index], steps[target]] = [steps[target], steps[index]];
  return { ...plan, steps };
}

export function groupDecompositionStep(plan: DecompositionPlan, id: string): DecompositionPlan {
  const index = plan.steps.findIndex((step) => step.id === id);
  if (index < 0 || index >= plan.steps.length - 1) return plan;
  const steps = [...plan.steps];
  steps.splice(index, 2, { id, actionIds: [...steps[index].actionIds, ...steps[index + 1].actionIds] });
  return { ...plan, steps };
}

export function splitDecompositionStep(plan: DecompositionPlan, id: string): DecompositionPlan {
  return { ...plan, steps: plan.steps.flatMap((step) => step.id === id ? step.actionIds.map((actionId) => ({ id: `step-${actionId}`, actionIds: [actionId] })) : [step]) };
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
const boundedText = (value: unknown, length: number): value is string => typeof value === 'string' && value.length <= length;

/** Frontière fichier/coffre/localStorage. Aucune fonction, verdict ou observation n'est importé. */
export function sanitizeDecompositionPlan(value: unknown): DecompositionPlan | null {
  if (!record(value) || value.version !== 1 || !boundedText(value.sourceText, 100_000) || !boundedText(value.explanation, 2000) || typeof value.usedProposal !== 'boolean') return null;
  if (!Array.isArray(value.items) || value.items.length > 40 || !Array.isArray(value.steps) || value.steps.length > 40 || !Array.isArray(value.selectedDataIds) || value.selectedDataIds.length > 40) return null;
  const items: DecompositionItem[] = [];
  for (const item of value.items) {
    if (!record(item) || !validId(item.id) || !boundedText(item.label, 300) || !item.label.trim() || !['action', 'data'].includes(item.kind as string) || items.some((other) => other.id === item.id)) return null;
    items.push({ id: item.id, kind: item.kind as DecompositionItem['kind'], label: item.label });
  }
  const steps: DecompositionPlan['steps'] = [];
  const used = new Set<string>();
  for (const step of value.steps) {
    if (!record(step) || !validId(step.id) || steps.some((other) => other.id === step.id) || !Array.isArray(step.actionIds) || !step.actionIds.length || step.actionIds.length > 40) return null;
    const actionIds: string[] = [];
    for (const id of step.actionIds) {
      if (!validId(id) || used.has(id) || !items.some((item) => item.id === id && item.kind === 'action')) return null;
      used.add(id); actionIds.push(id);
    }
    steps.push({ id: step.id, actionIds });
  }
  const selectedDataIds: string[] = [];
  for (const id of value.selectedDataIds) {
    if (!validId(id) || selectedDataIds.includes(id) || !items.some((item) => item.id === id && item.kind === 'data')) return null;
    selectedDataIds.push(id);
  }
  return { version: 1, sourceText: value.sourceText, items, steps, selectedDataIds, explanation: value.explanation, usedProposal: value.usedProposal };
}

export function sanitizeDecompositionPlans(value: unknown): Record<string, SavedDecomposition> {
  const result: Record<string, SavedDecomposition> = {};
  if (!record(value)) return result;
  for (const [id, entry] of Object.entries(value).slice(0, 100)) {
    if (!validId(id) || !record(entry) || typeof entry.savedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(entry.savedAt) || !Number.isFinite(Date.parse(entry.savedAt))) continue;
    const plan = sanitizeDecompositionPlan(entry.plan);
    if (plan) result[id] = { plan, savedAt: entry.savedAt };
  }
  return result;
}
