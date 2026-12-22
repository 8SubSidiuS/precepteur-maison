'use client';
import { useCallback, useEffect, useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { listProjects, migrateStudioPostcards, type ProjectRecord } from '@/stores/projects';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useHorsPiste } from '@/ui/hors-piste/progression';

export function useProjects() {
  const owner = useFamilyStore(s => s.activeProfileId);
  const cards = usePrecepteurStore(s => s.studioPostcards);
  const croquis = useHorsPiste(s => s.croquis);
  const [snapshot, setSnapshot] = useState<{ owner: string | null; projects: ProjectRecord[]; error: string; warning: string; loading: boolean }>({ owner: null, projects: [], error: '', warning: '', loading: true });
  const [refreshKey, refresh] = useState(0);
  const reload = useCallback(() => refresh(n => n + 1), []);
  useEffect(() => {
    let alive = true;
    if (!owner) { setSnapshot({ owner, projects: [], error: '', warning: '', loading: false }); return; }
    setSnapshot({ owner, projects: [], error: '', warning: '', loading: true });
    const read = async () => {
      // Le changement d’enfant annonce le profil avant de relire ses stores synchrones.
      // Attendre la fin de ce geste avant de capturer cartes et croquis pour leur propriétaire.
      await Promise.resolve();
      if (!alive || useFamilyStore.getState().activeProfileId !== owner) return null;
      const cardsForOwner = usePrecepteurStore.getState().studioPostcards;
      const drawingsForOwner = useHorsPiste.getState().croquis;
      let warning = '';
      if (cardsForOwner.length) {
        try { await migrateStudioPostcards(owner, cardsForOwner, drawingsForOwner); }
        catch { warning = 'Certaines anciennes créations n’ont pas pu être copiées ici. Elles restent dans « Mon carnet de créations ».'; }
      }
      return { projects: await listProjects(owner), warning };
    };
    void read().then((result) => {
      if (alive && result) setSnapshot({ owner, ...result, error: '', loading: false });
    }, () => {
      if (alive) setSnapshot({ owner, projects: [], error: 'Tes projets n’ont pas pu s’ouvrir. Ils sont toujours sur cet appareil. Réessaie.', warning: '', loading: false });
    });
    return () => { alive = false; };
  }, [owner, refreshKey, cards, croquis]);
  useEffect(() => {
    const onFocus = () => reload();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reload]);
  return { owner, projects: snapshot.owner === owner ? snapshot.projects : [], error: snapshot.owner === owner ? snapshot.error : '', warning: snapshot.owner === owner ? snapshot.warning : '', loading: snapshot.owner !== owner || snapshot.loading, reload };
}
