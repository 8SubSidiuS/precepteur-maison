import { Suspense } from 'react';
import { JourneyHub } from '@/ui/journey/JourneyHub';
export default function JourneyPage() {
  return <Suspense fallback={<p>Ouverture du carnet…</p>}><JourneyHub /></Suspense>;
}
