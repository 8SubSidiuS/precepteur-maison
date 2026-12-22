'use client';

/**
 * Point d'entrée de « /bienvenue » (hors des groupes de routes : pas de coque enfant).
 * 1. Étape 0, pour le parent. 2. Passage de relais. 3. La rencontre avec l'enfant.
 * La page attend la relecture du profil local avant d'afficher quoi que ce soit. Sur un appareil
 * sans profil, elle crée le premier ; un profil ajouté depuis les réglages arrive ici, vierge.
 *
 * Retrouver un profil : ce premier profil vierge existe dès l'ouverture de la page, avant que le parent ait
 * choisi. Plutôt que de retarder sa création (l'étape du parent écrit dans le profil actif, et la page est
 * remontée à chaque changement de profil), on le retire au moment de la restauration, une fois le profil
 * retrouvé en place et seulement s'il est resté vierge (`isUntouchedProfile`) : aucun enfant en trop, et un
 * échec de restauration laisse l'appareil exactement comme avant. Un appareil sans code parent n'arrive chez
 * l'enfant qu'une fois le code créé (`RestoredScreen`) : l'Espace Parents ne reste jamais ouvert au premier venu.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createChildProfile, deleteProfile, isUntouchedProfile } from '@/stores/profiles';
import { PROFILE_DELETION_REFUSED } from '@/stores/profileCleanup';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useStoresHydrated } from '@/ui/lib/hydration';
import { CalmSplash } from '@/ui/shell/ChildGate';
import { ChildMeeting } from './ChildMeeting';
import { HandoffScreen, ParentStep } from './ParentStep';
import type { RetrievedInfo } from './RetrieveProfile';
import { RestoredScreen } from './RestoredScreen';
import { peekRestartHint } from './restart';

type Phase = 'parent' | 'handoff' | 'meeting';

/** Profil neuf = prénom encore jamais saisi : rien n'est pré-rempli, les passions partent de zéro. */
function detectFirstRun(): boolean {
  return useProfileStore.getState().childName.trim() === '';
}

/** Un profil vient d'être retrouvé : son prénom, et si cet appareil est associé à la famille. */
interface Retrieved {
  name: string;
  paired: boolean;
  cleanupNotice?: string;
}

function Flow({ onRetrieved, restoring, onRestoringChange }: { onRetrieved: (retrieved: Retrieved) => void; restoring: boolean; onRestoringChange: (restoring: boolean) => void }) {
  const router = useRouter();
  const [firstRun] = useState(detectFirstRun);
  const otherProfiles = useFamilyStore((s) => s.profiles.length > 1);
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);
  // « Refaire la rencontre » depuis Mon espace : l'enfant repart directement à l'étape enfant. L'indice reste en place pendant toute la
  // rencontre (il s'efface à `finish()`, voir `ChildMeeting`) : un rechargement en pleine rencontre ramène l'enfant à sa rencontre, pas
  // à l'étape du parent.
  const [phase, setPhase] = useState<Phase>(() => (peekRestartHint() ? 'meeting' : 'parent'));
  // « Modifier les réglages du parent », depuis le passage de relais : l'ordinateur est déjà devant l'enfant. L'étape parent revient
  // alors sans les champs de création du code (voir `ParentStep`).
  const [backFromHandoff, setBackFromHandoff] = useState(false);
  const childName = useProfileStore((s) => s.childName);
  const [deleteError, setDeleteError] = useState('');

  const cancelNewProfile =
    firstRun && otherProfiles && activeProfileId
      ? () => {
          try { deleteProfile(activeProfileId); }
          catch { setDeleteError(PROFILE_DELETION_REFUSED); return; }
          router.replace('/parents/reglages');
        }
      : undefined;

  // Retrouver un profil déjà connu : seulement sur un appareil dont l'unique profil est le profil vierge de
  // ce premier lancement, tant que le parent n'y a encore rien saisi.
  const liveBlankProfileId = firstRun && !otherProfiles && childName.trim() === '' ? activeProfileId : null;
  const restoreSource = useRef(liveBlankProfileId);
  if (!restoring) restoreSource.current = liveBlankProfileId;
  const blankProfileId = restoring ? restoreSource.current : liveBlankProfileId;
  const retrieved = blankProfileId
    ? (restoredId: string, info: RetrievedInfo) => {
        // Le profil retrouvé est déjà actif. Le profil vierge, créé à l'ouverture de la page, n'a plus lieu d'être : il
        // part avec ses clés, pour qu'il ne reste qu'un seul enfant sur l'appareil, le bon. Jamais un profil qui a un prénom.
        let cleanupNotice: string | undefined;
        if (blankProfileId !== restoredId && isUntouchedProfile(blankProfileId)) {
          try { deleteProfile(blankProfileId); }
          catch { cleanupNotice = 'Un profil vide, créé à l’ouverture de cette page, n’a pas pu être supprimé. Vous pourrez le retirer dans l’Espace Parents, Réglages.'; }
        }
        onRetrieved({ name: useProfileStore.getState().childName || 'votre enfant', paired: info.paired, cleanupNotice });
      }
    : undefined;

  if (phase === 'parent') {
    return (
      <ParentStep
        onDone={() => setPhase('handoff')}
        onCancel={cancelNewProfile}
        onRetrieved={retrieved}
        backFromHandoff={backFromHandoff}
        onRestoringChange={onRestoringChange}
        cancellationError={deleteError}
      />
    );
  }
  if (phase === 'handoff') {
    return (
      <HandoffScreen
        childName={childName}
        onStart={() => setPhase('meeting')}
        onBack={() => {
          setBackFromHandoff(true);
          setPhase('parent');
        }}
      />
    );
  }
  return <ChildMeeting firstRun={firstRun} />;
}

export function Bienvenue() {
  // Famille et profil relus : vrai dès le premier rendu quand la page s'ouvre par une navigation (voir `hydration.ts`). Avec l'ancien
  // `useProfileHydrated` (faux jusqu'à un effet), chaque ouverture passait par l'écran d'attente avant la première étape.
  const hydrated = useStoresHydrated();
  const router = useRouter();
  const hasProfiles = useFamilyStore((s) => s.profiles.length > 0);
  const activeProfileId = useFamilyStore((s) => s.activeProfileId);
  const activeValid = useFamilyStore((s) => s.profiles.some((p) => p.id === s.activeProfileId));
  // Un profil vient d'être retrouvé : l'écran de fin (code parent à créer, appareil de l'enfant), puis l'espace de
  // l'enfant. Entre les deux, l'écran d'attente : jamais l'étape du parent à la place un instant.
  const [retrieved, setRetrieved] = useState<Retrieved | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const flowProfile = useRef(activeProfileId);
  if (!restoring) flowProfile.current = activeProfileId;

  const openChildSpace = () => {
    setLeaving(true);
    router.replace('/');
  };
  const handleRetrieved = (result: Retrieved) => {
    // Sans code parent sur l'appareil, il se crée avant d'arriver chez l'enfant ; un appareil associé dit ce qu'il
    // reçoit (et ce qu'un parent doit encore confirmer). Sinon, droit à l'espace de l'enfant.
    if (useFamilyStore.getState().parentPin === null || result.paired || result.cleanupNotice) setRetrieved(result);
    else openChildSpace();
  };

  useEffect(() => {
    if (!hydrated) return;
    // Premier lancement sur cet appareil : le premier profil naît ici, vierge.
    if (!hasProfiles) createChildProfile();
    // Plusieurs profils sans profil actif : c'est au sélecteur de l'espace enfant de trancher.
    else if (!activeValid) router.replace('/');
  }, [hydrated, hasProfiles, activeValid, router]);

  // Un profil dont la rencontre est faite n'a rien à faire ici : l'étape du parent y laisserait choisir un nouveau code
  // parent (et l'âge, la classe, le prénom) sans demander l'actuel. On ne regarde qu'à l'ouverture de la page : les
  // entrées légitimes (appareil neuf, enfant ajouté, rencontre à refaire) arrivent avec un profil vierge ou à refaire, et
  // une restauration (qui rend le profil « accueilli » en cours de route) garde son propre écran de fin.
  const openingChecked = useRef(false);
  useEffect(() => {
    if (!hydrated || !activeValid || openingChecked.current) return;
    openingChecked.current = true;
    if (useProfileStore.getState().hasCompletedWelcome) openChildSpace();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `openChildSpace` ne dépend de rien qui change.
  }, [hydrated, activeValid]);

  if (leaving || !hydrated || !activeValid) return <CalmSplash />;
  if (retrieved) return <RestoredScreen name={retrieved.name} paired={retrieved.paired} cleanupNotice={retrieved.cleanupNotice} onOpen={openChildSpace} />;
  // La restauration change le profil après écriture ; garde son panneau jusqu’au retour du service pour créer le code parent et retirer le profil vierge.
  return <Flow key={flowProfile.current} onRetrieved={handleRetrieved} restoring={restoring} onRestoringChange={setRestoring} />;
}
