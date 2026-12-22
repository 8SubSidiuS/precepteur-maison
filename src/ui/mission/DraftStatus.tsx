'use client';
import { useEffect, useRef, useState } from 'react';
import { activeChildStorageKey } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { useStorageHealth } from '@/stores/useStorageHealth';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { Button } from '@/ui/kit';

export function DraftStatus({ draftKey, value, extended, tooLarge, failed }: {
  draftKey: string; value: string; extended: boolean; tooLarge: boolean; failed?: boolean;
}) {
  const { keys } = useStorageHealth();
  const saved = useToolDraftStore(s => s.drafts[draftKey]);
  const [result, setResult] = useState<{text:string; message:string}>();
  const key = activeChildStorageKey(CHILD_STORAGE_KEYS.outils);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failed) alert.current?.scrollIntoView?.({block:'center'});
  }, [failed]);
  if (!value.trim()) return null;
  if (failed || tooLarge || !key || keys.includes(key)) return <div ref={alert} role="alert" className="space-y-2 rounded-btn bg-cap-soft p-3">
    <p>{tooLarge ? 'Ton texte est trop long pour être enregistré.' : failed ? 'Ta réponse n’est pas enregistrée. Réessaie. Si ça ne marche pas, demande à un adulte de faire de la place sur l’appareil.' : 'Je ne peux pas enregistrer ton texte sur cet appareil.'} Copie ton texte avant de quitter cette page.</p>
    <Button size="sm" variant="secondary" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setResult({text:value, message:'Texte copié. Colle-le dans un document pour le garder.'}); }
      catch { setResult({text:value, message:'Je n’ai pas pu copier ton texte. Sélectionne-le, puis choisis « Copier ».'}); }
    }}>Copier mon texte</Button>
    <p role="status">{result?.text === value && result.message}</p>
  </div>;
  return extended ? <p className="text-sm text-ink-soft" aria-live="polite">
    {saved === value ? 'Brouillon enregistré sur cet appareil' : 'Enregistrement…'}
  </p> : null;
}
