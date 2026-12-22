'use client';

import { workReturn } from '@/ui/famille/homework-navigation';
import { useParams, useSearchParams } from 'next/navigation';
import { MissionRoute } from '@/ui/mission/MissionRoute';

/** Mode Bulle : une mission, étape par étape, sans navigation (voir `src/ui/mission`). */
export default function MissionPage() {
  const params = useParams<{ id: string }>();
  const returnTo = workReturn(useSearchParams());
  const raw = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const id = raw ? decodeURIComponent(raw) : '';
  // `key` : changer de mission (« Mission suivante ») repart d'un état local neuf.
  return <MissionRoute key={id} id={id} returnTo={returnTo} />;
}
