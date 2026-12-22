'use client';

import { useId, useState, type ChangeEvent } from 'react';
import type { RestorableBackup } from '@/stores/profileArchiveFormat';
import { useBackupOperationGuard } from './useBackupOperationGuard';
import { READ_FAILURE_MESSAGES, readBackupFile } from './files';

/**
 * Choix d'un fichier de sauvegarde (« Sauvegarde l’enfant 2026-10-17.json »). Le fichier est lu sur place,
 * revalidé de bout en bout, et rien n'est écrit tant que le parent n'a pas confirmé la restauration.
 */
export function BackupFileInput({
  onBackup,
  label = 'Fichier de sauvegarde',
  hint,
}: {
  onBackup: (backup: RestorableBackup) => void;
  label?: string;
  hint?: string;
}) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { capture } = useBackupOperationGuard(() => { setBusy(false); setError(null); });

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const isCurrent = capture();
    setBusy(true);
    setError(null);
    const result = await readBackupFile(file);
    if (!isCurrent()) return;
    setBusy(false);
    // Le même fichier peut être choisi de nouveau (après une annulation, par exemple).
    input.value = '';
    if (result.ok) onBackup(result.backup);
    else setError(READ_FAILURE_MESSAGES[result.reason]);
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[0.88rem] font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept=".json,application/json"
        disabled={busy}
        onChange={(event) => void choose(event)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="block w-full max-w-md cursor-pointer text-[0.9rem] text-ink-soft file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-btn file:border-2 file:border-line file:bg-raised file:px-3.5 file:text-[0.85rem] file:font-medium file:text-ink hover:file:border-ink-faint disabled:cursor-not-allowed disabled:opacity-50"
      />
      {busy ? <p role="status" className="text-[0.85rem] text-ink-soft">Lecture et vérification du fichier et de ses PDF…</p> : null}
      {hint ? (
        <p id={`${id}-hint`} className="text-[0.8rem] text-ink-soft">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-[0.85rem] font-medium text-hint">
          {error}
        </p>
      ) : null}
    </div>
  );
}
