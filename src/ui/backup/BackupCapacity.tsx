'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { snapshotProfileResult } from '@/stores/backup';
import { backupBytes, BACKUP_MAX_BYTES } from '@/stores/backupFormat';

function profileSize(id: string) {
  const snapshot = snapshotProfileResult(id, 'file');
  if ('backup' in snapshot) return backupBytes(snapshot.backup);
  return snapshot.failure === 'too-big' ? Infinity : 0;
}

/** Lecture à l'ouverture et au retour sur la fenêtre du parent. Pas de calcul à chaque frappe. */
export function BackupCapacity({ id, overview }: { id: string; overview?: boolean }) {
  const [size, setSize] = useState(() => profileSize(id));
  useEffect(() => {
    const read = () => setSize(profileSize(id));
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, [id]);
  if (size < BACKUP_MAX_BYTES * 0.8) return null;
  return <p role="status" className="border-l-4 border-kelp pl-3 text-sm text-ink">
    <strong>{size === Infinity ? 'Le travail de ce profil dépasse 6 Mo.' : 'Le travail de ce profil prend ' + Math.ceil(size / 1024).toLocaleString('fr-FR') + ' Ko.'}</strong>{' '}
    {size === Infinity ? 'Il est trop gros pour le coffre familial (la copie en ligne) et pour un fichier de sauvegarde. N’effacez pas les données de Précepteur sur cet appareil, et demandez de l’aide à la personne qui a installé Précepteur.'
      : (size > BACKUP_MAX_BYTES ? 'C’est trop pour le coffre familial (la copie en ligne), qui accepte 1 024 Ko.' : 'C’est presque la limite du coffre familial (la copie en ligne) : 1 024 Ko.')
        + ' Téléchargez une sauvegarde et gardez-la en lieu sûr.'}
    {overview && <Link href="/parents/reglages#sauvegarde" className="tap ml-2 inline-flex items-center font-semibold underline underline-offset-4">Ouvrir les sauvegardes</Link>}
  </p>;
}
