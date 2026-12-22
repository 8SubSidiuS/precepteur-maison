'use client';

import { ArrowRight, Lightbulb } from 'lucide-react';
import { useAgeUi } from '@/ui/age';
import { Button } from '@/ui/kit';

/**
 * Le bouton d'aide (jamais la réponse) et LE bouton principal de l'écran : « Valider » (Entrée). L'aide porte l'ampoule de l'indice
 * pour tous les univers : une bouée de sauvetage à côté d'un grimpeur, d'une fusée ou d'un kart ne disait rien de plus que le mot.
 */
export function StepActions({
  onReview,
  helpLabel,
  helpMeaning,
  validateLabel = 'Valider',
  showShortcut = true,
  helpStarted,
  helpExhausted,
  disabled,
  onHelp,
  onValidate,
}: {
  onReview?: () => void;
  helpLabel: string;
  helpMeaning: string;
  validateLabel?: string;
  showShortcut?: boolean;
  helpStarted: boolean;
  helpExhausted: boolean;
  disabled: boolean;
  onHelp: () => void;
  onValidate?: () => void;
}) {
  const { band } = useAgeUi();
  return (
    <div data-step-actions="" className={onReview ? 'grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-stretch gap-2 sm:flex sm:items-center sm:justify-between sm:gap-3' : 'flex flex-wrap items-center justify-between gap-3'}>
      {onReview ? <Button className="max-sm:px-2" size="sm" variant="secondary" onClick={onReview}>Garder pour un adulte</Button> : <Button
        variant="soft"
        size={band === 'explorateur' ? 'lg' : 'md'}
        icon={<Lightbulb />}
        title={helpMeaning}
        onClick={(event) => {
          onHelp();
          // Au clic souris, le focus revient à la page : Entrée valide ensuite la réponse.
          if (event.detail > 0) event.currentTarget.blur();
        }}
        disabled={disabled || helpExhausted}
      >
        {helpStarted ? 'Encore un indice' : helpLabel}
      </Button>}
      {onValidate && <Button
        variant="primary"
        size={band === 'explorateur' ? 'xl' : 'lg'}
        hint={showShortcut ? 'Entrée' : undefined}
        iconRight={<ArrowRight />}
        onClick={onValidate}
        disabled={disabled}
        className={onReview ? 'max-sm:px-2 max-sm:[&_svg]:hidden' : 'max-sm:px-5'}
      >
        {validateLabel}
      </Button>}
    </div>
  );
}
