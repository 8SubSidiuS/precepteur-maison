'use client';

import { ChevronDown } from 'lucide-react';
import { Chip, Meter, SubjectDot } from '@/ui/kit';
import { missionShortTitle, useMissionsWithProgress } from '@/ui/missions';
import {
  canRemoveHomework,
  RemoveHomeworkButton,
  RemovedHomeworkNote,
  useHomeworkRemoval,
} from '@/ui/mission-end/soute/HomeworkRemoval';
import { EmptyState, Section } from '../blocks';
import { plural } from '../format';
import { SOURCE_LABELS } from '../labels';
import { RemoveStartedHomework } from './RemoveStartedHomework';
import { StepsPreview } from './StepsPreview';
import { de } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

/** La soute : tous les devoirs préparés, leur avancement, et le détail des étapes à la demande. */
export function HoldList() {
  const childName = useChildLabel();
  const missions = useMissionsWithProgress();
  const { removed, remove, undo } = useHomeworkRemoval();

  return (
    <Section
      id="liste"
      title={`Liste de devoirs ${de(childName)}`}
      lead="Les devoirs déjà découpés en étapes sur cet appareil. Touchez un devoir pour relire ses étapes ou le retirer. S’il est commencé, le retirer efface aussi ce que votre enfant a déjà fait. Un devoir terminé ne peut pas être retiré."
    >
      {removed ? (
        <RemovedHomeworkNote
          key={removed.mission.missionId}
          removed={removed}
          onUndo={undo}
          whose={`la liste de devoirs ${de(childName)}`}
        />
      ) : null}
      {missions.length === 0 ? (
        <EmptyState>Aucun devoir n’est préparé pour l’instant.</EmptyState>
      ) : (
        <ul className="space-y-2.5">
          {missions.map(({ mission, progress }) => (
            <li key={mission.missionId}>
              <details className="group rounded-card border border-line/70 bg-raised">
                {/* À 320 px avec le texte à 125 %, les marges en `rem` (qui grandissent avec le texte), la pastille de 40 px et
                    l'espace du chevron ne laissaient que 90 px au titre : « docume-ntaires », « questio-ns ». Marges en pixels et
                    pastille de 28 px sur téléphone ; un mot trop long se coupe au trait d'union (`hyphens-auto`) et la
                    référence de l'exercice passe à la ligne au lieu d'être tronquée (« Ex. 12 p.… » perdait la page). */}
                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-[10px] rounded-card px-[10px] py-3 sm:gap-3 sm:px-3.5 [&::-webkit-details-marker]:hidden">
                  <span className="flex shrink-0 max-sm:[&>span]:size-7!">
                    <SubjectDot subject={mission.subjectBridgeColor} size={40} />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="block space-y-0.5">
                      <span className="block hyphens-auto break-words text-[0.95rem] font-semibold text-ink">{missionShortTitle(mission)}</span>
                      <span className="block break-words text-[0.8rem] text-ink-soft">{mission.exerciseReference}</span>
                    </span>
                    <Meter
                      value={progress.done}
                      max={progress.total}
                      tone={progress.finished ? 'kelp' : 'accent'}
                      label={`${progress.done} ${plural(progress.done, 'étape', 'étapes')} sur ${progress.total}`}
                    />
                    <span className="flex flex-wrap items-center gap-1.5 text-[0.78rem] text-ink-soft">
                      <Chip tone={progress.finished ? 'kelp' : progress.started ? 'accent' : 'plain'} wrap>
                        {progress.finished ? 'Terminé' : progress.started && !progress.done ? 'Brouillon en cours' : progress.started ? `${progress.done}/${progress.total} ${plural(progress.total, 'étape', 'étapes')}` : 'À commencer'}
                      </Chip>
                      <span>{SOURCE_LABELS[mission.sourceOrigin]}{mission.provenance === 'parent_reviewed_agent' ? ', contenu relu par un parent' : ''}</span>
                    </span>
                  </span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-soft transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-line/60 px-3.5 py-3.5">
                  <StepsPreview mission={mission} />
                  {canRemoveHomework(progress, 'parent') ? (
                    <div className="mt-3 flex flex-wrap justify-start border-t border-line/50 pt-3 sm:justify-end">
                      {progress.started ? (
                        // Commencé : le parent peut le retirer, en sachant que l'avancement est perdu.
                        <RemoveStartedHomework
                          mission={mission}
                          done={progress.done}
                          total={progress.total}
                          onConfirm={() => remove(mission.missionId, { discardProgress: true })}
                        />
                      ) : (
                        <RemoveHomeworkButton
                          mission={mission}
                          audience="parent"
                          size="sm"
                          onRemove={() => remove(mission.missionId)}
                        />
                      )}
                    </div>
                  ) : null}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
