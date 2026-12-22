'use client';

import { useSearchParams } from 'next/navigation';
import { useFamilyStore, selectActiveProfile } from '@/stores/useFamilyStore';
import { useStorageHealth } from '@/stores/useStorageHealth';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { espaceAtelierActif } from '@/ui/atelier-codex/identite';
import { useCalmMotion } from '@/ui/hooks';
import { getLesson } from '@/ui/lecons/data';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { echoIdOf, lessonRevisionQuestions } from '@/ui/mission-end/lesson-echoes';
import { useToolDraft, useToolDraftStore } from '@/ui/outils/useToolDraft';
import { quizOfDay } from './Challenges';
import { gameKey, initial, isIsland } from './game';
import { IslandGame } from './IslandGame';
import { useEveningPlan } from './plan';

export function Piko() {
  const search = useSearchParams();
  const create = search?.get('creer') === '1';
  const school = search?.get('bal') === '1';
  const levels = search?.get('parcours') === '1';
  const profile = useFamilyStore(selectActiveProfile);
  const space = useFamilyStore(espaceAtelierActif);
  const child = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
  const { loaded, task, canPlan, day, completed, local } = useEveningPlan();
  const [island, update] = useToolDraft(gameKey, initial, isIsland);
  const raw = useToolDraftStore(s => s.drafts[gameKey]);
  const { refused } = useStorageHealth();
  const log = usePrecepteurStore(s=>s.practiceLog);
  const calm = useCalmMotion();
  if (!loaded || !space) return <p role="status">L’île se prépare…</p>;
  if (raw !== undefined && !isIsland(raw)) return <p role="alert">Ton île ne peut pas s’ouvrir. Rien n’est effacé. Préviens un adulte.</p>;
  const questions = completed.flatMap(id => {
    const lesson = getLesson(id, local);
    if (!lesson) return [];
    return lessonRevisionQuestions(lesson).filter(q => !q.lessonReview?.support &&
      !lesson.stopovers.find(stop=>stop.stopoverNumber===q.stopoverNumber)?.visual &&
      !log.some(row=>row.day===day && row.kind==='review' && !row.consultedOnly &&
        row.source===echoIdOf(lesson,q.stopoverNumber) && (row.contentRevision??0)===(lesson.contentRevision??0)))
      .map(q => ({ ...q, explanation: q.lessonReview?.summary }));
  });
  return <IslandGame key={space + child + create + levels + school} {...{ create, levels, school, child, island, update, task, canPlan, day, calm, refused }} quiz={quizOfDay(day, questions)}/>;
}
