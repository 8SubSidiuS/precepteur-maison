'use client';

import { notFound } from 'next/navigation';
import { use } from 'react';
import { atelierParSlug } from '@/ui/hors-piste/donnees-studio';
import { ParcoursStudio } from '@/ui/hors-piste/studio/ParcoursStudio';

/** Un atelier du Studio, en 6 étapes (`/hors-piste/studio/navire`, `/grande-voie`, `/et-si`, `/defis`). */
export default function AtelierPage({ params }: { params: Promise<{ atelier: string }> }) {
  const { atelier } = use(params);
  const meta = atelierParSlug(atelier);
  if (!meta) notFound();
  return <ParcoursStudio key={meta.id} meta={meta} />;
}
