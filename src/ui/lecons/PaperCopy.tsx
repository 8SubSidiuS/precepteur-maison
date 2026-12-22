'use client';
import { useEffect, useRef, useState } from 'react';
import { imageWork, type ImageMark, type ImageAnswer } from '@/shared/agent/image-work';
import { PhotoFraming } from './PhotoFraming';
import { Button } from '@/ui/kit';
import { useToolDraft } from '@/ui/outils/useToolDraft';

import { photograph } from './photograph';
import { errorMessage } from '@/shared/errorMessage';

export function PaperCopy({
  work,
  asset,
  marks,
  restore,
  insert,
}: {
  work: string;
  asset: string;
  marks: ImageMark[];
  restore: (m: ImageMark[]) => void;
  insert?: (s: string) => void;
}) {
  const url = '/api/agent/study-image-work?' + new URLSearchParams({ work, asset });
  const [reason, setReason] = useToolDraft(
    'explication/' + work + '/' + asset,
    '',
    (v): v is string => typeof v === 'string'
  );
  const [framing, setFraming] = useState(false);
  const [paperOriginal, setPaperOriginal] = useState<string>();
  const [paper, setPaper] = useState<string>(),
    [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState<ReturnType<typeof imageWork.parse> | null>(null),
    [loaded, setLoaded] = useState(false),
    [blocked, setBlocked] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    fetch(url, { cache: 'no-store', signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) {
          if (!controller.signal.aborted) setBlocked(true);
          return;
        }
        const data = await r.json();
        if (controller.signal.aborted) return;
        setCopy(data.copy ? imageWork.parse(data.copy) : null);
        setLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setBlocked(true);
      });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [url]);
  async function save() {
    setBusy(true);
    try {
      const answer: ImageAnswer = { reason, marks, ...(paper && { paper }) };
      const r = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: copy?.version ?? 0, answer }),
      });
      const result = await r.json();
      if (!active.current) return;
      if (!r.ok) {
        if (r.status === 409) {
          const update = await fetch(url, { cache: 'no-store' });
          if (update.ok) setCopy(imageWork.parse((await update.json()).copy));
        }
        throw Error(result.message ?? 'Ta copie n’a pas pu être enregistrée. Garde cette page ouverte et réessaie.');
      }
      setCopy(imageWork.parse(result.copy));
      setStatus('Ta copie est enregistrée. Tu peux la reprendre sur un autre appareil.');
    } catch (e) {
      if (active.current) setStatus(errorMessage(e, 'Ta copie n’est pas enregistrée. Garde cette page ouverte. Vérifie ta connexion à Internet, puis réessaie.'));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  const resume = () => {
    if (copy) {
      restore(copy.current.marks);
      setReason(copy.current.reason);
      setPaper(copy.current.paper);
      setPaperOriginal(copy.current.paper);
      setFraming(false);
      setStatus('Ta copie enregistrée est ouverte.');
    }
  };
  return (
    <div className="space-y-2 print:hidden">
      <label className="block">
        Qu’est-ce que cette image te permet de comprendre ?
        <textarea
          className="block w-full rounded border border-line p-2"
          maxLength={1800}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {insert && reason.trim() && (
        <Button onClick={() => insert(reason)}>Utiliser mon explication dans ma réponse</Button>
      )}
      <details>
        <summary className="tap">Joindre ma réponse sur papier</summary>
        <p>
          Cadre ta feuille en entier, à plat et dans la lumière. Vérifie que tes marques et tes mots sont
          lisibles.
        </p>
        <input
          aria-label="Photographie de ma feuille"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          capture="environment"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try {
              const image = await photograph(file);
              if (active.current) {
                setPaper(image);
                setPaperOriginal(image);
                setFraming(false);
                setStatus('Vérifie qu’on lit bien tout. Ta photo sera gardée seulement quand tu toucheras « Garder ma copie ».');
              }
            } catch (err) {
              if (active.current) setStatus(errorMessage(err, 'Cette photo ne peut pas s’ouvrir. Prends une autre photo.'));
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        />
        {paper && (
          <>
            <img src={paper} alt="Ma feuille photographiée" className="max-h-96 object-contain" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setFraming(true)}>Cadrer ou tourner la photo</Button>
              {paperOriginal && paper !== paperOriginal && (
                <Button
                  onClick={() => {
                    setPaper(paperOriginal);
                    setFraming(false);
                  }}
                >
                  Revenir à la photo entière
                </Button>
              )}
              <Button
                onClick={() => {
                  setPaper(undefined);
                  setPaperOriginal(undefined);
                  setFraming(false);
                  setStatus('');
                }}
              >
                Retirer la photo
              </Button>
            </div>
            {framing && (
              <PhotoFraming
                source={paperOriginal ?? paper}
                onCancel={() => setFraming(false)}
                onApply={(value) => {
                  setPaper(value);
                  setFraming(false);
                  setStatus('Vérifie le cadrage. Ta photo sera gardée seulement quand tu toucheras « Garder ma copie ».');
                }}
              />
            )}
          </>
        )}
      </details>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!loaded || busy || (!reason.trim() && !marks.length && !paper)} onClick={save}>
          Garder ma copie
        </Button>
        {copy && (
          <Button disabled={busy} onClick={resume}>
            Reprendre ma copie enregistrée
          </Button>
        )}
      </div>
      {blocked && (
        <p role="status">
          Tu ne peux pas garder ta copie pour l’instant. Ton explication et tes indices restent sur cet appareil.{' '}
          {paper && 'Ta photo n’est pas gardée. Garde ta feuille : tu pourras la reprendre en photo. '}
          Recharge la page un peu plus tard pour réessayer.
        </p>
      )}
      {copy?.feedback && (
        <p>
          <strong>Commentaire de ton parent</strong> · {copy.feedback.comment}
        </p>
      )}
      {copy && (
        <details>
          <summary className="tap">Relire mon premier essai</summary>
          <p>{copy.first.reason}</p>
          <ul>
            {copy.first.marks.map((m, i) => (
              <li key={i}>
                {i + 1}. {m.note}
              </li>
            ))}
          </ul>
          {copy.first.paper && <img src={copy.first.paper} alt="Ma feuille au premier essai" />}
        </details>
      )}
      <p role="status">{status}</p>
    </div>
  );
}
