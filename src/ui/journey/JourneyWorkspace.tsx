'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { JOURNEY_ACTIVITY } from '@/engines/journey/catalogue';
import { renderJourneyPresentation, type JourneyPresentationSelection } from '@/engines/presentation';
import { addContribution, createVersion, decideJourneyFeedback, familyExplanation, familyExplanationTopic, meaningfulDrawing, exportJourneyDraft, getProject, listProjects, recoverJourneyDraft, promoteCuriosity, recordJourneyComparison, recordJourneyExport, recordJourneyFeedback, recordJourneySession, recordJourneyTest, recordJourneyExplanation, restoreVersion, setJourneyPlan, setJourneyStage, type JourneyDraft, type JourneyRole, type ProjectDraft, type ProjectRecord } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ProjectReturnLink, ProjectUnavailable } from '@/ui/programming/ProjectReturnLink';
import { Button, ButtonLink } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { ExpressionField } from '@/ui/programming/ExpressionField';
import { downloadProject, projectFilenameStem } from '@/ui/programming/files';
import { projectPath } from '@/ui/programming/projectPath';
import { useProjectDraft } from '@/ui/programming/useProjectDraft';
import { JourneyExperiments } from './JourneyExperiments';
import { JourneyFeedback } from './JourneyFeedback';
import { FIRST_IDEA_ACTION, JOURNEY_PATH, JOURNEY_STAGES } from './JourneyHub';
import { JourneyPlan } from './JourneyPlan';
import { JourneyPresentation } from './JourneyPresentation';
import { COMPETENCIES } from '@/engines/learning/competencies';
import { SketchPad, SketchView } from './SketchPad';
import { StageRehearsal } from './StageRehearsal';
import { rehearsalQualifier, projectListItems } from './rehearsal';
import { errorMessage } from '@/shared/errorMessage';

const ROLES: Record<JourneyRole, string> = { builder: 'Constructeur ou constructrice', tester: 'Testeur ou testeuse', presenter: 'Présentateur ou présentatrice', observer: 'Observateur ou observatrice' };
const TABS = [{ id: 'curiosity', label: 'Ma curiosité' }, { id: 'plan', label: 'Mon plan' }, { id: 'make', label: 'Fabriquer et essayer' }, { id: 'review', label: 'Avec un proche' }, { id: 'show', label: 'Présenter' }];

function NotebookDetails({ title, children, className }: { title: string; children: ReactNode; className: string }) {
  const [open, setOpen] = useState(false);
  return <details className={className} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">{title}</summary>
    {open && children}
  </details>;
}

function ParticipationNotes({ value, onChange }: {
  value: JourneyDraft['participation'];
  onChange: (value: NonNullable<JourneyDraft['participation']>) => void;
}) {
  return <NotebookDetails title="Ce que je veux essayer moi-même" className="max-w-3xl rounded-card border border-line bg-surface p-4">
    <div className="mt-3 space-y-3">
      <ExpressionField label="Le geste ou l’idée que je veux retrouver" value={value?.own ?? ''}
        onChange={own => onChange({ own, help: value?.help ?? '' })} />
      <ExpressionField label="Le coup de main que j’aimerais" value={value?.help ?? ''}
        onChange={help => onChange({ own: value?.own ?? '', help })} />
    </div>
  </NotebookDetails>;
}

export function JourneyWorkspace({ projectId }: { projectId: string }) {
  const hub = JOURNEY_PATH + (useSearchParams().get('entry') === 'dojo' ? '?entry=dojo' : '');
  const owner = useFamilyStore(s => s.activeProfileId);
  const [loaded, setLoaded] = useState<{ owner: string; id: string; project: ProjectRecord | null; error: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (owner) void getProject(owner, projectId).then(project => { if (active) setLoaded({ owner, id: projectId, project, error: 'Ce carnet n’est pas dans ton profil. Il a peut-être été supprimé.' }); }, () => { if (active) setLoaded({ owner, id: projectId, project: null, error: 'Ce carnet ne s’ouvre pas pour le moment. Ta dernière sauvegarde est gardée. Recharge la page pour réessayer.' }); });
    return () => { active = false; };
  }, [owner, projectId]);
  if (!owner) return <p>Choisis un profil pour ouvrir son carnet.</p>;
  if (!loaded || loaded.owner !== owner || loaded.id !== projectId) return <p role="status">Ouverture du carnet…</p>;
  if (!loaded.project) return <ProjectUnavailable projectId={projectId} href={hub} title="Mes curiosités et projets" error={loaded.error} />;
  if (loaded.project.kind !== 'journey') return <div className="space-y-4">
    <ProjectReturnLink projectId={projectId} href={hub}>Mes curiosités et projets</ProjectReturnLink>
    <h1 className="font-display text-2xl">{loaded.project.title}</h1>
    <ButtonLink href={projectPath(loaded.project)}>Ouvrir ce projet dans son atelier</ButtonLink>
  </div>;
  return <Workshop key={`${owner}:${projectId}`} initial={loaded.project} />;
}

function Workshop({ initial }: { initial: ProjectRecord }) {
  const { record, draft, edit, transact, flush, beginFence, status, error, conflict, needsSave, markRecovered } = useProjectDraft(initial);
  const router = useRouter(), search = useSearchParams(), entry = search.get('entry');
  const copyPath = (id: string) => projectPath({ kind: 'journey', id }, search.get('depuis') === 'mes-projets')
    + (search.get('depuis') !== 'mes-projets' && (entry === 'dojo' || entry === 'studio') ? '?entry=' + entry : '');
  const [qualifier, setQualifier] = useState(rehearsalQualifier(initial));
  useEffect(() => {
    let active = true;
    if (!rehearsalQualifier(initial) && /, (répétition|carnet) [0-9]+$/.test(initial.title)) {
      void listProjects(initial.ownerId).then(items => {
        if (active) setQualifier(projectListItems(items).find(item => item.project.id === initial.id)?.qualifier);
      }).catch(() => undefined);
    }
    return () => { active = false; };
  }, [initial]);
  const focusAfterNavigation = useRef<string | null>(null);
  const [downloadedDraft, setDownloadedDraft] = useState<ProjectDraft | null>(null);
  const [copyId, setCopyId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [sketchEpoch, setSketchEpoch] = useState(0);
  const alive = useRef(true), acting = useRef(false);
  const planSaveButton = useRef<HTMLButtonElement>(null), restorePlanFocus = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = () => alive.current && useFamilyStore.getState().activeProfileId === initial.ownerId;
  const perform = async (operation: () => Promise<void>) => {
    if (acting.current || !current()) return;
    acting.current = true; setBusy(true); setNote('');
    try { await operation(); } catch (e) { if (current()) setNote(errorMessage(e, 'Ta dernière action n’a pas été enregistrée. Réessaie.')); }
    finally { acting.current = false; if (current()) setBusy(false); }
  };
  const save = (operation: (p: ProjectRecord) => Promise<ProjectRecord>, message: string) => perform(async () => {
    await flush(); if (!current()) return;
    const next = await transact(operation);
    if (current()) { edit(next.draft, true); setNote(message); }
  });
  const patch = (value: Partial<ProjectDraft>) => edit(d => ({ ...d, ...value }));
  const patchJourney = (value: Partial<JourneyDraft>) => edit(d => {
    const next = { ...d.journey!, ...value };
    for (const key of Object.keys(value) as (keyof JourneyDraft)[]) if (value[key] === undefined) delete next[key];
    return { ...d, journey: next };
  });
  const journey = draft.journey!;
  const phase = TABS.some(tab => tab.id === draft.phase) ? draft.phase : 'curiosity';
  const ready = initial.activityId === JOURNEY_ACTIVITY.id && initial.contentVersion === JOURNEY_ACTIVITY.contentVersion;
  const resting = journey.stage === 'paused' || journey.stage === 'complete';
  useEffect(() => {
    if (busy || !restorePlanFocus.current) return;
    restorePlanFocus.current = false;
    if (!current() || phase !== 'plan') return;
    const active = document.activeElement;
    if (!active || active === document.body || active === planSaveButton.current || active.matches(':disabled')) planSaveButton.current?.focus();
  });
  useEffect(() => {
    if (!focusAfterNavigation.current) return;
    const target = document.querySelector<HTMLElement>(focusAfterNavigation.current);
    focusAfterNavigation.current = null;
    target?.focus();
    target?.scrollIntoView?.({ block: 'center' });
  }, [phase]);
  const goTo = (phase: string, selector: string) => { focusAfterNavigation.current = selector; patch({ phase }); };
  const explanation = familyExplanation(record, draft);
  const familyChoice = journey.familyExplanation ?? { topic: explanation.saved ? familyExplanationTopic(record, explanation.saved) : 'story' };
  const session = journey.pendingSession ?? { note: '', nextAction: draft.nextAction, role: journey.role };
  const contribution = draft.contributionDraft ?? { kind: 'child' as const, text: '' };
  const hubPath = JOURNEY_PATH + ((entry ?? draft.entrySource) === 'dojo' ? '?entry=dojo' : '');
  const saveBeforeLeaving = (event: { preventDefault(): void }, href: string) => {
    if (!needsSave() && !acting.current) return;
    event.preventDefault();
    void perform(async () => {
      await flush();
      if (current() && !needsSave()) router.push(href);
    });
  };
  const exportArchive = () => perform(async () => {
    const view = beginFence().read();
    const contents = await exportJourneyDraft(view.confirmed.ownerId, view.confirmed, view.draft);
    if (!current()) return;
    downloadProject(contents, view.confirmed.title, qualifier);
    if (needsSave()) setDownloadedDraft(draft);
    setNote('Ta copie est prête. Vérifie qu’elle est dans tes téléchargements avant de quitter le carnet.');
  });
  const exportPresentation = (selection: JourneyPresentationSelection) => perform(async () => {
    const confirmed = await flush(); if (!current()) return;
    const rendered = renderJourneyPresentation(confirmed, selection);
    if (!current()) return;
    const next = await transact(p => recordJourneyExport(p.ownerId, p.id, selection, p.revision));
    if (!current()) return;
    edit(next.draft, true);
    const url = URL.createObjectURL(new Blob([rendered.html], { type: 'text/html;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url;
    anchor.download = `Présentation ${projectFilenameStem(confirmed.title, qualifier)}.html`;
    anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNote('Vérifie ta présentation dans tes téléchargements avant de la partager.');
  });
  return <div className="space-y-5 break-words">
    <ProjectReturnLink projectId={initial.id} href={hubPath} beforeLeave={saveBeforeLeaving} variant="ghost">Mes curiosités et projets</ProjectReturnLink>
    <h1 className="font-display text-2xl">{qualifier ? `${record.title}, ${qualifier}` : record.title}</h1>
    {(journey.stage !== 'curiosity' || draft.nextAction !== FIRST_IDEA_ACTION) &&
    <div className="space-y-2 rounded-card border-2 border-cap bg-raised p-4"><p className="font-semibold">{JOURNEY_STAGES[journey.stage]}</p><p>Prochaine action : <strong>{draft.nextAction || 'à choisir'}</strong></p>{resting && <p>Ton travail est gardé. Tu peux le relire, le présenter ou le reprendre quand tu veux.</p>}
      {journey.stage !== 'curiosity' && <div className="flex flex-wrap gap-2">{resting ? <Button disabled={busy} onClick={() => void save(p => setJourneyStage(p.ownerId, p.id, 'active', p.revision), 'Projet repris. Tu retrouves tout ton travail.')}>Reprendre le projet</Button> : <><Button disabled={busy} onClick={() => void save(p => setJourneyStage(p.ownerId, p.id, 'paused', p.revision), 'Projet en pause. Tu ne perds rien.')}>Mettre le projet en pause</Button><Button disabled={busy} variant="ghost" onClick={() => void save(p => setJourneyStage(p.ownerId, p.id, 'complete', p.revision), 'Projet terminé. Tu peux le reprendre quand tu veux.')}>J’ai terminé ce projet</Button></>}</div>}
    </div>}
    {record.importedFromFile && <p className="text-sm">Ce projet vient d’un fichier. Les essais déjà faits ne comptent pas dans tes progrès.</p>}
    <p role="status" className="text-sm text-ink-soft">{status === 'saved' ? 'Enregistré sur cet appareil' : status === 'saving' ? 'Enregistrement en cours…' : status === 'error' ? 'Tes derniers changements ne sont pas enregistrés. Ta dernière sauvegarde est gardée.' : 'Enregistrement dans un instant…'}</p>
    {error && conflict ? <div role="alert" className="space-y-2">
      <p>Ce carnet a changé dans une autre fenêtre. Pour ne rien perdre, garde ce que tu viens d’écrire dans une copie. Tu auras alors deux carnets.</p>
      {copyId ? <ButtonLink href={copyPath(copyId)}>Ouvrir ma copie</ButtonLink> :
        <Button disabled={busy} onClick={() => void perform(async () => {
          const { confirmed, draft: local } = beginFence().read();
          const copy = await recoverJourneyDraft(initial.ownerId, confirmed, local);
          if (current()) { markRecovered(); setCopyId(copy.id); router.replace(copyPath(copy.id)); }
        })}>Garder mon texte dans une copie</Button>}
      {!copyId && <Button disabled={busy} onClick={() => void exportArchive()}>Télécharger une copie du carnet</Button>}
      {downloadedDraft === draft && !copyId && <Button disabled={busy} onClick={() => {
        markRecovered(); router.push(hubPath);
      }}>J’ai bien ma copie, quitter ce carnet</Button>}
    </div> : error && <div role="alert"><p>{error} Avant de quitter, télécharge une copie de ce carnet.</p><Button disabled={busy} onClick={() => void perform(async () => { await flush(); })}>Réessayer l’enregistrement</Button><Button disabled={busy} onClick={() => void exportArchive()}>Télécharger une copie du carnet</Button>{downloadedDraft === draft && <Button onClick={() => { markRecovered(); router.push(hubPath); }}>J’ai bien ma copie, quitter ce carnet</Button>}</div>}
    {!ready ? <p>Ce carnet ne peut plus s’ouvrir dans cette version de l’application. Ton travail est gardé. Tu peux en télécharger une copie plus bas.</p> : <fieldset key={journey.stage} disabled={busy || !!copyId} className="min-w-0 space-y-5">
      <legend className="sr-only">Mon carnet de projet</legend>
      <nav aria-label="Étapes du carnet" className="flex flex-wrap gap-2">{TABS.filter(tab => journey.stage !== 'curiosity' || !['make', 'review'].includes(tab.id)).map(tab => <Button key={tab.id} variant={phase === tab.id ? 'soft' : 'ghost'} aria-pressed={phase === tab.id} onClick={() => patch({ phase: tab.id })}>{tab.label}</Button>)}</nav>
      {phase === 'curiosity' && journey.rehearsal && <StageRehearsal key={sketchEpoch} imported={!!record.importedFromFile} take={journey.rehearsal} readOnly={resting} onChange={rehearsal => patchJourney({ rehearsal })} />}
      <fieldset disabled={resting && phase !== 'show'} className="min-w-0 space-y-5"><legend className="sr-only">{TABS.find(tab => tab.id === phase)?.label}</legend>
        {phase === 'curiosity' && <section id="journey-curiosity" className="max-w-3xl space-y-4 rounded-card border border-line bg-surface p-5"><h2 className="font-display text-2xl">Écris ou dessine ton idée</h2><p className="text-sm text-ink-soft">Par exemple, pourquoi mon bateau en papier flotte-t-il ?</p>
          <ExpressionField label="Ce que j’ai remarqué ou ce que je me demande" value={journey.curiosity.text} onChange={text => patchJourney({ curiosity: { ...journey.curiosity, text } })} />
          <SketchPad key={`curiosity-${sketchEpoch}`} label="Ma curiosité" drawing={journey.curiosity.drawing} onChange={drawing => patchJourney({ curiosity: { ...journey.curiosity, drawing } })} />
          <details className="child-options">
            <summary>Préciser mon idée (facultatif)</summary>
            <div className="space-y-3">
              <label className="block">Mon idée est…<select className={CONTROL} value={journey.curiosity.kind} onChange={e => patchJourney({ curiosity: { ...journey.curiosity, kind: e.target.value as JourneyDraft['curiosity']['kind'] } })}><option value="observation">Une observation</option><option value="question">Une question</option><option value="problem">Un problème</option></select></label>
              <ExpressionField label="À qui mon idée peut servir" value={journey.curiosity.forWhom} onChange={forWhom => patchJourney({ curiosity: { ...journey.curiosity, forWhom } })} />
              <ExpressionField label="Ce que je ne sais pas encore" value={journey.curiosity.unknown} onChange={unknown => patchJourney({ curiosity: { ...journey.curiosity, unknown } })} />
            </div>
          </details>
          <Button variant="primary" onClick={() => patch({ phase: 'plan' })}>Imaginer un petit projet</Button>
        </section>}
        {phase === 'plan' && <><details className="rounded-card border border-line p-4"><summary>Relire ma curiosité</summary><p>{journey.curiosity.text || record.title}</p>{journey.curiosity.drawing && <SketchView drawing={journey.curiosity.drawing} label="Mon premier croquis" />}</details>
          {journey.stage === 'curiosity' && !journey.curiosity.text.trim() && !meaningfulDrawing(journey.curiosity.drawing) && !journey.rehearsal && !journey.participation?.own.trim() && <div className="space-y-2"><p>Avant de transformer ton idée en projet, écris ta question ou fais un dessin dans « Ma curiosité ». Ton plan reste dans le carnet.</p>
          {record.title !== 'Une curiosité à explorer' && <Button onClick={() => patchJourney({ curiosity: { ...journey.curiosity, text: record.title } })}>Utiliser mon titre comme question</Button>}
          <Button onClick={() => goTo('curiosity', '#journey-curiosity textarea')}>Compléter ma curiosité</Button></div>}
          <JourneyPlan journey={journey} nextAction={draft.nextAction} onPatch={patchJourney} saveButtonRef={planSaveButton} onSave={plan => { restorePlanFocus.current = true; void save(p => (p.draft.journey!.stage === 'curiosity' ? promoteCuriosity : setJourneyPlan)(p.ownerId, p.id, plan, p.revision), 'Plan gardé. Tu peux passer à la fabrication ou le modifier plus tard.'); }} /></>}
        {phase === 'make' && <div className="space-y-5"><section id="journey-artifact" className="space-y-4 rounded-card border border-line bg-surface p-5"><h2 className="font-display text-2xl">Ma réalisation</h2><p>Ta réalisation, c’est ce que tu fabriques. Décris-la ou dessine-la. Tu peux aussi seulement l’imaginer.</p>
          <ExpressionField label="Ce que je fabrique" value={journey.artifact.text} onChange={text => patchJourney({ artifact: { ...journey.artifact, text } })} />
          {meaningfulDrawing(journey.curiosity.drawing) && !meaningfulDrawing(journey.artifact.drawing) && <Button onClick={() => patchJourney({ artifact: { ...journey.artifact, drawing: structuredClone(journey.curiosity.drawing) } })}>Reprendre le dessin de ma curiosité</Button>}
          <SketchPad key={`artifact-${sketchEpoch}`} label="Ma réalisation" drawing={journey.artifact.drawing} onChange={drawing => patchJourney({ artifact: { ...journey.artifact, drawing } })} />
          <Button onClick={() => void save(p => createVersion(p.ownerId, p.id, 'État de ma réalisation', p.revision), 'Version gardée. Tu pourras la reprendre plus tard.')}>Garder une version</Button>
        </section><JourneyExperiments journey={journey} onPatch={patchJourney} onTest={input => void save(p => recordJourneyTest(p.ownerId, p.id, input, p.revision), 'Ton essai est gardé.')} onCompare={input => void save(p => recordJourneyComparison(p.ownerId, p.id, input, p.revision), 'Ta comparaison et ton choix sont gardés.')} /></div>}
        {phase === 'review' && <div className="space-y-5"><JourneyFeedback journey={journey} onPatch={patchJourney} onGoMake={() => goTo('make', '#journey-artifact textarea')} onGoRehearsal={() => goTo('curiosity', '#journey-rehearsal')} onRecordFeedback={input => void save(p => recordJourneyFeedback(p.ownerId, p.id, input, p.revision), 'Tu as noté l’avis de ton proche.')} onDecide={(id, input) => void save(p => decideJourneyFeedback(p.ownerId, p.id, id, input, p.revision), 'Ton choix et ta raison sont gardés.')} />
          <section className="space-y-3 rounded-card border border-line p-5"><h2 className="font-display text-2xl">Qui a apporté quoi ?</h2><p>Ton proche et toi, vous pouvez échanger les rôles : construire, essayer ou présenter. C’est toi qui décides pour ton projet.</p>
            <label className="block">Mon rôle actuel<select className={CONTROL} value={journey.role} onChange={e => patchJourney({ role: e.target.value as JourneyRole })}>{Object.entries(ROLES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label className="block">Qui l’a fait ?<select className={CONTROL} value={contribution.kind} onChange={e => patch({ contributionDraft: { ...contribution, kind: e.target.value as typeof contribution.kind } })}><option value="child">Mon travail</option><option value="adult">Un proche</option><option value="ai">Une IA utilisée ailleurs</option></select></label>
            <ExpressionField label="Ce qui a été fait, et sur quelle partie" value={contribution.text} onChange={text => patch({ contributionDraft: { ...contribution, text } })} />
            <Button disabled={!contribution.text.trim()} onClick={() => void perform(async () => {
              await flush(); if (!current()) return;
              const next = await transact(p => addContribution(p.ownerId, p.id, { kind: p.draft.contributionDraft!.kind, part: 'Ma réalisation', description: p.draft.contributionDraft!.text.trim() }, p.revision));
              if (current()) { edit({ ...next.draft, contributionDraft: { kind: contribution.kind, text: '' } }); setNote('Note gardée. On a le droit de recevoir de l’aide pour créer.'); }
            })}>Garder cette note</Button>
            <ul className="space-y-2">{record.contributions.map(c => <li key={c.id}>{c.kind === 'child' ? 'Mon travail' : c.kind === 'adult' ? 'Un proche' : 'Une IA'} : {c.description}{c.provenance === 'external-history' && ' · vient d’un fichier'}</li>)}</ul>
          </section></div>}
        {phase === 'show' && <JourneyPresentation record={record} journey={journey} onPatch={patchJourney} onExport={selection => void exportPresentation(selection)} />}
        {phase !== 'show' && <ParticipationNotes key={phase} value={journey.participation}
          onChange={participation => patchJourney({ participation })} />}
      </fieldset>
      {journey.stage !== 'curiosity' && <NotebookDetails className="rounded-card border border-line bg-raised p-4" title="Ma séance et la prochaine action"><fieldset disabled={resting} className="mt-4 min-w-0 space-y-3"><legend className="sr-only">Garder une séance</legend>
        <ExpressionField label="Ce que je retiens de cette séance" value={session.note} onChange={note => patchJourney({ pendingSession: { ...session, note } })} />
        <label className="block">Ma prochaine action après cette séance<input className={CONTROL} maxLength={500} value={session.nextAction} onChange={e => patchJourney({ pendingSession: { ...session, nextAction: e.target.value } })} /></label>
        <label className="block">Mon rôle pendant cette séance<select className={CONTROL} value={session.role} onChange={e => patchJourney({ pendingSession: { ...session, role: e.target.value as JourneyRole } })}>{Object.entries(ROLES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <Button onClick={() => void save(p => recordJourneySession(p.ownerId, p.id, session, p.revision), 'Séance gardée. Ta prochaine action t’attendra ici.')}>Garder cette séance et ma prochaine action</Button>
      </fieldset><p className="mt-4 text-sm">{journey.sessions.length} séance{journey.sessions.length > 1 ? 's' : ''} gardée{journey.sessions.length > 1 ? 's' : ''}. Une séance compte seulement si tu la gardes. Elle ne donne pas de note.</p><ol className="mt-3 space-y-3">{journey.sessions.map((s, i) => <li key={s.id}><p className="font-semibold">Séance {i + 1} · {ROLES[s.role]}{s.provenance === 'external-history' && ' · vient d’un fichier'}</p><p>{s.note}</p><p>Ensuite : {s.nextAction}</p></li>)}</ol></NotebookDetails>}
      {journey.stage !== 'curiosity' && <NotebookDetails className="rounded-card border border-line p-4" title="Une explication pour ma famille"><fieldset disabled={resting} className="mt-3 space-y-3"><ExpressionField label="Ce que je peux expliquer sur mon projet" value={draft.explanation} onChange={explanation => patch({ explanation })} /><p className="text-sm">Ta famille pourra lire cette explication. Elle n’est pas notée.</p><label className="block">Ce que je veux raconter<select className={CONTROL} value={familyChoice.topic} onChange={e => patchJourney({ familyExplanation: { ...familyChoice, topic: e.target.value } })}><option value="story">Mon récit de projet</option>{COMPETENCIES.map(c => <option key={c.id} value={c.id}>{c.childDescription}</option>)}</select></label>
        {record.contributions.some(c => c.kind !== 'child' && c.provenance === 'local') && <label className="block">L’aide que j’ai reçue<select className={CONTROL} value={familyChoice.helpContributionId ?? ''} onChange={e => patchJourney({ familyExplanation: { topic: familyChoice.topic, ...(e.target.value && { helpContributionId: e.target.value }) } })}><option value="">Aucune aide</option>{record.contributions.filter(c => c.kind !== 'child' && c.provenance === 'local').map(c => <option key={c.id} value={c.id}>{c.description}</option>)}</select></label>}
        {explanation.saved && <p>Ta famille peut déjà lire cette explication.</p>}
        <Button disabled={!draft.explanation.trim() || resting || !!explanation.saved} onClick={() => void save(p => recordJourneyExplanation(p.ownerId, p.id, p.revision), 'Explication gardée. Ta famille peut la lire. Ce n’est pas une note.')}>Garder cette explication pour ma famille</Button></fieldset></NotebookDetails>}
    </fieldset>}
    <p role="status">{busy ? 'Enregistrement en cours…' : note}</p>
    <details className="rounded-card border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Versions, copie et suppression</summary><fieldset disabled={busy} className="mt-4 min-w-0 space-y-4"><legend className="sr-only">Conserver mon carnet</legend>
      <p className="text-sm">Une version est une copie de ton travail à ce moment. Tu peux reprendre une ancienne version. Ton plan, tes essais et les avis de tes proches ne changent pas.</p>
      <ol className="space-y-2">{record.versions.map((version, index) => <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2"><div><span>Version {index + 1} · {version.reason}</span>{version.draft.journey?.outcome && <details><summary>Relire le plan de la version {index + 1}</summary><p>Objectif : {version.draft.journey.outcome}</p><ol>{version.draft.journey.milestones.map(m => <li key={m.id}>{m.title}{m.done && ' · terminé'}</li>)}</ol><p>Prochaine action : {version.draft.nextAction}</p></details>}</div><Button size="sm" disabled={resting} onClick={() => void perform(async () => {
        await flush(); if (!current()) return; const next = await transact(p => restoreVersion(p.ownerId, p.id, version.id, p.revision));
        if (current()) { edit(next.draft, true); setSketchEpoch(n => n + 1); setNote('Version reprise. Ton plan, tes essais et les avis de tes proches n’ont pas changé.'); }
      })}>Reprendre la version {index + 1}</Button></li>)}</ol>
      <p>La copie contient tout ton carnet, même ce qui est privé. Elle sert à reprendre ton projet sur un autre appareil. Pour montrer seulement une partie, utilise l’onglet « Présenter ».</p>
      <Button onClick={() => void exportArchive()}>Télécharger tout le carnet</Button>
      <p className="text-sm">{(journey.exports?.length ?? 0) > 1 ? `Tu as préparé ${journey.exports!.length} présentations.` : journey.exports?.length ? 'Tu as préparé 1 présentation.' : 'Tu n’as pas encore préparé de présentation.'} Rien n’est publié sur Internet.</p>
      <p className="text-sm">Ton carnet a beaucoup de place. S’il est plein, un message te le dira : télécharge-le, puis ouvre un nouveau carnet.</p>
      <p className="text-sm">Ce carnet est seulement sur cet appareil. Télécharge une copie pour ne pas le perdre. Si tu le supprimes, il est effacé d’ici, mais pas les copies déjà téléchargées.</p><ButtonLink href="/moi/projets" variant="ghost" onNavigate={e => saveBeforeLeaving(e, '/moi/projets')}>Gérer ou supprimer ce carnet</ButtonLink>
    </fieldset></details>
  </div>;
}
