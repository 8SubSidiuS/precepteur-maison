'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ContextItem } from '@/engines/delegation/types';
import { SelectedReview } from '@/ui/delegation/SelectedReview';
import { Button } from '@/ui/kit';
import { fetchSyncFamily, fetchSyncStatus, type SyncFamilyMember, type SyncStatus } from '@/ui/sync/client';
import { CONTROL } from './BlockEditor';
import type { SelectedProgramPanel, useSelectedProgramReview } from './useSelectedProgramReview';

/** Empty, local form data; neither a source snapshot nor an authorization. */
export function emptySelectedProgramPanel(): SelectedProgramPanel {
  return { contract: { situation: 'project', action: 'propose-program', schoolPolicy: 'unknown', hasAttempt: false, correctionVerified: false },
    context: { intent: '', expected: '', facts: [], hypotheses: [], unknowns: [], sourceText: '', shareSourceText: false, shareProgram: false } };
}
export interface SelectedProgramReviewPanelProps {
  panel: SelectedProgramPanel;
  childKey: string;
  blocked: boolean;
  controller: ReturnType<typeof useSelectedProgramReview>;
  onPanelChange(update: (current: SelectedProgramPanel) => SelectedProgramPanel): void;
  onRecipientChange(childKey: string): void;
  /** Applied synchronously before the metadata result is rendered. Null closes the old choice. */
  onAvailability(status: SyncStatus | null, members: readonly SyncFamilyMember[] | null): void;
}

/** A real, closed parent review. Opening/reading this form never requests UV. */
export function SelectedProgramReviewPanel({ panel, childKey, blocked, controller, onPanelChange, onRecipientChange, onAvailability }: SelectedProgramReviewPanelProps) {
  const [metadata, setMetadata] = useState<{ status: SyncStatus | null; members: readonly SyncFamilyMember[] | null; loading: boolean }>({ status: null, members: null, loading: true });
  const alive = useRef(false), metadataEpoch = useRef(0);
  const refresh = useCallback(async () => {
    const epoch = ++metadataEpoch.current;
    onAvailability(null, null); setMetadata({ status: null, members: null, loading: true });
    const [status, members] = await Promise.all([fetchSyncStatus(), fetchSyncFamily()]);
    if (!alive.current || metadataEpoch.current !== epoch) return;
    onAvailability(status, members); setMetadata({ status, members, loading: false });
  }, [onAvailability]);
  useEffect(() => {
    alive.current = true; void refresh();
    return () => { alive.current = false; metadataEpoch.current += 1; };
  }, [refresh]);
  const status = metadata.status;
  const childDevice = !!status?.reachable && status.enabled && status.paired && !status.formerParent && !!status.deviceId;
  const recipients = childDevice ? metadata.members?.filter(member => status.childKeys.includes(member.key)) ?? [] : [];
  const context = panel.context;
  const change = (next: Partial<SelectedProgramPanel['context']>) => onPanelChange(current => ({ ...current, context: { ...current.context, ...next } }));
  function items(kind: 'facts' | 'hypotheses', update: (values: ContextItem[]) => ContextItem[]) {
    onPanelChange(current => ({ ...current, context: { ...current.context, [kind]: update(current.context[kind]) } }));
  }
  const invoke = (run: () => Promise<unknown>) => { void run().catch(() => undefined); }; // The real controller publishes its sanitized refusal.
  const state = controller.state, working = state.status === 'capturing' || state.status === 'preparing';
  const canCapture = !metadata.loading && recipients.some(member => member.key === childKey) && context.shareProgram && !!context.intent.trim() && !!context.expected.trim() && !blocked && !working;
  const delivery = 'delivery' in state ? state.delivery : undefined;
  return <section aria-label="Ce que mon parent relira" className="space-y-4 rounded-2xl border-2 border-ink-faint bg-paper p-4">
    <h2 className="font-display text-2xl">Choisir ce que mon parent relira</h2>
    <p>Tu choisis ce que tu montres à ton parent : ton programme et quelques phrases. Ton parent relit et dit s’il est d’accord. Aucune IA n’est utilisée, rien n’est payé et ton programme ne change pas.</p>
    <p>D’abord, Précepteur garde une version de ton travail sur cet appareil. Rien n’est envoyé tant que tu n’as pas choisi comment faire relire, plus bas.</p>
    {metadata.loading ? <p role="status">Recherche des profils de la famille…</p> : !childDevice
      ? <p role="status">Cet appareil n’est pas encore relié à ta famille comme appareil d’enfant. Demande à un parent de le relier dans les Réglages de l’Espace Parents.</p>
      : !recipients.length ? <p role="status">Aucun enfant de la famille n’est relié à cet appareil. Demande à un parent de vérifier dans les Réglages de l’Espace Parents.</p> : null}
    <Button variant="ghost" aria-disabled={metadata.loading} onClick={() => { if (!metadata.loading) void refresh(); }}>Chercher à nouveau</Button>
    <label className="block font-medium">Pour quel enfant de la famille ?<select className={CONTROL} value={recipients.some(member => member.key === childKey) ? childKey : ''} onChange={event => onRecipientChange(event.target.value)}>
      <option value="">Choisis un prénom</option>{recipients.map(member => <option key={member.key} value={member.key}>{member.name}</option>)}
    </select></label>
    <label className="block font-medium">Ce que je veux faire<textarea className={CONTROL} maxLength={1500} value={context.intent} onChange={event => change({ intent: event.target.value })} /></label>
    <label className="block font-medium">Le résultat que je veux vérifier<textarea className={CONTROL} maxLength={1500} value={context.expected} onChange={event => change({ expected: event.target.value })} /></label>
    <label className="tap flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cap" checked={context.shareProgram} onChange={event => change({ shareProgram: event.target.checked })} />Montrer mon programme et sa scène</label>
    {(['facts', 'hypotheses'] as const).map(kind => <fieldset key={kind} className="space-y-3">
      <legend className="font-semibold">{kind === 'facts' ? 'Ce que je sais (des faits)' : 'Ce que je crois (des hypothèses à vérifier)'}</legend>
      {context[kind].map((item, index) => <div key={item.id} className="space-y-2 rounded-xl border border-line p-3">
        <label className="block">{kind === 'facts' ? 'Titre du fait' : 'Titre de l’hypothèse'} {index + 1}<input className={CONTROL} maxLength={80} value={item.key} onChange={event => items(kind, values => values.map(value => value.id === item.id ? { ...value, key: event.target.value } : value))} /></label>
        <label className="block">{kind === 'facts' ? 'Texte du fait' : 'Texte de l’hypothèse'} {index + 1}<textarea className={CONTROL} maxLength={500} value={item.text} onChange={event => items(kind, values => values.map(value => value.id === item.id ? { ...value, text: event.target.value } : value))} /></label>
        <label className="tap flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cap" checked={item.selected} onChange={event => items(kind, values => values.map(value => value.id === item.id ? { ...value, selected: event.target.checked } : value))} />Montrer {kind === 'facts' ? 'ce fait' : 'cette hypothèse'} {index + 1}</label>
        <Button size="sm" variant="ghost" onClick={() => items(kind, values => values.filter(value => value.id !== item.id))}>Retirer {kind === 'facts' ? 'le fait' : 'l’hypothèse'} {index + 1}</Button>
      </div>)}
      <Button size="sm" disabled={context[kind].length >= 8} onClick={() => items(kind, values => [...values, { id: crypto.randomUUID(), key: kind === 'facts' ? 'Mon fait' : 'Mon hypothèse', text: '', selected: false }])}>{kind === 'facts' ? 'Ajouter un fait' : 'Ajouter une hypothèse'}</Button>
    </fieldset>)}
    <label className="block font-medium">Un texte à montrer, si tu veux<textarea className={CONTROL} maxLength={1500} value={context.sourceText} onChange={event => change({ sourceText: event.target.value })} /></label>
    <label className="tap flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cap" checked={context.shareSourceText} onChange={event => change({ shareSourceText: event.target.checked })} />Montrer ce texte</label>
    <p>Ton profil, ton journal et tes devoirs ne sont pas montrés. Ce que tu ne coches pas reste sur cet appareil.</p>
    {blocked && <p role="status">Ton essai est encore en cours ou n’est pas enregistré. Attends qu’il soit fini.</p>}
    <div className="flex flex-wrap gap-3">
      <Button aria-disabled={!canCapture} aria-busy={state.status === 'capturing'} onClick={() => { if (canCapture) invoke(controller.capture); }}>Choisir ce programme pour la relecture</Button>
      <Button aria-disabled={state.status !== 'selected'} aria-busy={state.status === 'preparing'} onClick={() => { if (state.status === 'selected') invoke(controller.prepareShared); }}>Relire avec un parent sur cet appareil</Button>
      <Button aria-disabled={state.status !== 'selected'} onClick={() => { if (state.status === 'selected') invoke(controller.prepareSeparate); }}>Faire relire sur un autre appareil</Button>
    </div>
    {state.status === 'capturing' && <p role="status">Enregistrement de ton programme…</p>}
    {state.status === 'selected' && <p role="status">Ton choix est gardé sur cet appareil. Rien n’a encore été envoyé. Choisis maintenant où ton parent va le relire.</p>}
    {state.status === 'preparing' && <p role="status">Préparation de la relecture…</p>}
    {(state.status === 'invalidated' || state.status === 'refused') && <p role="alert">{state.message}</p>}
    {(state.status === 'awaiting-parent' || state.status === 'remote-authorized') && <div role="status" className="space-y-2 rounded-xl border border-ink-faint p-3">
      <p>{state.status === 'remote-authorized'
        ? 'Ton parent a relu et il est d’accord. Aucune IA n’a été utilisée et ton programme n’a pas changé.'
        : state.checking ? 'On regarde si ton parent a répondu…'
          : 'C’est prêt. Ton parent n’a pas encore répondu sur l’autre appareil. Ton programme n’a pas changé.'}</p>
      <p>Ton parent ouvre l’Espace Parents sur un autre appareil de la famille, puis la page à cette adresse. Il y recopie les deux codes ci-dessous. Adresse : <code>/parents/relire-selection</code>.</p>
      <p>Code de l’enfant : <code>{state.rendezvous.childKey}</code></p><p>Code de la relecture : <code>{state.rendezvous.runId}</code></p>
      <p>Ces codes ne marchent pas longtemps. Garde cet écran ouvert. Si tu le fermes, il faudra recommencer.</p>
      <Button aria-disabled={state.status === 'awaiting-parent' && !!state.checking} aria-busy={state.status === 'awaiting-parent' && !!state.checking}
        onClick={() => { if (state.status === 'remote-authorized' || !state.checking) invoke(() => controller.checkParent(state.rendezvous)); }}>Voir si mon parent a répondu</Button>
    </div>}
    {delivery && <SelectedReview key={delivery.review.deliveryId} review={delivery.review} onConfirm={signal => controller.confirm(delivery, signal)} onCancel={() => controller.cancel(delivery)} />}
  </section>;
}
