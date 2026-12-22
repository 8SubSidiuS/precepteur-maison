'use client';

/**
 * Feuille « Ajouter une passion » : le même nuage que la rencontre (12 bulles + « Mon truc à moi »),
 * puis les nuances. Un choix = la passion est ajoutée et la feuille se ferme.
 */

import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi } from '@/ui/age';
import { CUSTOM_PASSION_ICON, bubbleIdsFor, customNuance, type PassionBubble } from '@/ui/bienvenue/catalog';
import { CustomPassionForm, NuancePanel, PassionCloud } from '@/ui/bienvenue/PassionCloud';
import { Button, Sheet } from '@/ui/kit';

type Step = 'bulles' | 'nuance' | 'custom';

export function AddPassionSheet({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  /** Appelé avec le libellé de la passion ajoutée (pour l'annoncer à l'écran). */
  onAdded: (label: string) => void;
}) {
  const { maxChoices } = useAgeUi();
  const passions = usePrecepteurStore((s) => s.passions);
  const addPassion = usePrecepteurStore((s) => s.addPassion);
  const [step, setStep] = useState<Step>('bulles');
  const [bubble, setBubble] = useState<PassionBubble | null>(null);

  const close = () => {
    setStep('bulles');
    setBubble(null);
    onClose();
  };
  const add = (label: string, nuance: string, icon: string) => {
    addPassion(label, nuance, icon);
    onAdded(label);
    close();
  };

  const title =
    step === 'bulles' ? 'Ajouter une passion' : step === 'custom' ? 'Mon truc à moi' : (bubble?.label ?? '');

  return (
    <Sheet open={open} onClose={close} title={title} size="lg">
      <div className="space-y-4">
        {step !== 'bulles' ? (
          <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={() => setStep('bulles')}>
            Retour aux idées
          </Button>
        ) : null}

        {step === 'bulles' ? (
          <PassionCloud
            chosenIds={bubbleIdsFor(passions)}
            onPick={(picked) => {
              setBubble(picked);
              setStep('nuance');
            }}
            onCustom={() => setStep('custom')}
            pageSize={6}
          />
        ) : null}

        {step === 'nuance' && bubble ? (
          <>
            <p className="text-ink-soft">Qu’est-ce que tu préfères là-dedans ?</p>
            <NuancePanel
              bubble={bubble}
              allowAny={maxChoices > 3}
              onPick={(nuance) => add(bubble.label, nuance, bubble.icon)}
            />
          </>
        ) : null}

        {step === 'custom' ? (
          <CustomPassionForm
            onSubmit={(name, nuance) => add(name, nuance || customNuance(name), CUSTOM_PASSION_ICON)}
          />
        ) : null}
      </div>
    </Sheet>
  );
}
