'use client';

/**
 * Le début de la droite, la taille d'un petit pas (1, 0,1, 0,01…) et deux flèches pour décaler la droite.
 * C'est elle qui choisit : son devoir donne l'échelle, l'outil la reprend.
 */

import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/kit';
import { NumberField } from '../nombres/parts';

const STEP_CHOICES = ['1', '0,1', '0,01', '10', '0,001'];

export function ScaleControls({
  start,
  step,
  onStart,
  onStep,
  onShift,
  valid,
}: {
  start: string;
  step: string;
  onStart: (next: string) => void;
  onStep: (next: string) => void;
  onShift: (direction: -1 | 1) => void;
  valid: boolean;
}) {
  const { maxChoices } = useAgeUi();
  const [open, setOpen] = useState(false);
  const isOpen = open || !valid;
  const choices = STEP_CHOICES.slice(0, Math.max(3, maxChoices));
  return (
    <details open={isOpen} className="rounded-card border border-line/70 bg-surface px-4 py-1">
      <summary
        onClick={(event) => {
          event.preventDefault();
          if (!valid) return;
          setOpen((prev) => !prev);
        }}
        className="tap flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-medium text-ink [&::-webkit-details-marker]:hidden"
      >
        <span>Régler la droite</span>
        <span className="inline-flex items-center gap-2 text-[0.82rem] text-ink-soft">
          <span>Départ {start || '…'} · pas {step || '…'}</span>
          <ChevronDown className={cn('size-4 shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
        </span>
      </summary>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4 border-t border-line/60 pb-3 pt-3">
        <label className="space-y-1">
          <span className="block text-[0.85rem] font-medium text-ink-soft">Ma droite commence à</span>
          <NumberField value={start} onValueChange={onStart} label="Début de la droite" signed className="w-28" placeholder="0" />
        </label>
        <div className="space-y-1">
          <span className="block text-[0.85rem] font-medium text-ink-soft" id="droite-pas">
            Un petit pas vaut
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <div role="radiogroup" aria-labelledby="droite-pas" className="flex flex-wrap gap-1.5">
              {choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={step === choice}
                  aria-label={`Pas de ${choice}`}
                  onClick={() => onStep(choice)}
                  className={cn(
                    'tap min-w-[3rem] cursor-pointer rounded-btn border-2 px-3 font-display text-[1.05rem] transition-colors',
                    step === choice ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink'
                  )}
                >
                  {choice}
                </button>
              ))}
            </div>
            <NumberField value={step} onValueChange={onStep} label="Taille d’un petit pas" className="w-24" placeholder="autre" />
          </div>
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Décaler la droite">
          <Button variant="secondary" icon={<ChevronLeft />} disabled={!valid} onClick={() => onShift(-1)} aria-label="Décaler la droite vers la gauche">
            <span className="sr-only">Vers la gauche</span>
          </Button>
          <Button variant="secondary" icon={<ChevronRight />} disabled={!valid} onClick={() => onShift(1)} aria-label="Décaler la droite vers la droite">
            <span className="sr-only">Vers la droite</span>
          </Button>
        </div>
      </div>
    </details>
  );
}
