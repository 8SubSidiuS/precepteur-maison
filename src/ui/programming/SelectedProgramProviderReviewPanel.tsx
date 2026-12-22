'use client';

import { Button } from '@/ui/kit';
import { ProviderSelectedReview } from '@/ui/delegation/ProviderSelectedReview';
import { describeProgram } from './editing';
import { CONTROL } from './BlockEditor';
import type { ProviderProgramForm, useSelectedProgramProviderReview } from './useSelectedProgramProviderReview';

export const emptyProviderProgramForm = (): ProviderProgramForm => ({ intent: '', expected: '', shareProgram: false, shareScene: false });
export function SelectedProgramProviderReviewPanel({ form, blocked, controller, onChange }: {
  form: ProviderProgramForm; blocked: boolean; controller: ReturnType<typeof useSelectedProgramProviderReview>;
  onChange(update: (current: ProviderProgramForm) => ProviderProgramForm): void;
}) {
  const state = controller.state, busy = state.status === 'capturing' || state.status === 'metadata' || state.status === 'preparing';
  const capture = 'capture' in state ? state.capture : undefined;
  const delivery = state.status === 'reading' || state.status === 'confirmed' ? state.delivery : undefined;
  return <section aria-label="Programme choisi pour une aide" className="space-y-4 rounded-card border-2 border-ink-faint p-4">
    <h2 className="font-display text-2xl">Préparer une demande d’aide</h2>
    <p>Choisis ce que tu montres, puis touche « Garder ce programme pour une aide ». Une version de ton travail est gardée sur cet appareil. Rien n’est encore envoyé.</p>
    <p>Ensuite, ton programme, sa scène et tes phrases partent vers le serveur de ta famille. Un parent les relit. Aucune IA n’est utilisée, rien n’est payé et ton programme ne change pas.</p>
    <label className="block">Ce que je veux faire<textarea className={CONTROL} maxLength={1500} value={form.intent} onChange={event => onChange(current => ({ ...current, intent: event.currentTarget.value }))} /></label>
    <label className="block">Le résultat que je veux vérifier<textarea className={CONTROL} maxLength={1500} value={form.expected} onChange={event => onChange(current => ({ ...current, expected: event.currentTarget.value }))} /></label>
    <label className="tap flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cap" checked={form.shareProgram} onChange={event => onChange(current => ({ ...current, shareProgram: event.currentTarget.checked }))} />Montrer tout mon programme</label>
    <label className="tap flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cap" checked={form.shareScene} onChange={event => onChange(current => ({ ...current, shareScene: event.currentTarget.checked }))} />Montrer toute la scène</label>
    {blocked && <p role="status">Termine ce que tu écris et attends la fin de l’essai en cours.</p>}
    <Button disabled={blocked || busy || !form.shareProgram || !form.shareScene || !form.intent.trim() || !form.expected.trim()} onClick={() => void controller.capture()}>Garder ce programme pour une aide</Button>
    {state.status === 'capturing' && <p role="status">Enregistrement de ton programme…</p>}
    {capture && <div className="space-y-3">
      <p>Ton programme est gardé sur cet appareil. Le voici :</p>
      <ol className="list-decimal pl-5">{describeProgram(capture.selection.task.artifact?.program.blocks ?? []).map((line, index) => <li key={index}>{line}</li>)}</ol>
      <Button variant="secondary" disabled={busy} onClick={() => void controller.open(capture)}>Préparer la relecture par un parent</Button>
    </div>}
    {state.status === 'metadata' && <p role="status">Recherche des profils de la famille…</p>}
    {state.status === 'choosing' && <>
      {state.message && <p role="status">{state.message}</p>}
      <label className="block">Pour quel enfant de la famille ?<select className={CONTROL} value={state.childKey} onChange={event => controller.chooseRecipient(state.capture, event.currentTarget.value)}>
        <option value="">Choisis un prénom</option>{state.recipients.map(member => <option key={member.key} value={member.key}>{member.name}</option>)}
      </select></label>
      <div className="flex flex-wrap gap-3">
        <Button disabled={!state.childKey} onClick={() => void controller.prepareShared(state.capture)}>Relire ce programme sur cet appareil</Button>
        <Button variant="secondary" disabled={!state.childKey} onClick={() => void controller.prepareSeparate(state.capture)}>Faire relire sur un autre appareil</Button>
      </div>
    </>}
    {state.status === 'preparing' && <p role="status">Préparation de la relecture…</p>}
    {(state.status === 'invalidated' || state.status === 'refused') && <p role="alert">{state.message}</p>}
    {state.status === 'awaiting-parent' && <div role="status" className="space-y-2">
      <p>C’est prêt. Cette page ne te dira pas si ton parent a confirmé. Demande-le-lui.</p>
      <p>Ton parent ouvre l’Espace Parents sur un autre appareil de la famille, puis la page à cette adresse. Il y recopie les deux codes ci-dessous. Adresse : <code>/parents/reglages/agent/relire-aide</code>.</p>
      <p>Code de l’enfant : <code>{state.rendezvous.childKey}</code></p><p>Code de la relecture : <code>{state.rendezvous.runId}</code></p>
    </div>}
    {delivery && (state.status === 'reading' || state.status === 'confirmed') && <ProviderSelectedReview client={state.op.client} delivery={delivery} startedAt={state.startedAt}
      signal={state.op.controller.signal} onCancel={held => { if (held === delivery) controller.cancel(state.capture, state.op); }}
      onCompleted={(result, held) => controller.completed(state.op, held, result)} />}
    <Button variant="ghost" onClick={() => controller.cancel(capture)}>Arrêter cette demande</Button>
  </section>;
}
