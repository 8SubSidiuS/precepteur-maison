"use client";
import { AddedDate } from '@/ui/AddedDate';
import type { SlicedHomeworkMission } from "@/ai/schemas/monoconsigne.schema";
import { effectiveHomeworkDecision } from "@/stores/missionContinuity";
import { usePrecepteurStore } from "@/stores/usePrecepteurStore";
import { frenchDayMonth, isIsoDay, localIsoDay } from "@/engines/daily-life/day-clock";

/**
 * Les dates d'un devoir sont des jours de calendrier : aucune conversion par un instant UTC.
 * Un devoir préparé par l'agent porte son échéance et sa date de disponibilité. Un devoir saisi ou collé porte l'échéance lue dans son
 * texte (« Pour le 14/11 ») : elle est redite avec les mots du cahier de textes, « Pour le… », parce qu'une leçon à apprendre ne se rend pas.
 */
export function MissionDates({ mission, showPlan = true, showAdded = false }: { mission: SlicedHomeworkMission; showPlan?: boolean; showAdded?: boolean }) {
  const planned = usePrecepteurStore(s => s.homeworkDecisions[mission.missionId]);
  const today = localIsoDay(new Date());
  const choice = effectiveHomeworkDecision(planned, mission.dueOnIso, today);
  const fromAgent = mission.aidsSource === "agent";
  const due = frenchDayMonth(mission.dueOnIso);
  const release =
    fromAgent && mission.releaseOnIso && mission.releaseOnIso > today
      ? frenchDayMonth(mission.releaseOnIso)
      : null;
  const added = showAdded ? <AddedDate kind="mission" iso={mission.createdAtUtc} /> : null;
  // Les anciens devoirs n'enregistraient pas la différence entre « inconnu » et « sans échéance ».
  const notice = fromAgent && !due && !mission.observatory
    ? mission.dueStatus === 'none' ? 'Sans date de rendu.' : 'Date de rendu non renseignée.' : null;
  if (!due && !notice && !release && !(showPlan && isIsoDay(choice))) return added;
  return (
    <p className="break-words text-sm text-ink-soft">
      {showPlan && isIsoDay(choice) && <span className="block font-medium text-kelp">Prévu ensemble le <time dateTime={choice}>{frenchDayMonth(choice)}</time>.</span>}
      {due ? (
        <span>
          {fromAgent ? "À rendre pour le" : "Pour le"}{" "}
          <time dateTime={mission.dueOnIso}>
            {due} {mission.dueOnIso!.slice(0, 4)}
          </time>
          .
        </span>
      ) : null}
      {notice && <span className="block">{notice}</span>}
      {due && release ? " " : null}
      {release ? (
        <span>
          Disponible à partir du{" "}
          <time dateTime={mission.releaseOnIso}>
            {release} {mission.releaseOnIso!.slice(0, 4)}
          </time>
          .
        </span>
      ) : null}
      {added}
    </p>
  );
}
