'use client';

import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { CroquisVue } from '@/ui/hors-piste/Croquis';
import { useHorsPiste } from '@/ui/hors-piste/progression';
import { contenuCarte } from '@/ui/hors-piste/contenu-carte';
import { nomLoiSimple, nomMatiere } from '@/ui/hors-piste/donnees-studio';
import { Chip } from '@/ui/kit';
import { Callout, EmptyState, Section, Subhead, UnreadableNote } from '../blocks';
import { plainText } from '../format';
import { isReadableNugget, isReadablePostcard, readable } from '../lisible';
import { que, withFirstOrdinal } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

/** Retire l’étiquette technique en tête (« Tamis A (Intuition & Divergence) : »). */
const lead = (text: string) => text.replace(/^Tamis [AB] \([^)]*\)\s*:\s*/u, '');

/** Les puces du concept assemblé, sans « Brief initial » (la consigne est écrite au-dessus) ni « Loi physique validée » (écrite en dessous). */
export function conceptLines(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !/^[•·-]?\s*(?:Brief initial|Loi physique validée)/u.test(line))
    .join('\n');
}

/** « 19 octobre 2026 » (« 1er octobre 2026 »), comme le reste de la page : l'écriture numérique « 19/10/2026 » y détonnait. */
function creationDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), date);
}

export function DivergentStrengthsSection() {
  const childName = useChildLabel();
  const croquis = useHorsPiste((s) => s.croquis);
  const storedNuggets = usePrecepteurStore((s) => s.divergentNuggetsArchive);
  const storedPostcards = usePrecepteurStore((s) => s.studioPostcards);
  const { shown: nuggets, skipped: skippedNuggets } = readable(storedNuggets, isReadableNugget);
  const { shown: postcards, skipped: skippedPostcards } = readable(storedPostcards, isReadablePostcard);

  return (
    <Section
      id="forces"
      title="Idées et créations gardées"
      lead={`Les idées et les créations ${que(childName)} a choisi de garder.`}
    >
      {nuggets.length > 0 ? (
        <Callout>
          <p>
            {nuggets.length} idée{nuggets.length > 1 ? 's' : ''} gardée{nuggets.length > 1 ? 's' : ''}.{' '}
            Demandez-lui quel détail garder et lequel préciser.
          </p>
        </Callout>
      ) : null}

      <div className="space-y-2.5">
        <Subhead>Idées gardées</Subhead>
        {nuggets.length === 0 ? (
          <EmptyState>Aucune idée gardée pour l’instant. Elles apparaissent ici quand {childName} choisit de garder une idée.</EmptyState>
        ) : (
          <ul className="space-y-2.5">
            {nuggets.map((nugget) => (
              <li key={nugget.id} className="space-y-2 rounded-card border border-line/70 bg-raised p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Chip tone="lilac" wrap>
                    {nomMatiere(nugget.subject)}
                  </Chip>
                </div>
                <p className="text-[0.88rem] text-ink-soft">{plainText(nugget.exercisePromptSummary, childName)}</p>
                <p className="whitespace-pre-wrap break-words border-l-4 border-lilac pl-3 text-[0.92rem] font-medium italic text-ink">
                  « {nugget.childRawDivergentIdea} »
                </p>
                <p className="text-[0.84rem] text-ink-soft">
                  <span className="font-medium text-ink">Retour fait à {childName} · </span>
                  {lead(plainText(nugget.tamisAValidationFr, childName))}
                </p>
                <p className="text-[0.84rem] text-ink-soft">
                  <span className="font-medium text-ink">Repère du cours présenté à {childName} · </span>
                  {lead(plainText(nugget.tamisBCollegeCodeTranslationFr, childName))}
                </p>
              </li>
            ))}
          </ul>
        )}
        <UnreadableNote count={skippedNuggets} />
      </div>

      <div className="space-y-2.5">
        <Subhead>Créations du Studio</Subhead>
        {postcards.length === 0 ? (
          <EmptyState>Aucune création enregistrée pour l’instant.</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {postcards.map((card) => {
              const { titre, projet, choix, adaptation, cliche } = contenuCarte(card);
              const structure = typeof card.projectTextFr === 'string' || Array.isArray(card.reviewedChoicesFr);
              return (
                <li key={card.postcardId} className="space-y-1.5 rounded-card border border-line/70 bg-raised p-3.5">
                  <p className="break-words text-[0.95rem] font-semibold text-ink">{titre || plainText(card.workshopTitleFr, childName)}</p>
                  {croquis[card.postcardId]?.length > 0 && <CroquisVue traits={croquis[card.postcardId]} className="max-w-xs" />}
                  {titre && <p className="text-[0.85rem] text-ink-soft">{plainText(card.workshopTitleFr, childName)}</p>}
                  <p className="whitespace-pre-wrap break-words text-[0.85rem] text-ink">
                    <span className="font-medium">Projet · </span>{projet}
                  </p>
                  {structure ? (
                    <>
                      {choix.length > 0 && <ul className="list-disc space-y-1 pl-5">{choix.map((detail) => <li key={detail} className="whitespace-pre-wrap break-words">{detail}</li>)}</ul>}
                      {cliche && <p className="whitespace-pre-wrap break-words">Détail écarté · {cliche}</p>}
                      {adaptation && <p className="whitespace-pre-wrap break-words">Adaptation à essayer · {adaptation}</p>}
                    </>
                  ) : <p className="whitespace-pre-line text-[0.85rem] text-ink">{conceptLines(plainText(card.finalAssembledConceptFr, childName))}</p>}
                  <p className="text-[0.8rem] text-ink-soft">
                    Ce qui a été testé · {plainText(nomLoiSimple(card.physicalLawValidated), childName)} · {creationDate(card.createdAtIso)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        <UnreadableNote count={skippedPostcards} />
      </div>
    </Section>
  );
}
