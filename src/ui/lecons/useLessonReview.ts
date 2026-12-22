'use client';

import { missingEvidence, evidenceHint } from '@/shared/practice-context';
import { useLayoutEffect, useRef, useState } from 'react';
import { suggestionSchema, type LessonReviewTarget, type Suggestion } from '@/shared/correction';
import { privateText } from '@/shared/privateText';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { codexPatience } from '@/ui/codex/useCodexHelp';
import { requestCorrection } from '@/ui/requestCorrection';

export type ReviewResult = { suggestion?: Suggestion; notice?: string; retryable?: boolean };
type Submission = { answer: string; spoken: boolean };
const unavailable = 'Codex n’a pas pu vérifier cette réponse. Compare-la avec le corrigé, ou réessaie.';
const local = 'Codex ne peut pas relire cet exercice. Voici le corrigé de la leçon.';
const unlinked = 'Codex ne peut pas relire ta réponse : ton profil n’est pas relié à la famille. Un parent peut le relier dans « Appareils de la famille ».';
const permissionNeeded = 'Un parent n’a pas encore autorisé Codex à relire cette leçon. Compare ta réponse avec le corrigé.';

/** Only an explicit submission starts a check. No effect replays the text on
 * mount, hydration or reconnect. Drop late replies when the child or task changes. */
export function useLessonReview(target: LessonReviewTarget | undefined,
  onReviewed: (submission: Submission, result: ReviewResult) => void,
  onPending?: (pending: boolean) => void) {
  const profile = useFamilyStore(selectActiveProfile);
  const learner = useProfileStore(s => s.childName);
  const adult = useProfileStore(s => s.parentNickname);
  const child = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
  const questionKey = typeof target?.question === 'object' ? JSON.stringify(target.question) : target?.question;
  const [pending, setPending] = useState(false);
  useLayoutEffect(() => {
    if (!pending || !onPending) return;
    onPending(true);
    return () => onPending(false);
  }, [pending, onPending]);
  const running = useRef<{ controller: AbortController; submission: Submission } | null>(null);
  const callback = useRef(onReviewed);
  useLayoutEffect(() => { callback.current = onReviewed; });
  useLayoutEffect(() => {
    setPending(false);
    return () => {
      running.current?.controller.abort();
      running.current = null;
    };
  }, [child, profile?.id, target?.lessonId, target?.revision, questionKey]);

  function skip() {
    const current = running.current;
    if (!current) return;
    current.controller.abort();
    running.current = null;
    setPending(false);
    callback.current(current.submission, { notice: 'Tu as arrêté la relecture. Voici le corrigé de la leçon.', retryable: true });
  }

  function submit(answer: string, spoken = false, previous?: string) {
    if (running.current || !answer.trim()) return false;
    const submission = { answer: answer.trim(), spoken };
    if (!target || !child) {
      callback.current(submission, { notice: target && !child && !profile?.demo ? unlinked : local });
      return false;
    }
    const names = [learner, adult].flatMap(name => name.split(/[\s-]/u));
    if (submission.answer.length > 1800 || privateText(submission.answer, names)) {
      callback.current(submission, { notice: submission.answer.length > 1800
        ? 'Ta réponse est trop longue pour Codex. Essaie une version plus courte.'
        : 'Cette réponse contient peut-être des informations personnelles, comme un nom. Elle n’est pas envoyée à Codex. Compare-la avec le corrigé.' });
      return false;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const meta = { lessonId: target.lessonId, revision: target.revision, question: target.question, child };
    const active = () => {
      const now = selectActiveProfile(useFamilyStore.getState());
      return !signal.aborted && now?.id === profile?.id && now?.syncChildKey === child && !now.demo;
    };
    running.current = { controller, submission };
    setPending(true);
    function finish(result: ReviewResult) {
      if (!active()) return;
      running.current = null;
      setPending(false);
      controller.abort();
      callback.current(submission, result);
    }
    const timeout = setTimeout(() => finish({ notice: unavailable, retryable: true }), codexPatience);
    signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
    async function run() {
      try {
        const permission = await requestCorrection(meta, signal);
        if (!active()) return;
        if (permission?.allowed === false) return finish({ notice: permission.reason === 'permission' ? permissionNeeded :
          permission.reason === 'context' ? missingEvidence + ' ' + evidenceHint : local });
        if (permission?.allowed !== true) return finish({ notice: unavailable, retryable: true });
        const response = await requestCorrection({ ...meta, answer: submission.answer,
          ...(previous?.trim() && previous.trim() !== submission.answer && !privateText(previous, names) && { previous: previous.trim().slice(0, 1800) }) }, signal);
        if (!active()) return;
        const parsed = suggestionSchema.safeParse(response?.suggestion);
        if (!parsed.success || !submission.answer.includes(parsed.data.excerpt) ||
            privateText(Object.values(parsed.data).join(' '), names)) return finish({ notice: unavailable, retryable: true });
        if (parsed.data.status === 'incertain') return finish({ notice: 'Codex ne peut pas vérifier ta réponse avec certitude. ' + parsed.data.explanation + ' ' + parsed.data.hint });
        finish({ suggestion: parsed.data });
      } catch (error) {
        finish({ notice: error === 429 ? 'Codex est occupé. Tu peux réessayer dans un instant, ou regarder le corrigé.' : unavailable,
          retryable: error !== 403 && error !== 409 });
      }
    }
    void run();
    return true;
  }
  return { pending, submit, skip, available: !!target && !!child };
}
