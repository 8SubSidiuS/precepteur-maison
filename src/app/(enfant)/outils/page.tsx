'use client';

import { Suspense } from 'react';
import { OutilsContent } from '@/ui/outils/OutilsContent';

/** « Ma boîte à outils » : la grille des 4 outils, ou l'outil demandé par ?outil=… */
export default function OutilsPage() {
  // useSearchParams impose une frontière Suspense pour la pré-génération de la page.
  return (
    <Suspense fallback={null}>
      <OutilsContent />
    </Suspense>
  );
}
