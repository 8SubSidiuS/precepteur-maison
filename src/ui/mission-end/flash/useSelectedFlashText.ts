'use client';

import { useLayoutEffect, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { prepareProviderSelection, type ProviderSelection } from '@/engines/delegation/provider-selection';
import { getFlashValidation15sForMission } from '@/engines/scaffolding-6e/flash-validation-15s';
import { normalizeParentPreparedMissionForDisplay } from '@/stores/parentPreparationMission';
import { profileCleanupBlocksRestore, subscribeProfileCleanup } from '@/stores/profileCleanup';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { buildTrapSentence, cleanedPrompt, resolveFlashFormat, type FlashFormat } from './derive';

export interface FlashTextDisplay {
  readonly mission: SlicedHomeworkMission;
  readonly challengeId: string;
  readonly format: FlashFormat;
  readonly text: string;
}
export interface FlashTextSnapshot {
  readonly revision: number;
  readonly phase: 'ask';
  readonly text: string;
}
export interface SelectedFlashText {
  readonly source: FlashTextSnapshot;
  readonly start: number;
  readonly end: number;
  readonly selection: ProviderSelection;
}
function changed(): never { throw new Error('La question a changé. Choisis de nouveau ton passage.'); }

function environment(display: FlashTextDisplay) {
  const family = useFamilyStore.getState(), progress = usePrecepteurStore.getState();
  const profileId = family.activeProfileId, profile = family.profiles.find(value => value.id === profileId);
  const stored = progress.ferryHoldMissions.find(value => value.missionId === display.mission.missionId);
  const mission = stored ? normalizeParentPreparedMissionForDisplay(stored) : null;
  const challenge = mission ? getFlashValidation15sForMission(mission.missionId, mission) : null;
  const format = mission && challenge ? resolveFlashFormat(mission, challenge) : null;
  const prompt = challenge ? mission?.aidsSource === 'agent' ? challenge.questionPrompt : cleanedPrompt(challenge) : null;
  return { profileId, profile, stored, activeId: progress.activeMissionId, format, challengeId: challenge?.id,
    text: challenge && prompt !== null ? (format === 'piege' ? (buildTrapSentence(challenge)?.intro || prompt) : prompt) : null };
}
type Environment = ReturnType<typeof environment>;
function same(a: Environment, b: Environment) {
  return a.profileId === b.profileId && a.profile === b.profile && a.stored === b.stored
    && a.activeId === b.activeId && a.format === b.format && a.challengeId === b.challengeId && a.text === b.text;
}
function createSource(initial: FlashTextDisplay, refresh: () => void) {
  let display = initial, committed = environment(display), observed = committed;
  let revision = 0, engagement: object | null = null, exhausted = false, transitioning = false, left = false;
  const listeners = new Map<object, () => void>(), captures = new WeakMap<SelectedFlashText, number>();
  const invalidate = () => {
    transitioning = true;
    if (!Number.isSafeInteger(revision + 1)) exhausted = true; else revision++;
    for (const [token, listener] of [...listeners]) {
      if (!listeners.has(token)) continue;
      try {
        const result: unknown = listener();
        if (result && typeof result === 'object') {
          try { void Promise.prototype.then.call(result, () => undefined, () => undefined); } catch { /* Not a native Promise. */ }
        }
      } catch { /* A failed observer cannot retain another observer's stale data. */ }
    }
    if (engagement) refresh();
  };
  const check = (): FlashTextSnapshot => {
    if (!engagement || exhausted || transitioning || left) changed();
    const current = environment(display);
    if (!current.profileId || !current.profile || !current.stored || current.activeId !== display.mission.missionId
      || profileCleanupBlocksRestore(current.profileId) || !same(committed, current)
      || current.text !== display.text || current.format !== display.format || current.challengeId !== display.challengeId) changed();
    return Object.freeze({ revision, phase: 'ask', text: display.text });
  };
  const source = Object.freeze({
    read: check,
    subscribe(listener: () => void) {
      if (!engagement || exhausted || left || typeof listener !== 'function') changed();
      const token = {}; listeners.set(token, listener); return () => { listeners.delete(token); };
    },
    capture(start: number, end: number, expectedRevision: number): SelectedFlashText {
      const snapshot = check();
      if (snapshot.revision !== expectedRevision || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)
        || start < 0 || end <= start || end > snapshot.text.length) changed();
      const split = (at: number) => at > 0 && at < snapshot.text.length
        && /[\uD800-\uDBFF]/u.test(snapshot.text[at - 1]) && /[\uDC00-\uDFFF]/u.test(snapshot.text[at]);
      if (split(start) || split(end)) changed();
      const selectedText = snapshot.text.slice(start, end);
      if (!selectedText.trim()) throw new Error('Ce passage est vide. Choisis quelques mots.');
      const prepared = prepareProviderSelection({
        format: 'precepteur-p4-provider-selection', version: 1, consumer: 'flash-verification',
        contract: { situation: 'verify', action: 'read', schoolPolicy: 'unknown' },
        task: { intent: 'Relire le passage choisi de la question du Défi Flash.', expected: 'Comprendre les mots de la question.',
          instruction: 'Relire la question sans donner la réponse.', sourceText: selectedText,
          facts: [], hypotheses: [], unknowns: [] },
      } satisfies ProviderSelection);
      if (prepared.kind !== 'reviewable') throw new Error('Ce passage est trop long. Choisis-en un plus court.');
      const capture = Object.freeze({ source: Object.freeze({ ...snapshot, text: selectedText }),
        start, end, selection: prepared.selection });
      captures.set(capture, revision); return capture;
    },
    assertCurrent(capture: SelectedFlashText) { check(); if (captures.get(capture) !== revision) changed(); },
  });
  const leave = () => { left = true; invalidate(); };
  return { view: Object.freeze({ source, leave }),
    align(next: FlashTextDisplay) {
      const current = environment(next);
      const differs = next.mission !== display.mission || next.text !== display.text || next.format !== display.format
        || next.challengeId !== display.challengeId || !same(committed, current);
      display = next; committed = current; observed = current;
      if (differs) invalidate();
      transitioning = false;
    },
    engage() {
      const token = {}; engagement = token; transitioning = false;
      committed = environment(display); observed = committed;
      const observe = () => { const next = environment(display); if (!same(observed, next)) { observed = next; invalidate(); } };
      const offFamily = useFamilyStore.subscribe(observe), offProgress = usePrecepteurStore.subscribe(observe);
      const offCleanup = subscribeProfileCleanup(invalidate);
      return () => {
        offFamily(); offProgress(); offCleanup();
        if (engagement !== token) return;
        engagement = null; invalidate(); listeners.clear();
      };
    },
  };
}

/** Actual rendered question, local capture only. Store events fence ABA before React catches up.
 * In-place mutations bypassing both React and all store notifications have no observable epoch.
 */
export function useSelectedFlashText(display: FlashTextDisplay) {
  const [, refresh] = useState(0);
  const [owner] = useState(() => createSource(display, () => refresh(value => value + 1)));
  useLayoutEffect(() => { owner.align(display); });
  useLayoutEffect(() => owner.engage(), [owner]);
  return owner.view;
}
