'use client';

import { useEffect, useRef, useState } from 'react';
import { PROGRAMMING_ACTIVITIES } from '@/engines/programming';
import { createManualReviewPacket, prepareProviderInput, type PreparedInput } from '@/engines/delegation/contract';
import { DELEGATION_RISK_CASES, makeFictionalDelegationRequest } from '@/engines/delegation/corpus';
import { createDelegationLab, decideLabProposal, editLabCandidate, exportLabReport, restoreLabVersion, stageLabProposal, testLabCandidate, type LabDecision } from '@/engines/delegation/lab';
import { parseProviderReply, validateReplyForContract } from '@/engines/delegation/tools';
import type { DelegationRequest, HelpAction, HelpSituation } from '@/engines/delegation/types';
import { Button, ButtonLink, PageHeader } from '@/ui/kit';
import { BlockEditor, CONTROL } from '@/ui/programming/BlockEditor';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ParentClaudeClient, takeParentClaudePairing, CONNECTOR_MESSAGES, type ConnectorStatus } from './parentClaudeClient';
import { errorMessage } from '@/shared/errorMessage';
import { plural } from '../format';

const PANEL = 'min-w-0 space-y-4 rounded-2xl border-2 border-line bg-raised p-4 sm:p-6';
const SITUATIONS: [HelpSituation, string][] = [['project', 'Créer un projet'], ['learn', 'Apprendre'], ['correct', 'Comprendre une correction'], ['access', 'Accéder au contenu'], ['verify', 'Vérifier sa compréhension'], ['homework', 'Faire un devoir scolaire']];
const ACTIONS: [HelpAction, string][] = [['propose-program', 'Proposer une partie du programme'], ['rephrase', 'Reformuler'], ['hint', 'Donner un indice'], ['analogy', 'Donner une analogie'], ['explain-correction', 'Expliquer la correction'], ['transcribe', 'Transcrire fidèlement'], ['read', 'Lire fidèlement'], ['organize', 'Organiser le travail'], ['solve', 'Donner la réponse complète']];
const CHOICES = { accepted: 'Proposition gardée', adapted: 'Adaptation gardée', rejected: 'Proposition rejetée' };
const originLabel = (origin: string) => origin === 'fixture' ? 'Exemple préparé, sans IA' : origin === 'local-claude-code' ? 'Claude Code local · modèle demandé : Opus 5.5' : 'Réponse que vous avez copiée de Claude';
function prepareSafely(request: DelegationRequest): PreparedInput {
  try { return prepareProviderInput(request); }
  catch (error) { return { kind: 'refused', reason: errorMessage(error, 'Ce cas ne peut pas être préparé.') }; }
}

/** Fictional lab state only. Profile identity is observed solely to invalidate a pending run locally. */
export function DelegationLab() {
  const [lab, setLab] = useState(createDelegationLab);
  const [request, setRequest] = useState(makeFictionalDelegationRequest);
  const [packet, setPacket] = useState('');
  const [response, setResponse] = useState('');
  const [prediction, setPrediction] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [paired, setPaired] = useState(false);
  const [connectorStatus, setConnectorStatus] = useState<ConnectorStatus | null>(null);
  const [localWaiting, setLocalWaiting] = useState(false);
  const [appOrigin, setAppOrigin] = useState('http://localhost:3000');
  const client = useRef<ParentClaudeClient | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const epoch = useRef(0);
  const activity = PROGRAMMING_ACTIVITIES.find(a => a.id === lab.activityId)!;
  const currentRequest = { ...request, context: { ...request.context, program: lab.program }, binding: { ...request.binding, revision: lab.revision, versionId: `fictional-version-${lab.revision}` } };
  const prepared = prepareSafely(currentRequest);
  const canPropose = prepared.kind === 'ready' && prepared.input.contract.situation === 'project' && prepared.input.contract.action === 'propose-program';
  const cancelPending = () => {
    epoch.current++;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null; client.current?.stop(); setWaiting(false); setLocalWaiting(false);
  };
  useEffect(() => {
    setAppOrigin(window.location.origin);
    const pairing = takeParentClaudePairing(window.location, window.history);
    if (pairing) { client.current = new ParentClaudeClient(pairing); setPaired(true); }
    // Never transmit this identifier. A change of family context revokes pending work synchronously.
    const unsubscribe = useFamilyStore.subscribe((next, previous) => {
      if (next.activeProfileId !== previous.activeProfileId) {
        cancelPending(); setLab(old => ({ ...old, pending: null })); setPacket(''); setResponse('');
        setNotice('Vous avez changé d’enfant suivi. La réponse en cours a été écartée.');
      }
    });
    return () => { unsubscribe(); epoch.current++; if (timer.current !== null) clearTimeout(timer.current); client.current?.stop(); };
  }, []);
  const checkConnector = async () => {
    const transport = client.current;
    if (!transport) return;
    setError('');
    try {
      const status = await transport.status();
      if (client.current === transport) { setConnectorStatus(status); setNotice(status.status === 'ready' ? 'Le logiciel est prêt. Rien n’a encore été envoyé à Claude.' : CONNECTOR_MESSAGES[status.status]); }
    } catch (e) {
      if (client.current === transport) { setConnectorStatus(null); setError(CONNECTOR_MESSAGES[e instanceof Error ? e.message : ''] || CONNECTOR_MESSAGES.unavailable); }
    }
  };
  const requestClaude = async () => {
    const transport = client.current;
    if (!transport || !canPropose || connectorStatus?.status !== 'ready' || waiting) return;
    cancelPending(); setError(''); setNotice(''); setPacket(''); setResponse(''); setPrediction(''); setReason('');
    setLab(old => ({ ...old, pending: null })); setWaiting(true); setLocalWaiting(true);
    const token = epoch.current, revision = lab.revision;
    const sent = { ...currentRequest, binding: { ...currentRequest.binding, requestId: crypto.randomUUID() } };
    const result = await transport.run(sent);
    if (token !== epoch.current || client.current !== transport) return;
    setWaiting(false); setLocalWaiting(false);
    if (result.reply?.kind === 'program-proposal') {
      const proposal = result.reply;
      setLab(old => old.revision === revision ? stageLabProposal(old, proposal, 'local-claude-code', revision, { requestId: sent.binding.requestId, model: 'claude-opus-5-5' }) : old);
      setNotice('Proposition reçue. Écrivez ce qui va se passer selon vous, testez-la, puis décidez.');
    } else if (result.reply?.kind === 'clarification') setNotice(`Précision demandée : ${result.reply.question}`);
    else if (result.reply?.kind === 'refusal') setNotice(`Refus de la proposition : ${result.reply.reason}`);
    else if (result.reply?.kind === 'message') setNotice(result.reply.text);
    else setNotice(CONNECTOR_MESSAGES[result.status] || CONNECTOR_MESSAGES.invalid);
    if (result.status === 'quota' || result.status === 'expired') setConnectorStatus(old => old ? { ...old, status: result.status as 'quota' | 'expired', remainingCalls: 0 } : old);
    try {
      const status = await transport.status();
      if (token === epoch.current && client.current === transport) setConnectorStatus(status);
    } catch { if (token === epoch.current) setConnectorStatus(null); }
  };
  const run = (fn: () => void) => { setError(''); setNotice(''); try { fn(); } catch (e) { setError(errorMessage(e, 'Ce contenu ne peut pas être utilisé.')); } };
  const changeRequest = (next: DelegationRequest) => {
    cancelPending(); setRequest(next); setPacket(''); setResponse(''); setLab(old => ({ ...old, pending: null })); setPrediction(''); setReason(''); setError(''); setNotice('Vous avez modifié le cas. Préparez-le de nouveau avant d’importer une réponse.');
  };
  const loadFixture = (working: boolean, delay = false) => run(() => {
    if (!canPropose) return;
    cancelPending(); setPacket(''); setResponse(''); setPrediction(''); setReason('');
    const proposal = { kind: 'program-proposal' as const, program: structuredClone(working ? activity.exampleProgram : activity.starterProgram), explanation: working ? 'Trois cases vers l’est, un quart de tour à gauche, puis une case vers le nord.' : 'Cet exemple s’arrête après une seule case. Le test devrait montrer la différence avec le résultat attendu.', limitations: ['Exemple écrit d’avance pour cette grille inventée. Il ne vient pas d’une IA et ne pilote aucun vrai robot.'], testPlan: 'Comparer la position, l’orientation et la lumière avec le quai attendu.' };
    const token = epoch.current, revision = lab.revision;
    const receive = () => {
      if (token !== epoch.current) return;
      setWaiting(false); timer.current = null;
      setLab(old => old.revision === revision ? stageLabProposal(old, proposal, 'fixture', revision) : old);
    };
    setLab(old => ({ ...old, pending: null }));
    if (delay) { setWaiting(true); timer.current = setTimeout(receive, 1200); } else receive();
  });
  const decide = (choice: LabDecision['choice']) => run(() => {
    const next = decideLabProposal(lab, choice, reason);
    cancelPending(); setLab(next); setPacket(''); setResponse(''); setPrediction(''); setReason(''); setNotice(`${CHOICES[choice]}. Cette décision ne vaut que pour cet essai.`);
  });
  const restore = (version: number) => run(() => {
    const next = restoreLabVersion(lab, version);
    cancelPending(); setLab(next); setPacket(''); setResponse(''); setPrediction(''); setReason(''); setNotice(`Version ${version} reprise : elle devient la nouvelle version en cours.`);
  });
  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
    <PageHeader eyebrow="Laboratoire · exemple inventé" title="Examiner une proposition d’IA" lead="Entraînez-vous, sur un exemple inventé, à préparer une demande à une IA, à tester sa proposition, puis à décider vous-même." action={<ButtonLink href="/parents/labo" variant="secondary">Retour au laboratoire</ButtonLink>} />
    <div className="space-y-2 rounded-2xl border-2 border-accent bg-accent-soft p-5">
      <p className="font-semibold">Tout est inventé ici, et vous pouvez essayer sans relier Claude</p>
      <p>Cet essai ne change aucun projet de votre enfant et n’utilise aucune donnée de la famille. Il n’est pas enregistré : si vous quittez ou rechargez la page, il est perdu. Pour en garder une trace, téléchargez le compte rendu avant de partir. Il contient vos versions et vos décisions, mais ni la demande, ni la proposition en cours.</p>
      <p>Pour interroger Claude, vous avez deux possibilités : copier la demande vous-même dans Claude, ou passer par le logiciel Claude Code installé sur votre ordinateur (plus technique). Il faut alors un abonnement Claude Pro ou Max. Les clés API (un accès payé à l’usage) ne marchent pas ici. Pour ne rien payer en plus, désactivez les crédits supplémentaires dans votre compte Claude.</p>
    </div>
    <section className={PANEL} aria-labelledby="p4-context">
      <h2 id="p4-context" className="text-xl">1. Préparer le cas</h2>
      <p>{activity.instruction}</p>
      <p className="text-sm text-ink-soft">La scène, l’objectif et le programme sont inventés. L’intention et le résultat attendu font toujours partie de la demande. Cochez ce que vous voulez y ajouter.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">Intention<textarea className={CONTROL} rows={2} maxLength={1500} value={request.context.intent} onChange={e => changeRequest({ ...request, context: { ...request.context, intent: e.target.value } })} /></label>
        <label className="block">Résultat attendu<textarea className={CONTROL} rows={2} maxLength={1500} value={request.context.expected} onChange={e => changeRequest({ ...request, context: { ...request.context, expected: e.target.value } })} /></label>
      </div>
      <p className="text-sm text-ink-soft">Modifier ces phrases ne change pas l’exercice. Le test vérifie toujours la même chose : arriver au même quai, tourné vers le nord, lumière éteinte.</p>
      <fieldset className="space-y-2"><legend className="font-semibold">Faits à inclure</legend>{request.context.facts.map((item, i) => <label key={item.id} className="flex items-start gap-2"><input type="checkbox" checked={item.selected} onChange={e => changeRequest({ ...request, context: { ...request.context, facts: request.context.facts.map((f, j) => j === i ? { ...f, selected: e.target.checked } : f) } })} /><span>{item.text}</span></label>)}</fieldset>
      <fieldset className="space-y-2"><legend className="font-semibold">Hypothèses à inclure (à vérifier)</legend>{request.context.hypotheses.map((item, i) => <label key={item.id} className="flex items-start gap-2"><input type="checkbox" checked={item.selected} onChange={e => changeRequest({ ...request, context: { ...request.context, hypotheses: request.context.hypotheses.map((f, j) => j === i ? { ...f, selected: e.target.checked } : f) } })} /><span>{item.text}</span></label>)}</fieldset>
      <label className="flex items-start gap-2"><input type="checkbox" checked={request.context.shareProgram} onChange={e => changeRequest({ ...request, context: { ...request.context, shareProgram: e.target.checked } })} />Inclure le programme en cours</label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={request.context.unknowns.length > 0} onChange={e => changeRequest({ ...request, context: { ...request.context, unknowns: e.target.checked ? ['La direction d’arrivée reste à préciser.'] : [] } })} />Simuler une information manquante</label>
      <details className="rounded-xl border border-line p-3"><summary className="cursor-pointer font-semibold">Essayer une autre demande d’aide</summary><div className="mt-3 space-y-3">
        <p className="text-sm">Changez ces réglages pour voir quand l’aide est refusée, ou quand une précision est demandée. Ils n’autorisent rien pour les vrais devoirs de votre enfant.</p>
        <label className="block">Situation<select className={CONTROL} value={request.contract.situation} onChange={e => changeRequest({ ...request, contract: { ...request.contract, situation: e.target.value as HelpSituation } })}>{SITUATIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="block">Aide demandée<select className={CONTROL} value={request.contract.action} onChange={e => changeRequest({ ...request, contract: { ...request.contract, action: e.target.value as HelpAction } })}>{ACTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="block">Règle de l’école dans cet exemple<select className={CONTROL} value={request.contract.schoolPolicy} onChange={e => changeRequest({ ...request, contract: { ...request.contract, schoolPolicy: e.target.value as 'allowed' | 'organization-only' | 'unknown' } })}><option value="allowed">Aide permise</option><option value="organization-only">Organisation et accès seulement</option><option value="unknown">Règle inconnue</option></select></label>
        <label className="flex gap-2"><input type="checkbox" checked={request.contract.hasAttempt} onChange={e => changeRequest({ ...request, contract: { ...request.contract, hasAttempt: e.target.checked } })} />L’élève a déjà fait un essai</label>
        <label className="flex gap-2"><input type="checkbox" checked={request.contract.correctionVerified} onChange={e => changeRequest({ ...request, contract: { ...request.contract, correctionVerified: e.target.checked } })} />La correction a été vérifiée</label>
        <label className="flex gap-2"><input type="checkbox" checked={request.context.shareSourceText} onChange={e => changeRequest({ ...request, context: { ...request.context, sourceText: 'Cap avance de trois cases vers l’est.', shareSourceText: e.target.checked } })} />Inclure le texte fictif : « Cap avance de trois cases vers l’est. »</label>
      </div></details>
      {prepared.kind !== 'ready' ? <p role="status" className="rounded-xl bg-surface p-3">{prepared.kind === 'refused' ? `Aide refusée : ${prepared.reason}` : `Précision nécessaire : ${prepared.question}`}</p> : <>
        <details><summary className="cursor-pointer">Voir exactement les données préparées</summary><pre data-testid="provider-projection" className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface p-3 text-xs">{JSON.stringify({ ...prepared.input, tools: [] }, null, 2)}</pre></details>
        <Button onClick={() => run(() => { cancelPending(); setLab(old => ({ ...old, pending: null })); setResponse(''); setPacket(createManualReviewPacket(prepared.input)); setNotice('Cas prêt. Relisez-le puis copiez-le vous-même dans Claude.'); })}>Préparer le cas fictif pour Claude</Button>
      </>}
      {packet && <div className="space-y-3"><label className="block">Texte à copier dans Claude<textarea className={`${CONTROL} font-mono text-xs`} readOnly rows={8} value={packet} onFocus={e => e.target.select()} /></label><p className="text-sm">Relisez ce texte avant de le copier dans Claude. N’y ajoutez aucune information sur un enfant. Claude répondra par un bloc technique (du JSON), écrit entre accolades. Copiez seulement ce bloc, de la première à la dernière accolade.</p></div>}
    </section>
    <section className={PANEL} aria-labelledby="p4-connector">
      <h2 id="p4-connector" className="text-xl">Claude Code sur mon ordinateur</h2>
      <p>Le bouton « Préparer avec mon Claude » envoie à Claude seulement le cas fictif préparé. La réponse de Claude s’affiche ici, et vous décidez quoi en faire. Aucun projet de votre enfant n’est ouvert.</p>
      <details><summary className="cursor-pointer font-semibold">Relier Claude Code (pour les personnes à l’aise avec l’informatique)</summary><div className="mt-3 space-y-3">
        <p>Sur votre ordinateur personnel, connectez le logiciel officiel Claude Code à votre abonnement avec <code>claude auth login</code>. Dans Claude → Settings → Usage, désactivez les crédits supplémentaires.</p>
        <p>Depuis le dossier Précepteur, lancez cette commande, puis ouvrez le lien privé affiché dans le terminal. En la lançant, vous confirmez avoir désactivé les crédits supplémentaires. Elle ne change rien dans votre compte.</p>
        <pre className="overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface p-3 text-sm">{`npm run parent:claude -- --origin ${appOrigin} --included-usage-only`}</pre>
        <p className="text-sm">La liaison reste sur cet ordinateur. Le navigateur peut demander l’accès au réseau local : acceptez. Le lien ne marche que 30 minutes et dans cet onglet ; ne le partagez pas. Si vous rechargez la page, rouvrez le lien affiché dans le terminal. N’utilisez pas un ordinateur géré par votre travail ou par une école.</p>
      </div></details>
      <p>{paired ? 'Lien reçu. Vérifiez la liaison avant la première demande.' : 'Claude Code n’est pas encore relié. Pour commencer, ouvrez le lien affiché dans votre terminal.'}</p>
      {paired && <div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={waiting} onClick={() => void checkConnector()}>Vérifier la liaison</Button><Button variant="ghost" onClick={() => { cancelPending(); client.current = null; setPaired(false); setConnectorStatus(null); setNotice('La liaison est fermée dans cet onglet.'); }}>Fermer la liaison</Button></div>}
      {connectorStatus && <p role="status">Modèle demandé : Opus 5.5 · {connectorStatus.remainingCalls} {plural(connectorStatus.remainingCalls, 'demande restante', 'demandes restantes')} pour cet essai (6 au plus). {connectorStatus.status === 'ready' ? 'Prêt.' : CONNECTOR_MESSAGES[connectorStatus.status]}</p>}
      <p className="text-sm">Ces demandes comptent aussi dans la limite d’utilisation de votre abonnement Claude. Une réponse prend deux minutes au plus, et une demande n’est jamais relancée toute seule. Si vous arrêtez l’essai, la réponse est ignorée, mais la demande déjà envoyée peut être comptée.</p>
      <Button disabled={!paired || connectorStatus?.status !== 'ready' || !canPropose || waiting} onClick={() => void requestClaude()}>Préparer avec mon Claude</Button>
    </section>
    <section className={PANEL} aria-labelledby="p4-proposal">
      <h2 id="p4-proposal" className="text-xl">2. Examiner une proposition</h2>
      <div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={!canPropose || waiting} onClick={() => loadFixture(true)}>Charger un exemple préparé</Button><Button variant="secondary" disabled={!canPropose || waiting} onClick={() => loadFixture(false)}>Charger un exemple à corriger</Button><Button variant="ghost" disabled={!canPropose || waiting} onClick={() => loadFixture(true, true)}>Simuler une réponse lente</Button></div>
      {waiting && <div role="status" className="flex flex-wrap items-center gap-3"><span>{localWaiting ? 'Claude prépare une proposition pour le cas fictif…' : 'La réponse inventée arrive…'}</span><Button variant="secondary" onClick={() => { cancelPending(); setNotice('Essai arrêté. Si une réponse arrive, elle sera ignorée.'); }}>Arrêter l’essai</Button></div>}
      {packet && <div className="space-y-3"><label className="block">Réponse JSON copiée de Claude<textarea className={`${CONTROL} font-mono text-xs`} rows={6} maxLength={6000} value={response} onChange={e => setResponse(e.target.value)} /></label><Button disabled={!response.trim() || waiting} onClick={() => run(() => {
        if (prepared.kind !== 'ready') throw new Error('Préparez à nouveau ce cas.');
        let raw: unknown; try { raw = JSON.parse(response); } catch { throw new Error('Réponse JSON illisible. Copiez seulement le bloc entre accolades, de la première à la dernière.'); }
        const reply = parseProviderReply(raw); validateReplyForContract(reply, prepared.input);
        if (reply.kind === 'refusal' || reply.kind === 'clarification') { setLab(old => ({ ...old, pending: null })); setNotice(reply.kind === 'refusal' ? `Refus de la proposition : ${reply.reason}` : `Précision demandée : ${reply.question}`); return; }
        if (reply.kind !== 'program-proposal') throw new Error('Cette page importe seulement une proposition de programme, une question ou un refus. Demandez à Claude de répondre au texte copié.');
        cancelPending(); setLab(stageLabProposal(lab, reply, 'manual-claude')); setPrediction(''); setReason('');
      })}>Importer pour examen</Button></div>}
      <details><summary className="cursor-pointer">Programme en cours · version {lab.versions.at(-1)!.number}</summary><pre data-testid="current-program" className="overflow-auto whitespace-pre-wrap break-all p-3 text-xs">{JSON.stringify(lab.program, null, 2)}</pre></details>
      {lab.pending ? <div className="space-y-4 border-t border-line pt-4">
        <p className="font-semibold">{originLabel(lab.pending.origin)}</p><p>{lab.pending.proposal.explanation}</p>
        <div><p className="font-semibold">Limites annoncées</p><ul className="list-disc space-y-1 pl-5">{lab.pending.proposal.limitations.map((item, i) => <li key={i} className="break-words">{item}</li>)}</ul></div>
        <p className="break-words">Test proposé : {lab.pending.proposal.testPlan}</p>
        <p>Lisez vous-même la réponse. La vérification automatique ne repère pas toutes les erreurs, ni une flatterie, ni un conseil dangereux.</p>
        <details><summary className="cursor-pointer">Proposition d’origine, avant adaptation</summary><pre className="overflow-auto whitespace-pre-wrap break-all p-3 text-xs">{JSON.stringify(lab.pending.proposal.program, null, 2)}</pre></details>
        <h3 className="font-semibold">Instructions à tester (vous pouvez les modifier)</h3>
        <BlockEditor program={lab.pending.candidate} allowedOps={activity.allowedOps} currentBlockId={null} disabled={false} onChange={program => run(() => { setLab(editLabCandidate(lab, program)); })} />
        <label className="block">Prédiction avant le test<textarea className={CONTROL} maxLength={500} rows={2} value={prediction} onChange={e => { setPrediction(e.target.value); setLab(old => old.pending ? { ...old, pending: { ...old.pending, test: null } } : old); }} /></label>
        <Button disabled={!prediction.trim()} onClick={() => run(() => setLab(testLabCandidate(lab, prediction)))}>Tester cette proposition</Button>
        {lab.pending.test && <div role="status" data-testid="proposal-test" className="space-y-2 rounded-xl bg-surface p-4"><p className="font-semibold">{lab.pending.test.success ? 'Objectif atteint sur cette grille inventée' : 'Objectif non atteint sur cette grille inventée'}</p><p>Attendu : {lab.pending.test.expected}</p><p>Observé : {lab.pending.test.observed}</p><p>{lab.pending.test.steps} étapes exécutées · {lab.pending.test.engineVersion}</p>{lab.pending.test.errors.map((item, i) => <p key={i}>{item}</p>)}<p className="text-sm">Ce test vérifie le programme dans cette scène. Il ne prouve ni la compréhension de l’enfant, ni le bon fonctionnement d’un robot réel.</p></div>}
        <h3 className="font-semibold">3. Décider et expliquer</h3>
        <label className="block">Raison de ma décision<textarea className={CONTROL} maxLength={1500} rows={2} value={reason} onChange={e => setReason(e.target.value)} /></label>
        <div className="flex flex-wrap gap-2"><Button disabled={!reason.trim() || !lab.pending.test} onClick={() => decide('accepted')}>Garder la proposition</Button><Button variant="secondary" disabled={!reason.trim() || !lab.pending.test} onClick={() => decide('adapted')}>Garder mon adaptation</Button><Button variant="secondary" disabled={!reason.trim()} onClick={() => decide('rejected')}>Rejeter et garder ma solution</Button></div>
      </div> : <p>Aucune proposition à examiner pour l’instant. Chargez un exemple ci-dessus. Votre programme n’a pas changé.</p>}
    </section>
    {error && <p role="alert" className="break-words rounded-xl border-2 border-wax p-4">{error}</p>}
    <p role="status" aria-live="polite" className="break-words">{notice}</p>
    <section className={PANEL} aria-labelledby="p4-history"><h2 id="p4-history" className="text-xl">Versions et décisions de cet essai</h2><p>Cet essai garde 20 versions et 20 décisions au plus. Il ne compte pas dans le suivi de votre enfant.</p>
      <ul className="space-y-2">{lab.versions.map(version => <li key={version.number} className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words">Version {version.number} · {version.reason}</span><Button variant="ghost" size="sm" onClick={() => restore(version.number)}>Reprendre la version {version.number}</Button></li>)}</ul>
      {lab.decisions.length ? <ol className="space-y-3">{lab.decisions.map((decision, i) => <li key={i} className="space-y-1 rounded-xl bg-surface p-3"><p className="font-semibold">{CHOICES[decision.choice]} · {originLabel(decision.origin)}</p><p className="break-words">{decision.reason}</p><details><summary className="cursor-pointer">Relire la proposition reçue</summary><p>{decision.proposal.explanation}</p><pre className="overflow-auto whitespace-pre-wrap break-all p-3 text-xs">{JSON.stringify(decision.proposal, null, 2)}</pre></details><p>Version de départ : {decision.sourceVersion} · version gardée : {decision.version}</p><p>{decision.test ? `Test : objectif ${decision.test.success ? 'atteint' : 'non atteint'}. ${decision.test.observed}` : 'Vous avez rejeté cette proposition sans la tester.'}</p></li>)}</ol> : <p>Aucune décision enregistrée.</p>}
      <Button variant="secondary" onClick={() => run(() => {
        const blob = new Blob([exportLabReport(lab)], { type: 'application/json' }); const url = URL.createObjectURL(blob);
        const link = document.createElement('a'); link.href = url; link.download = 'precepteur-p4-essai-fictif.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice('Compte rendu téléchargé. Relisez vos textes avant de le partager. Il ne prouve pas que Claude répond bien.');
      })}>Télécharger le compte rendu</Button>
    </section>
    <details className={PANEL}><summary className="cursor-pointer font-semibold">Pourquoi cet essai n’est pas proposé aux enfants</summary><p>Il reste trois choses à faire avant. Il faut faire relire les réponses par un enseignant, évaluer une vraie IA, et écrire les règles sur les données et l’accès. Le code parent protège seulement cet appareil : il ne prouve pas au serveur qui vous êtes.</p><p>Les essais automatiques couvrent 19 demandes d’aide et les {DELEGATION_RISK_CASES.length} risques ci-dessous. Ils ne remplacent pas la relecture des réponses.</p><ul className="list-disc space-y-1 pl-5">{DELEGATION_RISK_CASES.map(item => <li key={item.id}>{item.label}</li>)}</ul></details>
  </div>;
}
