'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Download, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { PROGRAMMING_ACTIVITIES } from '@/engines/programming';
import { createProject, deleteProject, exportProject, importProject, type ProjectDraft } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { EtudeEsquisse } from '@/ui/hors-piste/EtudeEsquisse';
import { useReturnToCard } from '@/ui/hooks';
import { projectListItems, rehearsalSummary } from '@/ui/journey/rehearsal';
import { Button, ButtonLink, PageHeader } from '@/ui/kit';
import { FirstStep } from '@/ui/kit/FirstStep';
import { downloadProject } from './files';
import { ObservationsList } from './ProjectObservations';
import { CreationShelf } from './CreationShelf';
import { useProjects } from './useProjects';
import { projectPath } from './projectPath';
import { errorMessage } from '@/shared/errorMessage';

export const PROJECTS_PATH = '/hors-piste/studio/programmer';
export function ProjectsHub({ entry = 'studio', collection = false }: { entry?: 'dojo' | 'studio'; collection?: boolean }) {
  const router = useRouter();
  const { owner, projects, loading, error, warning, reload } = useProjects();
  useReturnToCard('projet-', collection && !loading);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  useEffect(() => { setBusy(false); setNote(''); setPendingDelete(null); }, [owner]);
  const active = () => owner && useFamilyStore.getState().activeProfileId === owner;
  const perform = async (action: () => Promise<void>) => {
    setBusy(true); setNote('');
    try { await action(); } catch (e) { if (active()) setNote(errorMessage(e, 'Le projet n’a pas pu être enregistré. Tes autres projets sont gardés. Réessaie.')); }
    finally { if (active()) setBusy(false); }
  };
  const firstProject = collection && !projects.length && !loading && !error && !warning;
  return <div className="space-y-6">
    {collection ? <>
      <ButtonLink href="/moi#rubrique-projets" variant="ghost">Mon espace</ButtonLink>
      <PageHeader title="Mes projets" />
      {firstProject ? (
        <FirstStep scene="projets" actions={
          <ButtonLink href="/hors-piste/studio" variant="primary">Explorer les ateliers du Studio</ButtonLink>
        }>
          <h2>Projets du Studio</h2>
          <p>Ton premier projet apparaîtra ici.</p>
          <p className="reading text-ink-soft">Choisis un atelier. Tu pourras continuer ton projet sur cet appareil.</p>
        </FirstStep>
      ) : <h2 className="font-display text-xl">Projets du Studio</h2>}
    </> : <>
      <ButtonLink href={entry === 'dojo' ? '/dojo' : '/hors-piste/studio#studio-projet-programmer'} variant="ghost">{entry === 'dojo' ? 'Retour au Permis PC' : 'Retour au Studio'}</ButtonLink>
      <PageHeader title="Je programme" lead="Programmer, c’est donner des instructions dans le bon ordre. Ici, chaque instruction est un bloc. Choisis une scène pour commencer." />
      <ButtonLink href="/hors-piste/studio/projets">Mes projets</ButtonLink>
      <p className="reading max-w-3xl text-ink-soft">Atelier nouveau, encore à l’essai. Tu peux le faire seul ou avec un adulte.</p>
      <div className="studio-scenes grid gap-4 md:grid-cols-3">{PROGRAMMING_ACTIVITIES.slice(0, 3).map(activity => <section key={activity.id} className="flex flex-col gap-3 rounded-card border-2 border-line bg-raised p-5">
        <h2 className="font-display text-xl">{activity.title}</h2>
        <p className="reading text-sm">{activity.instruction}</p>
        <Button className="mt-auto" disabled={!owner || busy || loading || Boolean(error)} onClick={() => void perform(async () => {
          if (!owner) return;
          const draft: ProjectDraft = { program: { version: 1, blocks: [] }, scene: structuredClone(activity.scene), phase: 'mission', entrySource: entry,
            brief: { destination: '', constraint: '', success: '' }, prediction: '', explanation: '', aids: [], nextAction: 'Préparer ma mission', selectedBlockId: null, echo: null };
          const project = await createProject(owner, { title: activity.title, activityId: activity.id, contentVersion: String(activity.contentVersion), draft });
          if (active()) router.push(`${PROJECTS_PATH}/${project.id}`);
        })}>Commencer cette scène</Button>
      </section>)}</div>
    </>}
    {!firstProject && <section className="space-y-3">
      {!collection && <h2 className="font-display text-2xl">Mes projets à reprendre</h2>}
      {error && <p role="alert">{error} <Button onClick={reload}>Réessayer</Button></p>}
      {warning && <p role="status">{warning}</p>}
      {loading ? <p role="status">Lecture des projets…</p> : !projects.length ? (!error && <p>Ton premier projet apparaîtra ici.</p>) : <ul className="project-list" aria-label="Projets à reprendre">
        {projectListItems(projects).map(({ project, title, qualifier }) => <li key={project.id} className="space-y-3 rounded-card border border-line p-4">
          <div className="project-overview">
            <div className="min-w-0">
              <h3 className="font-semibold break-words">{title}</h3>
              {project.draft.journey?.rehearsal && <p>{rehearsalSummary(project.draft.journey.rehearsal)}</p>}
              <p className="text-sm text-ink-soft">{project.status === 'historical' ? 'Ancienne création, sans programme.' : project.draft.nextAction}</p>
            </div>
            <ButtonLink id={`projet-${project.id}`} href={projectPath(project, collection)} ariaLabel={`Reprendre : ${title}`}
              variant="soft" iconRight={<ArrowRight aria-hidden="true" />}>Reprendre</ButtonLink>
          </div>
          {collection && project.draft.historical && <EtudeEsquisse atelier={project.activityId} variante={project.draft.historical.selectedSketch}
            poussee={project.draft.historical.actions.includes('PUSH_CURSOR_EXTREME')} className="max-w-56" />}
          {project.importedFromFile && <p className="text-sm text-ink-soft">Ce projet vient d’un fichier. Les essais déjà faits ne comptent pas dans tes progrès.</p>}
          <details className="child-options" onToggle={event => {
            if (!event.currentTarget.open && pendingDelete === project.id) setPendingDelete(null);
          }}>
            <summary aria-label={`Gérer le projet ${title}`}>Gérer le projet</summary>
            <div className="project-file-actions">
              <Button size="sm" variant="ghost" icon={<Download aria-hidden="true" />} aria-label={`Télécharger ${title}`} disabled={busy} onClick={() => void perform(async () => { if (owner) { const content = await exportProject(owner, project.id); if (active()) { downloadProject(content, project.title, qualifier); setNote(`Le téléchargement de « ${title} » a commencé.`); } } })}>Télécharger</Button>
              <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden="true" />} aria-label={`Supprimer ${title}`}
                disabled={busy} onClick={() => setPendingDelete(project.id)}>Supprimer</Button>
            </div>
            {pendingDelete === project.id && <div className="space-y-2 rounded-xl border border-buoy p-3"><p><strong>{title}. </strong>{project.kind === 'journey' ? 'Supprimer ce carnet de cet appareil ? Tu perdras son plan, ses dessins, ses versions, ses séances, ses essais, ses comparaisons, les avis reçus et ses présentations.' : project.kind === 'hardware' ? 'Supprimer cet atelier micro:bit de cet appareil ? Tu perdras son programme, ses versions, ses simulations et tout ce que tu as noté sur la carte.' : project.kind === 'data-lab' ? 'Supprimer ce laboratoire de cet appareil ? Tu perdras tes colis, ce que la machine a appris, tes versions, tes résultats et tes explications.' : 'Supprimer ce projet de cet appareil ? Tu perdras ses versions, ses essais et tes explications.'} Les copies que tu as téléchargées ne sont pas effacées.</p>{project.kind === 'hardware' && <p>Le programme déjà sur ta carte ne sera pas effacé.</p>}{project.status === 'historical' && <p>Ta carte postale reste dans « Mon carnet de créations ». Seule sa copie ici est supprimée.</p>}<Button size="sm" disabled={busy} onClick={() => void perform(async () => { if (owner) { await deleteProject(owner, project.id); if (active()) { setPendingDelete(null); setNote(`« ${title} » a été supprimé de tes projets.`); reload(); } } })}>Confirmer la suppression</Button> <Button size="sm" variant="ghost" onClick={() => setPendingDelete(null)}>Garder le projet</Button></div>}
          </details>
        </li>)}
      </ul>}
    </section>}
    {collection && !firstProject && <ButtonLink href="/hors-piste/studio" variant="secondary">Explorer les ateliers du Studio</ButtonLink>}
    {collection && owner && <CreationShelf owner={owner} ids={projects.map(p=>p.id)} disabled={busy || loading || !!error || !!warning} reload={reload}/>}
    <details className="rounded-card border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Emporter mes projets sur un autre appareil</summary><div className="mt-3 space-y-3">
      <p>Tes projets sont seulement sur cet appareil. Pour ne pas les perdre, télécharge une copie.</p>
      <p>{collection && 'Pour tout emporter d’un coup, touche plutôt « Télécharger mes créations ». '}Ici, tu emportes un projet à la fois. Sur cet appareil, ouvre « Gérer le projet », puis « Télécharger ». Sur l’autre appareil, choisis le fichier téléchargé, ici en dessous.</p>
      <p>Le fichier contient tout ton travail, même tes brouillons et tes carnets. Garde-le pour toi. Pour montrer seulement une partie d’un carnet de curiosités, ouvre-le et prépare une présentation.</p>
      <label className="block">Choisir une copie de projet<input className="tap mt-2 block min-h-11 max-w-full" type="file" accept="application/json,.json" disabled={!owner || busy} onChange={e => {
        const file = e.target.files?.[0]; e.target.value = '';
        if (!file || !owner) return;
        void perform(async () => { if (file.size > 2 * 1024 * 1024) throw new Error('Ce fichier est trop gros : il dépasse 2 Mo.'); const text = await file.text(); if (!active()) return; const project = await importProject(owner, text); if (active()) { reload(); router.push(projectPath(project, collection)); } });
      }} /></label>
      <p className="text-sm text-ink-soft">Tu obtiens un nouveau projet. Les essais déjà faits dans le fichier ne comptent pas dans tes progrès.</p>
    </div></details>
    <p role="status" className="text-sm">{busy ? 'Enregistrement en cours…' : note}</p>
    <details className="rounded-card border border-line p-4"><summary className="tap flex min-h-11 cursor-pointer items-center font-semibold">Les explications que ma famille peut lire</summary><div className="mt-4"><ObservationsList projects={projects} /></div></details>
  </div>;
}
