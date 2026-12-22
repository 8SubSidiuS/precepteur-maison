'use client';

/**
 * Choix de l'univers du chemin (Auto ou l'un des univers de ses passions) avec un aperçu en direct.
 * `RouteMap` lit l'univers actif : choisir ici met à jour l'aperçu tout de suite.
 * Rappel : l'univers n'habille que le chemin, l'aide, l'amorce et le Hors-Piste (règle 20/80).
 */

import { navigateRadios } from '@/ui/kit/Controls';
import { Check } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore, type UniversId } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Card, RouteMap, type RouteStep } from '@/ui/kit';
import { UNIVERS, availableUniversFor, useUnivers } from '@/ui/univers';

const AUTO_HINT = 'Je choisis selon ta première passion';
const HINTS: Record<string, string> = {
  traversee: 'Des phares, jusqu’au port',
  falaise: 'Des prises, jusqu’au relais',
  orbite: 'Des planètes, jusqu’à la station',
  circuit: 'Des virages, jusqu’à la ligne d’arrivée',
  horizon: 'Des étapes, tout simplement',
};

export function UniversBlock() {
  const { maxChoices } = useAgeUi();
  const play = useUiSound();
  const passions = usePrecepteurStore((s) => s.passions);
  const dosage = usePrecepteurStore((s) => s.passionDosageMode);
  const directMode = usePrecepteurStore((s) => s.directModeTonightActive);
  const choice = useProfileStore((s) => s.univers);
  const setUnivers = useProfileStore((s) => s.setUnivers);
  const active = useUnivers();

  const all: Array<{ value: UniversId; label: string; hint: string }> = [
    { value: 'auto', label: 'Auto', hint: AUTO_HINT },
    ...availableUniversFor(passions).map((id) => ({
      value: id as UniversId,
      label: UNIVERS[id].name,
      hint: HINTS[id] ?? '',
    })),
  ];
  const limit = Math.max(3, maxChoices);
  let options = all.slice(0, limit);
  // Le choix en vigueur se voit toujours : même si la passion qui le proposait a été retirée, ou si l'âge ne laisse
  // de place qu'à quelques cartes, sinon rien n'est coché alors que le chemin porte bien cet univers.
  if (!options.some((option) => option.value === choice) && choice !== 'auto') {
    const current = all.find((option) => option.value === choice) ?? {
      value: choice,
      label: UNIVERS[choice].name,
      hint: HINTS[choice] ?? '',
    };
    options = [...options.slice(0, limit - 1), current];
  }

  // La carte reste neutre dans deux cas, qu'il ne faut pas confondre : « Mode direct ce soir » (qui s'éteint demain) et
  // le choix « Pas du tout, je préfère simple » pour les passions. Dire « le mode direct est actif » dans le second cas
  // serait faux : l'interrupteur est éteint.
  const neutralReason = directMode ? 'direct' : dosage === 'SOBRE_NEUTRE' ? 'simple' : null;
  const noun = active.stepNoun.one.charAt(0).toUpperCase() + active.stepNoun.one.slice(1);
  const steps: RouteStep[] = [
    { label: `${noun} 1`, status: 'done' },
    { label: `${noun} 2`, status: 'done' },
    { label: `${noun} 3`, status: 'current' },
    { label: `${noun} 4`, status: 'todo' },
    { label: `${noun} 5`, status: 'todo' },
  ];

  return (
    <div className="space-y-5">
      <div role="radiogroup" onKeyDown={navigateRadios} aria-label="Univers du chemin" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {options.map((option) => {
          const selected = option.value === choice;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                play('pick');
                setUnivers(option.value);
              }}
              className={cn(
                'tap flex cursor-pointer items-center gap-3 rounded-btn border-2 px-4 py-3 text-left transition-colors',
                selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{option.label}</span>
                <span className="block text-[0.82rem] text-ink-soft">{option.hint}</span>
              </span>
              {selected ? <Check className="size-5 shrink-0 text-accent-deep dark:text-accent" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      <Card tone="raised" className="space-y-2 overflow-hidden px-3 pb-9 pt-4 sm:px-6">
        <p className="px-1 text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-ink-faint sm:px-0">
          Ton chemin ressemble à ça
        </p>
        <RouteMap steps={steps} />
      </Card>

      {neutralReason ? (
        <p className="rounded-btn bg-hint-soft px-4 py-3 text-[0.9rem] text-ink">
          {neutralReason === 'direct'
            ? '« Mode direct ce soir » est allumé. Ton chemin reste donc tout simple. Pour le voir changer, ouvre l’onglet « Dans mes devoirs » et éteins ce mode.'
            : 'Tu as choisi « Pas du tout, je préfère simple » pour tes passions. Ton chemin reste donc tout simple. Pour le voir changer, ouvre l’onglet « Dans mes devoirs » et fais un autre choix.'}
        </p>
      ) : null}
    </div>
  );
}
