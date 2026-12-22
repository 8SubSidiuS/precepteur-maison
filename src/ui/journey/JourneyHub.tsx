'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { JOURNEY_ACTIVITY } from '@/engines/journey/catalogue';
import { createJourneyProject, createInitialJourneyDraft, type ProjectDraft, type ProjectRecord, type Rehearsal } from '@/stores/projects';
import { browserSessionStorage, childStorageKey } from '@/stores/storageKeys';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink, PageHeader } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { useProjects } from '@/ui/programming/useProjects';
import { FIRST_REHEARSAL, StageRehearsal } from './StageRehearsal';
import { projectListItems, rehearsalSummary } from './rehearsal';
import { errorMessage } from '@/shared/errorMessage';

export const FIRST_IDEA_ACTION = 'Décrire ou dessiner ma curiosité';
export const JOURNEY_PATH = '/hors-piste/studio/projets';
export const JOURNEY_STAGES = { curiosity: 'Curiosité à garder', active: 'Projet en cours', paused: 'En pause', complete: 'Projet terminé' };
export function initialJourneyProjectDraft(entry: 'studio' | 'dojo' = 'studio'): ProjectDraft {
  return { program: null, scene: null, journey: createInitialJourneyDraft(), phase: 'curiosity', entrySource: entry, brief: { destination: '', constraint: '', success: '' }, prediction: '', explanation: '', aids: [], nextAction: FIRST_IDEA_ACTION, selectedBlockId: null, echo: null };
}
function SavedJourneys({ projects, entry }: { projects: ProjectRecord[]; entry: string }) {
  const journeys = projectListItems(projects).filter(({ project }) => project.kind === 'journey');
  if (!journeys.length) return <p>Ta première idée apparaîtra ici.</p>;
  return <ul className="grid gap-3 md:grid-cols-2">{journeys.map(({ project, title }) => {
    const journey = project.draft.journey!;
    return <li key={project.id} className="space-y-2 rounded-card border border-line bg-surface p-4">
      <p className="text-sm text-ink-soft">{JOURNEY_STAGES[journey.stage]}</p>
      <h3 className="font-display text-xl">{title}</h3>
      {(journey.curiosity.text || journey.curiosity.drawing?.caption) && <p className="line-clamp-2">{journey.curiosity.text || journey.curiosity.drawing?.caption}</p>}
      {journey.rehearsal && <p>{rehearsalSummary(journey.rehearsal)}</p>}
      <p>Prochaine action : {project.draft.nextAction || 'à choisir'}</p>
      <ButtonLink href={`${JOURNEY_PATH}/${project.id}${entry !== project.draft.entrySource ? '?entry=' + entry : ''}`}>Reprendre {title}</ButtonLink>
    </li>;
  })}</ul>;
}

function RehearsalPreview({ onKeep, disabled, busy }: { onKeep: (take: Rehearsal) => void; disabled: boolean; busy: boolean }) {
  const [take, setTake] = useState(FIRST_REHEARSAL);
  return <>
    <fieldset disabled={busy} className="min-w-0"><legend className="sr-only">Essai libre</legend><StageRehearsal take={take} onChange={setTake} /></fieldset>
    <Button disabled={disabled} onClick={() => onKeep(take)}>Garder mon essai dans mon carnet</Button>
  </>;
}
export function JourneyHub() {
  const owner = useFamilyStore(s => s.activeProfileId);
  const search = useSearchParams();
  const entry = search.get('entry') === 'dojo' ? 'dojo' : 'studio';
  const preview = search.get('essai') === 'regie';
  return <OwnedJourneyHub key={JSON.stringify([owner, entry])} entry={entry} preview={preview} owner={owner} />;
}
type HubView = { entry: 'studio' | 'dojo'; preview: boolean };
function OwnedJourneyHub({ owner, ...props }: HubView & { owner: string | null }) {
  const [title, updateTitle] = useState('');
  const key = owner ? childStorageKey('precepteur-titre-curiosite-' + props.entry, owner) : null;
  useEffect(() => {
    try { updateTitle(key ? browserSessionStorage()?.getItem(key) ?? '' : ''); } catch { /* Stockage privé indisponible. */ }
  }, [key]);
  function setTitle(value: string) {
    updateTitle(value);
    if (!key) return;
    try {
      if (value) browserSessionStorage()?.setItem(key, value);
      else browserSessionStorage()?.removeItem(key);
    } catch { /* Le titre reste disponible sur cet écran. */ }
  }
  return <CurrentJourneyHub key={String(props.preview)} {...props} title={title} setTitle={setTitle} />;
}
function CurrentJourneyHub({ entry, preview, title, setTitle }: HubView & { title: string; setTitle: (title: string) => void }) {
  const { owner, projects, loading, error } = useProjects();
  const router = useRouter();
  const [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const alive = useRef(true);
  const creatingFor = useRef<string | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = () => alive.current && useFamilyStore.getState().activeProfileId === owner;
  const hubPath = JOURNEY_PATH + (entry === 'dojo' ? '?entry=dojo' : '');
  const create = async (projectTitle: string, rehearsal?: Rehearsal) => {
    if (!owner || !current() || creatingFor.current === owner) return;
    creatingFor.current = owner;
    setBusy(true); setNote('');
    const draft = initialJourneyProjectDraft(entry);
    if (rehearsal && draft.journey) {
      draft.journey.rehearsal = rehearsal;
      draft.journey.role = rehearsal.role === 'observe' ? 'observer' : 'tester';
      draft.nextAction = 'Retrouver la régie du spectacle';
    }
    try {
      const record = await createJourneyProject(owner, { title: projectTitle, activityId: JOURNEY_ACTIVITY.id, contentVersion: JOURNEY_ACTIVITY.contentVersion, draft });
      if (current()) {
        if (!rehearsal) setTitle('');
        router.push(`${JOURNEY_PATH}/${record.id}`);
      }
    } catch (e) {
      if (creatingFor.current === owner) creatingFor.current = null;
      if (current()) { setBusy(false); setNote(errorMessage(e, 'Ta curiosité n’a pas pu être enregistrée. Réessaie.')); }
    }
  };
  if (preview) return <div className="space-y-4">
    <ButtonLink href={hubPath} variant="ghost">Retour au carnet</ButtonLink>
    <h1 className="sr-only">Essai libre au théâtre</h1>
    <RehearsalPreview busy={busy} disabled={!owner || busy || loading || Boolean(error)} onKeep={take => void create('Ma régie du spectacle', take)} />
    {(error || note) && <p role="alert">{error || note}</p>}
  </div>;
  return <div className="space-y-5">
    <ButtonLink href={entry === 'dojo' ? '/dojo' : '/hors-piste/studio#studio-projet-projets'} variant="ghost">Retour au {entry === 'dojo' ? 'Permis PC' : 'Studio'}</ButtonLink>
    <PageHeader title="Mes curiosités et projets" lead="Note une question ou reprends un projet." />
    <section className="max-w-2xl space-y-3 rounded-card border-2 border-cap bg-raised p-5"><h2 className="font-display text-2xl">Une nouvelle idée</h2><p>Tu peux laisser le titre vide. Dans ton carnet, écris ta question ou fais un dessin.</p>
      <label className="block">Un titre pour la retrouver<input className={CONTROL} maxLength={100} value={title} onChange={e => setTitle(e.target.value)} placeholder="Par exemple : ranger mes cartes" /></label>
      <Button variant="primary" disabled={!owner || busy || loading || Boolean(error)} onClick={() => void create(title.trim() || 'Une curiosité à explorer')}>Ouvrir mon carnet</Button>
      <ButtonLink href={JOURNEY_PATH + '?essai=regie' + (entry === 'dojo' ? '&entry=dojo' : '')}>Essayer la régie du spectacle</ButtonLink>
    </section>
    {(error || note) && <p role="alert">{error || note}</p>}
    <section className="space-y-3"><h2 className="font-display text-2xl">À retrouver</h2>{loading ? <p role="status">Lecture du carnet…</p> : <SavedJourneys entry={entry} projects={projects} />}</section>
    <p className="text-sm text-ink-soft">Tes projets sont seulement sur cet appareil. Pour ne pas les perdre, ou pour les ouvrir ailleurs, télécharge une copie de chaque projet.</p>
    <ButtonLink href="/moi/projets" variant="ghost">Gérer mes projets et mes copies</ButtonLink>
  </div>;
}
