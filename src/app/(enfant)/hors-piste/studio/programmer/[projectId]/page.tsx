'use client';
import { use } from 'react';
import { ProjectWorkspace } from '@/ui/programming/ProjectWorkspace';
export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return <ProjectWorkspace projectId={projectId} />;
}
