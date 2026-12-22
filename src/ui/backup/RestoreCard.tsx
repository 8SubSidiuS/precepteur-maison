'use client';

import { Download, RotateCcw } from 'lucide-react';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { gameKey, isIsland } from '@/engines/piko/game';
import { useEffect, useRef, useState } from 'react';
import { restoreProfileArchive, snapshotProfileArchive } from '@/stores/profileArchive';
import { isProfileArchive, profileFromBackup, type RestorableBackup } from '@/stores/profileArchiveFormat';
import { requestPersistentStorage } from '@/stores/persistence';
import { useChildProfiles } from '@/stores/profiles';
import { sameChildName } from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, Card } from '@/ui/kit';
import { Callout } from '@/ui/parents/blocks';
import { noteRestoredFromVault } from '@/ui/sync/vaultRecord';
import { plural } from '@/ui/parents/format';
import { de } from '@/ui/text';
import { describeBackup, downloadBackup, longDateTime } from './files';
import { useBackupOperationGuard } from './useBackupOperationGuard';
import { errorMessage } from '@/shared/errorMessage';

/**
 * Dernière étape avant d'écrire quoi que ce soit : ce que la sauvegarde contient, et ce qui va se passer.
 * - aucun profil de cet enfant sur l'appareil : « Restaurer ce profil » ;
 * - le même profil existe déjà : sa progression actuelle serait remplacée. Rien ne se fait avant le clic
 *   sur « Oui, remplacer », et on peut d'abord télécharger l'état actuel.
 * Le succès n'est annoncé qu'après confirmation de l'écriture complète. Le service tente de rétablir
 * l'état précédent en cas d'échec et signale les problèmes de récupération. Remplacer un profil met
 * d'abord son état actuel de côté (`source: 'safety'` : c'est cette copie de sécurité qu'on reprend).
 * `vault` : version du coffre dont vient la sauvegarde ; l'appareil s'y base ensuite pour ses envois.
 */
export function RestoreCard({
  backup,
  source,
  vault,
  onRestored,
  onCancel,
  onRestoringChange,
}: {
  backup: RestorableBackup;
  source: 'file' | 'vault' | 'safety';
  vault?: { savedAtUtc: string; current: boolean };
  onRestored: (profileId: string) => void;
  onCancel: () => void;
  onRestoringChange?: (restoring: boolean) => void;
}) {
  const profileBackup = profileFromBackup(backup);
  const existing = useFamilyStore((s) => s.profiles.find((p) => p.id === profileBackup.profile.id));
  const replacing = Boolean(existing);
  const [busy, setBusy] = useState<'restore' | 'download' | null>(null);
  const action = useRef(false);
  const onRestoringRef = useRef(onRestoringChange);
  onRestoringRef.current = onRestoringChange;
  useEffect(() => () => { onRestoringRef.current?.(false); }, []);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const { capture, captureCompletion } = useBackupOperationGuard();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const summary = describeBackup(backup);
  const name = profileBackup.childName;
  const island = JSON.parse(profileBackup.data[CHILD_STORAGE_KEYS.outils] ?? '{}').state?.drafts?.[gameKey];
  const archive = isProfileArchive(backup) ? backup : null;
  const pdfs = archive?.cartable.documents.length ?? 0;
  // Un AUTRE profil de l'appareil porte déjà ce prénom : les devoirs envoyés à distance sont adressés par prénom.
  const profiles = useChildProfiles();
  const homonym = profiles.some((p) => p.id !== profileBackup.profile.id && !p.demo && sameChildName(p.childName, name));

  const details = [
    summary.age !== null ? `${summary.age} ans` : null,
    summary.gradeLevel ? summary.gradeLevel.replace(/ /g, ' ') : null,
    summary.welcomed ? null : 'rencontre à terminer',
  ]
    .filter(Boolean)
    .join(' · ');

  const restore = async () => {
    if (action.current) return;
    const isCurrent = capture();
    const canComplete = captureCompletion();
    action.current = true;
    setBusy('restore');
    onRestoringRef.current?.(true);
    setError(null);
    try {
      const { profileId } = await restoreProfileArchive(backup, { replace: replacing, isCurrent });
      // Restaurer un autre enfant le rend suivi, et l'Espace Parents remonte alors sa page : cette carte a pu disparaître entre-temps.
      // La restauration est faite ; la version du coffre retenue et le message de réussite (que la nouvelle page reprend) suivent quand
      // même. Une carte toujours là mais qui ne peut plus conclure (session parent refermée) ne dit rien.
      const remountedByRestore = !mounted.current && useFamilyStore.getState().activeProfileId === profileId;
      if (!canComplete() && !remountedByRestore) return;
      if (source === 'vault' && vault) noteRestoredFromVault(profileId, backup, vault);
      void requestPersistentStorage();
      onRestored(profileId);
    } catch (failure) {
      if (canComplete()) setError(errorMessage(failure, 'La restauration a échoué. Réessayez dans un instant.'));
    } finally {
      action.current = false;
      onRestoringRef.current?.(false);
      if (canComplete()) setBusy(null);
    }
  };

  const keepCurrent = async () => {
    if (!existing || action.current) return;
    const isCurrent = capture();
    const canComplete = captureCompletion();
    action.current = true;
    setBusy('download');
    setNote('');
    try {
      const snapshot = await snapshotProfileArchive(existing.id, 'file');
      if (!isCurrent()) return;
      const count = snapshot.cartable.documents.length;
      setNote(`Fichier « ${downloadBackup(snapshot)} » téléchargé, avec ${count} PDF du cartable.`);
    } catch (failure) {
      if (isCurrent()) setNote(errorMessage(failure, 'L’état actuel n’a pas pu être mis dans un fichier. Aucun fichier incomplet n’a été téléchargé.'));
    } finally {
      action.current = false;
      if (canComplete()) setBusy(null);
    }
  };

  return (
    <Card
      tone={replacing ? 'buoy' : 'tinted'}
      role="region"
      aria-labelledby="restore-title"
      className="space-y-3 p-4"
    >
      <h3 id="restore-title" className="text-[1.05rem] text-ink">
        {source === 'safety'
          ? `Revenir en arrière pour ${name} ?`
          : replacing
            ? `Remplacer le profil ${de(name)} ?`
            : `Restaurer le profil ${de(name)} ?`}
      </h3>
      <p className="text-[0.9rem] text-ink">
        {source === 'safety'
          ? 'Copie de sécurité faite automatiquement avant la restauration, le'
          : `Sauvegarde ${source === 'vault' ? 'du coffre familial' : 'd’un fichier'}, faite le`}{' '}
        {longDateTime(backup.createdAt)}
        {details ? ` (${details})` : ''}.
      </p>
      <p className="text-[0.88rem] text-ink-soft">
        {archive
          ? pdfs === 0
            ? `Cette sauvegarde ne contient aucun PDF. Après la restauration, le cartable ${replacing ? 'de ce profil sera vidé : ses PDF actuels n’y seront plus.' : 'sera vide.'}`
            : `Cette sauvegarde contient ${pdfs} PDF du cartable. Après la restauration, il n’y aura plus que ${pdfs > 1 ? 'ceux-là' : 'celui-là'} dans le cartable${replacing ? ', à la place des PDF actuels' : ''}.`
          : 'Cette sauvegarde ne contient pas les PDF du cartable. Ceux qui sont déjà sur cet appareil y restent. Sur un nouvel appareil, le cartable sera vide.'}
      </p>
      {isIsland(island) && <p className="rounded-btn bg-kelp-soft px-3 py-2 text-sm text-ink">
        Île de Piko comprise dans la sauvegarde · {island.days} {plural(island.days, 'jour', 'jours')} de jeu · {island.album.length} {plural(island.album.length, 'création', 'créations')} dans l’album · {island.shows?.length ?? 0} {plural(island.shows?.length ?? 0, 'spectacle', 'spectacles')}
      </p>}
      {replacing ? (
        <Callout tone="care" title="Un profil de cet enfant existe déjà sur cet appareil">
          <p>
            Sa progression, son journal et ses réglages seront remplacés par ceux de cette sauvegarde. Avant, Précepteur garde une copie
            de l’état actuel{archive ? ', PDF compris' : ''} (une seule par enfant). Pour y revenir, ouvrez Réglages, « Sauvegarde », puis
            « Revenir en arrière ». Si le travail de cet enfant est partagé avec d’autres appareils, ce changement y arrivera aussi. Les
            autres profils ne changent pas.
          </p>
        </Callout>
      ) : (
        <p className="text-[0.88rem] text-ink-soft">
          Le profil rejoint cet appareil avec sa progression, ses réglages et son journal. Le code parent n’en fait pas partie.
        </p>
      )}
      {homonym ? (
        <Callout tone="care" title={`Un autre profil s’appelle déjà ${name}`}>
          <p>
            Les devoirs envoyés depuis un autre appareil suivent le prénom : ils pourraient arriver chez l’un ou chez l’autre. Après la
            restauration, distinguez les deux prénoms dans Réglages, « Profil » (par exemple avec l’initiale du nom).
          </p>
        </Callout>
      ) : null}
      {error ? (
        <p role="alert" className="text-[0.88rem] font-medium text-hint">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy !== null} autoFocus={replacing}>
          Annuler
        </Button>
        {replacing ? (
          <Button variant="ghost" size="sm" icon={<Download />} onClick={keepCurrent} disabled={busy !== null}>
            {busy === 'download' ? 'Préparation du fichier…' : 'Télécharger d’abord l’état actuel'}
          </Button>
        ) : null}
        <Button
          variant={replacing ? 'quiet-danger' : 'primary'}
          size="sm"
          icon={<RotateCcw />}
          onClick={restore}
          disabled={busy !== null}
          autoFocus={!replacing}
        >
          {busy === 'restore' ? 'Restauration en cours…' : replacing ? 'Oui, remplacer' : 'Restaurer ce profil'}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="min-h-[1.25rem] text-[0.85rem] text-kelp">
        {note}
      </p>
    </Card>
  );
}
