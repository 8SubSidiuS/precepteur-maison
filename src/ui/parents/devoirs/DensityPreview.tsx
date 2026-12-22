'use client';

import { useMemo } from 'react';
import { computeTeacherDocumentLoadTcli } from '@/engines/data-intelligence/context-vector-ct';
import { Chip, Meter } from '@/ui/kit';
import { cn } from '@/ui/cn';
import { plural } from '../format';
import { densityLevel, type DensityLevel } from './density';

const LEVEL_COPY: Record<Exclude<DensityLevel, 'vide'>, { label: string; detail: string; tone: 'kelp' | 'wax' }> = {
  lisible: {
    label: 'Énoncé facile à suivre',
    detail: 'Il y a peu de consignes à la suite.',
    tone: 'kelp',
  },
  charge: {
    label: 'Énoncé un peu difficile à suivre',
    detail: 'Plusieurs consignes se suivent. Précepteur en fait des étapes séparées.',
    tone: 'wax',
  },
  dense: {
    label: 'Énoncé difficile à suivre',
    detail: 'Beaucoup de consignes se suivent. Précepteur en fait des étapes séparées. Pendant le devoir, l’écran peut aussi estomper le reste du texte, pour mettre en avant la consigne en cours.',
    tone: 'wax',
  },
};

/**
 * Aperçu de la densité de l’énoncé collé (indice de charge du support enseignant, expliqué simplement).
 * Se met à jour à chaque frappe, sans rien enregistrer.
 */
export function DensityPreview({ text, className }: { text: string; className?: string }) {
  const tcli = useMemo(() => computeTeacherDocumentLoadTcli(text), [text]);
  const level = densityLevel(tcli.tcliScore, tcli.wordCount);

  return (
    <div className={cn('space-y-3 rounded-card border border-line/70 bg-raised p-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.92rem] font-semibold text-ink">L’énoncé est-il facile à suivre ?</p>
        {/* Seul le NIVEAU est annoncé (il change rarement). Toute la carte en zone vive était relue à chaque mot tapé ou collé :
            la longueur change à chaque frappe. */}
        <span role="status">{level !== 'vide' ? <Chip tone={LEVEL_COPY[level].tone}>{LEVEL_COPY[level].label}</Chip> : null}</span>
      </div>

      {level === 'vide' ? (
        <p className="text-[0.85rem] text-ink-soft">
          Collez un énoncé pour voir s’il contient beaucoup de texte et de consignes.
        </p>
      ) : (
        <>
          <Meter
            value={tcli.tcliScore * 100}
            tone={LEVEL_COPY[level].tone === 'kelp' ? 'kelp' : 'wax'}
            label={`Énoncé difficile à suivre : ${Math.round(tcli.tcliScore * 100)} sur 100`}
          />
          <p className="text-[0.85rem] text-ink-soft">{LEVEL_COPY[level].detail}</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[0.85rem]">
            <dt className="text-ink-soft">Longueur</dt>
            <dd className="text-right font-medium text-ink">{tcli.wordCount} {plural(tcli.wordCount, 'mot', 'mots')}</dd>
            <dt className="text-ink-soft">Consignes repérées</dt>
            <dd className="text-right font-medium text-ink">{tcli.detectedActionVerbsCount}</dd>
            <dt className="text-ink-soft">Unités à convertir</dt>
            <dd className="text-right font-medium text-ink">{tcli.hasImplicitUnitConversions ? 'Oui, signalées à l’enfant' : 'Non'}</dd>
          </dl>
        </>
      )}
    </div>
  );
}
