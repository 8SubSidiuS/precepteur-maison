import { Suspense } from 'react';
import { ProgrammingEntry } from '@/ui/programming/ProgrammingEntry';

export default function ProgrammingPage() {
  return <Suspense fallback={<p>Ouverture des projets…</p>}><ProgrammingEntry /></Suspense>;
}
