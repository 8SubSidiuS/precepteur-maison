'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ENGINE_VERSION, createExecution, evaluateGoal, getProgrammingActivity, stepExecution, validateProgram, validateScene, type Execution, type Program } from '@/engines/programming';
import { getCompetency } from '@/engines/learning/competencies';
import { addContribution, createVersion, exportProject, getProject, recordObservation, recordTrial, restoreVersion, type ProjectRecord, type ProjectDraft, type TrialInput } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ProjectReturnLink, ProjectUnavailable } from '@/ui/programming/ProjectReturnLink';
import { Button, ButtonLink, ReadAloudButton } from '@/ui/kit';
import { BlockEditor, CONTROL, type ProgramEditorIntent } from './BlockEditor';
import { ExpressionField } from './ExpressionField';
import { SimulationBoard } from './SimulationBoard';
import { useProjectDraft } from './useProjectDraft';
import { downloadProject } from './files';
import { ObservationsList } from './ProjectObservations';
import { describeProgram } from './editing';
import { projectEchoPrompt } from './echo-text';
import { EtudeEsquisse } from '@/ui/hors-piste/EtudeEsquisse';
import { CroquisVue } from '@/ui/hors-piste/Croquis';
import { projectPath } from './projectPath';
import { SelectedProgramReviewPanel, emptySelectedProgramPanel } from './SelectedProgramReviewPanel';
import { useSelectedProgramReview, type SelectedProgramHost, type SelectedProgramHostSnapshot, type SelectedProgramPanel } from './useSelectedProgramReview';
import { SelectedProgramProviderReviewPanel, emptyProviderProgramForm } from './SelectedProgramProviderReviewPanel';
import { useSelectedProgramProviderReview, type ProviderProgramHost, type ProviderProgramForm } from './useSelectedProgramProviderReview';
import type { SyncFamilyMember, SyncStatus } from '@/ui/sync/client';
import { errorMessage } from '@/shared/errorMessage';

const PATH = '/hors-piste/studio/programmer';
export function ProjectWorkspace({ projectId }: { projectId: string }) {
  const owner = useFamilyStore(s => s.activeProfileId);
  const [loaded, setLoaded] = useState<{ owner: string; id: string; project: ProjectRecord | null; error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    if (!owner) return;
    void getProject(owner, projectId).then(project => { if (alive) setLoaded({ owner, id: projectId, project, error: project ? '' : 'Ce projet n’est pas dans ton profil. Il a peut-être été supprimé.' }); }, () => {
      if (alive) setLoaded({ owner, id: projectId, project: null, error: 'Le projet n’a pas pu s’ouvrir. Ta dernière sauvegarde est gardée. Recharge la page pour réessayer.' });
    });
    return () => { alive = false; };
  }, [owner, projectId]);
  if (!owner) return <p>Choisis un profil pour retrouver ses projets.</p>;
  if (!loaded || loaded.owner !== owner || loaded.id !== projectId) return <p role="status">Ouverture du projet…</p>;
  if (!loaded.project) return <ProjectUnavailable projectId={projectId} href={PATH} title="Mes projets" error={loaded.error} />;
  if (loaded.project.kind) return <div className="space-y-4">
    <ProjectReturnLink projectId={projectId} href={PATH}>Mes projets</ProjectReturnLink>
    <h1 className="font-display text-2xl">{loaded.project.title}</h1>
    <ButtonLink href={projectPath(loaded.project)}>{loaded.project.kind === 'journey' ? 'Ouvrir cette curiosité ou ce projet' : loaded.project.kind === 'hardware' ? 'Ouvrir cet atelier micro:bit' : 'Ouvrir ce laboratoire de données'}</ButtonLink>
  </div>;
  return <Workspace key={`${owner}:${projectId}`} initial={loaded.project} />;
}

function Workspace({ initial }: { initial: ProjectRecord }) {
  const { record, draft, edit, transact, flush, beginFence, status, error, conflict } = useProjectDraft(initial);
  const activity = getProgrammingActivity(initial.activityId);
  const [execution, setExecutionState] = useState<Execution | null>(() => initial.draft.program && initial.draft.scene ? createExecution(initial.draft.program, initial.draft.scene) : null);
  const [pendingTrial, setPendingTrialState] = useState<TrialInput | null>(null);
  const [trialError, setTrialError] = useState(''), [trialRetry, setTrialRetry] = useState(0);
  const [running, setRunningState] = useState(false), [busy, setBusyState] = useState(false), [note, setNote] = useState('');
  const [hint, setHint] = useState(-1), [undo, setUndo] = useState<Program[]>([]), [redo, setRedo] = useState<Program[]>([]);
  const [exportAll, setExportAll] = useState(true), [includeObservations, setIncludeObservations] = useState(true);
  const comparison = draft.comparison ?? '';
  const contributionKind = draft.contributionDraft?.kind ?? 'child';
  const contributionText = draft.contributionDraft?.text ?? '';
  const runVersion = useRef<string | null>(null), trialSaved = useRef(false), alive = useRef(true);
  const executionRef = useRef(execution), trialRef = useRef(pendingTrial), busyCount = useRef(0);
  const confirmedTrialVersions = useRef(new Set(initial.trials.map(trial => trial.versionId)));
  const simulationTimer = useRef<number | undefined>(undefined), simulationGeneration = useRef(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewForm, setReviewForm] = useState(() => ({ panel: emptySelectedProgramPanel(), childKey: '' }));
  const recipientEpoch = useRef(0), availableRecipients = useRef<readonly SyncFamilyMember[]>([]);
  const [providerOpen, setProviderOpen] = useState<object | null>(null), [providerForm, setProviderForm] = useState(emptyProviderProgramForm);
  const [providerEditorPending, setProviderEditorPending] = useState(false);
  const providerPanelToken = useRef<object | null>(null);
  const providerLocal = useRef({ epoch: 0, formEpoch: 0, form: providerForm, pendingFields: new Set<object>() });
  const providerListeners = useRef(new Set<() => void>());
  const providerIntent = useCallback(() => { providerLocal.current.epoch++; for (const notify of providerListeners.current) notify(); }, []);
  const editorIntent = useCallback<ProgramEditorIntent>((token, pending) => {
    const fields = providerLocal.current.pendingFields;
    if (!pending && !fields.has(token)) return;
    if (pending) {
      fields.add(token);
      providerIntent(); // Retire the old choice before the field's first setter/commit.
    } else {
      fields.delete(token);
      // Model/display agreement ends a pending edit; it is not a new edit intent.
      for (const notify of providerListeners.current) notify();
    }
    setProviderEditorPending(fields.size > 0);
  }, [providerIntent]);
  const hostListeners = useRef(new Set<() => void>());
  const hostSnapshot = useRef<SelectedProgramHostSnapshot>({ projectId: initial.id, busy: false, pendingTrial: false, running: false,
    recipient: null, panel: { epoch: 0, value: reviewForm.panel } });
  const publishHost = useCallback((patch: Partial<SelectedProgramHostSnapshot>) => {
    hostSnapshot.current = { ...hostSnapshot.current, ...patch };
    for (const notify of hostListeners.current) notify();
    for (const notify of providerListeners.current) notify();
  }, []);
  const syncPendingTrial = useCallback(() => {
    const terminal = executionRef.current && ['completed', 'error'].includes(executionRef.current.status);
    publishHost({ pendingTrial: !!trialRef.current || !!(terminal && runVersion.current && !confirmedTrialVersions.current.has(runVersion.current)) });
  }, [publishHost]);
  const setExecution = useCallback((next: Execution | null) => {
    executionRef.current = next; syncPendingTrial(); setExecutionState(next);
  }, [syncPendingTrial]);
  const setPendingTrial = useCallback((next: TrialInput | null) => {
    trialRef.current = next; syncPendingTrial(); setPendingTrialState(next);
  }, [syncPendingTrial]);
  const setRunning = useCallback((next: boolean) => {
    simulationGeneration.current += 1;
    window.clearTimeout(simulationTimer.current); simulationTimer.current = undefined;
    publishHost({ running: next }); syncPendingTrial(); setRunningState(next);
  }, [publishHost, syncPendingTrial]);
  const [host] = useState<SelectedProgramHost>(() => ({
    read: () => hostSnapshot.current,
    subscribe(notify) { hostListeners.current.add(notify); return () => { hostListeners.current.delete(notify); }; },
    // Pause the actual timer, preserving runVersion and all terminal/unsaved trial work.
    stop: () => setRunning(false),
  }));
  const transport = useCallback((request: Request) => fetch(request), []);
  const selectedReview = useSelectedProgramReview({ beginFence, host, transport });
  const [providerHost] = useState<ProviderProgramHost>(() => ({
    read: () => ({ projectId: initial.id, busy: hostSnapshot.current.busy, pendingTrial: hostSnapshot.current.pendingTrial,
      running: hostSnapshot.current.running, pendingEditor: providerLocal.current.pendingFields.size > 0,
      epoch: providerLocal.current.epoch, form: { epoch: providerLocal.current.formEpoch, value: providerLocal.current.form } }),
    subscribe(notify) { providerListeners.current.add(notify); return () => { providerListeners.current.delete(notify); }; },
    stop: () => setRunning(false),
  }));
  const providerReview = useSelectedProgramProviderReview({ beginFence, host: providerHost, transport });
  const changeProviderForm = useCallback((update: (current: ProviderProgramForm) => ProviderProgramForm) => {
    const next = update(providerLocal.current.form); providerLocal.current.form = next; providerLocal.current.formEpoch++;
    providerIntent(); setProviderForm(next);
  }, [providerIntent]);
  const chooseRecipient = useCallback((childKey: string) => {
    const member = availableRecipients.current.find(value => value.key === childKey);
    const recipient = member ? { profileId: initial.ownerId, childKey: member.key, explicit: true as const, epoch: ++recipientEpoch.current } : null;
    if (!member) recipientEpoch.current += 1;
    publishHost({ recipient });
    setReviewForm({ panel: hostSnapshot.current.panel.value, childKey: recipient?.childKey ?? '' });
  }, [initial.ownerId, publishHost]);
  const receiveAvailability = useCallback((next: SyncStatus | null, members: readonly SyncFamilyMember[] | null) => {
    availableRecipients.current = next?.reachable && next.enabled && next.paired && !next.formerParent && next.deviceId
      ? members?.filter(member => next.childKeys.includes(member.key)) ?? [] : [];
    // Refresh is explicit: its null observation closes any old choice before IO.
    chooseRecipient('');
  }, [chooseRecipient]);
  const changeReviewPanel = useCallback((update: (current: SelectedProgramPanel) => SelectedProgramPanel) => {
    const before = hostSnapshot.current.panel, panel = update(before.value);
    publishHost({ panel: { epoch: before.epoch + 1, value: panel } });
    setReviewForm({ panel, childKey: hostSnapshot.current.recipient?.childKey ?? '' });
  }, [publishHost]);
  const workspace = useRef<HTMLDivElement>(null), actionFocus = useRef<HTMLButtonElement | null>(null);
  const pauseButton = useRef<HTMLButtonElement>(null), retryTrialButton = useRef<HTMLButtonElement>(null);
  const canWrite = () => alive.current && useFamilyStore.getState().activeProfileId === initial.ownerId;
  useEffect(() => { alive.current = true; return () => {
    alive.current = false; simulationGeneration.current += 1; window.clearTimeout(simulationTimer.current);
  }; }, []);
  const rememberAction = () => {
    const active = document.activeElement;
    actionFocus.current = active instanceof HTMLButtonElement && workspace.current?.contains(active) ? active : null;
  };
  const perform = async (operation: () => Promise<void>) => {
    rememberAction();
    busyCount.current += 1; publishHost({ busy: true }); setBusyState(true); setNote('');
    try { await operation(); } catch (e) { if (canWrite()) setNote(errorMessage(e, 'Ta dernière action n’a pas été enregistrée. Réessaie.')); }
    finally { busyCount.current -= 1; publishHost({ busy: busyCount.current > 0 }); if (canWrite()) setBusyState(busyCount.current > 0); }
  };
  const patch = (p: Partial<ProjectDraft>) => { providerIntent(); edit(current => ({ ...current, ...p })); };
  const addAid = (aid: string) => [...new Set([...draft.aids, aid])].slice(0, 30);
  const setProgram = (program: Program, history = true) => {
    const validated = validateProgram(program);
    if (!validated.valid) { setNote(validated.error.message); return; }
    providerIntent();
    if (history && draft.program) { setUndo(previous => [...previous, draft.program!].slice(-50)); setRedo([]); }
    setRunning(false); runVersion.current = null; trialSaved.current = false;
    patch({ program, nextAction: 'Prévoir puis essayer ce programme' });
    if (draft.scene) setExecution(createExecution(program, draft.scene));
    setNote('');
  };
  const reset = () => {
    providerIntent();
    setRunning(false); runVersion.current = null; trialSaved.current = false;
    if (draft.program && draft.scene) setExecution(createExecution(draft.program, draft.scene));
  };
  const start = (continuous: boolean) => void perform(async () => {
    if (!draft.program || !draft.scene) return;
    if (!draft.brief.destination || !draft.brief.constraint || !draft.brief.success) { setNote(`Retourne d’abord dans « Ma mission ». Choisis ${moving ? 'le quai' : 'la case de la lumière'}, la règle et la façon de vérifier.`); return; }
    if (!validateProgram(draft.program).valid || !validateScene(draft.scene).valid) { setNote('Il y a une erreur dans une instruction. Vérifie les nombres de tes blocs, puis réessaie.'); return; }
    await flush();
    const frozen = await transact(current => createVersion(current.ownerId, current.id, 'Programme avant l’essai', current.revision));
    if (!canWrite()) return;
    runVersion.current = frozen.currentVersionId; trialSaved.current = false;
    const first = createExecution(frozen.draft.program!, frozen.draft.scene!);
    setExecution(continuous ? first : stepExecution(first)); setRunning(continuous);
  });
  useEffect(() => {
    if (!running || !execution || execution.status === 'completed' || execution.status === 'error') return;
    const generation = simulationGeneration.current, expected = execution;
    const timer = window.setTimeout(() => {
      if (generation !== simulationGeneration.current || !hostSnapshot.current.running || executionRef.current !== expected || !canWrite()) return;
      simulationTimer.current = undefined; setExecution(stepExecution(expected));
    }, 100);
    simulationTimer.current = timer;
    return () => { window.clearTimeout(timer); if (simulationTimer.current === timer) simulationTimer.current = undefined; };
  }, [running, execution, setExecution]);
  useEffect(() => {
    if (!execution || !['completed', 'error'].includes(execution.status)) return;
    setRunning(false);
    if (!runVersion.current || trialSaved.current) return;
    trialSaved.current = true;
    const versionId = runVersion.current, goal = evaluateGoal(execution);
    setPendingTrial({
      versionId, prediction: record.versions.find(v => v.id === versionId)?.draft.prediction ?? '', expected: goal.expected,
      observed: { state: execution.state, steps: execution.steps, signalChanges: execution.signalChanges, status: execution.status },
      engineVersion: ENGINE_VERSION, errors: execution.error ? [execution.error.message] : goal.differences,
    });
  }, [execution, record.versions]);
  useEffect(() => {
    if (!pendingTrial) return;
    setTrialError('');
    void transact(current => recordTrial(current.ownerId, current.id, pendingTrial, current.revision)).then(confirmed => {
      for (const trial of confirmed.trials) confirmedTrialVersions.current.add(trial.versionId);
      if (alive.current) { setPendingTrial(null); setTrialError(''); }
    }).catch(() => { if (alive.current) setTrialError('Cet essai n’est pas encore enregistré. Garde cette page ouverte et réessaie. Tes autres essais sont gardés.'); });
  }, [pendingTrial, trialRetry, transact]);
  useEffect(() => {
    if (!pendingTrial) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pendingTrial]);
  const observe = async (taskType: 'explanation' | 'comparison', text: string, competenceId: string) => {
    if (!text.trim()) { setNote('Écris ou dicte d’abord quelques mots.'); return; }
    await flush();
    const frozen = await transact(current => createVersion(current.ownerId, current.id, taskType === 'comparison' ? 'Comparaison de solutions' : 'Mon explication', current.revision));
    await transact(current => recordObservation(current.ownerId, current.id, {
      versionId: frozen.currentVersionId, competenceId, context: draft.entrySource, taskType,
      result: `Compréhension non évaluée. ${text}`, aids: draft.aids, author: 'child',
    }, current.revision));
    if (canWrite()) setNote('Ton explication est gardée. Ta famille peut la lire. Ce n’est pas une note.');
  };
  const ready = draft.program && draft.scene && activity && initial.contentVersion === String(activity.contentVersion);
  const phase = ['mission', 'program', 'review'].includes(draft.phase) ? draft.phase : 'mission';
  const frozenRun = execution && runVersion.current && !['completed', 'error'].includes(execution.status);
  const terminal = execution && (execution.status === 'completed' || execution.status === 'error');
  const moving = activity?.allowedOps.includes('move');
  const requirements = moving ? [
    draft.scene?.obstacles.length ? 'Rester dans la grille et contourner les rochers' : 'Rester dans la grille',
    'Vérifier le sens de chaque déplacement',
  ] : ['Laisser la lumière sur place', 'Éteindre la lumière après chaque éclat'];
  const checks = moving ? ['Comparer l’arrivée au but', 'Vérifier le trajet bloc par bloc']
    : ['Compter les éclats', 'Vérifier le compteur après chaque éclat'];
  const goal = execution ? evaluateGoal(execution) : null;
  useEffect(() => {
    const target = actionFocus.current;
    if (!target) return;
    const active = document.activeElement;
    if (!canWrite() || !target.isConnected || (active && active !== document.body && active !== target && active !== pauseButton.current && active !== retryTrialButton.current)) {
      actionFocus.current = null; return;
    }
    if (busy) return;
    if (running) { if (active !== pauseButton.current) pauseButton.current?.focus(); return; }
    if (pendingTrial) { if (trialError && active !== retryTrialButton.current) retryTrialButton.current?.focus(); return; }
    // Le premier rendu terminal précède la mise en attente de l'essai : attendre
    // aussi sa confirmation avant de rendre utilisable le contrôle d'origine.
    if (terminal && runVersion.current && !record.trials.some(trial => trial.versionId === runVersion.current)) return;
    actionFocus.current = null;
    if (!target.disabled && active !== target) target.focus();
  });
  const tabs = [{ id: 'mission', label: 'Ma mission' }, { id: 'program', label: 'Mon programme' }, { id: 'review', label: 'Mes essais' }];
  const exportFile = async () => {
    await flush();
    const current = await getProject(initial.ownerId, initial.id);
    if (!current) return;
    const ids = exportAll ? current.versions.map(v => v.id) : [current.currentVersionId];
    const contents = await exportProject(initial.ownerId, initial.id, { versionIds: ids, trialIds: current.trials.filter(t => ids.includes(t.versionId)).map(t => t.id), observationIds: includeObservations ? current.observations.filter(o => ids.includes(o.versionId)).map(o => o.id) : [], contributionIds: current.contributions.map(c => c.id) });
    if (canWrite()) downloadProject(contents, current.title);
  };
  return <div ref={workspace} className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ProjectReturnLink projectId={initial.id} href={PATH} variant="ghost" size="sm" onNavigate={() => providerReview.leave()}>Mes projets</ProjectReturnLink>
      <p role="status" className="text-xs text-ink-soft">{pendingTrial ? 'Ton essai n’est pas encore enregistré' : status === 'saved' ? 'Enregistré sur cet appareil' : status === 'saving' ? 'Enregistrement en cours…' : status === 'error' ? 'Tes derniers changements ne sont pas enregistrés. Ta dernière sauvegarde est gardée.' : 'Enregistrement dans un instant…'}</p>
    </div>
    {record.importedFromFile && <p className="text-sm text-ink-soft">Ce projet vient d’un fichier. Les essais déjà faits ne comptent pas dans tes progrès. Les tiens seront notés à part.</p>}
    <header className="space-y-0.5">
      <h1 className="font-display text-2xl font-bold text-ink">{record.title}</h1>
      <p className="text-sm text-ink-soft">{activity?.instruction ?? 'Une création gardée dans ton carnet.'}</p>
    </header>
    {trialError && <div role="alert" className="rounded-xl border-2 border-buoy p-3"><p>{trialError}</p><Button ref={retryTrialButton} onClick={() => setTrialRetry(n => n + 1)}>Réessayer cet essai</Button></div>}
    {error && <div role="alert" className="rounded-xl border-2 border-buoy p-3"><p>{error}</p>{!conflict && <><p>Garde cette page ouverte et réessaie. Dans « Mes projets », tu peux télécharger ta dernière sauvegarde.</p><Button onClick={() => void flush().catch(() => undefined)}>Réessayer l’enregistrement</Button></>}</div>}
    {!ready ? <div className="space-y-3"><p>{record.status === 'historical' ? 'C’est une ancienne création. Elle n’a pas de programme à lancer.' : 'Ce projet ne peut plus s’ouvrir dans cette version de l’application. Ton travail est gardé. Tu peux en télécharger une copie plus bas.'}</p>
      {draft.historical && <EtudeEsquisse atelier={record.activityId} variante={draft.historical.selectedSketch}
        poussee={draft.historical.actions.includes('PUSH_CURSOR_EXTREME')} className="max-w-md" />}
      <p className="whitespace-pre-wrap break-words">{draft.historical?.projectTextFr ?? draft.historical?.brief}</p>
      {draft.historical?.reviewedChoicesFr?.length ? (
        <section className="space-y-1">
          <h2 className="font-semibold">Les détails retenus</h2>
          <ul className="list-disc space-y-1 pl-5">
            {draft.historical.reviewedChoicesFr.map((detail, index) => <li key={index} className="whitespace-pre-wrap break-words">{detail}</li>)}
          </ul>
        </section>
      ) : null}
      {draft.historical?.adaptationReelFr && <section className="space-y-1">
        <h2 className="font-semibold">Ce que j’ai changé après l’essai</h2>
        <p className="whitespace-pre-wrap break-words">{draft.historical.adaptationReelFr}</p>
      </section>}
      {draft.historical?.rejectedDetailFr && <section className="space-y-1">
        <h2 className="font-semibold">Le détail que j’ai écarté</h2>
        <p className="whitespace-pre-wrap break-words">{draft.historical.rejectedDetailFr}</p>
      </section>}
      {draft.historical?.croquis?.length ? <CroquisVue traits={draft.historical.croquis} className="max-w-md" /> : null}
      {draft.historical?.projectTextFr !== undefined ? (
        <details className="space-y-2">
          <summary className="tap flex min-h-11 cursor-pointer items-center">Voir l’ancien texte</summary>
          <p className="whitespace-pre-wrap break-words">{draft.historical.concept}</p>
        </details>
      ) : <p className="whitespace-pre-wrap break-words">{draft.historical?.concept}</p>}
    </div> : <>
      <nav aria-label="Étapes de mon projet" className="flex flex-wrap gap-2">{tabs.map(tab => <Button key={tab.id} size="sm" variant={phase === tab.id ? 'soft' : 'ghost'} aria-pressed={phase === tab.id} disabled={running || busy} onClick={() => { if (tab.id === 'mission') reset(); patch({ phase: tab.id }); }}>{tab.label}</Button>)}</nav>
      {phase === 'mission' && <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl">{moving ? 'Prépare le trajet' : 'Prépare les éclats de lumière'}</h2><ReadAloudButton text={activity.instruction} /></div><p className="text-sm text-ink-soft">{moving ? 'Garde le quai proposé ou choisis une autre case.' : 'La lumière reste sur la case de départ. Un éclat, c’est quand elle s’allume, puis s’éteint.'}{activity.instruction.includes('signal') && ' Dans la consigne, « signal » veut dire « lumière ».'} Ces questions t’aident à préparer ton plan. Tu peux aussi les passer et toucher « Construire mon programme ».</p>
          <label className="block text-sm font-medium">{moving ? 'Où est mon quai ?' : 'Où reste la lumière ?'}<select className={CONTROL} value={draft.brief.destination ? `${draft.scene!.goal.x},${draft.scene!.goal.y}` : ''} onChange={e => {
            if (!e.target.value) return; const [x, y] = e.target.value.split(',').map(Number); const scene = { ...draft.scene!, goal: { ...draft.scene!.goal, x, y } };
            patch({ scene, brief: { ...draft.brief, destination: `Colonne ${x + 1}, ligne ${y + 1}` } }); setExecution(createExecution(draft.program!, scene));
          }}><option value="">{moving ? 'Choisir le quai' : 'Repérer la case de départ'}</option>
            {Array.from({ length: draft.scene!.width * draft.scene!.height }, (_, i) => ({ x: i % draft.scene!.width, y: Math.floor(i / draft.scene!.width) })).filter(p => !draft.scene!.obstacles.some(o => o.x === p.x && o.y === p.y) && (moving || (p.x === draft.scene!.initial.x && p.y === draft.scene!.initial.y)))
              .sort((a, b) => Number(b.x === activity.scene.goal.x && b.y === activity.scene.goal.y) - Number(a.x === activity.scene.goal.x && a.y === activity.scene.goal.y))
              .map(p => <option key={`${p.x},${p.y}`} value={`${p.x},${p.y}`}>Colonne {p.x + 1}, ligne {p.y + 1}{p.x === activity.scene.goal.x && p.y === activity.scene.goal.y ? (moving ? ' · quai proposé' : ' · départ') : ''}</option>)}</select></label>
          <label className="block text-sm font-medium">Quelle règle vais-je respecter ?<select className={CONTROL} value={draft.brief.constraint} onChange={e => patch({ brief: { ...draft.brief, constraint: e.target.value } })}><option value="">Choisir une règle</option>
            {draft.brief.constraint && !requirements.includes(draft.brief.constraint) && <option>{draft.brief.constraint}</option>}
            {requirements.map(rule => <option key={rule}>{rule}</option>)}
          </select></label>
          <label className="block text-sm font-medium">Comment vérifier le résultat ?<select className={CONTROL} value={draft.brief.success} onChange={e => patch({ brief: { ...draft.brief, success: e.target.value } })}><option value="">Choisir ma vérification</option>
            {draft.brief.success && !checks.includes(draft.brief.success) && <option>{draft.brief.success}</option>}
            {checks.map(check => <option key={check}>{check}</option>)}
          </select></label>
          <div className="space-y-1 rounded-xl border border-line bg-surface p-3 text-sm">
            <p className="font-semibold">Pour réussir</p>
            <ul className="list-disc pl-5">{activity.constraints.map(rule => <li key={rule}>{rule}</li>)}</ul>
            <p>{moving ? 'Arrivée' : 'À la fin'} · {goal?.expected}</p>
          </div>
          <details className="text-sm"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Ce que je peux apprendre</summary><ul className="mt-2 list-disc pl-5">{activity.competencies.map(id => <li key={id}>{getCompetency(id)?.childDescription ?? 'Construire un programme et l’essayer.'}</li>)}</ul></details>
          <Button variant="primary" onClick={() => patch({ phase: 'program', nextAction: 'Construire les instructions' })}>Construire mon programme</Button>
        </section>
        {execution && <div className="order-first lg:order-none"><SimulationBoard planning execution={execution} /></div>}
      </div>}
      {phase === 'program' && <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-2xl">Mes instructions</h2><div className="flex gap-2"><Button size="sm" disabled={!undo.length || Boolean(frozenRun) || busy} onClick={() => { const previous = undo.at(-1)!; setRedo(r => [...r, draft.program!]); setUndo(r => r.slice(0, -1)); setProgram(previous, false); }}>Annuler</Button><Button size="sm" disabled={!redo.length || Boolean(frozenRun) || busy} onClick={() => { const next = redo.at(-1)!; setUndo(r => [...r, draft.program!]); setRedo(r => r.slice(0, -1)); setProgram(next, false); }}>Rétablir</Button></div></div>
          <BlockEditor program={draft.program!} allowedOps={activity.allowedOps} currentBlockId={execution?.currentBlockId ?? null} disabled={Boolean(frozenRun) || busy} onChange={p => setProgram(p)} onEditIntent={editorIntent} />
          <div className="flex flex-wrap gap-2"><Button size="sm" disabled={Boolean(frozenRun) || busy} onClick={() => { const next = Math.min(hint + 1, activity.hints.length - 1); setHint(next); patch({ aids: addAid(`Indice ${next + 1}`) }); }}>Un indice</Button><Button size="sm" disabled={Boolean(frozenRun) || busy} onClick={() => { setRunning(false); runVersion.current = null; trialSaved.current = false; setUndo(u => [...u, draft.program!].slice(-50)); setRedo([]); patch({ program: structuredClone(activity.starterProgram), aids: addAid('Début de programme donné') }); setExecution(createExecution(activity.starterProgram, draft.scene!)); }}>Remplacer par un début tout prêt</Button></div>
          {hint >= 0 && <p role="status" className="rounded-xl bg-hint-soft p-3">{activity.hints[hint]}</p>}
        </section>
        <section className="space-y-4"><h2 className="font-display text-2xl">Prévoir et essayer</h2>
          <ExpressionField label="Je prévois…" value={draft.prediction} onChange={prediction => patch({ prediction })} suggestions={[...moving ? ['Je pense atteindre le quai.', 'Je veux regarder le premier déplacement.'] : ['Je pense faire le bon nombre d’éclats.', 'Je veux regarder le premier éclat.'], 'Je préfère essayer sans rien prévoir.']} />
          {execution && <SimulationBoard execution={execution} />}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy || running || Boolean(pendingTrial)} onClick={() => { rememberAction(); if (frozenRun) setRunning(true); else start(true); }}>{frozenRun ? 'Continuer' : 'Lancer'}</Button>
            <Button disabled={busy || running || Boolean(pendingTrial)} onClick={() => { rememberAction(); if (frozenRun) { const current = executionRef.current; setExecution(current ? stepExecution(current) : null); } else start(false); }}>Un pas</Button>
            <Button ref={pauseButton} disabled={!running} onClick={() => setRunning(false)}>Pause</Button>
            <Button disabled={!runVersion.current} onClick={() => { setRunning(false); runVersion.current = null; setNote('Essai arrêté. Ton programme est gardé. Le prochain essai recommencera du début.'); }}>Arrêter</Button>
            <Button disabled={busy} onClick={reset}>Remettre au départ</Button>
          </div>
          {terminal && goal && <div className="space-y-2 rounded-xl border-2 border-kelp bg-surface p-4"><p className="font-semibold">{goal.success ? 'Ton programme a réussi.' : 'Ton programme n’a pas encore réussi. Compare les deux lignes.'}</p><p>Ce qu’il fallait : {goal.expected}</p><p>Ce qui s’est passé : {goal.observed}</p><p className="text-sm">Ce n’est pas une note. Le plus important, c’est de savoir expliquer ton programme.</p><Button onClick={() => patch({ phase: 'review', nextAction: 'Expliquer un choix ou corriger une instruction' })}>Regarder mes essais</Button></div>}
          <p className="text-xs text-ink-soft">Avec « Un pas », ton programme suit un seul bloc, puis il attend. Il peut avoir 100 blocs et faire 1 000 pas, pas plus. Tu peux l’essayer sans Internet.</p>
        </section>
      </div>}
      {phase === 'review' && <div className="space-y-5">
        <h2 className="font-display text-2xl">Ce que j’ai essayé</h2>
        {!record.trials.length ? <p>Tu n’as pas encore terminé d’essai. Va dans « Mon programme », puis touche « Lancer ».</p> : <ul className="space-y-2">{record.trials.slice(-10).map(t => <li key={t.id} className="rounded-xl border border-line p-3 text-sm"><p>Version {record.versions.findIndex(v => v.id === t.versionId) + 1} · {t.provenance === 'external-history' ? 'essai venu d’un fichier' : 'essai sur cet appareil'}</p><p>Ce que je prévoyais : {t.prediction || 'rien de noté'}</p><p>Ce qu’il fallait : {t.expected}</p><p>Ce qui s’est passé : colonne {t.observed.state.x + 1}, ligne {t.observed.state.y + 1} ; lumière {t.observed.state.signal ? 'allumée' : 'éteinte'} ; compteur {t.observed.state.variable}.</p>{t.errors.map((e, i) => <p key={i}>{e}</p>)}</li>)}</ul>}
        <ExpressionField label="Un choix que je peux expliquer" value={draft.explanation} onChange={explanation => patch({ explanation })} suggestions={['Je souhaite le montrer à un proche.', 'J’ai encore besoin d’aide pour l’expliquer.']} />
        <Button disabled={busy} onClick={() => void perform(() => observe('explanation', draft.explanation, 'COMP-11'))}>Garder mon explication</Button>
        <details className="rounded-xl border border-line p-4" onToggle={e => { if (e.currentTarget.open && !draft.aids.includes('Exemple de l’atelier regardé')) patch({ aids: addAid('Exemple de l’atelier regardé') }); }}><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Comparer deux solutions</summary><div className="mt-3 space-y-3">
          <p>Compare ton programme à cet exemple. Lequel préfères-tu ? Choisis une raison : le résultat, le nombre d’instructions ou la facilité à l’expliquer. Il n’y a pas une seule bonne réponse.</p>
          <p className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-surface p-3 text-sm">{describeProgram(activity.exampleProgram.blocks).join('\n')}</p>
          {moving && <p className="text-sm text-ink-soft">Cet exemple va au quai proposé au départ. Si tu as choisi un autre quai, son trajet sera différent.</p>}
          <ExpressionField label="Le programme que je préfère, et pourquoi" value={comparison} onChange={comparison => patch({ comparison })} />
          <Button disabled={busy} onClick={() => void perform(() => observe('comparison', comparison, 'COMP-16'))}>Garder ma comparaison</Button>
        </div></details>
        <div className="flex flex-wrap gap-2"><Button onClick={() => patch({ phase: 'program', nextAction: 'Modifier puis tester une instruction' })}>Corriger mon programme</Button><Button disabled={busy} onClick={() => void perform(async () => {
          const prompt = projectEchoPrompt(activity.id);
          if (prompt) patch({ echo: { dueAt: new Date(Date.now() + 3 * 86400000).toISOString(), prompt }, nextAction: 'Essayer une autre scène dans quelques jours' });
        })}>Me le rappeler dans trois jours</Button></div>
        {draft.echo && <p>Rappel prévu le {new Date(draft.echo.dueAt).toLocaleDateString('fr-FR')} : une autre scène t’attendra. Tu peux la faire plus tard, ou ne pas la faire. Ton travail reste gardé.</p>}
        <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Dire qui m’a aidé</summary><div className="mt-3 space-y-3">{record.contributions.length > 0 && <ul className="space-y-2">{record.contributions.map(c => <li key={c.id} className="rounded-xl border border-line p-3 text-sm break-words"><p>{c.kind === 'child' ? 'Mon travail' : c.kind === 'adult' ? 'Un proche' : 'Une IA'} · {c.part}{c.provenance === 'external-history' ? ' · vient d’un fichier' : ''}</p><p>{c.description}</p></li>)}</ul>}<label className="block">Qui a fait cette partie ?<select className={CONTROL} value={contributionKind} onChange={e => patch({ contributionDraft: { kind: e.target.value as typeof contributionKind, text: contributionText } })}><option value="child">Mon travail</option><option value="adult">Un proche</option><option value="ai">Une IA utilisée ailleurs</option></select></label><ExpressionField label="Quelle partie ? Quelle aide ?" value={contributionText} onChange={text => patch({ contributionDraft: { kind: contributionKind, text } })} /><Button disabled={busy || !contributionText.trim()} onClick={() => void perform(async () => { await transact(current => addContribution(current.ownerId, current.id, { kind: contributionKind, part: 'Programme ou explication', description: contributionText }, current.revision)); if (canWrite()) edit(current => current.contributionDraft?.text === contributionText && current.contributionDraft.kind === contributionKind ? { ...current, contributionDraft: { kind: contributionKind, text: '' } } : current); })}>Garder cette note</Button></div></details>
        <ObservationsList projects={[record]} />
      </div>}
    </>}
    <p role="status" className={note ? 'text-sm text-ink' : 'sr-only'}>{note}</p>
    <div className="space-y-3 border-t border-line pt-3">
      {ready && <div className="flex flex-wrap items-center gap-2">
        {activity.id === 'cap-quai-sequence' && (
          <Button size="sm" variant="soft" aria-expanded={reviewOpen} onClick={() => {
            if (reviewOpen) selectedReview.cancel();
            setReviewOpen(!reviewOpen);
          }}>{reviewOpen ? 'Fermer la relecture par un parent' : 'Faire relire mon projet par un parent'}</Button>
        )}
        <Button size="sm" variant="secondary" aria-expanded={Boolean(providerOpen)} onClick={() => {
          if (providerPanelToken.current !== providerOpen) return;
          providerIntent();
          const token = providerOpen ? null : {}; providerPanelToken.current = token; setProviderOpen(token);
        }}>
          {providerOpen ? 'Fermer la demande d’aide' : 'Préparer une demande d’aide avec un parent'}
        </Button>
      </div>}
      {ready && activity.id === 'cap-quai-sequence' && reviewOpen && (
        <SelectedProgramReviewPanel panel={reviewForm.panel} childKey={reviewForm.childKey}
          blocked={hostSnapshot.current.busy || hostSnapshot.current.pendingTrial} controller={selectedReview}
          onPanelChange={changeReviewPanel} onRecipientChange={chooseRecipient} onAvailability={receiveAvailability} />
      )}
      {ready && Boolean(providerOpen) && (
        <SelectedProgramProviderReviewPanel form={providerForm}
          blocked={hostSnapshot.current.busy || hostSnapshot.current.pendingTrial || providerEditorPending}
          controller={providerReview} onChange={update => { if (providerPanelToken.current === providerOpen) changeProviderForm(update); }} />
      )}
      <details className="rounded-card border border-line px-3.5 py-1.5"><summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-semibold">Mes versions et ma copie</summary><div className="mt-3 space-y-3 pb-2">
        <label className="block text-sm">Ce que je ferai la prochaine fois<input className={CONTROL} value={draft.nextAction} maxLength={500} onChange={e => patch({ nextAction: e.target.value })} /></label>
        <p className="text-xs text-ink-soft">Une version est une copie de ton travail à ce moment. Tu pourras la reprendre plus tard.</p>
        <Button size="sm" disabled={busy || running} onClick={() => void perform(async () => { await flush(); await transact(current => createVersion(current.ownerId, current.id, 'Gardée par moi', current.revision)); })}>Garder une version</Button>
        <ul className="space-y-2">{record.versions.map((version, i) => <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 text-sm"><span>Version {i + 1} · {version.reason}</span><Button size="sm" disabled={busy || running} onClick={() => void perform(async () => { await flush(); const restored = await transact(current => restoreVersion(current.ownerId, current.id, version.id, current.revision)); if (canWrite()) { edit(restored.draft, true); setUndo([]); setRedo([]); runVersion.current = null; setExecution(restored.draft.program && restored.draft.scene ? createExecution(restored.draft.program, restored.draft.scene) : null); setNote('Tu as repris cette ancienne version. Les autres sont toujours là.'); } })}>Reprendre la version {i + 1}</Button></li>)}</ul>
        <label className="tap flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-cap" checked={exportAll} onChange={e => setExportAll(e.target.checked)} />Mettre toutes mes versions dans la copie (sinon, seulement la dernière)</label>
        <label className="tap flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-cap" checked={includeObservations} onChange={e => setIncludeObservations(e.target.checked)} />Mettre aussi mes explications gardées</label>
        <p className="text-xs text-ink-soft">La copie contient ton projet actuel, les versions choisies, leurs essais et les aides que tu as notées. Elle contient aussi les textes que tu as commencés. Elle ne contient ni ton profil, ni ton journal, ni le code parent.</p>
        <Button size="sm" disabled={busy || running} onClick={() => void perform(exportFile)}>Télécharger ce projet</Button>
        <p className="text-xs text-ink-soft">Ce projet est seulement sur cet appareil. Télécharge une copie pour ne pas le perdre.</p>
      </div></details>
    </div>
  </div>;
}
