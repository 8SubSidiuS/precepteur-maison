'use client';

import { useLayoutEffect, useState } from 'react';
import { prepareProviderSelection, PROVIDER_SELECTION_MAX_BYTES, type ProviderSelection } from '@/engines/delegation/provider-selection';
import type { AnswerInputSource } from './useAnswerInput';
import type { useSelectedMissionText } from './useSelectedMissionText';
import { errorMessage } from '@/shared/errorMessage';

/** Bound retained user input, not a provider allowance or a hidden textarea truncation. */
export const MISSION_CORRECTION_MAX_BYTES = PROVIDER_SELECTION_MAX_BYTES;
interface Options { readonly support: ReturnType<typeof useSelectedMissionText>['owner']; readonly input: AnswerInputSource }
export interface MissionCorrectionSnapshot {
  readonly value: string; readonly revision: number; readonly supportRevision: number; readonly answerRevision: number;
}
export interface SelectedMissionCorrectionCapture {
  readonly source: MissionCorrectionSnapshot; readonly start: number; readonly end: number; readonly selection: ProviderSelection;
}
export interface MissionCorrectionSource {
  readonly read: () => MissionCorrectionSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly assertCurrent: (capture: SelectedMissionCorrectionCapture) => void;
}
interface Range { start: number; end: number; revision: number; supportRevision: number; answerRevision: number }
type CorrectionAction = 'read' | 'explain-correction';
type SchoolPolicy = ProviderSelection['contract']['schoolPolicy'];
interface View { value: string; chosen: boolean; includeAttempt: boolean; action: CorrectionAction; schoolPolicy: SchoolPolicy;
  capture: SelectedMissionCorrectionCapture | null; message: string }
const empty = (): View => ({ value: '', chosen: false, includeAttempt: false, action: 'read', schoolPolicy: 'unknown', capture: null, message: '' });
function changed(): never { throw new Error('La correction, ta réponse ou la question a changé. Choisis de nouveau le passage à comparer.'); }

function createSource(initial: Options, publish: (view: View) => void) {
  const { support, input } = initial, supportSource = support.source, lifetime = support.lifetime;
  const readSupport = supportSource.read, readInput = input.read, subscribeSupport = supportSource.subscribe, subscribeLifetime = lifetime.subscribe;
  let engaged: object | null = null, render: object | null = null, retired = false;
  let value = '', revision = 0, ownerRevision = 0, choiceRevision = 0, contractRevision = 0, range: Range | null = null;
  let action: CorrectionAction = 'read', schoolPolicy: SchoolPolicy = 'unknown';
  let includeAttempt = false, capture: SelectedMissionCorrectionCapture | null = null, message = '';
  const listeners = new Map<object, () => void>();
  const captures = new WeakMap<SelectedMissionCorrectionCapture, { owner: number; choice: number }>();
  const emit = () => publish({ value, chosen: range !== null, includeAttempt, action, schoolPolicy, capture, message });
  const notify = () => {
    for (const [token, listener] of [...listeners]) {
      if (!listeners.has(token)) continue;
      try {
        const result: unknown = listener();
        if (result && typeof result === 'object') {
          try { void Promise.prototype.then.call(result, () => undefined, () => undefined); } catch { /* Not a native Promise. */ }
        }
      } catch { /* A failed observer cannot change the actual input or prevent the fence. */ }
    }
  };
  const advance = (current: number) => {
    if (!Number.isSafeInteger(current + 1)) { retired = true; return current; }
    return current + 1;
  };
  const clearChoices = () => {
    choiceRevision = advance(choiceRevision); range = null; includeAttempt = false; capture = null; message = '';
  };
  const fence = (change: 'owner' | 'phase') => {
    if (change === 'owner') {
      ownerRevision = advance(ownerRevision); revision = advance(revision); value = ''; render = null;
      action = 'read'; schoolPolicy = 'unknown';
    }
    clearChoices(); if (change === 'owner') contractRevision = choiceRevision; emit(); notify();
  };
  const check = () => {
    if (!engaged || retired) changed();
    const current = readSupport.call(supportSource), answer = readInput.call(input);
    if (current.answerRevision !== answer.revision || current.phase === 'work-check') changed();
    return { answer, snapshot: Object.freeze({ value, revision, supportRevision: current.revision, answerRevision: answer.revision }) };
  };
  const assertCurrent = (held: SelectedMissionCorrectionCapture) => {
    const { snapshot } = check(), known = captures.get(held);
    if (!known || known.owner !== ownerRevision || known.choice !== choiceRevision || held.source.revision !== snapshot.revision
      || held.source.supportRevision !== snapshot.supportRevision || held.source.answerRevision !== snapshot.answerRevision) changed();
  };
  const source: MissionCorrectionSource = Object.freeze({ read: () => check().snapshot, assertCurrent,
    subscribe(listener: () => void) {
      if (!engaged || retired || typeof listener !== 'function') changed();
      const token = {}; listeners.set(token, listener); return () => { listeners.delete(token); };
    },
  });
  const act = (token: object, work: () => void) => {
    if (!engaged || retired || render !== token) return false;
    try { check(); work(); return true; }
    catch (error) { clearChoices(); message = errorMessage(error, 'Choisis de nouveau les passages.'); emit(); notify(); return false; }
  };
  return { source, contractRevision: () => contractRevision,
    commit(token: object, next: Options) {
      if (next.support !== support || next.input !== input) { retired = true; fence('owner'); return; }
      render = token;
    },
    engage() {
      const token = {}; engaged = token;
      const offLifetime = subscribeLifetime.call(lifetime, fence);
      const offSupport = subscribeSupport.call(supportSource, () => { clearChoices(); emit(); notify(); });
      return () => {
        offLifetime(); offSupport();
        if (engaged !== token) return;
        engaged = null; fence('owner'); listeners.clear();
      };
    },
    clear(token: object) { return act(token, () => { clearChoices(); emit(); notify(); }); },
    change(token: object, next: string) { act(token, () => {
      if (typeof next !== 'string') changed();
      if (next.length > MISSION_CORRECTION_MAX_BYTES || new TextEncoder().encode(next).byteLength > MISSION_CORRECTION_MAX_BYTES) {
        clearChoices(); message = 'Ce texte est trop long. Rien n’a été collé. Ton texte précédent est toujours là.'; emit(); notify(); return;
      }
      if (next === value) return;
      // The complete actual edit is captured BEFORE any React setter, including both transitions of an ABA.
      revision = advance(revision); value = next; clearChoices(); emit(); notify();
    }); },
    choose(token: object, start: number, end: number, shown: string) { act(token, () => {
      const { snapshot } = check();
      if (shown !== value || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > value.length) changed();
      const splitsPair = (at: number) => at > 0 && at < value.length && /[\uD800-\uDBFF]/u.test(value[at - 1]) && /[\uDC00-\uDFFF]/u.test(value[at]);
      if (splitsPair(start) || splitsPair(end)) changed();
      choiceRevision = advance(choiceRevision);
      range = end > start && value.slice(start, end).trim() ? { start, end, revision, supportRevision: snapshot.supportRevision, answerRevision: snapshot.answerRevision } : null;
      capture = null; message = ''; emit(); notify();
    }); },
    chooseAttempt(token: object, selected: boolean) { act(token, () => {
      if (typeof selected !== 'boolean') changed();
      if (selected && !check().answer.value.trim()) throw new Error('Écris d’abord ta réponse à la question, même si tu hésites.');
      choiceRevision = advance(choiceRevision); includeAttempt = selected; capture = null; message = ''; emit(); notify();
    }); },
    chooseAction(token: object, next: unknown) { act(token, () => {
      if (next !== 'read' && next !== 'explain-correction') changed();
      if (next === action) return;
      action = next; choiceRevision = advance(choiceRevision); contractRevision = choiceRevision;
      capture = null; message = ''; emit(); notify();
    }); },
    choosePolicy(token: object, next: unknown) { act(token, () => {
      if (next !== 'unknown' && next !== 'organization-only' && next !== 'allowed') changed();
      if (next === schoolPolicy) return;
      schoolPolicy = next; choiceRevision = advance(choiceRevision); contractRevision = choiceRevision;
      capture = null; message = ''; emit(); notify();
    }); },
    keep(token: object, expectedContractRevision: number) {
      // A setting may go A→B→A before React commits. An old button must never
      // silently keep the newly selected contract, nor clear a newer capture.
      if (expectedContractRevision !== contractRevision) return;
      act(token, () => {
        const { snapshot, answer } = check();
        if (!range || !includeAttempt || !answer.value.trim() || range.revision !== revision
          || range.supportRevision !== snapshot.supportRevision || range.answerRevision !== answer.revision) changed();
        if (action === 'explain-correction' && schoolPolicy !== 'allowed')
          throw new Error('Vérifie avec ton parent que ton école autorise cette aide. Tu peux aussi choisir « Lire le passage ».');
        const selectedText = value.slice(range.start, range.end);
        const prepared = prepareProviderSelection({ format: 'precepteur-p4-provider-selection', version: 1, consumer: 'mission-correction',
          contract: { situation: action === 'read' ? 'access' : 'correct', action, schoolPolicy },
          task: { ...(action === 'read'
            ? { intent: 'Lire le texte de correction apporté.', expected: 'Retrouver les mots choisis sans les modifier.', sourceText: selectedText }
            : { intent: 'Comprendre la correction apportée avec ma tentative.', expected: 'Comprendre les différences, sans inventer une correction.', correction: selectedText }),
            attempt: answer.value, facts: [], hypotheses: [], unknowns: [] } });
        if (prepared.kind !== 'reviewable') throw new Error('Le passage ou ta réponse est trop long. Rien n’a été raccourci. Essaie avec un passage plus court.');
        const next = Object.freeze({ source: Object.freeze({ ...snapshot, value: selectedText }), start: range.start, end: range.end, selection: prepared.selection });
        captures.set(next, { owner: ownerRevision, choice: choiceRevision }); assertCurrent(next);
        capture = next; message = ''; emit();
      }); },
  };
}

/** Local supplied text only: not a correction certificate, school permission, actor or grant. */
export function useSelectedMissionCorrection(options: Options) {
  const [view, setView] = useState<View>(empty), [owner] = useState(() => createSource(options, setView));
  const token = {}, contractRevision = owner.contractRevision();
  useLayoutEffect(() => { owner.commit(token, options); });
  useLayoutEffect(() => owner.engage(), [owner]);
  return { ...view, source: owner.source, clear: () => owner.clear(token), change: (value: string) => owner.change(token, value),
    choose: (start: number, end: number, shown: string) => owner.choose(token, start, end, shown),
    chooseAttempt: (selected: boolean) => owner.chooseAttempt(token, selected),
    chooseAction: (selected: unknown) => owner.chooseAction(token, selected), choosePolicy: (selected: unknown) => owner.choosePolicy(token, selected),
    keep: () => owner.keep(token, contractRevision) };
}
