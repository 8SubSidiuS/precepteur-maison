'use client';

import { useSearchParams } from 'next/navigation';
import type { ComponentProps } from 'react';
import { ButtonLink } from '@/ui/kit';
import { FirstStep } from '@/ui/kit/FirstStep';

export function ProjectUnavailable({ projectId, href, title, error }: {
  projectId: string; href: string; title: string; error: string;
}) {
  return (
    <FirstStep scene="projets" actions={
      <ProjectReturnLink projectId={projectId} href={href} variant="primary">{title}</ProjectReturnLink>
    }>
      <h1>Ce projet ne s’ouvre pas</h1>
      <p role="alert">{error}</p>
      <p className="reading text-ink-soft">Un projet reste sur l’appareil où tu l’as fait. Prends le même appareil et le même profil que la dernière fois.</p>
    </FirstStep>
  );
}

export function ProjectReturnLink({ projectId, href, children, beforeLeave, ...props }: ComponentProps<typeof ButtonLink> & { projectId: string; beforeLeave?: (event: { preventDefault(): void }, href: string) => void }) {
  const fromCollection = useSearchParams().get('depuis') === 'mes-projets';
  const destination = fromCollection ? `/moi/projets#projet-${encodeURIComponent(projectId)}` : href;
  return <ButtonLink {...props} href={destination} onNavigate={beforeLeave ? e => beforeLeave(e, destination) : props.onNavigate}>
    {fromCollection ? 'Mes projets' : children}
  </ButtonLink>;
}
