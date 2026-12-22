import { Suspense } from 'react';
import { DataLabHub } from '@/ui/data-lab/DataLabHub';
export default function DataLabPage() {
  return <Suspense fallback={<p>Ouverture des laboratoires…</p>}><DataLabHub /></Suspense>;
}
