'use client';

import { useEffect, useState } from 'react';
import { Chip, SubjectDot } from '@/ui/kit';
import { missionShortTitle } from '@/ui/missions';
import { fetchRecentSyncedHomework, type SyncedHomework } from '@/ui/sync/client';
import { EmptyState, Section } from '../blocks';
import { formatClock } from '@/ui/lib/heure';
import { withFirstOrdinal } from '@/ui/text';

const REFRESH_MS = 20_000;

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  // L'heure s'écrit « 18 h 32 », comme partout dans l'Espace Parents (et non « 18:32 »).
  const day = withFirstOrdinal(date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }), date);
  return `${day}, ${formatClock(date)}`;
}

/**
 * Devoirs envoyés par la synchronisation au destinataire choisi (`child`, clé de la liste famille),
 * avec leur état réel : « en attente » tant qu'un appareil de l'enfant ne les a pas rangés,
 * « arrivé » ensuite (accusé de réception).
 */
export function SentList({ refreshKey, child, title }: { refreshKey: number; child: string; title: string }) {
  const [entries, setEntries] = useState<SyncedHomework[] | null | 'offline'>(null);

  // Autre destinataire : on n'affiche pas ses envois sous le nom du précédent le temps du chargement.
  useEffect(() => setEntries(null), [child]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const next = await fetchRecentSyncedHomework(child);
      if (alive) setEntries(next ?? 'offline');
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshKey, child]);

  return (
    <Section
      title={title}
      lead="« En attente » : l’appareil de l’enfant n’a pas encore reçu le devoir. « Arrivé » : le devoir est dans sa liste."
    >
      {entries === null ? (
        <p className="text-[0.9rem] text-ink-soft">Chargement…</p>
      ) : entries === 'offline' ? (
        <EmptyState>Le serveur ne répond pas. Impossible de savoir pour l’instant si les devoirs envoyés sont arrivés.</EmptyState>
      ) : entries.length === 0 ? (
        <EmptyState>Aucun devoir envoyé pour l’instant.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li key={entry.seq} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line/70 bg-raised px-3.5 py-2.5">
              <SubjectDot subject={entry.mission.subjectBridgeColor} size={32} />
              <span className="min-w-0 flex-1 basis-40">
                <span className="line-clamp-2 block break-words text-[0.92rem] font-semibold text-ink">{missionShortTitle(entry.mission)}</span>
                <span className="block text-[0.78rem] text-ink-soft">Envoyé {when(entry.postedAtUtc)}</span>
              </span>
              {entry.receivedAtUtc ? (
                <Chip tone="kelp">Arrivé {when(entry.receivedAtUtc)}</Chip>
              ) : (
                <Chip tone="wax">En attente</Chip>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
