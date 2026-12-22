'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { agentFetch, unlockParent } from '@/ui/agent/client';
import { errorMessage } from '@/shared/errorMessage';

/** Recovery is explicit and never pairs a device or exposes a code on screen. */
export function FamilyCodeRecovery({ disabled, onRecovered, onBusyChange }: {
  disabled: boolean;
  onRecovered: (code: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const pending = useRef(false);
  const network = useRef<AbortController | null>(null);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; network.current?.abort(); };
  }, []);

  return <details className="rounded-xl border border-line p-4">
    <summary className="cursor-pointer font-semibold">Je n’ai plus le code famille</summary>
    <div className="mt-3 space-y-3">
      <p className="text-sm">Retrouvez-le avec votre clé d’accès parent (empreinte, visage ou code de votre appareil). Le code famille s’écrira tout seul dans la case « Code famille », sans être montré.</p>
      <p className="text-sm text-ink-soft">Le code parent à quatre chiffres ouvre cet espace. Le code famille relie les appareils entre eux.</p>
      <Button type="button" variant="secondary" disabled={disabled || working} onClick={async () => {
        if (disabled || pending.current) return;
        pending.current = true;
        const controller = new AbortController();
        let deadline: ReturnType<typeof setTimeout> | undefined;
        network.current = controller;
        setWorking(true); setError(''); onBusyChange(true);
        try {
          await unlockParent();
          if (!active.current || controller.signal.aborted) return;
          deadline = setTimeout(() => controller.abort(new Error('Le serveur ne répond pas. Réessayez dans un instant.')), 15_000);
          const result = await agentFetch<{ code: string }>('family-code', {}, undefined, controller.signal);
          if (!active.current || controller.signal.aborted) return;
          if (typeof result.code !== 'string' || result.code.length < 16)
            throw new Error('Le code famille n’a pas pu être récupéré. Réessayez.');
          onRecovered(result.code);
        } catch (cause) {
          if (active.current) {
            const failure = controller.signal.aborted ? controller.signal.reason : cause;
            setError(errorMessage(failure, 'Le code n’a pas pu être récupéré. Vérifiez votre connexion à Internet, puis réessayez.'));
          }
        } finally {
          clearTimeout(deadline);
          pending.current = false;
          if (active.current) { setWorking(false); onBusyChange(false); }
        }
      }}>{working ? 'Confirmez avec votre clé d’accès…' : 'Confirmer mon identité et retrouver le code'}</Button>
      {working ? <p role="status" className="text-sm">Validez la demande qui s’ouvre sur votre appareil.</p> : null}
      {error ? <p role="alert" className="text-sm">{error}</p> : null}
    </div>
  </details>;
}
