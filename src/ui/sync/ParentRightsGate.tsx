'use client';

/**
 * Ce qui est réservé aux parents sur un appareil associé (liste des appareils, effacement du serveur, versions précédentes et
 * suppression dans le coffre…) s'ouvre avec la confirmation parent de CE navigateur : clé d'accès ou code de connexion parent,
 * vérifiés par le serveur, valables huit heures. Un appareil n'est plus « d'un parent » ou « de l'enfant » : parents et enfants
 * s'en servent, et c'est cette confirmation qui fait la différence. Le code à quatre chiffres de l'Espace Parents ne suffit pas :
 * il n'est vérifié que sur l'appareil.
 *
 * Après la confirmation, l'état de synchronisation est relu : c'est le serveur qui dit si les droits parent sont ouverts. Une
 * confirmation faite avant la mise à jour ne valait que pour l'assistant (son cookie n'est pas envoyé aux routes de
 * synchronisation) : l'écran le dit, et il suffit de fermer la connexion parent puis de confirmer de nouveau.
 *
 * Un appareil associé par le compte d'un parent invité (`parentRightsVia: 'account'`) tient ses droits de ce compte, et un
 * serveur d'avant les appareils partagés (`device`) les donne d'après le rôle de l'association : rien à confirmer ici.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { PasskeyGate } from '@/ui/agent/PasskeyGate';
import { Button } from '@/ui/kit';
import type { SyncStatus } from './client';

export function ParentRightsGate({
  status,
  onRecheck,
  intro,
  children,
}: {
  status: SyncStatus;
  /** Relit l'état de synchronisation (et le diffuse) : appelé une fois la confirmation parent ouverte. */
  onRecheck: () => Promise<SyncStatus>;
  /** Ce que la confirmation ouvre ici, affiché au-dessus de la demande de confirmation. */
  intro?: ReactNode;
  children: ReactNode;
}) {
  if (status.parentRights && status.parentRightsVia !== 'confirmation') return <>{children}</>;
  return (
    <PasskeyGate purpose="family" beforeLogin={intro}>
      <ConfirmedOnServer status={status} onRecheck={onRecheck}>
        {children}
      </ConfirmedOnServer>
    </PasskeyGate>
  );
}

/** Confirmation ouverte : le serveur de synchronisation la reconnaît-il pour cet appareil ? */
function ConfirmedOnServer({ status, onRecheck, children }: { status: SyncStatus; onRecheck: () => Promise<SyncStatus>; children: ReactNode }) {
  const [check, setCheck] = useState<'reading' | 'refused' | 'offline'>('reading');
  const [attempt, setAttempt] = useState(0);
  const granted = status.parentRights;
  useEffect(() => {
    if (granted) return;
    let alive = true;
    setCheck('reading');
    void onRecheck().then((next) => {
      if (alive && !next.parentRights) setCheck(next.reachable ? 'refused' : 'offline');
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une relecture à l'ouverture, puis à chaque « Vérifier à nouveau ».
  }, [attempt]);

  if (granted) return <>{children}</>;
  if (check === 'reading') return <p className="text-[0.9rem] text-ink-soft">Vérification de votre accès parent…</p>;
  return (
    <div role="status" className="space-y-2 rounded-card border border-line/70 bg-raised px-3.5 py-3 text-[0.9rem] text-ink">
      <p>
        {check === 'offline'
          ? 'Le serveur ne répond pas : votre accès parent n’a pas pu être vérifié.'
          : 'Votre accès parent est ouvert, mais il ne permet pas encore de gérer les appareils de la famille. Appuyez sur « Fermer la connexion parent » ci-dessus, puis confirmez de nouveau votre identité.'}
      </p>
      <Button size="sm" variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
        Vérifier à nouveau
      </Button>
    </div>
  );
}
