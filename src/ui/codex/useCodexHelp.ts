'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { suggestionSchema, type LessonReviewTarget, type ReviewIntent, type Suggestion } from '@/shared/correction';
import { privateText } from '@/shared/privateText';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { requestCorrection } from '@/ui/requestCorrection';

export type HelpTarget = { missionId: string; step: number } | LessonReviewTarget;
export type HelpRequest = { answer: string; intent: ReviewIntent; previous?: string; remark?: string };
export type HelpNotice = 'personal' | 'long' | 'denied' | 'busy' | 'failed';
export type HelpState = { answer?: string; intent?: ReviewIntent; suggestion?: Suggestion; notice?: HelpNotice };

export const codexPatience = 110000;

/** Une demande à la fois, toujours née d'un geste. Un changement d'enfant ou d'exercice l'abandonne. */
export function useCodexHelp(target: HelpTarget | undefined) {
  const profile = useFamilyStore(selectActiveProfile);
  const learner = useProfileStore(s => s.childName);
  const adult = useProfileStore(s => s.parentNickname);
  const child = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
  const [state, setState] = useState<HelpState>({});
  const [pending, setPending] = useState(false);
  const running = useRef<AbortController | null>(null);
  const scope = JSON.stringify([child, profile?.id, target]);
  useLayoutEffect(() => {
    setState({});
    setPending(false);
    return () => {
      running.current?.abort();
      running.current = null;
    };
  }, [scope]);

  function stop() {
    running.current?.abort();
    running.current = null;
    setPending(false);
  }

  async function ask(request: HelpRequest): Promise<Suggestion | undefined> {
    if (!target || !child || running.current) return;
    const answer = request.answer.trim();
    if (!answer) return;
    const names = [learner, adult].flatMap(name => name.split(/[\s-]/u));
    const { intent } = request;
    const refuse = (notice: HelpNotice) => { setState({ answer, intent, notice }); };
    if (answer.length > 1800) return refuse('long') as undefined;
    if (privateText(answer, names) || (request.remark && privateText(request.remark, names))) return refuse('personal') as undefined;
    const previous = request.previous?.trim().slice(0, 1800);
    const remark = request.remark?.trim().slice(0, 400);
    const extra = { intent, ...(remark && { remark }) };
    const shared = previous && !privateText(previous, names) ? { previous } : {};
    const controller = new AbortController();
    running.current = controller;
    setState({ answer, intent });
    setPending(true);
    const active = () => {
      const now = selectActiveProfile(useFamilyStore.getState());
      return running.current === controller && !controller.signal.aborted && now?.id === profile?.id && now?.syncChildKey === child && !now.demo;
    };
    const finish = (next: HelpState) => {
      if (!active()) return;
      running.current = null;
      setPending(false);
      setState({ answer, intent, ...next });
      return next.suggestion;
    };
    const timeout = setTimeout(() => {
      finish({ notice: 'failed' });
      controller.abort();
    }, codexPatience);
    try {
      const mission = 'missionId' in target;
      const meta = mission ? { child, missionId: target.missionId } : { child, ...target };
      // Vérifier l'autorisation du parent sans joindre le texte de l'enfant.
      const permission = await requestCorrection(meta, controller.signal);
      if (!active()) return;
      if (mission ? !permission?.steps?.includes(target.step) : permission?.allowed !== true) return finish({ notice: 'denied' });
      const reply = await requestCorrection(mission
        ? { ...meta, ...extra, answers: [{ step: target.step, answer, ...shared }] }
        : { ...meta, ...extra, ...shared, answer }, controller.signal);
      const parsed = suggestionSchema.safeParse(mission ? reply?.results?.[0]?.suggestion : reply?.suggestion);
      return finish(parsed.success ? { suggestion: parsed.data } : { notice: 'failed' });
    } catch (error) {
      return finish({ notice: error === 429 ? 'busy' : error === 403 ? 'denied' : 'failed' });
    } finally {
      clearTimeout(timeout);
    }
  }
  return { available: !!target && !!child, pending, state, ask, stop, clear: () => { stop(); setState({}); } };
}
export type CodexHelp = ReturnType<typeof useCodexHelp>;
