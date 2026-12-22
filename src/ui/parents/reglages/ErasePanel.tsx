'use client';

import { Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { childStoreHandles } from '@/stores/childStorage';
import { useChildProfiles } from '@/stores/profiles';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, Card } from '@/ui/kit';
import { useRestoreFocus } from '@/ui/lib/focusSafety';
import { unpairDevice, useSyncStatus } from '@/ui/sync/client';
import { BusyButton, Section, useSubheadTag } from '../blocks';
import { allPrecepteurKeys, createSilentStorage, eraseDeviceData } from './erase';
import { de } from '@/ui/text';
import { deleteAllProjects } from '@/stores/projects';
import { cartableRepository } from '@/stores/cartable';

/**
 * Effacer les données de cet appareil, en deux temps : demande, puis confirmation explicite.
 * Tous les stores (famille et enfants) sont d’abord rendus « muets » pour qu’aucune écriture tardive
 * ne recrée les clés avant le rechargement de la page.
 */
export function ErasePanel() {
  const profiles = useChildProfiles();
  const { status } = useSyncStatus();
  const vaultOn = useFamilyStore((s) => s.serverBackup);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const askErase = useRef<HTMLButtonElement>(null);
  useRestoreFocus(confirming, askErase);
  const Heading = useSubheadTag();
  // Les PDF du cartable et les projets (IndexedDB) n'ont pas pu être supprimés : rien d'autre n'est effacé, on le dit.
  const [projectError, setProjectError] = useState('');
  // Le serveur n'a pas pu retirer cet appareil de la famille : on le dit avant d'effacer, une fois.
  const [unpairFailed, setUnpairFailed] = useState(false);
  const names = profiles.map((p) => p.childName).filter(Boolean);
  const paired = Boolean(status?.enabled && status.paired);

  const erase = async () => {
    setBusy(true);
    setProjectError('');
    // L'association à la famille vit sur le serveur (jeton dans un cookie), pas dans les données locales : sans la retirer,
    // l'appareil confié à quelqu'un d'autre garderait son rôle (devoirs reçus, envoyés, gestion des appareils).
    // Un état inconnu (pas encore lu, ou serveur muet quand la page s'est ouverte) n'empêche pas d'effacer, mais on tente la
    // dissociation : le réseau est peut-être revenu, et l'appareil confié à quelqu'un d'autre ne doit pas rester associé sur la foi d'un
    // état lu pendant une coupure. Une association connue qui ne part pas empêche d'effacer, une fois.
    if (status === null || !status.reachable || status.paired) {
      const unpaired = await unpairDevice();
      if (!unpaired && paired && !unpairFailed) {
        setUnpairFailed(true);
        setBusy(false);
        return;
      }
    }
    // Les PDF du cartable et les projets vivent dans IndexedDB : leur suppression doit être confirmée avant d'effacer le reste. Un
    // navigateur sans IndexedDB n'a jamais pu en ranger : rien à y effacer, l'effacement continue.
    if (typeof indexedDB !== 'undefined') {
      try {
        await cartableRepository.deleteAll(useFamilyStore.getState().profiles.map(profile => profile.id));
        await deleteAllProjects(useFamilyStore.getState().profiles.map(profile => profile.id));
      } catch {
        setProjectError('Le navigateur n’a pas confirmé la suppression des PDF du cartable ou des projets. Le reste n’a pas été effacé. Réessayez dans un moment.');
        setBusy(false);
        return;
      }
    }
    useFamilyStore.persist.setOptions({ storage: createSilentStorage() });
    for (const handle of childStoreHandles()) handle.silence();
    eraseDeviceData(window.localStorage, allPrecepteurKeys(window.localStorage));
    try {
      window.sessionStorage.clear();
    } catch {
      // idem : sans stockage de session, il n’y a rien à retirer
    }
    // Rechargement complet : l’application repart de zéro (rencontre et création d’un nouveau code parent).
    window.location.assign('/');
  };

  return (
    <Section
      id="effacer"
      title="Effacer les données de cet appareil"
      lead="Efface de cet appareil tous les enfants, avec leurs devoirs, leur progression, leurs PDF et leurs projets, ainsi que le code parent. C’est définitif. Téléchargez d’abord une sauvegarde par enfant. Rien n’est effacé sur vos autres appareils, ni sur le serveur de votre famille."
    >
      {projectError && <p role="alert">{projectError}</p>}
      {!confirming ? (
        <Button ref={askErase} variant="quiet-danger" icon={<Trash2 />} onClick={() => setConfirming(true)}>
          Effacer les données de cet appareil
        </Button>
      ) : (
        <Card tone="buoy" role="region" aria-labelledby="erase-title" aria-describedby="erase-desc" className="space-y-3">
          <Heading id="erase-title" className="text-[1.05rem] text-ink">
            Effacer définitivement ?
          </Heading>
          <div id="erase-desc" className="space-y-1.5 text-[0.9rem] text-ink">
            <p>Seront supprimés sur cet appareil :</p>
            <ul className="list-disc space-y-0.5 pl-5 text-ink-soft">
              <li>
                {profiles.length > 1
                  ? `les ${profiles.length} profils de cet appareil${names.length ? ` (${names.join(', ')})` : ''}, avec`
                  : `le profil ${names[0] ? de(names[0]) : 'de votre enfant'}, avec`}{' '}
                prénom, âge, compagnon et confort ;
              </li>
              <li>
                {profiles.length > 1 ? 'leur progression' : 'sa progression'}, les devoirs préparés, le journal des séances et les
                souvenirs enregistrés ;
              </li>
              <li>le code parent, à quatre chiffres : vous en choisirez un nouveau ;</li>
              <li>les PDF conservés dans le cartable de chaque enfant ;</li>
              <li>
                tous les projets et ateliers : programmes, données, micro:bit, curiosités, avec leurs dessins, leurs mesures, leurs
                essais et toutes leurs versions{paired ? ' ;' : '.'}
              </li>
              {paired ? <li>le lien de cet appareil avec la famille : il ne recevra et n’enverra plus de devoirs.</li> : null}
            </ul>
            <p className="font-medium">Cette action est définitive. Elle ne touche aucun autre appareil.</p>
            <p>
              Pour garder une copie, touchez « Annuler », puis téléchargez une sauvegarde par enfant dans la section « Sauvegarde ». Rangez-la
              ailleurs que sur cet appareil.
            </p>
            {paired ? <p>
                Le travail de vos enfants déjà partagé reste sur leurs autres appareils et sur le serveur de votre famille. Pour l’effacer
                aussi du serveur, ouvrez d’abord « Appareils de la famille », puis « Gérer les appareils de la famille ».
              </p> : null}
            <p>Les programmes déjà installés sur une carte micro:bit et les fichiers déjà téléchargés ne sont pas effacés.</p>
            {vaultOn ? (
              <p>
                Les copies du coffre familial, sur le serveur de votre famille, restent aussi. Elles permettent de retrouver un profil après
                l’effacement.{' '}
                {paired
                  ? 'Pour les supprimer, ouvrez la section « Sauvegarde » avant d’effacer cet appareil. Votre confirmation parent sera demandée.'
                  : 'Pour les supprimer, ouvrez la section « Sauvegarde » sur un appareil relié à la famille. Votre confirmation parent sera demandée.'}
              </p>
            ) : paired ? (
              <p>
                Même éteint, le coffre familial garde les copies déjà faites, sur le serveur de votre famille. Pour les supprimer, ouvrez la section
                « Sauvegarde » avant d’effacer cet appareil. Votre confirmation parent sera demandée.
              </p>
            ) : null}
            {unpairFailed ? (
              <p role="alert" className="font-medium text-hint">
                Le serveur ne répond pas : cet appareil n’a pas pu être retiré de la famille. Réessayez dans un moment. Si vous effacez
                quand même, il restera relié. Un parent devra le révoquer depuis un autre appareil, dans « Appareils de la famille ».
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <BusyButton variant="secondary" aria-describedby="erase-desc" onClick={() => setConfirming(false)} busy={busy} autoFocus>
              Annuler
            </BusyButton>
            <BusyButton variant="quiet-danger" icon={<Trash2 />} onClick={() => void erase()} busy={busy}>
              {unpairFailed ? 'Effacer quand même' : 'Oui, tout effacer'}
            </BusyButton>
          </div>
        </Card>
      )}
    </Section>
  );
}
