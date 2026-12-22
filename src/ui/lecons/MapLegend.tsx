'use client';
import { useState } from 'react';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { Button } from '@/ui/kit';
export function MapLegend({
  workKey,
  title,
  insert,
}: {
  workKey?: string;
  title: string;
  insert?: (s: string) => void;
}) {
  const [local, setLocal] = useState('');
  const [saved, save] = useToolDraft(
    'legende/' + workKey + '/' + title,
    '',
    (v): v is string => typeof v === 'string'
  );
  const value = workKey ? saved : local;
  return (
    <div className="space-y-2">
      <label className="block">
        Ma légende pour cette carte
        <textarea
          maxLength={700}
          className="block w-full rounded border border-line p-2"
          value={value}
          onChange={(e) => (workKey ? save : setLocal)(e.target.value)}
        />
      </label>
      <p className="text-sm">
        Choisis un figuré de la carte (un symbole, une couleur ou une flèche) et écris ce qu’il représente.
        Pour une flèche, écris aussi son départ et son arrivée.
      </p>
      {insert && (
        <Button disabled={!value.trim()} onClick={() => insert(value)}>
          Utiliser ma légende dans ma réponse
        </Button>
      )}
    </div>
  );
}
