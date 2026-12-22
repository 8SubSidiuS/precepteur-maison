'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { pendingProfileCleanupCount, subscribeProfileCleanup } from '@/stores/profileCleanup';
import { resumeProjectDeletions } from '@/stores/projects/deletion';
import { Button } from '@/ui/kit';

/** Reste visible même si le dernier profil vient de quitter la liste des enfants. */
export function ProfileCleanupNotice() {
  const count = useSyncExternalStore(subscribeProfileCleanup, pendingProfileCleanupCount, () => 0);
  const [seen, setSeen] = useState(count > 0);
  useEffect(() => { if (count) setSeen(true); }, [count]);
  if (!count && !seen) return null;
  return <div role="status" className="mb-4 space-y-2 rounded-xl border border-line bg-surface p-3 text-sm">
    <p>{count ? 'Le profil est supprimé, mais ses projets et ses PDF ne sont pas encore tous effacés de cet appareil.' : 'Les projets et les PDF du profil supprimé sont effacés de cet appareil.'}</p>
    {count ? <Button size="sm" variant="ghost" onClick={() => void resumeProjectDeletions()}>Réessayer l’effacement</Button> : null}
  </div>;
}
