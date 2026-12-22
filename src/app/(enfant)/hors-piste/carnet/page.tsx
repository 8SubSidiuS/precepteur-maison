'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { CarnetCreations } from '@/ui/hors-piste/CarnetCreations';

/** Le carnet de créations (cartes postales du Studio). */
function Carnet() {
  const depuisStudio = useSearchParams().get('depuis') === 'studio';
  return <CarnetCreations depuisStudio={depuisStudio} />;
}

export default function CarnetPage() {
  return <Suspense fallback={<p>Ouverture du carnet…</p>}><Carnet /></Suspense>;
}
