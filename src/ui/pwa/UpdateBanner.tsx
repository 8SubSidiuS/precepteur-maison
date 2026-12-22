'use client';

import { RefreshCw } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { BusyButton } from '@/ui/lib/BusyButton';
import { Callout } from '@/ui/parents/blocks';
import { applyUpdate } from './pwaStore';
import { usePwa } from './usePwa';

const TEXT_FIELD_TYPES = ['text', 'search', 'number', 'date', 'email', 'url', 'tel', 'password', 'time', 'month', 'week', 'datetime-local'];

function editedField(target: EventTarget | null): HTMLElement | null {
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && TEXT_FIELD_TYPES.includes(target.type))) {
    return target;
  }
  return target instanceof HTMLElement ? target.closest('[contenteditable="true"], [contenteditable="plaintext-only"], [contenteditable=""]') : null;
}

/** Les valeurs préremplies ne comptent que si leur champ a été édité. */
function useEditedFields(pathname: string | null): () => boolean {
  const edited = useRef(new Set<HTMLElement>());
  useEffect(() => {
    edited.current.clear();
    const onInput = (event: Event) => {
      const field = editedField(event.target);
      if (field) edited.current.add(field);
    };
    const onSubmit = (event: Event) => {
      const form = event.target;
      // Les formulaires à texte libre peuvent conserver le texte après un échec.
      if (!(form instanceof HTMLFormElement) || form.querySelector('textarea, [contenteditable]')) return;
      for (const field of edited.current) {
        if (field instanceof HTMLInputElement && field.form === form) edited.current.delete(field);
      }
    };
    document.addEventListener('input', onInput, true);
    document.addEventListener('submit', onSubmit, true);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, [pathname]);

  return () =>
    Array.from(edited.current).some((field) => {
      if (!field.isConnected) return false;
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
        return field.value !== '' || field.defaultValue !== '';
      }
      return Boolean(field.textContent?.trim());
    });
}

export function UpdateBanner() {
  const { updateReady, updateVersion } = usePwa();
  const pathname = usePathname();
  const parent = /^\/(parents|famille|oauth)(?:\/|$)/u.test(pathname ?? '');
  const observatory = pathname === '/observatoire';
  const hasEditedFields = useEditedFields(pathname);
  const warningId = useId();
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [warned, setWarned] = useState(false);
  const warnedAt = useRef(0);

  useEffect(() => {
    setLater(false);
    setWarned(false);
  }, [pathname, updateReady, updateVersion]);

  // Si l’activation ne se termine pas, le bouton redevient utilisable.
  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => setBusy(false), 8000);
    return () => window.clearTimeout(timer);
  }, [busy]);

  const warning = parent
    ? 'Le texte non enregistré peut disparaître au rechargement.'
    : 'Ce que tu as écrit sans l’enregistrer peut disparaître.';

  // La zone vive vide est montée avant l’annonce. Le bandeau flottant évite de déplacer le contenu.
  return (
    <div role="status" aria-live="polite" className="[html:has(#precepteur-asset-recovery[data-visible])_&]:hidden">
      {updateReady && !later ? (
        <div
          data-barre="bas"
          className="fixed inset-x-3 bottom-[calc(max(var(--chrome-bottom,0px),env(safe-area-inset-bottom,0px))+0.75rem)] z-40 mx-auto max-h-[55dvh] max-w-2xl overflow-y-auto rounded-card shadow-lift print:hidden"
        >
          <Callout title="Une nouvelle version de Précepteur est prête">
            <p>
              {observatory
                ? 'Tu as changé un réglage dans l’Observatoire ? Enregistre-le avant de mettre à jour.'
                : parent
                  ? 'La mise à jour recharge la page. Ce qui est déjà enregistré est gardé.'
                  : 'Tu peux finir ce que tu fais avant de mettre à jour.'}
            </p>
            {warned ? <p id={warningId} className="pt-1 font-medium text-ink">{warning}</p> : null}
            <div className="flex flex-wrap gap-2 pt-2">
              <BusyButton
                size="sm"
                variant="secondary"
                icon={<RefreshCw />}
                busy={busy}
                aria-describedby={warned ? warningId : undefined}
                onClick={() => {
                  if (!warned && hasEditedFields()) {
                    setWarned(true);
                    warnedAt.current = Date.now();
                    return;
                  }
                  // Un double clic ne peut pas confirmer avant que l’avertissement soit lisible.
                  if (warned && Date.now() - warnedAt.current < 800) return;
                  setBusy(applyUpdate());
                }}
              >
                {busy ? 'Mise à jour…' : warned ? 'Mettre à jour quand même' : 'Mettre à jour'}
              </BusyButton>
              <BusyButton
                size="sm"
                variant="ghost"
                busy={busy}
                onClick={() => {
                  setLater(true);
                  const content = document.getElementById('contenu') ?? document.querySelector('main');
                  if (!content) return;
                  if (!content.hasAttribute('tabindex')) content.tabIndex = -1;
                  content.focus({ preventScroll: true });
                }}
              >
                Plus tard
              </BusyButton>
            </div>
          </Callout>
        </div>
      ) : null}
    </div>
  );
}
