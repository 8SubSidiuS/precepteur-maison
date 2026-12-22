'use client';

/**
 * « Ma copie corrigée » — le débriefing d'une copie, côté enfant (D6).
 * Point de vue d'un enfant déçu par sa note : on commence par ce qu'il avait compris.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { isReadableCopy } from '@/ui/parents/lisible';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { PageHeader } from '@/ui/kit';
import { CopyChooser, type CopyBrowse } from '@/ui/copie/CopyChooser';
import { CopyForm } from '@/ui/copie/CopyForm';
import { CopyResult } from '@/ui/copie/CopyResult';

export default function MaCopiePage() {
  const profile = useFamilyStore(s => s.activeProfileId);
  return <CopyPageForChild key={profile} profile={profile} />;
}

function CopyPageForChild({ profile }: { profile: string | null }) {
  const byAge = useByAge();
  const stored = usePrecepteurStore(s => s.gradedExamCopies);
  const copies = useMemo(() => stored.filter(isReadableCopy), [stored]);
  const browse = useRef<CopyBrowse | undefined>(undefined);
  const reading = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const selected = copies.find((copy) => copy.id === selectedId) ?? null;
  // Identités stables : le Sheet du kit refocalise son panneau si `onClose` change pendant la saisie.
  const openForm = useCallback(() => setFormOpen(true), []);
  const closeForm = useCallback(() => setFormOpen(false), []);
  // Seul l’identifiant de la copie entre dans l’historique de cet onglet. Un autre profil ouvre sa propre liste.
  useEffect(() => {
    const restore = () => {
      const entry = window.history.state?.precepteurCopy;
      setSelectedId(entry?.profile === profile && typeof entry?.id === 'string' ? entry.id : null);
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [profile]);

  function openCopy(id: string, choices?: CopyBrowse) {
    browse.current = choices;
    window.history.pushState({ precepteurCopy: { profile, id } }, '');
    setSelectedId(id);
  }

  const activeId = selected?.id;
  useEffect(() => {
    const last = previous.current;
    previous.current = activeId ?? null;
    const target = activeId ? reading.current : last && (
      document.getElementById(`ouvrir-copie-${last}`) ?? document.getElementById('copies-titre')
    );
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: activeId ? 'start' : 'center' });
    }
  }, [activeId]);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Après le contrôle"
        title={byAge({ explorateur: 'Ma copie corrigée', aventurier: 'Ma copie corrigée', pilote: 'Copie corrigée' })}
      />

      {selected ? (
        <div ref={reading} tabIndex={-1} role="region" aria-label={`Lecture de la copie ${selected.examTitleFr}`} className="rounded-card">
          <CopyResult copy={selected} onBack={() => window.history.back()} />
        </div>
      ) : (
        <CopyChooser copies={copies} initialBrowse={browse.current ?? (previous.current ? { query: '', showAll: true } : undefined)} onOpen={openCopy} onAdd={openForm} />
      )}

      <CopyForm open={formOpen} onClose={closeForm} onAdded={openCopy} />
    </div>
  );
}
