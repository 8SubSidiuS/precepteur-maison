'use client';
import { useEffect, useRef, useState } from 'react';
import { getHardwareActivity, type HardwareProgram } from '@/engines/hardware';
import { createVersion, exportProject, getProject, recordHardwareMeasurement, recordHardwareTransfer, recordObservation, restoreVersion, runHardwareSimulation, type HardwareDraft, type HardwareTransferInput, type ProjectDraft, type ProjectRecord } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ProjectReturnLink, ProjectUnavailable } from '@/ui/programming/ProjectReturnLink';
import { Button, ButtonLink } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { downloadProject } from '@/ui/programming/files';
import { projectPath } from '@/ui/programming/projectPath';
import { ObservationsList } from '@/ui/programming/ProjectObservations';
import { useProjectDraft } from '@/ui/programming/useProjectDraft';
import { HardwareEditor } from './HardwareEditor';
import { HARDWARE_PATH } from './HardwareHub';
import { HardwareNotebook } from './HardwareNotebook';
import { HardwareSimulationView } from './HardwareSimulationView';
import { MakeCodePanel } from './MakeCodePanel';
import { errorMessage } from '@/shared/errorMessage';

export function HardwareWorkspace({ projectId }: { projectId: string }) {
  const owner = useFamilyStore(s => s.activeProfileId);
  const [loaded, setLoaded] = useState<{ owner: string; id: string; project: ProjectRecord | null; error: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (owner) void getProject(owner, projectId).then(project => { if (active) setLoaded({ owner, id: projectId, project, error: 'Cet atelier n’est pas dans ton profil. Il a peut-être été supprimé.' }); }, () => { if (active) setLoaded({ owner, id: projectId, project: null, error: 'L’atelier n’a pas pu s’ouvrir. Ta dernière sauvegarde est gardée. Recharge la page pour réessayer.' }); });
    return () => { active = false; };
  }, [owner, projectId]);
  if (!owner) return <p>Choisis un profil pour ouvrir son atelier.</p>;
  if (!loaded || loaded.owner !== owner || loaded.id !== projectId) return <p role="status">Ouverture de l’atelier…</p>;
  if (!loaded.project) return <ProjectUnavailable projectId={projectId} href={HARDWARE_PATH} title="Mes ateliers micro:bit" error={loaded.error} />;
  if (loaded.project.kind !== 'hardware') return <div className="space-y-4">
    <ProjectReturnLink projectId={projectId} href={HARDWARE_PATH}>Mes ateliers micro:bit</ProjectReturnLink>
    <h1 className="font-display text-2xl">{loaded.project.title}</h1>
    <ButtonLink href={projectPath(loaded.project)}>Ouvrir ce projet dans son atelier</ButtonLink>
  </div>;
  return <Workshop key={`${owner}:${projectId}`} initial={loaded.project} />;
}

function Workshop({ initial }: { initial: ProjectRecord }) {
  const { record, draft, edit, transact, flush, status, error, conflict } = useProjectDraft(initial);
  const [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const [past, setPast] = useState<HardwareProgram[]>([]), [future, setFuture] = useState<HardwareProgram[]>([]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = () => alive.current && useFamilyStore.getState().activeProfileId === initial.ownerId;
  const perform = async (operation: () => Promise<void>) => {
    setBusy(true); setNote('');
    try { await operation(); } catch (e) { if (current()) setNote(errorMessage(e, 'Ta dernière action n’a pas été enregistrée. Réessaie.')); }
    finally { if (current()) setBusy(false); }
  };
  const patch = (value: Partial<ProjectDraft>) => edit(d => ({ ...d, ...value }));
  const patchHardware = (value: Partial<HardwareDraft>) => edit(d => ({ ...d, hardware: { ...d.hardware!, ...value } }));
  const hardware = draft.hardware;
  const activity = getHardwareActivity(initial.activityId);
  const ready = hardware && activity && initial.contentVersion === activity.contentVersion && hardware.program.mode === activity.program.mode;
  const phase = ['build', 'test', 'real'].includes(draft.phase) ? draft.phase : 'build';
  const saveSimulation = () => perform(async () => {
    await flush(); const next = await transact(p => runHardwareSimulation(p.ownerId, p.id, p.revision));
    if (current()) { edit(next.draft, true); setNote('Essai simulé gardé avec ta prédiction et ton programme.'); }
  });
  const saveMeasurement = () => perform(async () => {
    const text = hardware?.pendingMeasurement?.readingText.trim() ?? '';
    const reading = hardware?.program.mode === 'light-threshold' && text !== '' ? Number(text.replace(',', '.')) : null;
    if (reading !== null && (!Number.isFinite(reading) || Math.abs(reading) > 1_000_000 || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text))) throw new Error('Écris un nombre, par exemple 120. Si tu n’as pas mesuré la lumière, laisse la case vide.');
    await flush();
    const next = await transact(p => {
      const { program, pendingMeasurement } = p.draft.hardware!;
      const observedButton = pendingMeasurement?.observedButton;
      return recordHardwareMeasurement(p.ownerId, p.id, {
        reading, observedPattern: pendingMeasurement?.observedPattern ?? null,
        ...(program.mode === 'button' && observedButton?.button === program.button ? { observedButton } : {}),
        prediction: p.draft.prediction, explanation: p.draft.explanation, author: 'child',
      }, p.revision);
    });
    if (current()) { edit(next.draft, true); setNote('Ton observation est gardée. Ce n’est pas une note.'); }
  });
  const saveTransfer = (report: HardwareTransferInput) => perform(async () => {
    await flush(); const next = await transact(p => recordHardwareTransfer(p.ownerId, p.id, report, p.revision));
    if (current()) { edit(next.draft, true); setNote('Ta note sur la connexion est gardée.'); }
  });
  const beforeMakeCode = async () => {
    setBusy(true);
    try { await flush(); await transact(p => createVersion(p.ownerId, p.id, 'Programme préparé pour MakeCode', p.revision)); }
    finally { if (current()) setBusy(false); }
    if (!current()) throw new Error('Le profil a changé. Rouvre cet atelier depuis son profil.');
  };
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ProjectReturnLink projectId={initial.id} href={HARDWARE_PATH} variant="ghost" size="sm">Mes ateliers micro:bit</ProjectReturnLink>
      <p role="status" className="text-xs text-ink-soft">{status === 'saved' ? 'Enregistré sur cet appareil' : status === 'saving' ? 'Enregistrement en cours…' : status === 'error' ? 'Tes derniers changements ne sont pas enregistrés. Ta dernière sauvegarde est gardée.' : 'Enregistrement dans un instant…'}</p>
    </div>
    <header className="space-y-0.5">
      <h1 className="font-display text-2xl font-bold text-ink">{record.title}</h1>
      {phase !== 'build' && <p className="text-sm text-ink-soft">{activity?.instruction ?? 'Ton programme et ton carnet restent enregistrés.'}</p>}
    </header>
    {record.importedFromFile && <p className="text-sm">Ce projet vient d’un fichier. Les essais déjà faits ne comptent pas dans tes progrès. Vérifie ce qui est installé sur ta carte.</p>}
    {error && <div role="alert"><p>{error}{!conflict && ' Garde cette page ouverte pour réessayer.'}</p>{!conflict && <Button disabled={busy} onClick={() => void perform(async () => { await flush(); })}>Réessayer l’enregistrement</Button>}</div>}
    {!ready ? <p>Cet atelier ne peut plus s’ouvrir dans cette version de l’application. Ton travail est gardé. Tu peux en télécharger une copie plus bas.</p> : <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="sr-only">Mon atelier micro:bit</legend>
      <nav aria-label="Étapes de l’atelier" className="flex flex-wrap gap-2">{[{ id: 'build', label: 'Mon programme' }, { id: 'test', label: 'Ma simulation' }, { id: 'real', label: 'Ma carte et mon carnet' }].map(tab => <Button key={tab.id} size="sm" variant={phase === tab.id ? 'soft' : 'ghost'} aria-pressed={phase === tab.id} onClick={() => patch({ phase: tab.id })}>{tab.label}</Button>)}</nav>
      {phase === 'build' && <div className="space-y-3">
        <HardwareEditor program={hardware.program} onChange={program => { setPast(p => [...p, hardware.program].slice(-30)); setFuture([]); patchHardware({ program }); }} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!past.length} onClick={() => { setFuture(f => [hardware.program, ...f]); patchHardware({ program: past.at(-1)! }); setPast(p => p.slice(0, -1)); }}>Annuler le dernier changement</Button><Button size="sm" disabled={!future.length} onClick={() => { setPast(p => [...p, hardware.program]); patchHardware({ program: future[0] }); setFuture(f => f.slice(1)); }}>Rétablir le changement</Button></div>
          <Button variant="primary" onClick={() => patch({ phase: 'test', nextAction: 'Prévoir puis simuler mon programme' })}>Tester à l’écran</Button>
        </div>
      </div>}
      {phase === 'test' && <div className="space-y-3">
        <div className="space-y-1 rounded-card border border-line bg-surface p-3.5">
          <label className="block text-sm font-medium text-ink">Ce que je pense voir<textarea className={`${CONTROL} mt-1`} rows={2} maxLength={2000} value={draft.prediction} onChange={e => patch({ prediction: e.target.value })} /></label>
          <p className="text-xs text-ink-soft">Tu peux en parler avec un proche. Ici, quelques mots suffisent.</p>
        </div>
        <HardwareSimulationView program={hardware.program} inputs={hardware.inputs} onChange={inputs => patchHardware({ inputs })} onSave={() => void saveSimulation()} />
        <Button onClick={() => patch({ phase: 'real', nextAction: 'Préparer la carte et noter ce que je vois' })}>Passer à la carte et au carnet</Button>
      </div>}
      {phase === 'real' && <div className="space-y-4">
        <details className="rounded-xl border border-line px-3.5 py-2"><summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-semibold">Préparer un essai avec un adulte</summary><div className="mt-2 space-y-2 pb-2 text-sm"><p>Il te faut une carte micro:bit V2, un câble USB qui transporte les données, et Chrome ou Edge sur Windows.</p><ol className="list-decimal space-y-1.5 pl-5"><li>Branche la carte seule (sans moteur ni accessoire).</li><li>Touche « Sauvegarder puis ouvrir MakeCode », puis « Ouvrir ce programme dans MakeCode ».</li><li>Choisis « Télécharger » dans MakeCode pour copier le programme sur la carte.</li><li>Regarde ce qui s’allume sur la vraie carte et note-le dans ton carnet ci-dessous.</li></ol><p>Quand la carte démarre, attends une seconde avant de noter la lumière. Le capteur a besoin de ce temps pour se réveiller.</p></div></details>
        <MakeCodePanel program={hardware.program} beforeOpen={beforeMakeCode} />
        <HardwareNotebook hardware={hardware} prediction={draft.prediction} explanation={draft.explanation} onPatch={patchHardware} onExplanation={explanation => patch({ explanation })} onSaveMeasurement={() => void saveMeasurement()} onSaveTransfer={report => void saveTransfer(report)} />
        <Button disabled={!draft.explanation.trim()} onClick={() => void perform(async () => {
          await flush(); const frozen = await transact(p => createVersion(p.ownerId, p.id, 'Explication de mon essai matériel', p.revision));
          await transact(p => recordObservation(p.ownerId, p.id, { versionId: frozen.currentVersionId, competenceId: 'COMP-13', context: p.draft.entrySource, taskType: 'explanation', result: `Compréhension non évaluée. ${p.draft.explanation}`, aids: p.draft.aids, author: 'child' }, p.revision));
          if (current()) setNote('Explication gardée. Ta famille peut la lire. Ce n’est pas une note.');
        })}>Garder mon explication pour ma famille</Button>
        <ObservationsList projects={[record]} />
      </div>}
    </fieldset>}
    <p role="status" className={busy || note ? 'text-sm text-ink' : 'sr-only'}>{busy ? 'Enregistrement en cours…' : note}</p>
    <div className="grid grid-cols-1 items-start gap-3 border-t border-line pt-3 lg:grid-cols-2">
      <details className="rounded-card border border-line px-3.5 py-1.5"><summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-semibold">Versions, copie et suppression</summary><fieldset disabled={busy} className="mt-3 min-w-0 space-y-3 pb-2">
        <label className="block text-sm">Ce que je ferai la prochaine fois<input className={CONTROL} maxLength={500} value={draft.nextAction} onChange={e => patch({ nextAction: e.target.value })} /></label>
        <p className="text-xs text-ink-soft">Une version est une copie de ton travail à ce moment. Tu pourras la reprendre plus tard.</p>
        <Button size="sm" onClick={() => void perform(async () => { await flush(); await transact(p => createVersion(p.ownerId, p.id, 'Sauvegarde de mon atelier matériel', p.revision)); })}>Garder une version</Button>
        <ul className="space-y-2">{record.versions.map((version, index) => <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2 text-sm"><span>Version {index + 1} · {version.reason}</span><Button size="sm" onClick={() => void perform(async () => { await flush(); const next = await transact(p => restoreVersion(p.ownerId, p.id, version.id, p.revision)); if (current()) { edit(next.draft, true); setPast([]); setFuture([]); setNote('Tu as repris ce programme. Tes essais et tes observations sont toujours là.'); } })}>Reprendre la version {index + 1}</Button></li>)}</ul>
        <p className="text-xs text-ink-soft">La copie contient ton programme, ton carnet, tes essais, tes versions et tes explications. Ton atelier est seulement sur cet appareil : télécharge une copie pour ne pas le perdre ou pour changer d’appareil.</p><Button size="sm" onClick={() => void perform(async () => { await flush(); const text = await exportProject(initial.ownerId, initial.id); if (current()) downloadProject(text, record.title); })}>Télécharger cet atelier</Button>
        <p className="text-xs text-ink-soft">Dans « Mes projets », tu peux supprimer cet atelier. Tout son contenu sera effacé de cet appareil. Les copies téléchargées, les copies dans MakeCode et le programme déjà sur la carte ne seront pas effacés.</p><ButtonLink href="/moi/projets" size="sm" variant="ghost">Gérer ou supprimer cet atelier</ButtonLink>
      </fieldset></details>
      {ready && <details className="rounded-card border border-line px-3.5 py-1.5"><summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-medium">Les limites de cet atelier</summary><div className="mt-2 space-y-2 pb-2 text-sm"><p>Sur la vraie carte, garde le bouton appuyé un petit moment. Si tu vas trop vite, la carte peut ne pas le voir.</p><p>Ici, tu commandes seulement les 25 lumières. Tu ne peux pas commander un moteur, la radio ou un objet branché sur la carte.</p><p>Tu peux garder jusqu’à 20 simulations, 50 observations et 100 versions par atelier.</p></div></details>}
    </div>
  </div>;
}
