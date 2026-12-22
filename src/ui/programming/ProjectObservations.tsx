'use client';
import { COMPETENCIES } from '@/engines/learning/competencies';
import { familyExplanationTopic, type ProjectRecord } from '@/stores/projects';
import { useProjects } from './useProjects';

const EMPTY_FOR_CHILD = 'Aucune explication gardée pour le moment. Celles que tu gardes se rangent ici. Ta famille peut les lire.';

/** `empty` : la phrase de la liste vide. Par défaut, elle s’adresse à l’enfant ; le Journal des parents passe la sienne. */
export function ObservationsList({ projects, empty = EMPTY_FOR_CHILD }: { projects: ProjectRecord[]; empty?: string }) {
  // Une copie de récupération conserve les identifiants des observations déjà faites.
  const byId = new Map<string, ProjectRecord>();
  for (const project of projects) {
    for (const observation of project.observations) {
      const source = byId.get(observation.id);
      if (!source || source.createdAt > project.createdAt) byId.set(observation.id, project);
    }
  }
  const observations = projects.flatMap(project => project.observations
    .filter(observation => byId.get(observation.id) === project)
    .map(observation => ({ ...observation, project })));
  if (!observations.length) return <p className="text-sm text-ink-soft">{empty}</p>;
  return <div className="space-y-4">{[{ id: 'story', label: 'Récits de projet' }, ...COMPETENCIES].map(competence => {
    const entries = observations.filter(o => familyExplanationTopic(o.project, o) === competence.id);
    if (!entries.length) return null;
    return <section key={competence.id} className="rounded-2xl border border-line p-4">
      <h3 className="font-semibold">{competence.label}</h3>
      <ul className="mt-3 space-y-3">{entries.map(o => <li key={o.id} className="border-l-2 border-kelp pl-3 text-sm">
        <p className="font-medium">{o.project.title} · {o.context === 'dojo' ? 'Permis PC' : o.context === 'echo' ? 'Rappel' : 'Studio'}</p>
        <p className="whitespace-pre-wrap break-words">{o.result.replace(/^Compréhension non évaluée\. /u, '')}</p>
        <p className="text-ink-soft">Aides : {[...o.aids, o.project.contributions.find(c => c.id === o.helpContributionId)?.description].filter(Boolean).join(' · ') || 'aucune aide notée'}. Écrit par {o.author === 'child' ? 'l’enfant' : o.author === 'adult' ? 'un proche' : o.author === 'external' ? 'l’auteur du fichier' : 'l’application'}.</p>
        <p className="text-ink-soft">{o.provenance === 'external-history' ? 'Cette note vient d’un fichier. Elle ne compte pas dans les progrès.' : 'Précepteur n’a pas vérifié cette explication. Le mieux est d’en parler ensemble.'} Version : {o.project.versions.findIndex(v => v.id === o.versionId) + 1}.</p>
      </li>)}</ul>
    </section>;
  })}</div>;
}

/** Titre et phrase d'explication des observations de projets : les mêmes dans l'espace de l'enfant et dans le Journal des parents. */
export const PROJECT_OBSERVATIONS_TITLE = 'Projets : ce que votre enfant a expliqué';
export const PROJECT_OBSERVATIONS_LEAD = 'Votre enfant a choisi de garder ces explications. Il les voit aussi dans « Mon espace ». Pour chacune, vous lisez ses mots et l’aide qu’il a reçue. Ce n’est pas une note.';

/** Le contenu, sans cadre ni titre : le Journal des parents le range dans sa propre section. */
export function ProjectObservationsBody() {
  const { projects, error, loading } = useProjects();
  return <>
    {error && <p role="status">{error}</p>}
    {loading ? <p>Lecture des projets…</p> : <ObservationsList projects={projects} empty="Aucune explication gardée pour le moment. Un programme réussi ne montre pas à lui seul ce qu’on a compris." />}
  </>;
}

export function ProjectObservations() {
  return <section id="observations-projets" className="space-y-3 rounded-card border border-line bg-surface p-5">
    <h2 className="font-display text-xl">{PROJECT_OBSERVATIONS_TITLE}</h2>
    <p className="text-sm text-ink-soft">{PROJECT_OBSERVATIONS_LEAD}</p>
    <ProjectObservationsBody />
  </section>;
}
