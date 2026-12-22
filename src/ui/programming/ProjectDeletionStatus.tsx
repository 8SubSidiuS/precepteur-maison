'use client';
import { useSyncExternalStore } from 'react';
import { getPendingProjectDeletionCount, getPendingProjectReactivationCount, resumeProjectDeletions, subscribeProjectDeletions } from '@/stores/projects/deletion';
import { Button } from '@/ui/kit';

export function ProjectDeletionStatus() {
  const pending = useSyncExternalStore(subscribeProjectDeletions, getPendingProjectDeletionCount, () => 0);
  const restoring = useSyncExternalStore(subscribeProjectDeletions, getPendingProjectReactivationCount, () => 0);
  if (!pending && !restoring) return null;
  return <div role="status" className="space-y-2 rounded-xl border-2 border-buoy p-3">
    {pending > 0 && <p>Les projets de {pending > 1 ? `${pending} profils supprimés` : 'un profil supprimé'} ne sont pas encore effacés de cet appareil. Plus personne ne peut les ouvrir. Il reste à finir l’effacement.</p>}
    {restoring > 0 && <p>Le profil est revenu, mais ses projets ne s’ouvrent pas encore. Les projets déjà effacés ne reviendront pas. Touchez le bouton ci-dessous : votre enfant pourra ensuite en créer d’autres.</p>}
    <Button size="sm" onClick={() => void resumeProjectDeletions()}>{pending ? 'Finir l’effacement des projets' : 'Réessayer d’ouvrir les projets'}</Button>
  </div>;
}
