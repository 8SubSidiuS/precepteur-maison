'use client';

import { Button } from '@/ui/kit';
import { Callout } from '@/ui/parents/blocks';
import { dismissUnreadableHomework, useUnreadableHomeworkCount } from './unreadableHomework';

/**
 * Réglages › Appareils : des devoirs reçus de la synchronisation n'ont pas pu être lus sur cet appareil (voir
 * `unreadableHomework.ts`). Le signal décrit une tentative passée sur cet appareil.
 */
export function UnreadableHomeworkNotice() {
  const count = useUnreadableHomeworkCount();
  if (count === 0) return null;
  const one = count === 1;
  return (
    <Callout tone="care" title={one ? 'Un devoir envoyé n’a pas pu être lu sur cet appareil' : `${count} devoirs envoyés n’ont pas pu être lus sur cet appareil`}>
      <p>
        Cela peut arriver quand Précepteur n’est pas à jour sur cet appareil. Rechargez la page pour le mettre à jour.
        Regardez ensuite dans la liste de devoirs de l’enfant avant de renvoyer {one ? 'le devoir' : 'les devoirs'}.
      </p>
      <p className="pt-1">
        <Button size="sm" variant="secondary" onClick={dismissUnreadableHomework}>
          C’est noté
        </Button>
      </p>
    </Callout>
  );
}
