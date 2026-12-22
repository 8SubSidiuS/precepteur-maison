'use client';
import { useSearchParams } from 'next/navigation';
import { ProjectsHub } from './ProjectsHub';

export function ProgrammingEntry() {
  const params = useSearchParams();
  return <ProjectsHub entry={params.get('entree') === 'dojo' ? 'dojo' : 'studio'} />;
}
