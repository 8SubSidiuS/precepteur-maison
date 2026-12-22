'use client';

/**
 * Fin d'une restauration dans /bienvenue (pour le parent) :
 * 1. si l'appareil n'a pas encore de code parent, il se crée ICI, avant d'arriver dans l'espace de l'enfant :
 *    un profil restauré ne doit jamais laisser l'Espace Parents ouvert au premier venu, qui y choisirait le code ;
 * 2. puis une phrase de confirmation (et, pour un appareil associé à la famille, ce qu'il reçoit et voit du coffre, d'après ce
 *    que le serveur dit de lui) et le bouton qui ouvre l'espace de l'enfant.
 */

import { ArrowRight } from 'lucide-react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { Button, Companion, Eyebrow } from '@/ui/kit';
import { Callout } from '@/ui/parents/blocks';
import { ParentCodeCreation } from '@/ui/shell/ParentPin';
import { useSyncFamily, useSyncStatus } from '@/ui/sync/client';
import { de } from '@/ui/text';

/** Ce que l'appareil associé reçoit et voit du coffre sans confirmation parent, d'après le serveur (rattaché à des enfants, ou pas encore). */
function PairedDeviceNote() {
  const { status } = useSyncStatus();
  const attached = status?.paired ? status.childKeys : [];
  const { members } = useSyncFamily(attached.length > 0);
  const names = Array.isArray(members)
    ? attached.map((key) => members.find((member) => member.key === key)?.name).filter((name): name is string => Boolean(name))
    : [];
  return (
    <Callout title="Cet appareil est relié à la famille" className="text-left">
      {status === null || attached.length > 0 ? (
        <p>
          {attached.length > 0
            ? `Il est relié à ${names.length > 0 ? names.join(', ') : attached.length > 1 ? 'des enfants de la famille' : 'un enfant de la famille'}. Il reçoit ${
                attached.length > 1 ? 'leurs devoirs' : 'ses devoirs'
              }. Dans le coffre familial, il montre seulement ${attached.length > 1 ? 'leurs sauvegardes' : 'ses sauvegardes'}, sauf si un parent confirme son accès.`
            : 'Recherche de l’enfant relié à cet appareil…'}
        </p>
      ) : !status.reachable ? (
        // Un serveur muet n'est pas « aucun enfant » : on dit ce qu'on ignore.
        <p>
          Le serveur ne répond pas : on ne sait pas encore quel enfant est relié à cet appareil. Le profil retrouvé est bien là. Pour
          vérifier plus tard, ouvrez l’Espace Parents, puis Réglages, « Appareils de la famille ».
        </p>
      ) : (
        <p>
          Il n’est encore relié à aucun enfant, donc il ne reçoit pas de devoirs. Pour choisir l’enfant, ouvrez l’Espace Parents, puis
          Réglages, « Appareils de la famille ». Précepteur vous demandera le code famille ou votre accès parent.
        </p>
      )}
    </Callout>
  );
}

export function RestoredScreen({
  name,
  paired,
  onOpen,
  cleanupNotice,
}: {
  name: string;
  /** L'appareil est associé à la famille : l'écran dit ce qu'il reçoit. */
  paired: boolean;
  onOpen: () => void;
  cleanupNotice?: string;
}) {
  const parentPin = useFamilyStore((s) => s.parentPin);
  const setParentPin = useFamilyStore((s) => s.setParentPin);
  // Le profil retrouvé est déjà actif. Une sauvegarde faite avant la fin de la rencontre revient avec sa rencontre à
  // terminer : l'espace de l'enfant renvoie alors vers /bienvenue, « pas de rencontre à refaire » serait faux.
  const welcomed = useProfileStore((s) => s.hasCompletedWelcome);

  if (!parentPin) {
    return (
      <ParentCodeCreation
        backLink={false}
        lead={`Le profil ${de(name)} est retrouvé. Avant de passer à son espace, choisissez 4 chiffres pour protéger l’Espace Parents, et notez-les en lieu sûr. Précepteur ne pourra pas vous les redonner. En cas d’oubli, il faudra effacer tout ce qui est sur cet appareil.`}
        onCreated={setParentPin}
      />
    );
  }

  return (
    <main id="contenu" className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <Companion mood="joie" size={96} title="Précepteur" />
      <div className="space-y-3">
        <Eyebrow>Profil retrouvé</Eyebrow>
        <h1 className="hyphens-auto text-[1.9rem] text-ink [overflow-wrap:anywhere] sm:text-[2.3rem]">Le profil {de(name)} est de retour.</h1>
        <p className="reading text-ink-soft">
          {welcomed
            ? 'Sa progression, ses réglages et son compagnon sont revenus. Vous n’avez rien à refaire.'
            : 'Sa progression, ses réglages et son compagnon sont revenus. Il reste à terminer la rencontre, qui lui présente Précepteur : vous vérifiez d’abord vos réglages, puis c’est à son tour.'}
        </p>
      </div>
      {paired ? <PairedDeviceNote /> : null}
      {cleanupNotice ? <p role="status" className="text-sm text-hint">{cleanupNotice}</p> : null}
      <Button variant="primary" size="xl" iconRight={<ArrowRight />} onClick={onOpen}>
        {welcomed ? `Ouvrir l’espace ${de(name)}` : 'Terminer la rencontre'}
      </Button>
    </main>
  );
}
