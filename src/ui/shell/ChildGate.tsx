'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { activateProfile, useSessionChoice } from '@/stores/profiles';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { CarnetSync } from '@/ui/carnet/useCarnet';
import { Button, Companion } from '@/ui/kit';
import { useLockParentSpace } from '@/ui/lib/parentLock';
import { AutoBackup } from '@/ui/sync/useAutoBackup';
import { WhoIsWorkingTonight } from './WhoIsWorking';

/** Au-delà de ce délai, l'attente n'est plus « quelques millisecondes » : l'écran le dit et propose de recharger. */
export const SPLASH_PATIENCE_MS = 8000;

/**
 * Écran d'attente apaisant pendant la relecture du profil local (quelques millisecondes). Si elle ne se termine pas (un stockage qui ne
 * répond pas, un script qui n'a pas fini de charger), la mascotte tournait sans fin sur un écran sans issue : après quelques secondes,
 * une phrase et un bouton « Recharger la page ». La phrase ne tutoie ni ne vouvoie : l'écran sert à l'enfant comme au parent.
 */
export function CalmSplash() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SPLASH_PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <Companion mood="calme" size={84} title="Chargement" />
      {/* Une zone d'état toujours en place : une zone créée avec son texte n'est pas annoncée de façon fiable. */}
      <div role="status" aria-live="polite" className="space-y-3">
        {slow ? (
          <>
            <p className="text-ink-soft">Le chargement prend plus de temps que d’habitude.</p>
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Recharger la page
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export type ChildGateDecision = 'wait' | 'welcome' | 'pick' | 'ready';

/** Décision pure de l'entrée côté enfant (testable sans navigateur). */
export function decideChildGate(params: {
  hydrated: boolean;
  profileIds: readonly string[];
  activeProfileId: string | null;
  chosenProfileId: string | null;
  hasCompletedWelcome: boolean;
}): ChildGateDecision {
  const { hydrated, profileIds, activeProfileId, chosenProfileId, hasCompletedWelcome } = params;
  if (!hydrated) return 'wait';
  if (profileIds.length === 0) return 'welcome';
  const activeValid = activeProfileId !== null && profileIds.includes(activeProfileId);
  if (!activeValid) return profileIds.length === 1 ? 'wait' : 'pick';
  // Plusieurs enfants : on demande qui travaille à chaque ouverture de l'application.
  if (profileIds.length > 1 && chosenProfileId !== activeProfileId) return 'pick';
  return hasCompletedWelcome ? 'ready' : 'welcome';
}

/**
 * Entrée de l'espace enfant : rencontre si le profil n'est pas prêt, « Qui travaille ce soir ? »
 * quand plusieurs enfants partagent l'appareil. Le contenu est remonté à chaque changement d'enfant.
 */
export function ChildGate({ children }: { children: ReactNode }) {
  // Dès que l'espace de l'enfant s'affiche (sa coque, le Mode Bulle, « Qui travaille ce soir ? », un retour arrière, une adresse
  // tapée), l'appareil change de mains : l'Espace Parents se referme, et son cadenas redemande le code.
  useLockParentSpace();
  const hydrated = useStoresHydrated();
  const profiles = useFamilyStore((s) => s.profiles);
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);
  const chosenProfileId = useSessionChoice((s) => s.chosenProfileId);
  const hasCompletedWelcome = useProfileStore((s) => s.hasCompletedWelcome);
  const router = useRouter();

  const decision = decideChildGate({
    hydrated,
    profileIds: profiles.map((p) => p.id),
    activeProfileId,
    chosenProfileId,
    hasCompletedWelcome,
  });

  useEffect(() => {
    if (decision === 'welcome') router.replace('/bienvenue');
  }, [decision, router]);

  // L'enfant vient de choisir son prénom : l'écran de choix (et le bouton qui avait le focus) disparaît, sa base apparaît. Le focus va
  // au contenu de la base, comme pour une nouvelle page, au lieu de tomber sur la page. (Une ouverture sans choix n'y touche pas.)
  const wasPicking = useRef(false);
  useEffect(() => {
    if (decision === 'pick') {
      wasPicking.current = true;
      return;
    }
    if (decision !== 'ready' || !wasPicking.current) return;
    wasPicking.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) document.getElementById('contenu')?.focus({ preventScroll: true });
  }, [decision]);

  // Un seul profil mais aucun actif (données incomplètes) : rien à demander, on l'ouvre.
  useEffect(() => {
    const only = profiles.length === 1 ? profiles[0] : undefined;
    if (hydrated && only && activeProfileId !== only.id) activateProfile(only.id);
  }, [hydrated, profiles, activeProfileId]);

  if (decision === 'pick') return <WhoIsWorkingTonight />;
  if (decision !== 'ready') return <CalmSplash />;
  // Le carnet de tampons range les nouveautés de cet enfant, quelle que soit la page (Bulle comprise).
  // Le coffre de la famille (éteint par défaut) reçoit une copie de son profil tant que l'espace est ouvert.
  return (
    <Fragment key={activeProfileId}>
      <CarnetSync />
      <AutoBackup />
      {children}
    </Fragment>
  );
}
