'use client';

import { useLayoutEffect, useState } from 'react';
import { prepareProviderSelection, type ProviderSelection } from '@/engines/delegation/provider-selection';
import { profileCleanupBlocksRestore, subscribeProfileCleanup } from '@/stores/profileCleanup';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { getLesson, type PlayableLesson } from './data';
import { stopoverTitle } from './text';

export interface LessonTextSnapshot {
  readonly revision: number;
  readonly phase: 'carte';
  readonly representation: 'essential' | 'complete';
  readonly title: string;
  readonly text: string;
}
/** Local capture only. The selection contains no profile/lesson IDs, hidden answers or authority. */
export interface SelectedLessonText {
  readonly source: LessonTextSnapshot;
  readonly start: number;
  readonly end: number;
  readonly selection: ProviderSelection;
}
export interface LessonTextSource {
  readonly read: () => LessonTextSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly capture: (start: number, end: number, expectedRevision: number) => SelectedLessonText;
  readonly assertCurrent: (capture: SelectedLessonText) => void;
}
export interface LessonTextDisplay {
  readonly lesson: PlayableLesson;
  readonly selected: number;
  readonly compressed: boolean;
  readonly text: string;
  readonly title: string;
}

function changed(): never { throw new Error('Le texte a changé. Choisis de nouveau ton passage.'); }
const compressedNow = () => usePrecepteurStore.getState().lastRemoteTrigger?.uiMutationDirective === 'COMPRESS_TEXT_1_LINE';
function environment(display: LessonTextDisplay) {
  const family = useFamilyStore.getState(), profileId = family.activeProfileId;
  const profile = family.profiles.find(value => value.id === profileId);
  const imported = usePrecepteurStore.getState().importedLessons.find(value => value.lessonId === display.lesson.lessonId);
  const current = getLesson(display.lesson.lessonId, imported ? [imported] : []);
  const stop = current?.stopovers[display.selected];
  const compressed = compressedNow();
  return { profileId, profile, imported, stop, compressed,
    text: stop ? (compressed ? stop.fogHiddenKeywords.join(' ') : stop.visibleSummary) : null,
    title: stop ? (display.lesson.lessonId.startsWith('lecon-agent-') ? stop.title : stopoverTitle(stop.title)) : null };
}
type Environment = ReturnType<typeof environment>;
function sameEnvironment(a: Environment, b: Environment) {
  return a.profileId === b.profileId && a.profile === b.profile && a.imported === b.imported && a.stop === b.stop
    && a.compressed === b.compressed && a.text === b.text && a.title === b.title;
}

function createSource(initial: LessonTextDisplay, refresh: () => void) {
  let display = initial, committed = environment(display), observed = committed;
  let revision = 0, engagement: object | null = null, exhausted = false, transitioning = false, left = false;
  const listeners = new Map<object, () => void>();
  const captures = new WeakMap<SelectedLessonText, number>();
  const notify = () => {
    for (const [token, listener] of [...listeners]) {
      if (!listeners.has(token)) continue;
      try {
        const result: unknown = listener();
        // Observe native Promise failures without consulting a user-defined then getter.
        if (result && typeof result === 'object') {
          try { void Promise.prototype.then.call(result, () => undefined, () => undefined); } catch { /* Not a native Promise. */ }
        }
      } catch { /* Observation cannot prevent the other invalidations. */ }
    }
  };
  const invalidate = () => {
    transitioning = true;
    if (!Number.isSafeInteger(revision + 1)) exhausted = true;
    else revision += 1;
    notify();
    if (engagement) refresh();
  };
  const check = () => {
    if (!engagement || exhausted || transitioning || left) changed();
    const current = environment(display);
    if (!current.profileId || !current.profile
      || profileCleanupBlocksRestore(current.profileId) || !sameEnvironment(committed, current)
      || current.stop !== display.lesson.stopovers[display.selected]
      || current.compressed !== display.compressed || current.text !== display.text || current.title !== display.title) changed();
    return Object.freeze({ revision, phase: 'carte' as const,
      representation: display.compressed ? 'essential' as const : 'complete' as const, title: display.title, text: display.text });
  };
  const source: LessonTextSource = Object.freeze({
    read: check,
    subscribe(listener: () => void) {
      if (!engagement || left || exhausted || typeof listener !== 'function') changed();
      const token = {}; listeners.set(token, listener);
      return () => { listeners.delete(token); };
    },
    capture(start: number, end: number, expectedRevision: number) {
      const snapshot = check();
      if (snapshot.revision !== expectedRevision || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)
        || start < 0 || end <= start || end > snapshot.text.length) changed();
      // Keep exact UTF-16 boundaries, including spaces and Unicode; never truncate or split a surrogate pair.
      const splitsPair = (at: number) => at > 0 && at < snapshot.text.length
        && /[\uD800-\uDBFF]/u.test(snapshot.text[at - 1]) && /[\uDC00-\uDFFF]/u.test(snapshot.text[at]);
      if (splitsPair(start) || splitsPair(end)) changed();
      const prepared = prepareProviderSelection({
        format: 'precepteur-p4-provider-selection', version: 1, consumer: 'lesson-learning',
        contract: { situation: 'learn', action: 'hint', schoolPolicy: 'unknown' },
        task: { intent: 'Comprendre le passage choisi de cette escale.', expected: 'Pouvoir expliquer ce passage avec mes mots.',
          instruction: snapshot.title, sourceText: snapshot.text.slice(start, end), facts: [], hypotheses: [], unknowns: [] },
      });
      if (prepared.kind !== 'reviewable') throw new Error('Ce passage est trop long. Choisis-en un plus court.');
      if (!prepared.selection.task.sourceText?.trim()) throw new Error('Ce passage est vide. Choisis quelques mots.');
      // Only the explicitly selected original bytes are retained, not the rest of the displayed passage.
      const capture = Object.freeze({ source: Object.freeze({ ...snapshot, text: prepared.selection.task.sourceText }),
        start, end, selection: prepared.selection });
      captures.set(capture, revision);
      return capture;
    },
    assertCurrent(capture: SelectedLessonText) {
      check();
      if (captures.get(capture) !== revision) changed();
    },
  });
  const leave = () => { left = true; invalidate(); };
  return { view: Object.freeze({ source, leave }),
    align(next: LessonTextDisplay) {
      const nextEnvironment = environment(next);
      const differs = next.lesson !== display.lesson || next.selected !== display.selected || next.compressed !== display.compressed
        || next.text !== display.text || next.title !== display.title || !sameEnvironment(committed, nextEnvironment);
      display = next; committed = nextEnvironment; observed = nextEnvironment;
      if (differs) invalidate();
      transitioning = false;
    },
    engage() {
      const token = {}; engagement = token;
      transitioning = false;
      committed = environment(display); observed = committed;
      const observe = () => {
        const next = environment(display);
        if (!sameEnvironment(observed, next)) { observed = next; invalidate(); }
      };
      const offFamily = useFamilyStore.subscribe(observe), offContent = usePrecepteurStore.subscribe(observe);
      const offCleanup = subscribeProfileCleanup(invalidate);
      return () => {
        offFamily(); offContent(); offCleanup();
        if (engagement !== token) return;
        engagement = null; invalidate(); listeners.clear();
      };
    },
  };
}

/** Committed displayed lesson, not a source attestation. Store notifications fence ABA before React renders.
 * Mutations which bypass both React and every store notification have no observable revision contract here.
 */
export function useSelectedLessonText(display: LessonTextDisplay) {
  const [, refresh] = useState(0);
  const [owner] = useState(() => createSource(display, () => refresh(value => value + 1)));
  useLayoutEffect(() => { owner.align(display); });
  useLayoutEffect(() => owner.engage(), [owner]);
  return owner.view;
}
