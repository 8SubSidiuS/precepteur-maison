'use client';

import { Check } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { ageToBand, useProfileStore, type AgeBand } from '@/stores/useProfileStore';
import { AGE_UI } from '@/ui/age';
import { cn } from '@/ui/cn';
import { radioTargetIndex } from '@/ui/kit/Controls';
import { Callout, Section } from '../blocks';

type Choice = AgeBand | 'auto';
const BANDS: AgeBand[] = ['explorateur', 'aventurier', 'pilote'];

/**
 * Style de l’interface : par défaut déduit de l’âge, mais le parent peut en imposer un autre
 * (un enfant plus à l’aise avec un style plus sobre, ou l’inverse).
 */
export function AgeStyleSection() {
  const age = useProfileStore((s) => s.age);
  const override = useProfileStore((s) => s.ageBandOverride);
  const setOverride = useProfileStore((s) => s.setAgeBandOverride);

  const current: Choice = override ?? 'auto';
  const pick = (choice: Choice) => setOverride(choice === 'auto' ? null : choice);

  const options: Array<{ value: Choice; title: string; description: string }> = [
    {
      value: 'auto',
      title: 'Selon l’âge (recommandé)',
      description: `À ${age} ans : ${AGE_UI[ageToBand(age)].label}.`,
    },
    ...BANDS.map((band) => ({ value: band as Choice, title: AGE_UI[band].label, description: AGE_UI[band].parentDescription })),
  ];

  // Groupe radio au clavier, comme `Segmented` : les flèches et Début / Fin déplacent le choix (et le focus). Sans cela, un lecteur d'écran
  // annonce « bouton radio 1 sur 4 » et les flèches ne font rien.
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = radioTargetIndex(event.key, index, options.length);
    if (target < 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(':scope > [role="radio"]')[target]?.focus();
    if (options[target].value !== current) pick(options[target].value);
  };

  return (
    <Section
      id="style"
      title="Style de l’interface"
      lead="Taille des textes et des boutons, ton des phrases, présence du compagnon, célébrations. Le style choisi s’applique à toute l’application, cet espace compris."
    >
      <div role="radiogroup" aria-label="Style de l’interface" className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {options.map((option, index) => {
          const selected = current === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onKeyDown={(event) => onKeyDown(event, index)}
              onClick={() => pick(option.value)}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-card border-2 p-3.5 text-left transition-colors',
                selected ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                  selected ? 'border-accent bg-accent text-on-accent' : 'border-ink-faint'
                )}
              >
                {selected ? <Check className="size-3" strokeWidth={3.5} /> : null}
              </span>
              <span className="min-w-0">
                <span className="block text-[0.95rem] font-semibold text-ink">{option.title}</span>
                <span className="mt-0.5 block text-[0.85rem] text-ink-soft">{option.description}</span>
              </span>
            </button>
          );
        })}
      </div>
      {override ? (
        <Callout>
          <p>
            Style fixe : il ne change plus avec l’âge. Pour le réglage automatique, choisissez « Selon l’âge ». Votre enfant
            peut aussi choisir son style lui-même, dans « Mon confort » : ce réglage est partagé avec lui, et le dernier qui le change l’emporte.
          </p>
        </Callout>
      ) : null}
    </Section>
  );
}
