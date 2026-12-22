import type { ProjectRecord } from '@/stores/projects';
export function projectPath(project: Pick<ProjectRecord, 'kind' | 'id'>, fromCollection = false): string {
  return `/hors-piste/studio/${project.kind === 'journey' ? 'projets' : project.kind === 'hardware' ? 'microbit' : project.kind === 'data-lab' ? 'donnees' : 'programmer'}/${encodeURIComponent(project.id)}${fromCollection ? '?depuis=mes-projets' : ''}`;
}
