'use client';

/**
 * Espace Parents · Devoirs à préparer (pré-embarquement à distance).
 * Le parent colle l’énoncé depuis Pronote : il est découpé en étapes, en deux versions,
 * et rangé dans la soute de l’enfant. Aucune lecture d’image n’est simulée.
 */

import { ButtonLink, PageHeader } from '@/ui/kit';
import { HoldList } from '@/ui/parents/devoirs/HoldList';
import { PreOnboardForm } from '@/ui/parents/devoirs/PreOnboardForm';

export default function ParentsHomeworkPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Devoirs à préparer"
        lead="Préparez un devoir à l’avance : votre enfant le trouvera découpé en petites étapes."
      />
      <div className="flex flex-wrap items-center gap-3 rounded-card bg-kelp-soft p-4">
        <p className="min-w-0 flex-1 basis-52">Vous avez une photo du cahier ? Le guide explique comment préparer le devoir avec les outils disponibles ici.</p>
        <ButtonLink href="/parents/guide?objectif=devoir#photo" size="sm">Partir d’une photo</ButtonLink>
      </div>
      <PreOnboardForm />
      <HoldList />
    </div>
  );
}
