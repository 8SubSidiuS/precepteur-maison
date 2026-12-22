'use client';
import { use } from 'react';
import { DataLabWorkspace } from '@/ui/data-lab/DataLabWorkspace';
export default function DataLabProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return <DataLabWorkspace projectId={projectId} />;
}
