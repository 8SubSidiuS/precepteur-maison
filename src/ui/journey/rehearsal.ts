import type { ProjectRecord } from '@/stores/projects';
export { rehearsalSummary } from '@/engines/journey/rehearsal';

export function rehearsalQualifier(project: ProjectRecord) {
  return project.rehearsalNumber ? `répétition ${project.rehearsalNumber}` : project.notebookNumber ? `carnet ${project.notebookNumber}` : undefined;
}

export function projectListItems(projects: ProjectRecord[]) {
  const qualifiedTitles = new Set(projects.filter(p => rehearsalQualifier(p)).map(p => `${p.title}, ${rehearsalQualifier(p)}`));
  return projects.map(project => {
    const qualifier = rehearsalQualifier(project) ?? (qualifiedTitles.has(project.title) ? 'carnet' : undefined);
    return { project, qualifier, title: qualifier ? `${project.title}, ${qualifier}` : project.title };
  });
}
