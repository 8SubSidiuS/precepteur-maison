'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { isHomeworkWithoutKnownSolution } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { familyOnly } from '@/ui/mission/review';
import { submissionParts } from '@/ui/mission/submission';
import { submittedCircle } from '@/ui/lecons/compassWork';
import { contentFingerprint } from '@/stores/backupFormat';
import type { StoredPdfMetadata } from '@/stores/cartable';
import { awaitingReview, type AnswerReviews } from '@/stores/missionContinuity';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';

export function answerVersion(mission: SlicedHomeworkMission, lines: Record<number,string> | undefined, reviews: AnswerReviews, drafts: Record<string,unknown> = {}) {
  const draft = awaitingReview(reviews, mission.missionId).length > 0;
  const answers = mission.steps.map(s => [s.stepNumber, lines?.[s.stepNumber] ?? s.completedLineForNotebook,
    ...(s.stepKind === 'plan_question' && s.reviewCriteria?.length ? ['réponse-relue'] : [])]);
  const sources = mission.steps.filter(s => s.support || s.visual).map(s => [s.stepNumber, s.support, s.visual,
    ...(s.visualOutput ? [s.visualOutput, submittedCircle(mission, s, drafts)] : [])]);
  const artwork = submissionParts(mission,drafts).flatMap(part => part.paper ? [part.key + '/papier'] :
    part.kind === 'map' && part.attached ? [part.key + '/' + part.signature] : []);
  return (draft ? 'draft-' : 'copy-') + contentFingerprint([JSON.stringify([mission.rawStatementText, answers, ...sources,...artwork])]);
}

const withTraces = (file: StoredPdfMetadata) => /_avec_traces\.pdf$/i.test(file.filename);
const separate = (file: StoredPdfMetadata) => /_pieces_jointes(?:_avec_traces)?\.pdf$/i.test(file.filename);
export type CopyState = 'attachments' | 'traces' | 'family' | 'ready' | 'recorded' | 'draft' | 'older' | 'unknown';
/** Les PDF sont immuables. Seule la copie la plus récente qui correspond encore aux lignes du cahier est courante. */
export function copyStates(files: StoredPdfMetadata[], missions: SlicedHomeworkMission[],
  lines: Record<string,Record<number,string>>, reviews: AnswerReviews, drafts: Record<string,unknown> = {}) {
  const current = new Map<string,string>();
  const manual = new Set<string>();
  const unverified = new Set<string>();
  const result = new Map<string,CopyState>();
  const found = new Set<string>();
  for (const file of [...files].sort((a,b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))) {
    const id = file.missionId;
    if (!current.has(id)) {
      const mission = missions.find(m => m.missionId === id);
      if (mission) {
        if (familyOnly(mission,reviews)) manual.add(id);
        current.set(id, answerVersion(mission, lines[id], reviews, drafts));
        if (isHomeworkWithoutKnownSolution(mission) &&
          !mission.steps.every(s => reviews[id]?.[s.stepNumber]?.checkedLine === lines[id]?.[s.stepNumber] && lines[id]?.[s.stepNumber])) {
          unverified.add(id);
        }
      }
    }
    const version = current.get(id);
    const status = !file.answerVersion || !version ?
      (file.answerVersion?.startsWith('draft-') ? 'draft' : 'unknown') :
      version !== file.answerVersion ? 'older' : withTraces(file) ? 'traces' : found.has(id) ? 'older' :
      version.startsWith('draft-') ? 'draft' : separate(file) ? 'attachments' : manual.has(id) ? 'family' : unverified.has(id) ? 'recorded' : 'ready';
    if (status === 'ready' || status === 'family' || status === 'recorded' || status === 'draft') found.add(id);
    result.set(file.id, status);
  }
  return result;
}
export function useCopyStates(files: StoredPdfMetadata[]) {
  const drafts = useToolDraftStore(s=>s.drafts);
  const hold = usePrecepteurStore(s => s.ferryHoldMissions);
  const lines = usePrecepteurStore(s => s.completedStepsMap);
  const reviews = usePrecepteurStore(s => s.answerReviews);
  return useMemo(() => {
    const states = copyStates(files, hold, lines, reviews, drafts);
    const latest = new Map<string,string>();
    for (const file of files) {
      const status = states.get(file.id);
      if (status === 'ready' || status === 'family' || status === 'recorded') latest.set(file.missionId,file.id);
    }
    return {states,latest};
  }, [files,hold,lines,reviews,drafts]);
}
export function CopyStatus({file, statuses}: {file:StoredPdfMetadata; statuses:ReturnType<typeof useCopyStates>}) {
  const status = statuses.states.get(file.id);
  const latest = statuses.latest.get(file.missionId);
  const exists = usePrecepteurStore(s=>s.ferryHoldMissions.some(m=>m.missionId===file.missionId));
  const completed = usePrecepteurStore(s => !!s.flashValidationPassedMap[file.missionId]);
  const pending = usePrecepteurStore(s=>awaitingReview(s.answerReviews,file.missionId).length>0);
  const ready = status === 'ready';
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <strong className={'rounded-chip px-3 py-1 ' + (ready ? 'bg-kelp-soft' : 'bg-cap-soft')}>
      {ready ? 'Copie à jour' : status === 'family' ? 'Relue en famille' : status === 'traces' ? (file.answerVersion?.startsWith('draft-') ? 'Brouillon · À relire avec un adulte' : 'Copie à vérifier') :
        status === 'attachments' ? 'Copie à compléter' : status === 'recorded' ? 'Copie enregistrée · À relire' : status === 'draft' ? 'Brouillon · À relire avec un adulte' :
        status === 'older' ? 'Ancienne version' : 'Copie à vérifier'}
    </strong>
    {withTraces(file) && <strong>Avec mes essais</strong>}
    {separate(file) && <strong>Document à joindre séparément</strong>}
    {latest && latest !== file.id && <Link className="tap inline-flex items-center font-medium underline underline-offset-4"
      href={'/moi/cartable/' + encodeURIComponent(latest)}>Ouvrir la copie à jour</Link>}
    {completed && exists && <Link className="tap inline-flex items-center font-medium underline underline-offset-4"
      href={'/missions/' + encodeURIComponent(file.missionId)}>Revoir la correction de ce devoir</Link>}
    {!latest && exists && (!completed || pending) && <Link className="tap inline-flex items-center font-medium underline underline-offset-4"
      href={pending ? '/parents#relecture' : '/missions/' + encodeURIComponent(file.missionId)}>
      {pending ? 'Relire avec un adulte' : 'Préparer une copie à jour'}
    </Link>}
  </div>;
}
