'use client';
import { use } from 'react';
import { HardwareWorkspace } from '@/ui/hardware/HardwareWorkspace';
export default function HardwareProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  return <HardwareWorkspace projectId={projectId} />;
}
