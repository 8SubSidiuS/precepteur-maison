'use client';

/**
 * Météo d'énergie en 1 clic (Contexte C(t)). Aucune bonne ou mauvaise réponse :
 * « Batterie faible » active simplement plus d'aide, sans aucune remarque.
 */

import { BatteryFull, BatteryLow, BatteryMedium, Bike, CloudRain } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { EnergyCheckinState } from '@/engines/data-intelligence/context-vector-ct';
import { useEveningQuarantinedByParent } from '@/stores/useJournalStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useParentLabel } from '@/stores/useProfileStore';
import { useByAge } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { navigateRadios } from '@/ui/kit/Controls';
import { recordEnergyDeclared } from '@/ui/journal/recording';

export const ENERGY_OPTIONS: Array<{
  value: Exclude<EnergyCheckinState, 'INFERRED_AUTO'>;
  label: string;
  hint: string;
  icon: ReactNode;
  tone: string;
}> = [
  {
    value: 'SUMMIT_HIGH',
    label: 'À fond',
    hint: 'Je veux essayer sans aide au début.',
    icon: <BatteryFull />,
    tone: 'var(--c-kelp)',
  },
  {
    value: 'CRUISE_MEDIUM',
    label: 'Tranquille',
    hint: 'Je préfère avancer étape par étape.',
    icon: <BatteryMedium />,
    tone: 'var(--c-cap)',
  },
  {
    value: 'BIVOUAC_LOW',
    label: 'Batterie faible',
    hint: 'J’aimerais un coup de pouce dès le début.',
    icon: <BatteryLow />,
    tone: 'var(--c-lilac)',
  },
];

export function EnergyCheckin({ compact, onKeepOpen }: { compact?: boolean; onKeepOpen?: () => void }) {
  const energy = usePrecepteurStore((s) => s.energyCheckin);
  const setEnergy = usePrecepteurStore((s) => s.setEnergyCheckin);
  const postSport = usePrecepteurStore((s) => s.postClimbingActive);
  const togglePostSport = usePrecepteurStore((s) => s.togglePostClimbing);
  const quarantined = usePrecepteurStore((s) => s.isSessionQuarantinedOutlier);
  const toggleQuarantine = usePrecepteurStore((s) => s.toggleSessionQuarantineOutlier);
  // Une soirée que le parent a mise de côté se montre à l'enfant comme une information : il ne la reprend pas en compte lui-même.
  const decidedByParent = useEveningQuarantinedByParent();
  const parentLabel = useParentLabel();
  const play = useUiSound();
  const eveningHint = useId();
  const byAge = useByAge();

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Mon énergie maintenant" onKeyDown={navigateRadios} className={cn('grid gap-2.5', compact ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-3')}>
        {ENERGY_OPTIONS.map((option) => {
          const selected = energy === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected || (energy === 'INFERRED_AUTO' && option === ENERGY_OPTIONS[0]) ? 0 : -1}
              onClick={(event) => {
                // Laisser le temps de régler la soirée, ou de parcourir les choix au clavier.
                if (option.value === 'BIVOUAC_LOW' || event.detail === 0) onKeepOpen?.();
                play('pick');
                setEnergy(option.value);
                recordEnergyDeclared(option.value);
              }}
              className={cn(
                'tap group flex cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3 text-left transition-all',
                selected ? 'border-transparent bg-raised shadow-soft' : 'border-line/80 bg-surface hover:border-ink-faint'
              )}
              style={selected ? { boxShadow: `inset 0 0 0 2px ${option.tone}` } : undefined}
            >
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-full [&>svg]:size-5"
                style={{ background: `color-mix(in oklab, ${option.tone} 18%, transparent)`, color: option.tone }}
              >
                {option.icon}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{option.label}</span>
                {!compact ? <span className="block text-[0.82rem] text-ink-soft">{option.hint}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={postSport}
        onClick={() => {
          play('tap');
          togglePostSport();
        }}
        className={cn(
          'tap inline-flex cursor-pointer items-center gap-2 rounded-chip border px-3.5 text-[0.85rem] font-medium transition-colors',
          postSport ? 'border-accent/50 bg-accent-soft text-ink' : 'border-line text-ink-soft hover:text-ink'
        )}
      >
        <Bike className="size-4" />
        {byAge({ explorateur: 'J’ai fait du sport', aventurier: 'Je rentre du sport', pilote: 'Retour de sport' })}
        <span className="text-ink-faint">{postSport ? '· oui' : '· non'}</span>
      </button>
      <p className="text-sm leading-snug text-ink-soft">
        Avec « Batterie faible » ou après le sport, tes devoirs commencent avec plus d’aide. Tes parents voient combien de fois tu choisis chaque énergie.
      </p>
      {quarantined && decidedByParent ? (
        <p className="ml-2 inline-flex items-center gap-2 rounded-chip border border-lilac/50 bg-lilac-soft px-3.5 py-2 text-[0.85rem] font-medium text-ink">
          <CloudRain className="size-4 shrink-0" aria-hidden="true" />
          {parentLabel.charAt(0).toUpperCase() + parentLabel.slice(1)} a mis cette soirée de côté. Tu gardes ton travail. Cette soirée ne compte pas dans le bilan de tes progrès.
        </p>
      ) : energy === 'BIVOUAC_LOW' || quarantined ? (
        <div className="space-y-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={quarantined}
            aria-describedby={eveningHint}
            onClick={() => {
              play('tap');
              toggleQuarantine('enfant');
            }}
            className={cn(
              'tap inline-flex max-w-full cursor-pointer items-center gap-2 rounded-chip border px-3.5 py-2 text-left text-[0.85rem] font-medium transition-colors',
              quarantined ? 'border-lilac/50 bg-lilac-soft text-ink' : 'border-line text-ink-soft hover:text-ink'
            )}
          >
            <CloudRain className="size-4 shrink-0" aria-hidden="true" />
            Mettre cette soirée de côté
            <span aria-hidden="true" className="shrink-0">{quarantined ? '· oui' : '· non'}</span>
          </button>
          <p role="status" id={eveningHint} className="text-sm leading-snug text-ink-soft">
            {quarantined
              ? 'Tu gardes ton travail. Cette soirée ne compte pas dans le bilan de tes progrès.'
              : 'Ce soir compte dans le bilan de tes progrès.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
