'use client';

import { History, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Chip } from '@/ui/kit';
import { Callout, KeyValue, LiveNote, Section, useLiveMessage } from '../blocks';
import { cleanCommitTitle, formatPct, plainText } from '../format';
import { GENOME_AUTHORS } from '../labels';
import { genomeRecordDateLabel } from './genomeDate';

/**
 * Versions des réglages pédagogiques (le « génome ») : chaque mise à jour est gardée,
 * et un retour arrière est possible à tout moment, en un geste.
 */
export function GenomeVersionsSection() {
  const childName = useProfileStore((s) => s.childName);
  const genome = usePrecepteurStore((s) => s.activeGenome);
  const history = usePrecepteurStore((s) => s.genomeHistory);
  const rollback = usePrecepteurStore((s) => s.rollbackGenomeToVersion);
  const setLearnerName = usePrecepteurStore((s) => s.setLearnerName);
  const profileCreatedAt = useFamilyStore((s) => s.profiles.find((p) => p.id === s.activeProfileId)?.createdAt ?? null);
  const note = useLiveMessage();

  const ordered = [...history].sort((a, b) => b.version - a.version);

  return (
    <Section
      id="versions"
      title="Versions des réglages"
      lead={
        ordered.length > 1
          ? 'Précepteur garde les anciennes versions de ses réglages. Si la version en cours vous convient moins, revenez à une autre.'
          : 'Vous n’avez rien à faire ici : il n’y a qu’une version des réglages, celle de départ. Elle est la même pour tous, et il n’y a rien à confirmer.'
      }
    >
      <dl className="rounded-card border border-line/70 bg-raised px-3.5 py-1">
        <KeyValue label="En ce moment">
          <Chip tone="accent" icon={<History aria-hidden="true" />}>
            Version {genome.version}
          </Chip>
        </KeyValue>
        <KeyValue label="Réponse de Précepteur : au plus">{genome.linguistic_calibration.max_words_per_ai_turn} mots</KeyValue>
        <KeyValue label="Énoncé mis en liste au-delà de">
          {genome.linguistic_calibration.syntactic_split_threshold_words} mots
        </KeyValue>
        <KeyValue label="Exercices avec un peu moins d’aide">
          {formatPct(genome.critical_thinking_shield.epsilon_stretch_exploration_quota * 100)}
        </KeyValue>
      </dl>
      {/* Aucun écran ne lit ces trois valeurs : les constructeurs de consigne du génome ne sont appelés par aucun code de l'application, et la
          part de défis « un cran plus haut » est comparée à un tirage fixe (0,5), jamais tiré. Les montrer comme « en vigueur » promettait
          des réponses plus courtes ou des défis plus hauts que l'enfant ne voit pas. */}
      <p className="text-[0.8rem] text-ink-soft">
        Ces trois valeurs sont prévues : l’écran de votre enfant ne s’en sert pas encore.
      </p>

      {ordered.length > 1 ? (
        <p className="text-[0.86rem] text-ink-soft">Ces descriptions ne prouvent pas qu’un réglage marche.</p>
      ) : null}
      <ul className="space-y-2.5">
        {ordered.map((record) => {
          const isCurrent = record.version === genome.version;
          return (
            <li
              key={`${record.version}-${record.timestamp}`}
              className="space-y-2 rounded-card border border-line/70 bg-raised p-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[0.95rem] font-semibold text-ink">
                    Version {record.version} · {plainText(cleanCommitTitle(record.commitTitle), childName)}
                  </p>
                  <p className="text-[0.8rem] text-ink-soft">
                    {[GENOME_AUTHORS[record.author], genomeRecordDateLabel(record, profileCreatedAt)].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {isCurrent ? (
                  <Chip tone="kelp">En cours</Chip>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Undo2 />}
                    aria-label={`Revenir à cette version (version ${record.version})`}
                    onClick={() => {
                      rollback(record.version);
                      // Le retour arrière restaure aussi le prénom du réglage d’origine : on remet celui du profil.
                      setLearnerName(childName);
                      note.say(`Retour à la version ${record.version} effectué.`);
                    }}
                  >
                    Revenir à cette version
                  </Button>
                )}
              </div>
              <p className="text-[0.86rem] text-ink-soft">{plainText(record.whyTraceParent, childName)}</p>
              {record.diffSummary.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-5 text-[0.82rem] text-ink-soft">
                  {record.diffSummary.map((line, index) => (
                    <li key={index}>{plainText(line, childName)}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      <LiveNote message={note.message} />
      {ordered.length > 1 ? (
        <Callout>
          <p>
            Revenir en arrière ne supprime rien : la version que vous quittez reste dans la liste. Le prénom, la classe, les passions, les
            besoins de confort et le niveau d’aide de votre enfant ne changent pas.
          </p>
        </Callout>
      ) : null}
    </Section>
  );
}
