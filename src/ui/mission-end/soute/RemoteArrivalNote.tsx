'use client';

/**
 * « Un devoir vient d'arriver » : annoncé une fois, calmement, quand un parent l'a préparé depuis
 * un autre appareil (synchronisation parent → enfant). Pas de son, pas d'alerte : une phrase.
 */

import { PackageOpen } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Card } from '@/ui/kit';

export function arrivalText(count: number, parentNickname: string): string {
  const who = parentNickname.trim() || 'Ta famille';
  return count > 1
    ? `${who} a préparé ${count} nouveaux devoirs.`
    : `${who} a préparé un nouveau devoir.`;
}

export function RemoteArrivalNote() {
  const arrival = usePrecepteurStore((s) => s.lastRemoteHomeworkArrival);
  const dismiss = usePrecepteurStore((s) => s.dismissRemoteHomeworkArrival);
  const parentNickname = useProfileStore((s) => s.parentNickname);
  const count = arrival?.missionIds.length ?? 0;

  return (
    // Vide, la zone reste dans l'arbre d'accessibilité (annonce fiable) sans prendre de place.
    <div role="status" aria-live="polite" className={count > 0 ? undefined : 'sr-only'}>
      {count > 0 ? (
        <Card tone="sea" className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="flex items-center gap-2.5 text-ink">
            <PackageOpen className="size-5 shrink-0 text-cap" aria-hidden="true" />
            {arrivalText(count, parentNickname)}
          </p>
          <Button variant="ghost" size="sm" onClick={dismiss}>
            D’accord
          </Button>
        </Card>
      ) : null}
    </div>
  );
}
