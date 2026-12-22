'use client';

/**
 * Les deux feuilles de régulation de la soirée (D7), toujours neutres et valorisantes :
 * - la pause mouvement de 60 s, hors écran, que l'enfant peut ignorer ;
 * - l'atterrissage rapide : on finit ensemble, en assistance maximale, puis la soirée est libre.
 */

import { Button, Companion, Sheet } from '@/ui/kit';
import { useUnivers } from '@/ui/univers';
import { neutralBreakInstruction } from './text';

export function MovementBreakSheet({
  open,
  proposal,
  onClose,
}: {
  open: boolean;
  proposal: { id: string; instruction: string } | null;
  onClose: () => void;
}) {
  const univers = useUnivers();
  if (!proposal) return null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Pause mouvement · 60 s"
      size="sm"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Pas maintenant
          </Button>
          <Button variant="primary" onClick={onClose}>
            J’ai bougé, on reprend
          </Button>
        </div>
      }
    >
      <div className="flex items-start gap-4">
        <Companion mood="calme" size={64} univers={univers.id} scene="focus" />
        <div className="space-y-2">
          <p className="font-semibold text-ink">Une minute loin de l’écran, ça recharge la tête.</p>
          <p className="text-[1rem] leading-relaxed text-ink-soft">{neutralBreakInstruction(proposal)}</p>
        </div>
      </div>
    </Sheet>
  );
}

export function FastLandingSheet({
  open,
  remainingSteps,
  onAccept,
}: {
  open: boolean;
  remainingSteps: number;
  onAccept: () => void;
}) {
  const univers = useUnivers();
  return (
    <Sheet
      open={open}
      onClose={onAccept}
      dismissable={false}
      title="Une aide pour la suite"
      size="sm"
      footer={
        <div className="flex justify-end">
          <Button variant="primary" onClick={onAccept}>
            Continuer avec de l’aide
          </Button>
        </div>
      }
    >
      <div className="flex items-start gap-4">
        <Companion mood="fier" size={64} univers={univers.id} scene="focus" />
        <div className="space-y-2">
          <p className="text-[1rem] leading-relaxed text-ink">
            {remainingSteps > 1 ? `Il reste ${remainingSteps} étapes dans ce devoir.` : 'Il reste une étape dans ce devoir.'}
            {' '}Je vais te guider étape par étape. Prends ton temps.
          </p>
        </div>
      </div>
    </Sheet>
  );
}
