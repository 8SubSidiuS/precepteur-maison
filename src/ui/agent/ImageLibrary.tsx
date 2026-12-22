'use client';
import { useState } from 'react';
import { Button } from '@/ui/kit';
import type { ImageCredit } from '@/shared/agent/study-image';
import { errorMessage } from '@/shared/errorMessage';
type Item = { asset: string; credit: ImageCredit; width: number; height: number; original: boolean };
const route = '/api/agent/study-image-library';
export function ImageLibrary() {
  const [items, setItems] = useState<Item[]>([]),
    [msg, status] = useState(''),
    [busy, lock] = useState(false);
  const [file, choose] = useState<File>(),
    [page, setPage] = useState(1);
  const [shots, setShots] = useState(''),
    [sequence, setSequence] = useState('');
  const [credit, setCredit] = useState({ title: '', creator: '', source: '', rights: '' });
  const fields = {
    title: 'Titre du document',
    creator: 'Auteur ou organisme',
    source: 'Provenance',
    rights: 'Droits de réutilisation (par exemple : photo personnelle)',
  };
  async function refresh() {
    const r = await fetch(route, { cache: 'no-store' });
    if (!r.ok) throw Error('La bibliothèque ne répond pas pour le moment. Réessayez plus tard.');
    setItems((await r.json()).items);
  }
  async function action(fn: () => Promise<void>) {
    lock(true);
    status('');
    try {
      await fn();
    } catch (e) {
      status(errorMessage(e, 'Cette action n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez.'));
    } finally {
      lock(false);
    }
  }
  const pdf = file?.type === 'application/pdf' || file?.name.toLowerCase().endsWith('.pdf');
  const movie = file?.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file?.name ?? '');
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void action(refresh);
      }}
      className="space-y-3 rounded-xl border border-line p-4"
    >
      <summary className="tap font-semibold">Documents visuels pour Claude</summary>
      <p>
        Choisissez une image, une page de PDF ou une courte vidéo (8 Mo au plus). Claude pourra la voir
        et l’utiliser dans un cours. Remplissez toutes les lignes pour pouvoir l’ajouter.
      </p>
      <input
        aria-label="Document à importer"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/webm"
        onChange={(e) => choose(e.target.files?.[0])}
      />
      {movie && (
        <label className="block">
          Images à garder de la vidéo · une ligne par image
          <textarea
            className="block w-full rounded border p-2"
            value={shots}
            onChange={(e) => setShots(e.target.value)}
            placeholder={
              '0 | Préparation | Les deux pieds sont au sol.\n1.5 | Impulsion | Les talons quittent le sol.'
            }
          />
          Écrivez le moment en secondes, un titre court et une description. Séparez-les par le
          signe |. La première image est à zéro seconde.
        </label>
      )}
      {pdf && (
        <label>
          Page du PDF{' '}
          <input
            type="number"
            min={1}
            max={2000}
            value={page}
            onChange={(e) => setPage(Number(e.target.value))}
          />
        </label>
      )}
      {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
        <label className="block" key={k}>
          {fields[k]}{' '}
          <input
            value={credit[k]}
            className="block w-full rounded border p-2"
            maxLength={k === 'title' ? 80 : 120}
            onChange={(e) => setCredit({ ...credit, [k]: e.target.value })}
          />
        </label>
      ))}
      <Button
        disabled={busy || !file || Object.values(credit).some((v) => !v.trim())}
        onClick={() =>
          action(async () => {
            if (!file || file.size > 8 * 1024 * 1024) throw Error('Ce document est trop lourd. Choisissez un fichier de 8 Mo au plus.');
            const encoded = await new Promise<string>((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(String(r.result).split(',')[1]);
              r.onerror = () => reject(Error('Ce document ne s’ouvre pas. Choisissez-en un autre.'));
              r.readAsDataURL(file);
            });
            const frames = movie
              ? shots
                  .trim()
                  .split(/\n/)
                  .map((line) => {
                    const [sec, caption, description] = line.split('|').map((v) => v.trim());
                    return { time: Number(sec.replace(',', '.')), caption, description };
                  })
              : undefined;
            const r = await fetch(route, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                credit: { ...credit, origin: 'document' },
                base64: encoded,
                ...(pdf && { page }),
                ...(frames && { frames }),
              }),
            });
            const result = await r.json();
            if (!r.ok) throw Error(result.message);
            setSequence(result.content ? JSON.stringify(result.content) : '');
            await refresh();
            status('Document ajouté. Claude peut maintenant l’utiliser.');
          })
        }
      >
        Ajouter à la bibliothèque
      </Button>
      {sequence && (
        <label className="block">
          Texte à copier dans Claude pour utiliser ces images
          <textarea className="block w-full" readOnly value={sequence} />
        </label>
      )}
      <ul>
        {items.map((item) => (
          <li className="my-3 space-y-1" key={item.asset}>
            <strong>{item.credit.title}</strong> · {item.width} × {item.height} pixels
            <br />
            Identifiant pour Claude : <code className="break-all">{item.asset}</code>
            {item.original && (
              <a href={route + '?asset=' + item.asset} className="block underline">
                Télécharger l’original
              </a>
            )}
            <button
              type="button"
              disabled={busy}
              className="tap underline"
              onClick={() => {
                if (window.confirm('Supprimer ce document de la bibliothèque ? S’il sert encore dans une leçon ou un devoir, il sera gardé.'))
                  void action(async () => {
                    const r = await fetch(route + '?asset=' + item.asset, {
                      method: 'DELETE',
                      headers: { 'Content-Type': 'application/json' },
                      body: '{}',
                    });
                    if (!r.ok) throw Error((await r.json()).message);
                    await refresh();
                  });
              }}
            >
              Supprimer ce document
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{msg}</p>
    </details>
  );
}
