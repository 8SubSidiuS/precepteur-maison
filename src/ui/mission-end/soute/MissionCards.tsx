'use client';

/** Cartes de la soute : la prochaine mission (grande, avec le seul bouton principal) et les autres. */

import { missingWork } from '@/ui/mission/submission';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { awaitingReview } from '@/stores/missionContinuity';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { ButtonLink, Card, Chip, Eyebrow, RouteMap, Stamp, SubjectDot, type RouteStep } from '@/ui/kit';
import { missionShortTitle, type MissionProgress } from '@/ui/missions';
import { subjectNameOf } from '@/ui/kit/Subject';
import { MissionDates } from '@/ui/mission/MissionDates';
import { canRemoveHomework, RemoveHomeworkButton } from './HomeworkRemoval';
import { progressText } from './progress';

export interface MissionItem {
  mission: SlicedHomeworkMission;
  progress: MissionProgress;
}

export function NextMissionCard({ item, onRemove, label = 'Ton prochain devoir' }: { item: MissionItem; onRemove?: () => void; label?: string }) {
  const { mission, progress } = item;
  const steps: RouteStep[] = mission.steps.map((step, index) => ({
    label: step.actionVerbDetected,
    status: index < progress.done ? 'done' : progress.started && index === progress.done ? 'current' : 'todo',
  }));

  return (
    <Card tone="raised" className="mission-feature overflow-hidden p-0">
      <div className="mission-overview grid grid-cols-1 items-center gap-3 p-4 sm:px-6 sm:pt-6">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-3">
            <SubjectDot subject={mission.subjectBridgeColor} size={40} />
            <Eyebrow>{subjectNameOf(mission.subjectBridgeColor, mission.subjectLabel, true)} · {progress.started ? 'À reprendre' : label}</Eyebrow>
          </div>
          <h2 className="break-words text-[1.4rem] leading-tight text-ink sm:text-[1.55rem]">{missionShortTitle(mission)}</h2>
        </div>
        <ButtonLink
          href={`/missions/${encodeURIComponent(mission.missionId)}?depuis=missions`}
          variant="primary"
          size="xl"
          sound="whoosh"
          // Petit écran et grand texte : un bouton plus étroit, pour que « Commencer » ne se coupe pas en deux lignes.
          className="min-w-0 justify-self-start max-sm:px-3"
        >
          {progress.started ? 'Je reprends' : 'Commencer'}
        </ButtonLink>
        <div className="min-w-0 space-y-1">
          <p className="text-[0.92rem] text-ink-soft">
            {mission.exerciseReference && `${mission.exerciseReference} · `}{progressText(progress)}
          </p>
          <MissionDates mission={mission} showAdded />
        </div>
      </div>
      {steps.length > 1 && <div className="px-3 pb-2 sm:px-6">
        {/* La prochaine mission n'est jamais bouclée : même toutes ses étapes faites, il lui reste le Défi Flash, le rendu et l'arrivée,
            donc le pion s'arrête devant l'arrivée (« Défi Flash à faire »). */}
        <RouteMap steps={steps} compact atteinte={false} />
      </div>}
      {onRemove && canRemoveHomework(progress) ? (
        <div className="flex justify-end border-t border-line/60 px-4 py-2 sm:px-6">
          <RemoveHomeworkButton mission={mission} onRemove={onRemove} />
        </div>
      ) : null}
    </Card>
  );
}

/**
 * Une mission de la liste : toute la carte est un lien (grande cible, pas de bouton principal). Un devoir pas encore
 * commencé a, à côté de la carte (jamais dedans : un bouton ne se glisse pas dans un lien), son bouton « Retirer » ; sur
 * un petit écran, il passe sous la carte, à droite, pour ne pas lui prendre sa largeur.
 *
 * Sur un petit écran (ou avec un grand texte), le titre garde toute la largeur : la pastille d'état passe dessous au
 * lieu de l'écraser, et le titre revient à la ligne (deux lignes) au lieu d'être coupé après trois lettres.
 */
export function MissionTile({ item, onRemove, suggested = false }: {
  item: MissionItem;
  onRemove?: () => void;
  /** Le devoir que l'accueil propose en premier, quand la liste suit un autre ordre (le dernier ajout, la matière…). */
  suggested?: boolean;
}) {
  const { mission, progress } = item;
  const handed = usePrecepteurStore(s=>s.homeworkDecisions[mission.missionId] === 'handed-in');
  const drawing = useToolDraftStore(s=>!handed && progress.finished && missingWork(mission,s.drafts));
  const pending = usePrecepteurStore(s=>awaitingReview(s.answerReviews,mission.missionId).length > 0);
  return (
    <div className="mission-entry flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
      <Link
        data-page-stop={missionShortTitle(mission)}
        href={`/missions/${encodeURIComponent(mission.missionId)}?depuis=missions`}
        className="press-surface group block min-w-0 sm:flex-1 rounded-card focus-visible:outline-offset-4"
      >
        <Card
          tone={progress.finished && !drawing ? 'kelp' : 'plain'}
          className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 p-4 transition-all group-hover:-translate-y-0.5 group-hover:shadow-lift sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
        >
          <span className="max-sm:row-span-2 max-sm:self-start">
            <SubjectDot subject={mission.subjectBridgeColor} />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="work-kind">{subjectNameOf(mission.subjectBridgeColor, mission.subjectLabel, true)}</p>
            <p className="break-words font-semibold text-ink">{missionShortTitle(mission)}</p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.86rem] text-ink-soft">
              {mission.exerciseReference && <><span>{mission.exerciseReference}</span><span aria-hidden="true">·</span></>}
              <span>{drawing || (pending && progress.finished ? 'Défi réussi · À relire avec un adulte' : progressText(progress))}</span>
            </p>
            <MissionDates mission={mission} showAdded />
          </div>
          <span className="max-sm:col-start-2 max-sm:justify-self-start">
            {drawing ? <Chip tone="wax">À compléter</Chip> : pending && progress.finished ? <Chip tone="wax">À relire</Chip> : progress.finished ? (
              <Stamp label="Terminé" tone="kelp" animate={false} className="px-3 py-1" />
            ) : progress.started ? (
              <Chip tone="wax">En cours</Chip>
            ) : (
              <Chip tone={suggested ? 'accent' : 'plain'}>{suggested ? 'Conseillé en premier' : 'À faire'}</Chip>
            )}
          </span>
          <ChevronRight
            className="hidden size-5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 sm:block"
            aria-hidden="true"
          />
        </Card>
      </Link>
      {onRemove && canRemoveHomework(progress) ? <RemoveHomeworkButton mission={mission} onRemove={onRemove} /> : null}
    </div>
  );
}
