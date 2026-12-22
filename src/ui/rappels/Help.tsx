'use client';
import { useRef, useState } from 'react';
import { HandHeart, X } from 'lucide-react';
import { fingerprint } from './fingerprint';
import { instructionSource, reasons, type Motive, type RequestInfo } from '@/shared/reminders';
import { Button } from '@/ui/kit';
import { useReminderChild, useReminders, type Control } from './useReminders';
import { Feedback } from './Device';

function response(r: RequestInfo, available: boolean) {
  if (!r.owner)
    return available
      ? 'Demande enregistrée. Tu peux continuer ou faire une pause.'
      : 'Ta demande est dans Précepteur, mais personne n’a été prévenu sur son téléphone. Va demander de l’aide à un adulte.';
  if (r.delayMinutes !== undefined) {
    if (r.delayMinutes === 0)
      return r.owner + ' avait prévu de venir maintenant. Tu peux reprendre cette étape plus tard.';
    return (
      r.owner +
      ' a prévu de venir dans environ ' +
      r.delayMinutes +
      (r.delayMinutes === 1 ? ' minute.' : ' minutes.')
    );
  }
  if (r.eta && r.eta < Date.now() - 5 * MINUTE)
    return r.owner + ' a vu ta demande. Tu peux garder cette étape pour plus tard.';
  return r.owner + ' a répondu « J’arrive ».';
}
const MINUTE = 60000;
type Exercise = { work: string; step?: number; title: string; line?: string; summary?: string };
export function Ask({
  work,
  step,
  instruction,
  source,
  control,
}: {
  work: string;
  step?: number;
  instruction?: string;
  source?: string;
  control: Control;
}) {
  const { panel: p, busy, run } = control;
  const [reason, setReason] = useState<Motive>('help');
  if (!p) return null;
  if (p.request)
    return (
      <div className="space-y-3">
        <p role="status">{response(p.request, p.available)}</p>
        <Button
          size="sm"
          disabled={busy}
          onClick={() => void run({ action: 'close', id: p.request!.id }, 'Ta demande est fermée.')}
        >
          {p.request.owner ? 'Merci, c’est réglé' : 'Annuler ma demande'}
        </Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <p>
        {p.available
          ? 'Ta famille pourra voir la consigne si elle est disponible. Ta réponse reste privée.'
          : 'Pour le moment, personne ne sera prévenu sur son téléphone. Ta demande restera dans Précepteur. Tu peux aussi aller voir un adulte.'}
      </p>
      <label className="block text-sm">
        Si tu veux, précise ce qui te manque
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value as Motive)}
          className="tap mt-1 block w-full min-w-0 max-w-full rounded-btn border border-line bg-paper px-2"
        >
          {Object.entries(reasons).map(([m, t]) => (
            <option key={m} value={m}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <Button
        block
        variant="primary"
        disabled={busy}
        onClick={async () => {
          // Aucune consigne libre dans la requête. Sans Web Crypto, garder la demande seule.
          const ref = source ? await fingerprint(source).catch(() => undefined) : instruction;
          await run({ action: 'ask', reason, work, step, instruction: ref });
        }}
      >
        Demander à un parent
      </Button>
    </div>
  );
}
export function FamilyHelp({ work, step, title, line, summary }: Exercise) {
  const child = useReminderChild();
  const control = useReminders(child, 'child', 'study');
  const dialog = useRef<HTMLDialogElement>(null);
  const r = control.panel?.request;
  if (!child || (!control.panel && !control.error)) return null;
  return (
    <>
      <Button
        size="sm"
        variant={r ? 'soft' : 'ghost'}
        aria-haspopup="dialog"
        icon={<HandHeart size={20} aria-hidden />}
        onClick={() => dialog.current?.showModal()}
      >
        <span role="status">{r ? (r.owner ? r.owner + ' a répondu' : 'Aide demandée') : 'Demander de l’aide'}</span>
      </Button>
      <dialog
        key={child}
        ref={dialog}
        aria-label="Demander de l’aide à un parent"
        onKeyDown={(e) => e.stopPropagation()}
        className="m-auto max-h-[85dvh] w-[min(26rem,92vw)] space-y-4 overflow-auto rounded-card border border-line bg-raised p-5 text-left text-ink shadow-lg backdrop:bg-scrim"
      >
        <div className="flex items-center justify-between gap-2">
          <strong>Un coup de main</strong>
          <Button size="sm" variant="ghost" aria-label="Fermer" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </Button>
        </div>
        <Ask
          key={work + step}
          control={control}
          work={work}
          step={step}
          source={instructionSource({ title, step, line, summary })}
        />
        <Feedback control={control} />
        {r && (
          <Button block onClick={() => dialog.current?.close()}>
            Retour à mon travail
          </Button>
        )}
      </dialog>
    </>
  );
}
