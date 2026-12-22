'use client';

/**
 * Espace Parents · Contrôles à venir (« radar d’horizon »).
 * Annoncer un contrôle, suivre ses trois étapes de préparation (J-3, J-2, J-1)
 * et voir où en sont les Échos de 20 secondes.
 */

import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { ButtonLink, PageHeader } from '@/ui/kit';
import { EmptyState, Section, UnreadableNote, useLiveMessage } from '@/ui/parents/blocks';
import { RemovalNote } from '@/ui/parents/ConfirmRemove';
import { AddExamForm } from '@/ui/parents/controles/AddExamForm';
import { Skills } from '@/ui/parents/controles/Skills';
import { EchoStatus } from '@/ui/parents/controles/EchoStatus';
import { ExamCard } from '@/ui/parents/controles/ExamCard';
import { isReadableExam, readable } from '@/ui/parents/lisible';
import { guillemets } from '@/ui/text';

export default function ParentsExamsPage() {
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const { shown, skipped } = readable(horizonExams, isReadableExam);
  const sorted = [...shown].sort((a, b) => a.daysUntilExam - b.daysUntilExam);
  const removed = useLiveMessage();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Contrôles à venir"
        lead="Retrouvez les dates et les étapes de préparation de chaque contrôle."
        action={sorted.length > 0 && <ButtonLink href="#annoncer" size="sm" variant="secondary">Annoncer un contrôle</ButtonLink>}
      />
      {(sorted.length > 0 || skipped > 0 || removed.message) && <Section id="controles-annonces" title="Contrôles annoncés" lead="Du plus proche au plus lointain. Cochez une étape si votre enfant l’a faite sans l’application.">
        {removed.message ? <RemovalNote key={removed.message.n}>{removed.message.text}</RemovalNote> : null}
        {sorted.length === 0 ? (
          <EmptyState>Aucun contrôle à afficher.</EmptyState>
        ) : (
          // Deux colonnes selon la largeur du bloc (conteneur, en rem : elle suit la taille du texte), pas celle de la fenêtre : sur une
          // tablette de 1 024 px, texte à 125 % et style 6-8 ans, la barre latérale prend 446 px et deux cartes de 280 px ne contiennent rien.
          <div className="@container">
            <div className="exam-list grid grid-cols-1 gap-3 @min-[40rem]:grid-cols-2">
              {sorted.map((exam) => (
                <ExamCard key={exam.examId} exam={exam} onRemoved={(gone) => removed.say(`Le contrôle ${guillemets(gone.topicTitleFr)} est retiré.`)} />
              ))}
            </div>
          </div>
        )}
        <UnreadableNote count={skipped} />
      </Section>}
      <Skills />
      <AddExamForm />
      <EchoStatus />
    </div>
  );
}
