'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { prepareProviderSelection, type ProviderSelection } from '@/engines/delegation/provider-selection';
import { normalizeParentPreparedMissionForDisplay } from '@/stores/parentPreparationMission';
import { profileCleanupBlocksRestore, subscribeProfileCleanup } from '@/stores/profileCleanup';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { stepSourceMode } from './directives';
import { displayedMissionInstruction, firstIncompleteStepIndex } from './text';
import type { AnswerInputSource, AnswerInputSourceSnapshot } from './useAnswerInput';
import { errorMessage } from '@/shared/errorMessage';

export interface MissionTextDisplay {
  readonly mission: SlicedHomeworkMission; readonly step: MonoconsigneStep;
  readonly input: AnswerInputSource; readonly instruction: string; readonly planB: boolean; readonly landing: boolean;
  readonly blocked: boolean; readonly isValidated: () => boolean;
}
export interface MissionTextSnapshot {
  readonly revision: number; readonly answerRevision: number; readonly phase: 'work-answer' | 'work-plan-question' | 'work-check';
  readonly plan: 'A' | 'B'; readonly instruction: string;
}
export interface SelectedMissionTextCapture {
  readonly source: MissionTextSnapshot; readonly start: number; readonly end: number; readonly selection: ProviderSelection;
}
export interface MissionTextSource {
  readonly read: () => MissionTextSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly capture: (start: number, end: number, revision: number, answerRevision: number, includeAttempt: boolean) => SelectedMissionTextCapture;
  readonly assertCurrent: (capture: SelectedMissionTextCapture) => void;
}
/** Local retirement/phase notification only; never an alternative source reader or authority. */
export interface MissionTextLifetime {
  readonly subscribe: (listener: (change: 'owner' | 'phase') => void) => () => void;
}
function changed(): never { throw new Error('La consigne ou ta réponse a changé. Choisis de nouveau le passage à relire.'); }
function environment(display: MissionTextDisplay) {
  const state = usePrecepteurStore.getState(), family = useFamilyStore.getState();
  const raw = state.ferryHoldMissions.find(value => value.missionId === display.mission.missionId);
  const mission = raw ? normalizeParentPreparedMissionForDisplay(raw) : null;
  const step = mission?.steps.find(value => value.stepNumber === display.step.stepNumber);
  const remote = state.lastRemoteTrigger?.uiMutationDirective ?? null, verdict = state.clinicalVerdict.workspaceMutationDirective;
  const mode = stepSourceMode({ remote, verdict, energy: state.energyCheckin, postClimbing: state.postClimbingActive,
    stormy: state.stormyEveningSafetyNetActive, motorInputMode: state.sduiLayoutDirective.motorInputMode });
  const planB = mode.planB || display.landing, plan = step && (planB ? step.planBBivouac : step.planAHighEnergy);
  return { profileId: family.activeProfileId, profile: family.profiles.find(value => value.id === family.activeProfileId), raw,
    planA: step?.planAHighEnergy, planBObject: step?.planBBivouac, planB,
    instructionA: step?.planAHighEnergy.instructionLine, instructionB: step?.planBBivouac.instructionLine,
    instruction: plan ? displayedMissionInstruction(plan.instructionLine, mission?.aidsSource === 'agent') : null,
    kind: step?.stepKind === 'check' ? 'work-check' as const : step?.stepKind === 'plan_question' ? 'work-plan-question' as const : 'work-answer' as const,
    activeMissionId: state.activeMissionId, activeIndex: state.activeStepIndex,
    currentQuestion: mission?.steps[firstIncompleteStepIndex(mission, state.completedStepsMap[mission.missionId])]?.stepNumber,
    completed: state.completedStepsMap[display.mission.missionId]?.[display.step.stepNumber] ?? null,
    modeKey: JSON.stringify([remote, verdict, state.energyCheckin, state.postClimbingActive, state.stormyEveningSafetyNetActive, state.sduiLayoutDirective.motorInputMode]) };
}
type Environment = ReturnType<typeof environment>;
function sameOwner(a: Environment, b: Environment) {
  return a.profileId === b.profileId && a.profile === b.profile && a.raw === b.raw && a.planA === b.planA
    && a.planBObject === b.planBObject && a.instructionA === b.instructionA && a.instructionB === b.instructionB && a.kind === b.kind
    && a.activeMissionId === b.activeMissionId && a.activeIndex === b.activeIndex && a.currentQuestion === b.currentQuestion
    && a.completed === b.completed;
}
function sameEnvironment(a: Environment, b: Environment) {
  return sameOwner(a, b) && a.planB === b.planB && a.instruction === b.instruction && a.modeKey === b.modeKey;
}
function createSource(initial: MissionTextDisplay, clearChoice: () => void, refresh: () => void) {
  const input = initial.input, readInput = input.read, subscribeInput = input.subscribe;
  let display = initial, committed = environment(display), observed = committed;
  let engagement: object | null = null, revision = 0, left = false, transitioning = false, exhausted = false;
  let instructionEngagement: { token: object; text: string } | null = null;
  const listeners = new Map<object, () => void>();
  const lifetimeListeners = new Map<object, (change: 'owner' | 'phase') => void>();
  const captures = new WeakMap<SelectedMissionTextCapture, { revision: number; answerRevision: number }>();
  const notify = () => {
    for (const [token, listener] of [...listeners]) {
      if (!listeners.has(token)) continue;
      try {
        const value: unknown = listener();
        if (value && typeof value === 'object') {
          try { void Promise.prototype.then.call(value, () => undefined, () => undefined); } catch { /* Not a native Promise. */ }
        }
      } catch { /* A failed observer cannot prevent the real invalidation. */ }
    }
  };
  const invalidateFor = (change: 'owner' | 'phase') => {
    transitioning = true;
    if (!Number.isSafeInteger(revision + 1)) exhausted = true; else revision++;
    for (const [token, listener] of [...lifetimeListeners]) {
      if (!lifetimeListeners.has(token)) continue;
      try {
        const value: unknown = listener(change);
        if (value && typeof value === 'object') {
          try { void Promise.prototype.then.call(value, () => undefined, () => undefined); } catch { /* Not a native Promise. */ }
        }
      } catch { /* Local observers cannot interrupt the actual source fence. */ }
    }
    clearChoice(); notify(); if (engagement) refresh();
  };
  const invalidate = () => invalidateFor('phase');
  const lifetime: MissionTextLifetime = Object.freeze({ subscribe(listener: (change: 'owner' | 'phase') => void) {
    if (!engagement || left || exhausted || typeof listener !== 'function') changed();
    const token = {}; lifetimeListeners.set(token, listener); return () => { lifetimeListeners.delete(token); };
  } });
  const check = () => {
    if (!engagement || left || exhausted || transitioning || display.blocked || display.isValidated() !== false || display.input !== input) changed();
    if (!instructionEngagement || instructionEngagement.text !== display.instruction) changed();
    const current = environment(display);
    if (!sameEnvironment(committed, current) || !current.profileId || !current.profile || profileCleanupBlocksRestore(current.profileId)
      || current.activeMissionId !== display.mission.missionId || current.currentQuestion !== display.step.stepNumber || current.completed
      || current.planA !== display.step.planAHighEnergy || current.planBObject !== display.step.planBBivouac
      || current.planB !== display.planB || current.instruction !== display.instruction) changed();
    let answer: AnswerInputSourceSnapshot;
    try { answer = readInput.call(input); } catch { return changed(); }
    return { answer, snapshot: Object.freeze({ revision, answerRevision: answer.revision, phase: current.kind,
      plan: display.planB ? 'B' as const : 'A' as const, instruction: display.instruction }) };
  };
  const source: MissionTextSource = Object.freeze({
    read() { return check().snapshot; },
    subscribe(listener: () => void) {
      if (!engagement || left || exhausted || typeof listener !== 'function') changed();
      const token = {}; listeners.set(token, listener); return () => { listeners.delete(token); };
    },
    capture(start: number, end: number, expectedRevision: number, expectedAnswerRevision: number, includeAttempt: boolean) {
      const { snapshot, answer } = check();
      if (snapshot.revision !== expectedRevision || snapshot.answerRevision !== expectedAnswerRevision || typeof includeAttempt !== 'boolean'
        || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > snapshot.instruction.length
        || (includeAttempt && (snapshot.phase === 'work-check' || !answer.value.trim()))) changed();
      const splitsPair = (at: number) => at > 0 && at < snapshot.instruction.length
        && /[\uD800-\uDBFF]/u.test(snapshot.instruction[at - 1]) && /[\uDC00-\uDFFF]/u.test(snapshot.instruction[at]);
      if (splitsPair(start) || splitsPair(end)) changed();
      const instruction = snapshot.instruction.slice(start, end);
      if (!instruction.trim()) changed();
      const prepared = prepareProviderSelection({ format: 'precepteur-p4-provider-selection', version: 1, consumer: 'mission-work',
        contract: { situation: 'homework', action: 'organize', schoolPolicy: 'unknown' },
        task: { intent: 'Organiser le travail demandé dans cette consigne.', expected: 'Retrouver les étapes à faire, sans donner la réponse.',
          instruction, ...(includeAttempt ? { attempt: answer.value } : {}), facts: [], hypotheses: [], unknowns: [] } });
      if (prepared.kind !== 'reviewable') throw new Error('C’est trop long. Choisis un passage plus court, ou retire ta réponse. Rien n’a été raccourci.');
      const capture = Object.freeze({ source: Object.freeze({ ...snapshot, instruction }), start, end, selection: prepared.selection });
      captures.set(capture, { revision, answerRevision: answer.revision }); return capture;
    },
    assertCurrent(capture: SelectedMissionTextCapture) {
      const { snapshot } = check(), held = captures.get(capture);
      if (!held || held.revision !== snapshot.revision || held.answerRevision !== snapshot.answerRevision) changed();
    },
  });
  // Called only by the actual present instruction child, inside CompanionSays' keyed content.
  // This is a local render fence, never a source attestation or an authority.
  const onInstructionEngage = (text: string) => {
    const held = { token: {}, text }; instructionEngagement = held; invalidate();
    return () => {
      if (instructionEngagement !== held) return;
      instructionEngagement = null; invalidate();
    };
  };
  const leave = () => { left = true; invalidateFor('owner'); };
  return { view: Object.freeze({ source, lifetime, invalidate, leave, onInstructionEngage }), matchesRender: (value: MissionTextDisplay) => display === value,
    align(next: MissionTextDisplay) {
      const nextEnvironment = environment(next);
      const ownerChanged = !sameOwner(committed, nextEnvironment) || display.mission !== next.mission || display.step !== next.step;
      const differs = !sameEnvironment(committed, nextEnvironment) || display.instruction !== next.instruction
        || display.planB !== next.planB || display.blocked !== next.blocked || display.landing !== next.landing
        || display.mission !== next.mission || display.step !== next.step;
      display = next; committed = nextEnvironment; observed = nextEnvironment;
      if (differs) invalidateFor(ownerChanged ? 'owner' : 'phase'); transitioning = false;
    },
    engage() {
      const token = {}; engagement = token; transitioning = false; committed = environment(display); observed = committed;
      const observe = () => {
        const next = environment(display);
        if (!sameEnvironment(observed, next)) {
          const ownerChanged = !sameOwner(observed, next); observed = next; invalidateFor(ownerChanged ? 'owner' : 'phase');
        }
      };
      const offFamily = useFamilyStore.subscribe(observe), offSupport = usePrecepteurStore.subscribe(observe);
      // Keep useAnswerInput as the ONLY text revision source; never infer it from a render or persisted draft.
      const offAnswer = subscribeInput.call(input, () => { clearChoice(); notify(); });
      const offCleanup = subscribeProfileCleanup(() => {
        const profileId = environment(display).profileId;
        invalidateFor(!profileId || profileCleanupBlocksRestore(profileId) ? 'owner' : 'phase');
      });
      return () => {
        offFamily(); offSupport(); offAnswer(); offCleanup();
        if (engagement !== token) return;
        engagement = null; invalidateFor('owner'); listeners.clear(); lifetimeListeners.clear();
      };
    },
  };
}
interface Range { start: number; end: number; revision: number; answerRevision: number }
/** Local observation/explicit selection only. No profile identity, actor, parent rule, grant or network is minted. */
export function useSelectedMissionText(display: MissionTextDisplay) {
  const choice = useRef<{ range: Range | null; includeAttempt: boolean }>({ range: null, includeAttempt: false });
  const [chosen, setChosen] = useState(false), [includeAttempt, setIncludeAttempt] = useState(false);
  const [capture, setCapture] = useState<SelectedMissionTextCapture | null>(null), [message, setMessage] = useState('');
  const [, refresh] = useState(0);
  const [owner] = useState(() => createSource(display, () => {
    choice.current = { range: null, includeAttempt: false }; setChosen(false); setIncludeAttempt(false); setCapture(null); setMessage('');
  }, () => refresh(value => value + 1)));
  useLayoutEffect(() => { owner.align(display); });
  useLayoutEffect(() => owner.engage(), [owner]);
  const clear = () => {
    if (!owner.matchesRender(display)) return;
    choice.current = { range: null, includeAttempt: false }; setChosen(false); setIncludeAttempt(false); setCapture(null); setMessage('');
  };
  return { owner: owner.view, chosen, includeAttempt, capture, message, clear,
    choose(start: number, end: number, shown: string) {
      if (!owner.matchesRender(display)) return;
      try {
        const current = owner.view.source.read(); if (current.instruction !== shown) changed();
        choice.current.range = end > start ? { start, end, revision: current.revision, answerRevision: current.answerRevision } : null;
        setChosen(end > start); setCapture(null); setMessage('');
      } catch { clear(); setMessage('La consigne a changé. Choisis de nouveau ton passage.'); }
    },
    chooseAttempt(selected: boolean) {
      if (!owner.matchesRender(display)) return;
      try {
        const current = owner.view.source.read();
        if (selected && current.phase === 'work-check') changed();
        choice.current.includeAttempt = selected; setIncludeAttempt(selected); setCapture(null); setMessage('');
      } catch { clear(); setMessage('Choisis de nouveau ta consigne et ta réponse.'); }
    },
    keep() {
      if (!owner.matchesRender(display)) return;
      try {
        const current = choice.current, range = current.range; if (!range) return;
        const next = owner.view.source.capture(range.start, range.end, range.revision, range.answerRevision, current.includeAttempt);
        owner.view.source.assertCurrent(next); setCapture(next); setMessage('');
      } catch (error) { setCapture(null); setMessage(errorMessage(error, 'Choisis de nouveau ton passage.')); }
    },
  };
}
