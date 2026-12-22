'use client';

import { Button } from '@/ui/kit';
import type { ProviderReviewRequestPort } from '@/ui/agent/client';
import { ProviderSelectedReview } from './ProviderSelectedReview';
import { useSelectedTextProviderReview, type SelectedTextCapture, type SelectedTextSource } from './useSelectedTextProviderReview';

// Mandatory same-origin transport, passed explicitly to the actual client by
// the controller. No legacy CLOSED endpoint, provider URL or optional fetch.
const transport: ProviderReviewRequestPort['transport'] = request => fetch(request);

export function SelectedTextProviderReview<C extends SelectedTextCapture>({ source, capture }: { source: SelectedTextSource<C>; capture: C }) {
  const controller = useSelectedTextProviderReview({ source, capture, transport }), state = controller.state;
  if (state.phase === 'closed') return <Button variant="secondary" size="sm" onClick={() => void controller.open()}>Préparer une relecture avec mon parent</Button>;
  const choosing = state.phase === 'choosing', busy = state.phase === 'metadata' || state.phase === 'preparing';
  const delivery = state.phase === 'reading' || state.phase === 'confirmed' ? state.delivery : undefined;
  return <section aria-label="Préparer la relecture de ce passage" className="space-y-4 rounded-xl border border-line p-3">
    <h3 className="font-semibold">Faire relire mon passage</h3>
    <p>Choisis avec ton parent où relire ton passage. Seuls les textes choisis partent vers le serveur de ta famille. Aucune IA ne les reçoit et rien n’est payé.</p>
    {state.phase === 'metadata' && <p role="status">Recherche des profils de la famille…</p>}
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => void controller.refresh()}>Chercher à nouveau</Button>
    {choosing && <>
      {state.message && <p role="status">{state.message}</p>}
      <label className="block">Pour quel enfant de la famille ?<select className="block min-h-11 w-full rounded-lg border border-line bg-paper p-2" value={state.childKey}
        onChange={event => controller.chooseRecipient(event.currentTarget.value)}>
        <option value="">Choisis un prénom</option>{state.recipients.map(member => <option key={member.key} value={member.key}>{member.name}</option>)}
      </select></label>
      <div className="flex flex-wrap gap-3">
        <Button disabled={!state.childKey} onClick={() => void controller.prepareShared()}>Relire ce passage sur cet appareil</Button>
        <Button variant="secondary" disabled={!state.childKey} onClick={() => void controller.prepareSeparate()}>Faire relire sur un autre appareil</Button>
      </div>
    </>}
    {state.phase === 'preparing' && <p role="status">Préparation de la relecture…</p>}
    {(state.phase === 'invalidated' || state.phase === 'refused') && <p role="alert">{state.message}</p>}
    {state.phase === 'awaiting-parent' && <div role="status" className="space-y-2">
      <p>Ton passage est prêt à être relu. Cette page ne te dira pas si ton parent l’a confirmé. Demande-le-lui.</p>
      <p>Ton parent ouvre l’Espace Parents sur un autre appareil de la famille, puis la page à cette adresse. Il y recopie les deux codes ci-dessous. Adresse : <code>/parents/reglages/agent/relire-aide</code>.</p>
      <p>Code de l’enfant : <code>{state.rendezvous.childKey}</code></p><p>Code de la relecture : <code>{state.rendezvous.runId}</code></p>
      <p>Ton parent lira ces textes, puis confirmera avec sa clé d’accès. Rien ne sera envoyé à une IA.</p>
    </div>}
    {delivery && (state.phase === 'reading' || state.phase === 'confirmed') && <ProviderSelectedReview client={state.op.client} delivery={delivery}
      startedAt={state.startedAt} signal={state.op.controller.signal} onCancel={held => { if (held === delivery) controller.cancel(state.op); }}
      onCompleted={(result, held) => controller.completed(state.op, held, result)} />}
    <Button variant="ghost" size="sm" onClick={() => controller.cancel()}>Arrêter cette demande</Button>
  </section>;
}
