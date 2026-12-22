'use client';

import { useEffect, useRef, useState } from 'react';
import {
  parentPreparationContextSchema, parentPreparationContentSchema, PARENT_PREPARATION_PROMPT_VERSION,
  type ParentPreparationBinding, type ParentPreparationContent, type ParentPreparationContext,
} from '@/engines/parent-preparation/contract';
import { parentAnswerKeySchema, type ParentAnswerKey } from '@/engines/parent-preparation/answer-key';
import {
  listParentPreparations, createParentPreparation, updateParentPreparation,
  beginParentPreparationRequest, acceptParentPreparationReply, cancelParentPreparationRequest,
  reviewParentPreparation, publishParentPreparation, applyParentPreparationAnswerKey, restoreParentPreparationVersion,
  withdrawParentPreparationPublication, deleteParentPreparation, exportParentPreparation,
  PARENT_PREPARATION_STORAGE_KEY,
} from '@/stores/parentPreparation';
import { childStorageKey } from '@/stores/storageKeys';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button, ButtonLink, Card, PageHeader } from '@/ui/kit';
import { CheckRow, SelectField, TextArea } from '../fields';
import { plural } from '../format';
import { takeParentClaudePairing, type ConnectorStatus } from '../delegation/parentClaudeClient';
import { ParentPreparationClient, preparationMessage } from './parentPreparationClient';
import { hasAutomaticAnswerRules, PreparationAnswerKeyFields } from './PreparationAnswerKeyFields';
import { EMPTY_PREPARATION, PreparationContextFields, PreparationContentFields, PreparationPreview } from './PreparationFields';
import { errorMessage } from '@/shared/errorMessage';

type Draft = ReturnType<typeof createParentPreparation>;
const clone = <T,>(value: T): T => structuredClone(value);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function ParentPreparation() {
  const profileId = useFamilyStore(s => s.activeProfileId);
  return profileId ? <PreparationWorkspace key={profileId} profileId={profileId} /> : <p>Choisissez un profil pour préparer un devoir.</p>;
}

function PreparationWorkspace({ profileId }: { profileId: string }) {
  const childName = useProfileStore(s => s.childName) || 'l’enfant suivi';
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [context, setContext] = useState<ParentPreparationContext>(clone(EMPTY_PREPARATION));
  const [content, setContent] = useState<ParentPreparationContent | null>(null);
  const [answerKey, setAnswerKey] = useState<ParentAnswerKey | null>(null);
  const [answerKeyConfirmed, setAnswerKeyConfirmed] = useState(false);
  const [publicationId, setPublicationId] = useState('');
  const missions = usePrecepteurStore(s => s.ferryHoldMissions);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [paired, setPaired] = useState(false);
  const [status, setStatus] = useState<ConnectorStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [transmit, setTransmit] = useState(false);
  const [faithful, setFaithful] = useState(false);
  const [suitable, setSuitable] = useState(false);
  const [reason, setReason] = useState('');
  const [origin, setOrigin] = useState('http://localhost:3000');
  const client = useRef<ParentPreparationClient | null>(null);
  const pending = useRef<ParentPreparationBinding | null>(null);
  const epoch = useRef(0);
  const alive = useRef(true);
  const currentId = useRef<string | null>(null);
  const contextDirty = draft ? !equal(context, draft.context) : context.statement.trim().length > 0;
  const contentDirty = draft ? !equal(content, draft.content) : false;
  const answerKeyDirty = draft ? !equal(answerKey, draft.answerKey) : false;
  const dirty = contextDirty || contentDirty || answerKeyDirty;
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const validContext = parentPreparationContextSchema.safeParse(context).success;
  const validContent = content === null || parentPreparationContentSchema.safeParse(content).success;
  const validAnswerKey = answerKey === null || (parentAnswerKeySchema.safeParse(answerKey).success && answerKey.steps.length === content?.steps.length);
  const hasAutomaticCorrection = hasAutomaticAnswerRules(answerKey);
  const publications = draft?.publications.filter(entry => entry.status !== 'withdrawn' && missions.some(mission => mission.missionId === entry.missionId)) ?? [];
  const reviewed = Boolean(draft?.review && draft.review.revision === draft.revision);
  const ready = status?.status === 'ready' && status.remainingCalls > 0 && status.expiresAt > Date.now();

  function refresh() { const values = listParentPreparations(profileId); setDrafts(values); return values; }
  function report(cause: unknown) { setError(errorMessage(cause, 'Vérifiez les champs : une consigne par étape, trois indices au maximum, sans ligne vide.')); }
  function invalidate() {
    epoch.current++;
    client.current?.stop();
    if (pending.current) {
      try { cancelParentPreparationRequest(profileId, pending.current); } catch { /* Removed, changed or already settled. */ }
    }
    pending.current = null;
    setRunning(false);
  }
  function display(value: Draft | null) {
    currentId.current = value?.id ?? null;
    setDraft(value); setContext(clone(value?.context ?? EMPTY_PREPARATION)); setContent(clone(value?.content ?? null)); setAnswerKey(clone(value?.answerKey ?? null));
    setAnswerKeyConfirmed(false); setPublicationId('');
    setFaithful(false); setSuitable(false); setReason(''); setTransmit(false); setError(''); setConflict(false);
  }
  function select(id: string | null) {
    invalidate();
    try { const values = refresh(); display(values.find(value => value.id === id) ?? null); setMessage(''); } catch (cause) { report(cause); }
  }
  function editContext(value: ParentPreparationContext) {
    invalidate(); setContext(value); setTransmit(false); setFaithful(false); setSuitable(false); setAnswerKeyConfirmed(false); setMessage('Enregistrez vos modifications avant de demander une aide ou de donner le devoir.');
  }
  function editContent(value: ParentPreparationContent) {
    const instructionsChanged = !equal(content?.steps.map(step => step.instruction), value.steps.map(step => step.instruction));
    invalidate(); setContent(value); setFaithful(false); setSuitable(false); setAnswerKeyConfirmed(false); setReason('');
    if (instructionsChanged) setAnswerKey(null);
    setMessage(instructionsChanged && answerKey ? 'Les consignes ont changé, donc le corrigé a été vidé. Remplissez-le de nouveau, puis vérifiez-le.' : 'Enregistrez vos modifications, puis relisez le devoir.');
  }
  function editAnswerKey(value: ParentAnswerKey | null) {
    invalidate(); setAnswerKey(value); setFaithful(false); setSuitable(false); setAnswerKeyConfirmed(false); setReason('');
    setMessage('Corrigé modifié. Enregistrez-le, puis vérifiez-le de nouveau avant de donner le devoir.');
  }
  function save() {
    invalidate();
    try {
      const patch = draft && !equal(context, draft.context) ? { context } : content ? { content, answerKey } : {};
      const value = draft ? updateParentPreparation(profileId, draft.id, draft.revision, patch) : createParentPreparation(profileId, context);
      refresh(); display(value); setMessage('Brouillon enregistré sur cet appareil. Votre enfant ne voit encore rien.');
    } catch (cause) { report(cause); }
  }
  function action(operation: () => Draft, success: string) {
    invalidate();
    try { const value = operation(); refresh(); display(value); setMessage(success); } catch (cause) { report(cause); }
  }

  useEffect(() => {
    alive.current = true;
    try { refresh(); } catch (cause) { report(cause); }
    setOrigin(window.location.origin);
    const pairing = takeParentClaudePairing(window.location, window.history);
    if (pairing) { client.current = new ParentPreparationClient(pairing); setPaired(true); }
    const changed = (event: StorageEvent) => {
      if (event.key !== null && event.key !== childStorageKey(PARENT_PREPARATION_STORAGE_KEY, profileId)) return;
      invalidate();
      if (dirtyRef.current) {
        setConflict(true); setTransmit(false); setFaithful(false); setSuitable(false); setAnswerKeyConfirmed(false);
        setError('Ce brouillon a changé dans un autre onglet. Vos modifications restent affichées ici. Pour les garder, téléchargez-les avant de charger la version enregistrée.');
        return;
      }
      try { const values = refresh(); display(values.find(value => value.id === currentId.current) ?? null); setMessage('Ce brouillon a changé dans un autre onglet. Relisez-le avant de continuer.'); } catch (cause) { display(null); report(cause); }
    };
    window.addEventListener('storage', changed);
    return () => {
      alive.current = false; epoch.current++; client.current?.stop();
      if (pending.current) { try { cancelParentPreparationRequest(profileId, pending.current); } catch { /* Already invalidated. */ } }
      pending.current = null; client.current = null;
      window.removeEventListener('storage', changed);
    };
    // One workspace owns one profile, one pairing and one pending request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  async function check() {
    const connector = client.current; if (!connector) return;
    setChecking(true); setError('');
    try {
      const result = await connector.status();
      if (!alive.current || client.current !== connector) return;
      setStatus(result);
      setMessage(result.status === 'ready' ? 'Le logiciel est prêt. Rien n’a encore été envoyé à Claude.' : preparationMessage(result.status));
    } catch (cause) { if (alive.current && client.current === connector) { setStatus(null); setError(preparationMessage(errorMessage(cause, 'unavailable'))); } }
    finally { if (alive.current) setChecking(false); }
  }
  async function generate() {
    const connector = client.current;
    if (!connector || !draft || dirty || conflict || !transmit || !ready || running || context.schoolPolicy !== 'allowed') return;
    invalidate(); const ticket = epoch.current;
    try {
      const started = beginParentPreparationRequest(profileId, draft.id, draft.revision);
      const { requestId, draftId, revision } = started.request;
      const binding = { requestId, draftId, revision };
      pending.current = binding; display(started.draft); refresh(); setRunning(true); setMessage('Claude prépare un brouillon à relire…');
      const result = await connector.prepare(started.request);
      if (!alive.current || epoch.current !== ticket || useFamilyStore.getState().activeProfileId !== profileId) return;
      pending.current = null;
      if (result.reply?.kind === 'draft') {
        const value = acceptParentPreparationReply(profileId, binding, result.reply, { model: 'claude-opus-5-5', promptVersion: PARENT_PREPARATION_PROMPT_VERSION });
        refresh(); display(value); setMessage('Brouillon reçu. Relisez les consignes et les aides avant de le donner à votre enfant.');
      } else {
        cancelParentPreparationRequest(profileId, binding);
        const values = refresh(); display(values.find(value => value.id === draft.id) ?? null);
        setMessage(result.reply?.kind === 'clarification' ? result.reply.question : result.reply?.kind === 'refusal' ? result.reply.reason : preparationMessage(result.status));
      }
      try { const next = await connector.status(); if (alive.current && epoch.current === ticket) setStatus(next); } catch { if (alive.current && epoch.current === ticket) setStatus(null); }
    } catch (cause) { if (alive.current && epoch.current === ticket) { invalidate(); report(cause); } }
    finally { if (alive.current && epoch.current === ticket) setRunning(false); }
  }
  function stop() {
    invalidate();
    try { const values = refresh(); display(values.find(value => value.id === draft?.id) ?? null); } catch (cause) { report(cause); }
    setMessage('Demande arrêtée. Si une réponse arrive, elle sera ignorée.');
  }
  function download(unsaved = false) {
    if (!draft && !unsaved) return;
    try {
      const text = unsaved ? JSON.stringify({ format: 'precepteur-parent-unsaved-edits', version: 1, context, content, answerKey }, null, 2) : exportParentPreparation(profileId, draft!.id, draft!.revision);
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'precepteur-brouillon-parent.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('Fichier téléchargé. Il contient l’énoncé et vos notes privées : gardez-le pour vous.');
    } catch (cause) { report(cause); }
  }

  return <div className="space-y-5">
    <PageHeader title="Préparer avec mon Claude" lead={`Un brouillon à relire avant de le donner à ${childName}, sur cet appareil.`} />
    <ButtonLink href="/parents/devoirs" variant="ghost">Retour aux devoirs</ButtonLink>
    <Card className="space-y-3 p-5">
      <h2 className="font-display text-xl">Mes brouillons</h2>
      <p className="text-sm text-ink-soft">Vos brouillons et vos notes restent dans ce navigateur. Ils ne sont pas dans les sauvegardes de votre enfant : pour les garder ailleurs, téléchargez-les ici. Un devoir donné est différent : il est sauvegardé avec le reste du travail de votre enfant.</p>
      <Button disabled={dirty || running} onClick={() => select(null)}>Nouveau brouillon</Button>
      <ul className="space-y-2">{drafts.map(value => <li key={value.id}><Button size="sm" disabled={dirty || running || value.id === draft?.id} onClick={() => select(value.id)}>{value.content?.title || value.context.statement.slice(0, 70)} · version {value.revision}</Button></li>)}</ul>
      {drafts.length === 0 && <p className="text-ink-soft">Aucun brouillon pour cet enfant.</p>}
    </Card>
    <Card className="space-y-4 p-5">
      <h2 className="font-display text-xl">1. Choisir ce que Claude recevra</h2>
      {(contentDirty || answerKeyDirty) && <p className="text-ink-soft">Enregistrez ou annulez d’abord vos corrections, plus bas. Vous pourrez ensuite modifier l’énoncé.</p>}
      <fieldset disabled={contentDirty || answerKeyDirty}><PreparationContextFields value={context} onChange={editContext} /></fieldset>
      {draft?.content && contextDirty && <p className="text-ink-soft">Si vous enregistrez ce nouvel énoncé, les aides seront à refaire. La version d’avant reste dans « Versions précédentes ».</p>}
      <div className="flex flex-wrap gap-3"><Button onClick={save} disabled={conflict || !validContext || !validContent || !validAnswerKey || !dirty}>Enregistrer le brouillon</Button>
        {draft && dirty && <Button variant="ghost" onClick={() => select(draft.id)}>Annuler mes modifications</Button>}</div>
      {conflict && <div className="flex flex-wrap gap-3"><Button onClick={() => download(true)}>Télécharger mes modifications</Button><Button onClick={() => select(draft?.id ?? null)}>Charger la version enregistrée</Button></div>}
      {dirty && <p className="text-sm text-ink-soft">Modifications non enregistrées. Enregistrez-les avant de changer de brouillon.</p>}
    </Card>
    <Card className="space-y-4 p-5">
      <h2 className="font-display text-xl">2. Préparer un brouillon avec Claude</h2>
      <p>Cette page utilise Claude Code, un logiciel installé sur votre ordinateur, avec votre abonnement Claude. L’énoncé est envoyé à Anthropic, la société qui fait Claude. Pour ne rien payer en plus, désactivez les crédits supplémentaires dans votre compte Claude.</p>
      <details><summary className="cursor-pointer font-medium">Relier Claude Code (pour les personnes à l’aise avec l’informatique)</summary>
        <p className="mt-3">Depuis le dossier Précepteur, lancez cette commande dans un terminal, puis ouvrez le lien privé affiché. Si elle est refusée parce qu’elle tourne déjà, arrêtez d’abord l’ancienne avec Ctrl+C.</p>
        <pre className="mt-3 whitespace-pre-wrap break-all rounded-card bg-bg p-3 text-sm">{`npm run parent:claude -- --origin ${origin} --included-usage-only --purpose preparation`}</pre>
        <p className="mt-3 text-sm">Le lien marche 30 minutes, dans cet onglet seulement. Si vous rechargez la page, rouvrez-le. Vos brouillons enregistrés sont gardés.</p>
      </details>
      {paired ? <div className="flex flex-wrap gap-3"><Button disabled={checking || running} onClick={() => { void check(); }}>{checking ? 'Vérification…' : 'Vérifier la liaison'}</Button><Button variant="ghost" onClick={() => { invalidate(); client.current = null; setPaired(false); setStatus(null); setTransmit(false); setMessage('La liaison est fermée. Votre travail reste affiché : enregistrez-le avant de quitter.'); }}>Fermer la liaison</Button></div>
        : <p className="text-ink-soft">Claude Code n’est pas encore relié. Pour commencer, ouvrez le lien affiché dans votre terminal.</p>}
      {status && <p>Opus 5.5 · {status.remainingCalls} {plural(status.remainingCalls, 'demande restante', 'demandes restantes')} pour cette liaison (6 au plus). {ready ? 'Prêt.' : preparationMessage(status.status)}</p>}
      <details><summary className="cursor-pointer font-medium">Voir exactement ce qui sera envoyé</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-card bg-bg p-3 text-sm" data-testid="preparation-payload">{JSON.stringify(context, null, 2)}</pre></details>
      <CheckRow label="J’ai relu ce texte et j’accepte de l’envoyer à Anthropic" description="Sont envoyés : l’énoncé, la matière, le niveau, la règle de l’enseignant et les aides choisies. Rien sur votre enfant n’est ajouté : ni profil, ni journal, ni sauvegarde." checked={transmit} onChange={setTransmit} disabled={dirty || !draft || running} />
      <p className="text-sm text-ink-soft">Une réponse prend deux minutes au plus. Une demande n’est jamais relancée toute seule. Si vous l’arrêtez, elle peut quand même compter dans la limite de votre abonnement Claude.</p>
      {running ? <Button onClick={stop}>Arrêter la préparation</Button> : <Button variant="primary" disabled={!draft || dirty || conflict || !transmit || !ready || context.schoolPolicy !== 'allowed'} onClick={() => { void generate(); }}>Demander un brouillon à Claude</Button>}
    </Card>
    {error && <p role="alert" className="rounded-card border border-buoy p-4">{error}</p>}
    {message && <p role="status" className="rounded-card bg-accent-soft p-4">{message}</p>}
    {draft?.pendingRequestId && !running && <Card className="space-y-3 p-4"><p>Une demande à Claude semble encore en cours pour ce brouillon. Si elle a été interrompue, abandonnez-la pour reprendre le travail. Sa réponse sera ignorée.</p><Button disabled={dirty} onClick={() => action(() => cancelParentPreparationRequest(profileId, { draftId: draft.id, revision: draft.revision, requestId: draft.pendingRequestId! }), 'Ancienne demande abandonnée. Votre brouillon reste disponible.')}>Abandonner cette demande</Button></Card>}
    {draft && content && <Card className="space-y-5 p-5">
      <h2 className="font-display text-xl">3. Relire et corriger</h2>
      <p>Comparez avec l’énoncé, puis vérifiez le niveau et les indices. Même bien présenté, un texte de Claude peut contenir une erreur ou donner trop tôt la solution.</p>
      <fieldset disabled={contextDirty}><PreparationContentFields content={content} onChange={editContent} /></fieldset>
      <fieldset disabled={contextDirty}><PreparationAnswerKeyFields content={content} value={answerKey} onChange={editAnswerKey} /></fieldset>
      {!validAnswerKey && <p role="alert" className="text-ink-soft">Le corrigé est incomplet. Écrivez un nombre sans unité, ou une réponse par ligne (10 au plus, 240 caractères chacune).</p>}
      <Button disabled={conflict || contextDirty || !dirty || !validContext || !validContent || !validAnswerKey} onClick={save}>Enregistrer mes corrections</Button>
      <h3 className="font-display text-lg">Ce que votre enfant verra</h3>
      <PreparationPreview context={context} content={content} automaticCorrection={hasAutomaticCorrection} />
      <CheckRow checked={faithful} onChange={setFaithful} disabled={dirty || running} label="J’ai vérifié que les consignes suivent bien l’énoncé" />
      <CheckRow checked={suitable} onChange={setSuitable} disabled={dirty || running} label="J’ai vérifié les aides et retiré les réponses données trop tôt" />
      {hasAutomaticCorrection && <CheckRow checked={answerKeyConfirmed} onChange={setAnswerKeyConfirmed} disabled={dirty || running} label="J’ai vérifié le corrigé et les réponses acceptées" description="Chaque réponse et chaque unité. Les étapes de raisonnement restent à relire avec un adulte." />}
      <TextArea label="Note de relecture" value={reason} maxLength={1000} onChange={e => setReason(e.target.value)} hint="Pour vous : ce que vous avez vérifié, en 10 caractères au moins. Votre enfant ne la voit pas." />
      <Button disabled={dirty || conflict || running || !faithful || !suitable || (hasAutomaticCorrection && !answerKeyConfirmed) || reason.trim().length < 10} onClick={() => action(() => reviewParentPreparation(profileId, draft.id, draft.revision, reason, answerKeyConfirmed), 'Relecture enregistrée pour cette version. Vous pouvez maintenant donner le devoir à votre enfant.')}>Valider ma relecture</Button>
      {publications.length > 0 && <div className="space-y-3 rounded-card bg-bg p-4">
        <h3 className="font-display text-lg">Mettre à jour le corrigé d’un devoir déjà donné</h3>
        <p>Seul le corrigé change. Les consignes, les réponses déjà écrites et la progression restent. Si vous avez aussi modifié les consignes ou les indices, ce ne sera pas possible : donnez un nouveau devoir.</p>
        <SelectField label="Devoir à mettre à jour" value={publicationId} onChange={event => setPublicationId(event.target.value)}>
          <option value="">Choisir le devoir</option>
          {publications.map(entry => <option key={entry.missionId} value={entry.missionId}>{entry.mission.title} · version {entry.revision}</option>)}
        </SelectField>
        <Button disabled={dirty || conflict || running || !reviewed || !publicationId || !publications.some(entry => entry.missionId === publicationId)} onClick={() => action(() => applyParentPreparationAnswerKey(profileId, draft.id, draft.revision, publicationId).draft, 'Le nouveau corrigé est dans le devoir. Les réponses et la progression n’ont pas changé.')} >Mettre à jour le corrigé</Button>
      </div>}
      <div className="space-y-3 rounded-card bg-bg p-4"><h3 className="font-display text-lg">4. Donner le devoir à {childName}</h3>
        <p>Le devoir apparaîtra dans sa liste de devoirs, sur cet appareil. Si son travail est partagé entre vos appareils, il arrivera aussi sur les autres. Vos notes restent dans votre brouillon.</p>
        <Button variant="primary" disabled={dirty || conflict || running || !reviewed} onClick={() => action(() => publishParentPreparation(profileId, draft.id, draft.revision).draft, 'C’est fait : votre enfant trouve le devoir dans « Mes devoirs », sur cet appareil.')}>Donner le devoir sur cet appareil</Button>
      </div>
    </Card>}
    {draft && <Card className="space-y-4 p-5"><h2 className="font-display text-xl">Garder ou reprendre ce travail</h2>
      <p>« Supprimer le brouillon » agit tout de suite, sans retour possible : l’énoncé, vos notes et les versions précédentes disparaissent. Un devoir déjà donné reste dans la liste de votre enfant. Pour garder une copie, téléchargez d’abord le brouillon.</p>
      <div className="flex flex-wrap gap-3"><Button disabled={dirty || running} onClick={() => download()}>Télécharger ce brouillon</Button>
        <Button variant="quiet-danger" disabled={running} onClick={() => { invalidate(); try { deleteParentPreparation(profileId, draft.id, draft.revision); refresh(); display(null); setMessage('Brouillon supprimé de cet appareil. Un devoir déjà donné reste dans la liste de votre enfant.'); } catch (cause) { report(cause); } }}>Supprimer le brouillon</Button></div>
      {draft.versions.length > 0 && <details><summary className="cursor-pointer font-medium">Versions précédentes</summary><ul className="mt-3 space-y-2">{draft.versions.map(version => <li key={version.revision}><Button size="sm" disabled={dirty || running} onClick={() => action(() => restoreParentPreparationVersion(profileId, draft.id, draft.revision, version.revision), 'Version reprise en brouillon. Relisez-la de nouveau avant de donner le devoir.')}>Reprendre la version {version.revision}</Button></li>)}</ul></details>}
      {draft.publications.length > 0 && <div className="space-y-2"><p>Vous pouvez retirer un devoir tant que votre enfant ne l’a pas commencé. Votre brouillon reste ici.</p><Button disabled={dirty || running} onClick={() => action(() => withdrawParentPreparationPublication(profileId, draft.id, draft.revision), 'Le devoir n’est plus dans la liste de votre enfant. Le brouillon reste ici.')}>Retirer le dernier devoir non commencé</Button></div>}
    </Card>}
  </div>;
}
