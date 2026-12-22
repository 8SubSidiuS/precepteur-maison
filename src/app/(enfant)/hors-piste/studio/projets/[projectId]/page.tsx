'use client';
import { use } from 'react';
import { JourneyWorkspace } from '@/ui/journey/JourneyWorkspace';
export default function JourneyProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return <JourneyWorkspace projectId={projectId} />;
}
