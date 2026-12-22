'use client';

import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { missionShortTitle } from '@/ui/missions';
import { guillemets } from '@/ui/text';
import { ConfirmRemove } from '../ConfirmRemove';
import { plural } from '../format';

/**
 * Retirer un devoir COMMENCÉ (pas fini) de la soute : le parent le peut, après une confirmation qui dit que l'avancement est perdu.
 * Un devoir commencé ne partait jamais, et `pickNextMission` préfère les devoirs commencés : un devoir saisi par erreur restait donc
 * en tête de la soute de l'enfant. Un devoir pas encore commencé se retire sans question (et s'annule) : voir `HoldList`.
 */
export function RemoveStartedHomework({
  mission,
  done,
  total,
  onConfirm,
}: {
  mission: SlicedHomeworkMission;
  /** Étapes déjà faites, et nombre d'étapes du devoir. */
  done: number;
  total: number;
  onConfirm: () => void;
}) {
  const title = missionShortTitle(mission) || mission.title;
  return (
    <ConfirmRemove
      label="Retirer ce devoir"
      ariaLabel={`Retirer ce devoir ${guillemets(title)} de la liste`}
      groupLabel={`Retirer le devoir ${guillemets(title)} ?`}
      question={!done ? 'Une réponse est déjà commencée. Retirer le devoir effacera aussi le brouillon de l’enfant.' : `Ce devoir est commencé : ${done} ${plural(done, 'étape faite', 'étapes faites')} sur ${total} ${plural(done, 'sera perdue', 'seront perdues')}. L’enfant ne pourra pas les retrouver.`}
      confirmLabel="Oui, retirer et perdre l’avancement"
      keepLabel="Garder ce devoir"
      onConfirm={onConfirm}
    />
  );
}
