import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Piko } from '@/ui/piko/Piko';

export const metadata: Metadata = { title: 'L’île de Piko' };

export default function PikoPage() {
  return <Suspense fallback={<p role="status">L’île se prépare…</p>}><Piko /></Suspense>;
}
