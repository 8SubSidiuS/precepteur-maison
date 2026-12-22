'use client';

/**
 * Écran « Pas de réseau » : ce que l'enfant voit quand une page n'est ni sur le réseau ni en
 * cache. Il le rassure d'abord (le travail est gardé), puis propose une seule action, réessayer.
 * Le lien vers Ma Base n'apparaît que si cette page est réellement gardée sur l'appareil.
 * Au retour du réseau, on repart tout seul vers la page demandée (`?retour=`, voir sw.js).
 */

import { RotateCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useByAge } from '@/ui/age';
import { ButtonLink, Companion } from '@/ui/kit';
import { BusyButton } from '@/ui/lib/BusyButton';
import { safeReturnPath } from './registration';
import { serverReachable } from './serverReachable';

type Attempt = 'idle' | 'checking' | 'failed';

const AUTO_RETRY_KEY = 'precepteur-hors-ligne-essai';

export function OfflineScreen() {
  const byAge = useByAge();
  const router = useRouter();
  // La page demandée est lue dans l'adresse APRÈS le premier rendu (la page est prérendue : le serveur ne connaît pas `?retour=`).
  // Tant qu'on ne la connaît pas, l'écran ne tutoie ni ne vouvoie : un parent lisait d'abord « Ton travail est gardé ».
  const [destination, setDestination] = useState<string | null>(null);
  const [baseKept, setBaseKept] = useState(false);
  // La page demandée est une page de l'Espace Parents : l'écran parle alors au parent (vouvoiement), pas à l'enfant.
  const forParent = destination !== null && (destination === '/parents' || destination.startsWith('/parents/'));
  const [attempt, setAttempt] = useState<Attempt>('idle');
  // Nombre d'essais sans réseau : le message « Toujours pas de réseau » est recréé à chaque échec (identique au précédent, il ne
  // serait pas ré-annoncé), pour que le lecteur d'écran confirme que le nouvel essai a bien eu lieu.
  const [failures, setFailures] = useState(0);
  // Un essai « manuel » (le bouton) n'attend pas un essai automatique en cours : il passe, seul un autre essai manuel est ignoré.
  const busy = useRef<'manual' | 'auto' | null>(null);

  useEffect(() => {
    setDestination(safeReturnPath(new URLSearchParams(window.location.search).get('retour')));
    if (typeof caches === 'undefined') return;
    // Le lien de retour (Ma base, ou la vue d'ensemble pour un parent) n'apparaît que si cette page est réellement gardée.
    caches
      .match(safeReturnPath(new URLSearchParams(window.location.search).get('retour')).startsWith('/parents') ? '/parents' : '/', { ignoreSearch: true })
      .then((hit) => setBaseKept(Boolean(hit)))
      .catch(() => undefined);
  }, []);

  const retry = useCallback(
    async (announce: boolean) => {
      if (announce ? busy.current === 'manual' : busy.current !== null) return;
      const mine = announce ? 'manual' : 'auto';
      busy.current = mine;
      if (announce) setAttempt('checking');
      const back = await serverReachable();
      if (busy.current === mine) busy.current = null;
      // La destination est relue dans l'adresse : au premier rendu, l'état `destination` vaut encore « / » (il est posé dans un effet).
      const target = safeReturnPath(new URLSearchParams(window.location.search).get('retour'));
      // Une ancienne coquille peut encore rediriger toute navigation de document vers cet écran.
      // Le routeur demande la page au serveur et remplace l'entrée de secours dans l'historique.
      if (back) router.replace(target);
      else if (!announce && busy.current === 'manual') {
        // Un essai manuel est en cours : l'échec de l'essai automatique ne dit pas « Toujours pas de réseau » à sa place.
        return;
      } else {
        if (announce) setAttempt('failed');
        else setAttempt((current) => (current === 'checking' ? 'failed' : current));
        setFailures((n) => n + 1);
      }
    },
    [router]
  );

  // Le réseau revient : on repart sans rien demander à l'enfant.
  // Aussi quand l'écran redevient visible ou réapparaît depuis le cache (iPad suspendu pendant que le Wi-Fi revenait : l'événement `online` était
  // déjà passé), et dès l’affichage pour vérifier que le site répond.
  useEffect(() => {
    const onOnline = () => void retry(false);
    const onBack = () => {
      if (document.visibilityState === 'hidden') return;
      // Pas plus d'un essai automatique toutes les 10 s : si le serveur répond mais que la page visée échoue encore, on ne boucle pas.
      try {
        const last = Number(sessionStorage.getItem(AUTO_RETRY_KEY) ?? 0);
        if (Date.now() - last < 10_000) return;
        sessionStorage.setItem(AUTO_RETRY_KEY, String(Date.now()));
      } catch {
        // pas de stockage de session : l'essai a lieu, sans garde
      }
      void retry(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onBack);
    document.addEventListener('visibilitychange', onBack);
    onBack();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onBack);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [retry]);

  return (
    <main className="offline-page relative z-[1]">
      <div className="offline-sheet">
        <Companion mood="soutien" size={88} title={destination === null || forParent ? 'Compagnon' : 'Ton compagnon'} />
        <h1 className="text-[2rem] text-ink">Pas de réseau pour l’instant</h1>
        <div className="reading space-y-2 text-ink-soft">
          {destination === null ? (
            <>
              <p>Ce qui a été fait est gardé sur cet appareil.</p>
              <p>Dès que le réseau revient, on reprend là où on s’était arrêté.</p>
            </>
          ) : forParent ? (
            <>
              <p>Ce que vous avez enregistré reste sur cet appareil.</p>
              <p>Dès que le réseau revient, vous reprenez où vous en étiez.</p>
            </>
          ) : (
            <>
              <p>Ton travail est gardé sur cet appareil.</p>
              <p>
                {byAge({
                  explorateur: 'Quand le réseau revient, on continue.',
                  aventurier: 'Dès que le réseau revient, tu reprends où tu en étais.',
                })}
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {/* Pendant la vérification, le bouton garde le focus (désactivé, il le rendait à la page). */}
          <BusyButton variant="primary" size="lg" icon={<RotateCw />} busy={attempt === 'checking'} onClick={() => void retry(true)}>
            {attempt === 'checking' ? 'Je regarde…' : 'Réessayer'}
          </BusyButton>
          {baseKept ? (
            <ButtonLink href={forParent ? '/parents' : '/'} variant="secondary" size="lg">
              {forParent ? 'Vue d’ensemble' : 'Aller à l’accueil'}
            </ButtonLink>
          ) : null}
        </div>
        <p role="status" aria-live="polite" className="min-h-6 text-[0.95rem] text-ink-soft">
          {attempt === 'failed' ? (
            <span key={failures}>
              {forParent
                ? 'Toujours pas de réseau. Rien n’est perdu : vous pouvez réessayer dans un moment.'
                : 'Toujours pas de réseau. Rien n’est perdu : tu peux réessayer dans un moment.'}
            </span>
          ) : null}
        </p>
      </div>
    </main>
  );
}
