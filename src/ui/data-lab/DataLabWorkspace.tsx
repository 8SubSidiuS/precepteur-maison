'use client';
import { useEffect, useRef, useState } from 'react';
import { DATA_LAB_ACTIVITY, DATA_LAB_ACTIVITY_ID, featureKey, isModelStale, oracleQuay, reserveTestCards, shouldOfferFreshTest, testFingerprint, trainingFingerprint, type DataLabDraft, type Dataset } from '@/engines/data-lab';
import { createVersion, evaluateDataLab, exportProject, getProject, recordObservation, restoreVersion, trainDataLab, type ProjectDraft, type ProjectRecord } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ProjectReturnLink, ProjectUnavailable } from '@/ui/programming/ProjectReturnLink';
import { Button, ButtonLink } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { useProjectDraft } from '@/ui/programming/useProjectDraft';
import { downloadProject } from '@/ui/programming/files';
import { ObservationsList } from '@/ui/programming/ProjectObservations';
import { DataLabCards } from './DataLabCards';
import { DataLabResults } from './DataLabResults';
import { ParcelExperiment } from './ParcelExperiment';
import { DATA_LAB_PATH } from './DataLabHub';
import { projectPath } from '@/ui/programming/projectPath';
import { errorMessage } from '@/shared/errorMessage';

export function DataLabWorkspace({ projectId }: { projectId: string }) {
  const owner = useFamilyStore(s => s.activeProfileId);
  const [loaded, setLoaded] = useState<{ owner: string; id: string; project: ProjectRecord | null; error: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (owner) void getProject(owner, projectId).then(project => { if (active) setLoaded({ owner, id: projectId, project, error: 'Ce laboratoire n’est pas dans ton profil. Il a peut-être été supprimé.' }); }, () => { if (active) setLoaded({ owner, id: projectId, project: null, error: 'Le laboratoire n’a pas pu s’ouvrir. Ta dernière sauvegarde est gardée. Recharge la page pour réessayer.' }); });
    return () => { active = false; };
  }, [owner, projectId]);
  if (!owner) return <p>Choisis un profil pour ouvrir son laboratoire.</p>;
  if (!loaded || loaded.owner !== owner || loaded.id !== projectId) return <p role="status">Ouverture du laboratoire…</p>;
  if (!loaded.project) return <ProjectUnavailable projectId={projectId} href={DATA_LAB_PATH} title="Mes laboratoires" error={loaded.error} />;
  if (loaded.project.kind !== 'data-lab') return <div className="space-y-4">
    <ProjectReturnLink projectId={projectId} href={DATA_LAB_PATH}>Mes laboratoires</ProjectReturnLink>
    <h1 className="font-display text-2xl">{loaded.project.title}</h1>
    <ButtonLink href={projectPath(loaded.project)}>{loaded.project.kind === 'journey' ? 'Ouvrir cette curiosité ou ce projet' : loaded.project.kind === 'hardware' ? 'Ouvrir cet atelier micro:bit' : 'Ouvrir ce projet de programmation'}</ButtonLink>
  </div>;
  return <Lab key={`${owner}:${projectId}`} initial={loaded.project} />;
}

function Lab({ initial }: { initial: ProjectRecord }) {
  const { record, draft, edit, transact, flush, status, error, conflict } = useProjectDraft(initial);
  const [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const [reviewCardId, setReviewCardId] = useState<string | null>(null);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const compareButton = useRef<HTMLButtonElement>(null);
  const ruleHeading = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true);
  const actionFocus = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = () => alive.current && useFamilyStore.getState().activeProfileId === initial.ownerId;
  const perform = async (op: () => Promise<void>) => {
    if (!current()) return;
    actionFocus.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setBusy(true); setNote('');
    try { await op(); } catch (e) { if (current()) setNote(errorMessage(e, 'Ta dernière action n’a pas été enregistrée. Réessaie.')); }
    finally { if (current()) setBusy(false); }
  };
  useEffect(() => {
    if (busy || !actionFocus.current) return;
    const trigger = actionFocus.current;
    actionFocus.current = null;
    if (!current() || !trigger.isConnected || trigger.matches(':disabled')) return;
    const active = document.activeElement;
    if (!active || active === document.body || active === trigger || active.matches(':disabled')) trigger.focus();
  }, [busy]);
  const patch = (value: Partial<ProjectDraft>) => edit(d => ({ ...d, ...value }));
  const lab = draft.dataLab;
  const patchLab = (value: Partial<DataLabDraft>) => edit(d => ({ ...d, dataLab: { ...d.dataLab!, ...value } }));
  const replaceDataset = (dataset: Dataset) => {
    if (!lab) return;
    patchLab({ dataset, seenFeatureKeys: [...new Set([...lab.seenFeatureKeys, ...lab.dataset.cards.map(c => featureKey(c.features)), ...dataset.cards.map(c => featureKey(c.features))])] });
  };
  const snapshot = async (operation: typeof trainDataLab) => {
    await flush();
    const next = await transact(p => operation(p.ownerId, p.id, p.revision));
    if (current()) edit(next.draft, true);
  };
  const exportFile = () => perform(async () => { await flush(); const text = await exportProject(initial.ownerId, initial.id); if (current()) downloadProject(text, record.title); });
  const ready = lab && initial.activityId === DATA_LAB_ACTIVITY_ID && initial.contentVersion === '1';
  const phase = ['examples', 'learn', 'compare'].includes(draft.phase) ? draft.phase : 'examples';
  const stale = lab ? isModelStale(lab.dataset, lab.model) || lab.k !== lab.model?.k : true;
  const lastIndex = (lab?.evaluations.length ?? 0) - 1;
  const shownIndex = reviewIndex !== null && reviewIndex <= lastIndex ? reviewIndex : lastIndex;
  const shown = lab?.evaluations[shownIndex];
  const modelOrRuleChanged = shown && lab && (shown.trainingFingerprint !== trainingFingerprint(lab.dataset) ||
    shown.rule.feature !== lab.rule.feature || shown.rule.threshold !== lab.rule.threshold || shown.modelSnapshot.k !== lab.k);
  const testChanged = shown && lab && shown.testFingerprint !== testFingerprint(lab.dataset);
  // Le dernier essai peut encore mener aux autres étiquettes intactes pendant leur correction.
  const training = lab?.dataset.cards.filter(c => c.split === 'train') ?? [];
  const toSort = training.filter(c => c.label === null).length;
  const reviewableCards = new Set(shown?.rows.filter(row => shownIndex === lastIndex && !modelOrRuleChanged && !row.labelMatchesActivity && lab?.dataset.cards.some(card =>
    card.id === row.card.id && card.split === 'test' && card.label === row.expected &&
    featureKey(card.features) === featureKey(row.card.features),
  )).map(row => row.card.id));
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ProjectReturnLink projectId={initial.id} href={DATA_LAB_PATH} variant="ghost" size="sm">Mes laboratoires</ProjectReturnLink>
      <p role="status" className="text-xs text-ink-soft">{status === 'saved' ? 'Enregistré sur cet appareil' : status === 'saving' ? 'Enregistrement en cours…' : status === 'error' ? 'Tes derniers changements ne sont pas enregistrés. Ta dernière sauvegarde est gardée.' : 'Enregistrement dans un instant…'}</p>
    </div>
    <header className="space-y-0.5">
      <h1 className="font-display text-xl font-bold text-ink sm:text-2xl">{record.title}</h1>
      <p className="text-sm text-ink-soft"><strong>5 cm ou moins → quai A. Plus de 5 cm → quai B.</strong></p>
    </header>
    {record.importedFromFile && <p className="text-sm">Ce projet vient d’un fichier. Les essais déjà faits ne comptent pas dans tes progrès.</p>}
    {error && <div role="alert"><p>{error}{!conflict && ' Garde cette page ouverte pour réessayer.'}</p>{!conflict && <Button disabled={busy} onClick={() => void perform(async () => { await flush(); })}>Réessayer l’enregistrement</Button>}</div>}
    {!ready ? <p>Ce laboratoire ne peut plus s’ouvrir dans cette version de l’application. Ton travail est gardé. Tu peux en télécharger une copie plus bas.</p> : <fieldset disabled={busy} className="min-w-0 space-y-2 sm:space-y-4">
      <legend className="sr-only">Mon laboratoire de données</legend>
      {phase === 'examples' && <div className="space-y-4">
        <DataLabCards dataset={lab.dataset} onChange={replaceDataset} reviewCardId={reviewCardId} onReviewFocused={() => setReviewCardId(null)} />
        <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Une aide pour les étiquettes</summary><div className="mt-3 space-y-3"><p>L’étiquette, c’est le quai écrit sur le colis. Ce bouton remplace tous tes choix par les quais de la règle du port. Cette aide reste notée dans ton projet.</p><Button onClick={() => {
          edit(d => ({ ...d, dataLab: { ...d.dataLab!, dataset: { version: 1, cards: d.dataLab!.dataset.cards.map(c => ({ ...c, label: oracleQuay(c.features) })) } }, aids: [...new Set([...d.aids, 'Étiquettes de l’activité utilisées'])] }));
        }}>Utiliser les étiquettes de l’activité</Button></div></details>
        {training.length > 0 && !toSort && <Button variant="primary" onClick={() => patch({ phase: 'learn', nextAction: 'Entraîner puis comparer une règle' })}>Passer à l’entraînement</Button>}
      </div>}
      <nav aria-label="Étapes du laboratoire" className="hp-colis-etapes flex flex-wrap gap-2">{[{ id: 'examples', label: 'Trier' }, { id: 'learn', label: 'Apprendre' }, { id: 'compare', label: 'Comparer' }].map(tab => <Button key={tab.id} size="sm" variant={phase === tab.id ? 'soft' : 'ghost'} aria-pressed={phase === tab.id} onClick={() => patch({ phase: tab.id })}>{tab.label}</Button>)}</nav>
      {phase === 'learn' && <section className="max-w-3xl space-y-4 rounded-card border border-line bg-raised p-5">
        <h2 className="font-display text-2xl">Comment la machine choisit-elle un quai ?</h2>
        <p>Pour un nouveau colis, la machine cherche les exemples qui lui ressemblent le plus. Elle regarde la longueur <strong>et la masse</strong>. Ces exemples s’appellent ses « voisins ».</p>
        <p>Avec 1 voisin, elle copie son quai. Avec 3 voisins, elle choisit le quai qui revient le plus souvent.</p>
        {!training.length || toSort > 0 ? <div className="space-y-2">
          <p>{training.length ? `Il reste ${toSort} colis à trier avant l’entraînement.` : 'Ajoute au moins un colis pour apprendre, puis choisis son quai.'}</p>
          <Button variant="primary" onClick={() => patch({ phase: 'examples' })}>Reprendre le tri</Button>
        </div> : <>
          <label className="block">Nombre de voisins<select className={CONTROL} value={lab.k} onChange={e => patchLab({ k: Number(e.target.value) as 1 | 3 })}><option value={1}>1 voisin</option><option value={3}>3 voisins</option></select></label>
          <p>{training.length} colis pour apprendre et {lab.dataset.cards.filter(c => c.split === 'test').length} colis pour tester.</p>
          {training.length < lab.k && <p>Pour utiliser trois voisins, il faut au moins trois exemples. Choisis un seul voisin ou ajoute des colis.</p>}
          <Button variant="primary" disabled={training.length < lab.k} onClick={() => void perform(async () => { await snapshot(trainDataLab); if (current()) setNote('La machine a appris avec tes exemples. Ce qu’elle a appris s’appelle un modèle. Essaie maintenant un autre colis.'); })}>Entraîner sur cet appareil</Button>
        </>}
        {lab.model && <p>Ton modèle, c’est ce que la machine a appris avec {lab.model.training.length} exemple{lab.model.training.length > 1 ? 's' : ''} et {lab.model.k === 1 ? '1 voisin' : '3 voisins'}. {stale ? 'Depuis, tu as changé les exemples ou le nombre de voisins. Entraîne-la à nouveau avant de comparer.' : 'Il est à jour.'}</p>}
        {lab.model && !stale && <ParcelExperiment key={`${lab.model.trainingFingerprint}:${lab.model.k}:${testFingerprint(lab.dataset)}`} model={lab.model} dataset={lab.dataset} onInspect={parcels => {
          const keys = parcels.map(featureKey);
          if (keys.every(key => lab.seenFeatureKeys.includes(key))) return;
          patchLab({ seenFeatureKeys: [...new Set([...lab.seenFeatureKeys, ...keys])] });
        }} />}
        <details className="child-options"><summary>Comment fonctionne ce modèle ?</summary><p className="text-sm text-ink-soft">Cette méthode s’appelle « les plus proches voisins ». Ton appareil fait le calcul tout seul, sans Internet. Cette machine compare des nombres. Une IA qui écrit des phrases fonctionne autrement.</p></details>
        <Button onClick={() => patch({ phase: 'compare', nextAction: 'Choisir une règle et regarder les erreurs' })}>Choisir ma règle</Button>
      </section>}
      {phase === 'compare' && <div className="space-y-5">
        <section className="space-y-4 rounded-card border border-line bg-raised p-5"><h2 ref={ruleHeading} tabIndex={-1} className="font-display text-2xl">Ma règle à comparer</h2>
          <p>Choisis une mesure et une limite. Jusqu’à cette limite, le colis va au quai A. Au-dessus, il va au quai B.</p>
          <div className="flex flex-wrap gap-4"><label>Mesure de ma règle<select className={CONTROL} value={lab.rule.feature} onChange={e => edit(d => ({ ...d, brief: { ...d.brief, success: '' }, dataLab: { ...d.dataLab!, rule: { ...d.dataLab!.rule, feature: e.target.value as 'length' | 'mass' } } }))}><option value="length">Longueur (cm)</option><option value="mass">Masse (g)</option></select></label>
          <label>Limite de ma règle<select className={CONTROL} value={lab.rule.threshold} onChange={e => edit(d => ({ ...d, brief: { ...d.brief, success: '' }, dataLab: { ...d.dataLab!, rule: { ...d.dataLab!.rule, threshold: Number(e.target.value) } } }))}>{Array.from({ length: 9 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label></div>
          <Button onClick={() => patch({ brief: { ...draft.brief, success: `${lab.rule.feature === 'length' ? 'Longueur' : 'Masse'} de ${lab.rule.threshold} ${lab.rule.feature === 'length' ? 'cm' : 'g'} ou moins → A, sinon B` } })}>Garder cette règle</Button>
          {draft.brief.success && <p>Règle gardée : {lab.rule.feature === 'length' ? 'longueur' : 'masse'} de {lab.rule.threshold} {lab.rule.feature === 'length' ? 'cm' : 'g'} ou moins → Quai A ; plus de {lab.rule.threshold} {lab.rule.feature === 'length' ? 'cm' : 'g'} → Quai B.</p>}
          {stale && <p>Entraîne d’abord la machine dans « Apprendre ». Tu pourras comparer ensuite.</p>}
          <Button ref={compareButton} variant="primary" disabled={stale || !draft.brief.success} onClick={() => void perform(async () => {
            await snapshot(evaluateDataLab);
            if (current()) { setReviewIndex(null); setNote('Comparaison gardée. La machine et ta règle ont trié les mêmes colis.'); }
          })}>Comparer sur les mêmes colis</Button>
        </section>
        {shown ? <>
          {lab.evaluations.length > 1 && <label className="block">Comparaison à relire
            <select className={CONTROL} value={shownIndex} onChange={event => setReviewIndex(Number(event.target.value))}>
              {lab.evaluations.map((_, index) => <option key={index} value={index}>Essai {index + 1}{index === lastIndex ? ' (le plus récent)' : ''}</option>)}
            </select>
          </label>}
          <p className="text-sm">À l’essai {shownIndex + 1}, ta règle envoyait au quai A les colis de {shown.rule.threshold} {shown.rule.feature === 'length' ? 'cm' : 'g'} ou moins. La machine regardait {shown.modelSnapshot.k === 1 ? 'un voisin' : 'trois voisins'}.</p>
          {testChanged && <p className="text-sm font-semibold">Les colis de test ou leurs étiquettes ont changé depuis cet essai.</p>}
          {modelOrRuleChanged && <p className="text-sm font-semibold">Les réglages ou les exemples d’entraînement ont changé depuis cet essai.</p>}
          <DataLabResults evaluation={shown} reviewableCards={reviewableCards} onReviewReference={cardId => {
            setReviewCardId(cardId);
            patch({ phase: 'examples' });
          }} />
        </> : <p>Tu n’as pas encore fait de comparaison. Garde ta règle, puis touche « Comparer sur les mêmes colis ».</p>}
        {shouldOfferFreshTest(lab) && <section className="space-y-3 rounded-xl border-2 border-kelp p-4"><h2 className="font-display text-xl">Essayer de nouveaux colis surprises</h2><p>Tu as déjà fait plusieurs tests avec ces colis. Ta règle marche peut-être seulement avec eux. Essaie des colis que tu n’as jamais vus.</p><Button onClick={() => {
          const fresh = reserveTestCards(lab.dataset, lab.seenFeatureKeys, lab.generation);
          if (!fresh.valid) { setNote(fresh.error.message); return; }
          patchLab({ dataset: { version: 1, cards: [...lab.dataset.cards.filter(c => c.split === 'train'), ...fresh.value] }, generation: lab.generation + 1, seenFeatureKeys: [...new Set([...lab.seenFeatureKeys, ...lab.dataset.cards.map(c => featureKey(c.features)), ...fresh.value.map(c => featureKey(c.features))])] });
          setReviewIndex(null);
          setNote('De nouveaux colis t’attendent pour le test. Tu peux toujours relire tes anciennes comparaisons.');
          const next = compareButton.current?.disabled ? ruleHeading.current : compareButton.current;
          next?.focus();
        }}>Prendre de nouveaux colis</Button></section>}
        <section className="space-y-3"><h2 className="font-display text-xl">Ce que je peux expliquer</h2><label className="block">Raconte une erreur, ce que tu as changé, ou ce que la machine ne sait pas faire<textarea className={CONTROL} rows={3} maxLength={2000} value={draft.explanation} onChange={e => patch({ explanation: e.target.value })} /></label><p className="text-sm">Tu peux en parler à un proche, puis garder quelques mots ici. Évite les noms et les informations personnelles.</p>
          <Button disabled={!draft.explanation.trim()} onClick={() => void perform(async () => {
            await flush(); const frozen = await transact(p => createVersion(p.ownerId, p.id, 'Mon explication', p.revision));
            await transact(p => recordObservation(p.ownerId, p.id, { versionId: frozen.currentVersionId, competenceId: 'COMP-15', context: draft.entrySource, taskType: 'explanation', result: `Compréhension non évaluée. ${draft.explanation}`, aids: draft.aids, author: 'child' }, p.revision));
            if (current()) setNote('Explication gardée. Ta famille peut la lire. Ce n’est pas une note.');
          })}>Garder mon explication</Button><ObservationsList projects={[record]} />
        </section>
      </div>}
      <details className="rounded-xl border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">Les limites de cet atelier</summary><div className="mt-3 space-y-2 text-sm"><p>Les colis sont inventés. La machine connaît seulement leur longueur et leur masse. Elle peut prendre un hasard pour une règle. Réussir ce test ne veut pas dire qu’elle réussira avec d’autres colis.</p><p>Tu peux garder 20 comparaisons, 80 colis et 100 versions. Télécharge une copie avant de recommencer un laboratoire.</p><p>{DATA_LAB_ACTIVITY.instruction}</p></div></details>
    </fieldset>}
    <p role="status">{busy ? 'Enregistrement en cours…' : note}</p>
    <details className="rounded-card border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Versions, copie et suppression</summary><fieldset disabled={busy} className="mt-4 min-w-0 space-y-4">
      <label className="block">Ce que je ferai la prochaine fois<input className={CONTROL} maxLength={500} value={draft.nextAction} onChange={e => patch({ nextAction: e.target.value })} /></label>
      <p className="text-sm text-ink-soft">Une version est une copie de ton travail à ce moment. Tu pourras la reprendre plus tard.</p>
      <Button onClick={() => void perform(async () => { await flush(); await transact(p => createVersion(p.ownerId, p.id, 'Sauvegarde du laboratoire', p.revision)); })}>Garder une version</Button>
      <ul className="space-y-2">{record.versions.map((version, i) => <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2"><span>Version {i + 1} · {version.reason}</span><Button size="sm" onClick={() => void perform(async () => { await flush(); const restored = await transact(p => restoreVersion(p.ownerId, p.id, version.id, p.revision)); if (current()) { edit(restored.draft, true); setReviewIndex(null); setNote('Tu as repris cette ancienne version. Les autres sont toujours là.'); } })}>Reprendre la version {i + 1}</Button></li>)}</ul>
      <p className="text-sm">La copie contient tes colis, leurs étiquettes, ce que la machine a appris, tes résultats, tes versions et tes explications. Ton laboratoire est seulement sur cet appareil : télécharge une copie pour ne pas le perdre ou pour changer d’appareil.</p><Button onClick={() => void exportFile()}>Télécharger ce laboratoire</Button>
      <p className="text-sm">Dans « Mes projets », tu peux supprimer ce laboratoire. Tout son contenu sera effacé de cet appareil : colis, résultats, versions et explications. Les copies déjà téléchargées ne seront pas effacées.</p><ButtonLink href="/moi/projets" variant="ghost">Gérer ou supprimer ce laboratoire</ButtonLink>
    </fieldset></details>
    <p className="text-xs text-ink-soft">Les calculs se font sur cet appareil, et tes colis y restent. Ils ne sont envoyés à aucune IA ni à aucun autre service. Ce laboratoire n’utilise ni micro ni photo. D’autres parties de l’application peuvent utiliser Internet.</p>
  </div>;
}
