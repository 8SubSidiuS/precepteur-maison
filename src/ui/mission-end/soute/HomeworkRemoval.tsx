'use client';

/**
 * Retirer un devoir PAS ENCORE COMMENCÉ de la soute, sans risque : « Annuler » le remet exactement à sa place
 * (comme « Mes mots » de l'outil Anglais). Partagé par la soute de l'enfant et par la liste des devoirs de
 * l'Espace Parents. Côté enfant, un devoir commencé ou bouclé n'a pas de bouton : son avancement ne se perd jamais d'un clic. Le
 * parent peut aussi retirer un devoir commencé (pas fini), après une confirmation qui dit que l'avancement est perdu (voir `HoldList`).
 */

import { Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { usePrecepteurStore, type RemovedHomework } from '@/stores/usePrecepteurStore';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button } from '@/ui/kit';
import { restoreMissionDrafts, takeMissionDrafts } from '@/ui/mission/stepDraft';
import { missionShortTitle, type MissionProgress } from '@/ui/missions';
import { guillemets } from '@/ui/text';

/**
 * Vrai si le devoir peut être retiré : côté enfant, ni étape faite ni défi flash passé ; côté parent, tout devoir pas fini (un devoir
 * commencé demande alors une confirmation, `remove(id, { discardProgress: true })`).
 */
export function canRemoveHomework(progress: Pick<MissionProgress, 'started' | 'finished'>, audience: 'child' | 'parent' = 'child'): boolean {
  return audience === 'parent' ? !progress.finished : !progress.started && !progress.finished;
}

/** Le dernier devoir retiré (un seul à la fois, comme « Mes mots »), de quoi le remettre, et les gestes. */
export function useHomeworkRemoval() {
  const removeMission = usePrecepteurStore((s) => s.removeHomeworkMission);
  const restoreMission = usePrecepteurStore((s) => s.restoreHomeworkMission);
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);
  // Le profil d'où il vient : si un autre enfant est ouvert entre-temps, son devoir ne lui est jamais rendu.
  // `drafts` : les réponses en cours, protégées avant le retrait et rendues avec le devoir par « Annuler ».
  const [last, setLast] = useState<{ removed: RemovedHomework; profileId: string | null; drafts: Record<string, unknown> } | null>(
    null
  );
  const removed = last && last.profileId === activeProfileId ? last.removed : null;

  const remove = useCallback(
    (missionId: string, options?: { discardProgress?: boolean }) => {
      const result = removeMission(missionId, options);
      // Le devoir s'en va avec ses brouillons : ils ne restent pas dans le stockage d'un devoir qui n'existe plus.
      if (result) setLast({ removed: result, profileId: activeProfileId, drafts: takeMissionDrafts(missionId) });
    },
    [removeMission, activeProfileId]
  );
  const undo = useCallback(() => {
    if (!removed) return;
    const wasPresent = usePrecepteurStore.getState().ferryHoldMissions.some(mission => mission.missionId === removed.mission.missionId);
    restoreMission(removed);
    // Un retrait terminal ou un doublon peut empêcher son retour. Un devoir déjà revenu peut porter une réponse plus récente.
    if (last && !wasPresent && usePrecepteurStore.getState().ferryHoldMissions.some(mission => mission.missionId === removed.mission.missionId)) {
      restoreMissionDrafts(last.drafts);
    }
    setLast(null);
  }, [removed, last, restoreMission]);

  return { removed, remove, undo };
}

/** Le bouton « Retirer » d'un devoir ; son nom accessible dit lequel (le texte visible en est le début). */
export function RemoveHomeworkButton({
  mission,
  onRemove,
  audience = 'child',
  size = 'md',
}: {
  mission: SlicedHomeworkMission;
  onRemove: () => void;
  audience?: 'child' | 'parent';
  size?: 'sm' | 'md';
}) {
  const title = missionShortTitle(mission) || mission.title;
  const child = audience === 'child';
  return (
    <Button
      variant="ghost"
      size={size}
      icon={<Trash2 />}
      // Le nom commence par le texte visible (WCAG 2.5.3) : « Retirer » côté enfant, « Retirer ce devoir » côté parent.
      aria-label={`${child ? 'Retirer' : 'Retirer ce devoir'} « ${title} » de ${child ? 'ma liste' : 'la liste'}`}
      onClick={onRemove}
      // Enfant : sous la carte, à droite, sur un petit écran. Parent : peut passer à la ligne plutôt que déborder.
      className={child ? 'shrink-0 self-end sm:self-auto' : 'max-w-full'}
    >
      {child ? 'Retirer' : 'Retirer ce devoir'}
    </Button>
  );
}

/**
 * « Le devoir « Titre » est retiré de ta liste. » et « Annuler ». Le focus y arrive (le bouton qui l'avait a disparu) et
 * la page y défile : le devoir retiré pouvait être loin dans la liste, et la phrase est en haut.
 */
export function RemovedHomeworkNote({
  removed,
  onUndo,
  whose = 'ta liste',
}: {
  removed: RemovedHomework;
  onUndo: () => void;
  /** « ta liste » côté enfant, « la soute de l’enfant » côté parent. */
  whose?: string;
}) {
  const title = missionShortTitle(removed.mission) || removed.mission.title;
  const lost = removed.lostSteps ?? 0;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      className="flex scroll-mt-24 flex-wrap items-center gap-3 rounded-btn border border-line bg-bg-deep/50 px-4 py-2.5 outline-none"
    >
      <span className="min-w-0 break-words text-[0.95rem] text-ink">
        Le devoir {guillemets(title)} est retiré de {whose}.
        {lost > 0 ? ` Son avancement (${lost} ${lost > 1 ? 'étapes faites' : 'étape faite'}) n’est pas conservé.` : ''}
      </span>
      <Button variant="secondary" size="sm" icon={<Undo2 />} onClick={onUndo}>
        {lost > 0 ? 'Remettre le devoir, à recommencer' : 'Annuler'}
      </Button>
    </div>
  );
}
