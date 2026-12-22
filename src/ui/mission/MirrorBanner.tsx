'use client';

/**
 * Miroir métacognitif : quand l'écran se transforme tout seul (voix, loupe, rythme doux…), un bandeau discret
 * et valorisant explique pourquoi. Il se ferme d'un clic, et l'enfant garde la main (droit de rectification) :
 * « Non, je suis en forme, je réfléchissais juste ! » remet tout en mode normal.
 */

import { ChevronDown, Compass, X } from 'lucide-react';
import { useState } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Card, IconButton } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { mirrorText, type MirrorDirective } from './mirror';

/**
 * Un bandeau fermé reste fermé tant que la transformation est la même (jusqu'au prochain rechargement), pour CET
 * enfant : celui qui prend la suite sur le même ordinateur voit l'explication de ce qui change sur son écran.
 */
const dismissed = new Set<string>();

function dismissalKey(directive: MirrorDirective): string {
  return `${useFamilyStore.getState().activeProfileId ?? ''}:${directive}`;
}

/** La transformation en cours : le verdict, ou la loupe quand seul l'énoncé dense l'a déclenchée. */
function effectiveDirective(state: {
  clinicalVerdict: { workspaceMutationDirective: MirrorDirective };
  sduiLayoutDirective: { visualFocusMode: string };
}): MirrorDirective {
  const verdict = state.clinicalVerdict.workspaceMutationDirective;
  if (verdict !== 'KEEP_CURRENT_WORKSPACE') return verdict;
  return state.sduiLayoutDirective.visualFocusMode === 'COGNITIVE_LOUPE_SPOTLIGHT'
    ? 'MUTATE_TO_VISUAL_ISOLATION_LOUPE'
    : 'KEEP_CURRENT_WORKSPACE';
}

/**
 * Le bandeau (ou le bouton qui vient de le fermer) disparaît : le focus ne tombe pas sur la page. Il va au titre de l'étape s'il y en a
 * un, sinon au contenu de l'écran (le titre du départ n'est pas focalisable).
 */
function keepFocusInContent(): void {
  const target = document.querySelector<HTMLElement>('[data-step-title]') ?? document.getElementById('contenu');
  target?.focus({ preventScroll: true });
}

export function MirrorBanner({ sanctuary }: { sanctuary: boolean }) {
  const directive = usePrecepteurStore(effectiveDirective);
  // Un énoncé dense suffit à déclencher la loupe. Ce n'est pas un avis sur la fatigue.
  const loupe = directive === 'MUTATE_TO_VISUAL_ISOLATION_LOUPE';
  const verdictText = usePrecepteurStore((s) => s.clinicalVerdict.whyTraceChild);
  const bannerText = usePrecepteurStore((s) => s.sduiLayoutDirective.whyTraceChildBanner);
  // F4 est un choix de l'enfant : pas besoin de lui expliquer pourquoi.
  const pressedByChild = usePrecepteurStore((s) => s.lastRemoteTrigger?.key === 'F4');
  const rectify = usePrecepteurStore((s) => s.rectifyContextAsFresh);
  const childName = useProfileStore((s) => s.childName);
  const univers = useUnivers();
  const [, refresh] = useState(0);

  const hidden = directive === 'KEEP_CURRENT_WORKSPACE' || pressedByChild || sanctuary || dismissed.has(dismissalKey(directive));
  const text = hidden
    ? ''
    : mirrorText({
        directive,
        engineText: verdictText || bannerText,
        childName,
        climber: univers.id === 'falaise',
      });

  const close = (
    <IconButton
      label="Fermer ce message"
      icon={<X />}
      className="shrink-0"
      onClick={() => {
        dismissed.add(dismissalKey(directive));
        refresh(n => n + 1);
        keepFocusInContent();
      }}
    />
  );

  // Le repère reste au même endroit. Seule l’explication de la loupe se déplie.
  // Une véritable adaptation du rythme reste explicite et rectifiable en un clic.
  return (
    <div role="status" aria-live="polite" className="empty:sr-only">
      {hidden ? null : loupe ? (
        <div className="mb-2 flex items-start gap-1 rounded-btn bg-accent-soft/60 px-2 text-ink">
          <details className="group min-w-0 flex-1">
            <summary className="tap flex cursor-pointer list-none items-center gap-2 px-1 text-[0.94rem] font-semibold leading-snug">
              <Compass className="hidden size-5 shrink-0 text-ink sm:block" aria-hidden="true" />
              Une question à la fois
              <ChevronDown className="ml-auto size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="px-1 pb-3 pt-1 text-[0.94rem] leading-snug">{text}</p>
          </details>
          {close}
        </div>
      ) : (
        <Card tone="sea" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
          <div className="flex min-w-0 flex-1 basis-72 items-start gap-2">
            <p className="min-w-0 flex-1 py-1 text-[0.94rem] leading-snug text-ink">{text}</p>
            {close}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              // « Je suis en forme » est une déclaration d'énergie : c'est la seule chose que ce bouton écrit, avec la remise à zéro du contexte.
              rectify({ energy: 'SUMMIT_HIGH' });
              // Le droit de rectification a été exercé : on n'insiste pas, même si l'énoncé reste dense.
              dismissed.add(dismissalKey(directive));
              dismissed.add(dismissalKey(effectiveDirective(usePrecepteurStore.getState())));
              refresh((n) => n + 1);
              keepFocusInContent();
            }}
          >
            Non, je suis en forme, je réfléchissais juste !
          </Button>
        </Card>
      )}
    </div>
  );
}
