'use client';
import { useEffect, useState } from 'react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { Card } from '@/ui/kit';

export function SharedAdults() {
  const profile = useFamilyStore(selectActiveProfile);
  const key = profile?.syncChildKey;
  const [adults, setAdults] = useState<{ name: string; responsible: boolean }[] | null>(null);
  useEffect(() => {
    setAdults(null);
    if (!key) return;
    const controller = new AbortController();
    void fetch(`/api/sync/family-adults?child=${encodeURIComponent(key)}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => response.ok ? response.json() : null)
      .then(result => { if (!controller.signal.aborted && Array.isArray(result?.adults)) setAdults(result.adults); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key]);
  if (!adults?.length) return null;
  return <Card as="section" tone="plain" className="space-y-3" aria-labelledby="adultes-partages">
    <h2 id="adultes-partages" className="text-[1.15rem] text-ink">Les adultes qui t’accompagnent</h2>
    <ul className="space-y-2">{adults.map((adult, i) => <li key={i}><strong>{adult.name}</strong> · {adult.responsible ? 'responsable de ta famille' : 'adulte invité pour tes cours et devoirs'}</li>)}</ul>
    <p className="text-ink-soft">Un adulte invité peut préparer tes devoirs et relire les cours avant de te les envoyer. Si ta famille garde une copie de ton espace en ligne, il peut la retrouver. Le responsable de ta famille peut lui retirer cet accès.</p>
  </Card>;
}
