'use client';

/**
 * Bandeau « Les données ne s'enregistrent plus sur cet appareil », dans l'Espace Parents UNIQUEMENT (voir
 * `app/(parents)/parents/layout.tsx`). Il ne dit rien tant que tout s'écrit. Jamais côté
 * enfant : ce n'est pas à lui d'y remédier, et il n'a rien à y faire pendant qu'il travaille.
 */

import { StorageRefusedNotice } from '@/ui/parents/reglages/StorageRefusedNotice';

export function StorageBanner() {
  return <StorageRefusedNotice variant="banner" />;
}
