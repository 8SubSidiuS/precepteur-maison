'use client';

import type { WorkReturn } from '@/ui/famille/homework-navigation';
import { Compass } from 'lucide-react';
import { ButtonLink, CompanionSays } from '@/ui/kit';
import { FocusShell } from '@/ui/shell/FocusShell';
import { WRAPPING_SPEECH } from './parts';

/** Leçon introuvable : un message doux et une seule sortie (aucune « erreur 404 » côté enfant). */
export function LessonNotFound({ returnTo }: { returnTo?: WorkReturn }) {
  const line = 'Je ne trouve pas cette leçon. Elle a peut-être changé de place. Retournons voir toutes les leçons !';
  return (
    <FocusShell exitHref={returnTo?.href ?? '/lecons'} exitLabel={returnTo?.label ?? 'Mes leçons'} showRemote={false}>
      <div className="space-y-6 pt-6">
        {/* Le message visible est la bulle du compagnon ; ce titre, lu seulement, donne à la page son niveau 1. */}
        <h1 className="sr-only">Cette leçon est introuvable</h1>
        <CompanionSays mood="soutien" text={line} className={WRAPPING_SPEECH}>
          {line}
        </CompanionSays>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink href="/lecons" variant="primary" size="xl" icon={<Compass />}>
            Voir mes leçons
          </ButtonLink>
          <ButtonLink href="/lecons-famille" variant="secondary">Leçons de ma famille</ButtonLink>
        </div>
      </div>
    </FocusShell>
  );
}
