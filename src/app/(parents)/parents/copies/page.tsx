'use client';

/**
 * Espace Parents · Copies corrigées (« sas de débriefing »).
 * Une copie se lit en trois couleurs : ce qui est compris, ce qui s’est perdu par piège de consigne,
 * ce qui n’a pas pu être traité faute de temps. La note brute vient en dernier, jamais en premier.
 */

import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink, PageHeader, Segmented } from '@/ui/kit';
import { Section, EmptyState, UnreadableNote, useLiveMessage } from '@/ui/parents/blocks';
import { ConfirmRemove, RemovalNote } from '@/ui/parents/ConfirmRemove';
import { AddCopyForm } from '@/ui/parents/copies/AddCopyForm';
import { copyChoiceLabels } from '@/ui/parents/copies/choixCopie';
import { CopyArchive } from '@/ui/parents/copies/CopyArchive';
import { CopyDebrief } from '@/ui/parents/copies/CopyDebrief';
import { isReadableCopy, readable } from '@/ui/parents/lisible';
import { guillemets, withFirstOrdinal } from '@/ui/text';

function shortDate(iso: string): string {
  // Un jour `AAAA-MM-JJ` se lit à midi, heure locale : à minuit UTC il tomberait la veille dans un fuseau à l'ouest.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso);
  return Number.isNaN(date.getTime()) ? '' : withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), date);
}

export default function ParentsCopiesPage() {
  const stored = usePrecepteurStore((s) => s.gradedExamCopies);
  const removeCopy = usePrecepteurStore((s) => s.removeGradedExamCopy);
  const removed = useLiveMessage();
  const { shown: copies, skipped } = readable(stored, isReadableCopy);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const reading = useRef<HTMLDivElement>(null);
  const [readingRequest, setReadingRequest] = useState(0);
  function readCopy(id: string) {
    setSelectedId(id);
    setReadingRequest(n => n + 1);
  }
  useEffect(() => {
    if (!readingRequest) return;
    reading.current?.scrollIntoView({ block: 'start' });
    reading.current?.focus({ preventScroll: true });
  }, [readingRequest]);
  const current = copies.find((c) => c.id === selectedId) ?? copies[0];
  // Deux copies de la même matière et du même jour ne portent jamais le même nom (voir `choixCopie.ts`).
  const compact = copies.length > 4;
  const labels = compact ? null : copyChoiceLabels(copies, copy => {
    const date = shortDate(copy.examDateIso);
    return date ? `${copy.subject} · ${date}` : copy.subject;
  });

  return (
    <div className="space-y-5">
      <PageHeader
        action={current && (
          <div className="flex flex-wrap items-center gap-2">
            {compact && <CopyArchive copies={copies} current={current} onRead={readCopy} />}
            <ButtonLink href="#ajouter-copie" variant="soft" size="sm" icon={<Plus />}>Ajouter une copie</ButtonLink>
          </div>
        )}
        title="Copies corrigées"
        lead="Une note résume mal une copie. Ici, on regarde d’abord ce qui est compris, puis ce qui s’est perdu en route."
      />

      <UnreadableNote count={skipped} />
      {removed.message ? <RemovalNote key={removed.message.n}>{removed.message.text}</RemovalNote> : null}

      {current ? (
        <>
          {labels && (
            <Section title="Choisir une copie">
              <Segmented<string>
                label="Copie à examiner"
                value={current.id}
                onChange={setSelectedId}
                options={copies.map(copy => ({ value: copy.id, label: labels.get(copy.id) ?? copy.subject }))}
              />
            </Section>
          )}
          <div ref={reading} tabIndex={-1} role="region" aria-label={`Lecture de la copie ${current.examTitleFr}`} className="rounded-card">
            <CopyDebrief copy={current} />
          </div>
          {/* Une copie saisie par erreur (mauvaise matière, doublon) se retire, après confirmation. */}
          <div className="flex flex-wrap justify-start sm:justify-end">
            <ConfirmRemove
              key={current.id}
              label="Retirer cette copie"
              ariaLabel={`Retirer cette copie ${guillemets(current.examTitleFr)}`}
              groupLabel={`Retirer la copie ${guillemets(current.examTitleFr)} ?`}
              question="Sa lecture en trois couleurs disparaît, et les points saisis sont effacés. Si cette copie avait ajouté une notion au Journal (« Où en sont les notions »), cette notion disparaît aussi."
              confirmLabel="Oui, retirer cette copie"
              keepLabel="Garder cette copie"
              onConfirm={() => {
                if (removeCopy(current.id)) removed.say(`La copie ${guillemets(current.examTitleFr)} est retirée.`);
                setSelectedId(null);
              }}
            />
          </div>
        </>
      ) : (
        <EmptyState>Aucune copie pour l’instant. Ajoutez la première avec le formulaire ci-dessous.</EmptyState>
      )}

      <AddCopyForm onAdded={readCopy} />
    </div>
  );
}
