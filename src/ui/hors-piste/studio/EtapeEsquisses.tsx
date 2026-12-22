'use client';

/** Étape 3 — La table de montage : deux esquisses opposées, A et B. L’enfant en choisit une. */

import { useId } from 'react';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { Chip } from '@/ui/kit';
import { useUiSound } from '@/ui/hooks';
import { EtudeEsquisse } from '../EtudeEsquisse';
import { nettoyerTitreEsquisse } from '../donnees-studio';
import { useTexte, useTouchesChiffres } from '../ui';
import type { PropsEtape } from './etat';

export { nettoyerTitreEsquisse } from '../donnees-studio';

export function EtapeEsquisses({ atelier, b, maj }: PropsEtape) {
  const groupe = useId();
  const t = useTexte();
  const play = useUiSound();
  const choisir = (i: number) => {
    const esquisse = atelier.sketches[i];
    if (!esquisse || isSheetOpen() || b.esquisse === esquisse.sketchId) return;
    play('pick');
    maj({ esquisse: esquisse.sketchId, actions: [] });
  };
  useTouchesChiffres(2, choisir);

  return (
    <div className="space-y-3">
      <p className="reading text-ink-soft">Une esquisse, c’est un premier dessin rapide. Ces deux modèles sont faits à l’avance. Choisis celui qui va le mieux avec ton idée.</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2" role="radiogroup" aria-label="Les deux esquisses">
        {atelier.sketches.map((esquisse, i) => {
          const choisie = b.esquisse === esquisse.sketchId;
          return (
            <label
              key={esquisse.sketchId}
              className={cn(
                'flex cursor-pointer flex-col gap-3 rounded-card border-2 p-5 text-left transition-all has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
                choisie ? '-translate-y-1 border-accent bg-accent-soft shadow-lift' : 'border-line bg-raised shadow-soft hover:border-ink-faint'
              )}
            >
              <input className="sr-only" type="radio" name={groupe} checked={choisie} onChange={() => choisir(i)} />
              <span className="flex items-center gap-3">
                <span
                  className={cn(
                    'flex size-11 items-center justify-center rounded-2xl font-display text-[1.4rem]',
                    choisie ? 'bg-accent text-on-accent' : 'bg-bg-deep text-ink'
                  )}
                  aria-hidden="true"
                >
                  {esquisse.sketchId}
                </span>
                <Chip tone="lilac" wrap>
                  {t(esquisse.angleTag)}
                </Chip>
              </span>
              <EtudeEsquisse atelier={atelier.id} variante={esquisse.sketchId} />
              <span className="font-display text-[1.2rem] leading-tight text-ink">{t(nettoyerTitreEsquisse(esquisse.title))}</span>
              <span className="reading text-[1rem] leading-relaxed text-ink">{t(esquisse.pitchFr)}</span>
              <span className="reading rounded-card bg-bg/70 px-3 py-2 text-[0.92rem] text-ink-soft">{t(esquisse.technicalHighlightFr)}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
