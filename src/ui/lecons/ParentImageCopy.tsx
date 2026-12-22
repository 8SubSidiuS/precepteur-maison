'use client';
import { useState } from 'react';
import { imageWork, type ImageAnswer } from '@/shared/agent/image-work';
import { visualReviewRequest } from '@/shared/agent/visual-review';
import type { ImageContent } from '@/shared/agent/study-image';
import { Button } from '@/ui/kit';
import { errorMessage } from '@/shared/errorMessage';
function Attempt({ answer }: { answer: ImageAnswer }) {
  return (
    <>
      <p>{answer.reason}</p>
      <ul>
        {answer.marks.map((m, i) => (
          <li key={i}>
            {i + 1}. {m.note} · {m.x} %, {m.y} % depuis le coin en haut à gauche
          </li>
        ))}
      </ul>
      {answer.paper && <img src={answer.paper} alt="Feuille de votre enfant" />}
    </>
  );
}
export function ParentImageCopy({
  work,
  asset,
  title,
  instruction,
  criteria,
}: {
  work: string;
  asset: string;
  title: string;
  instruction: string;
  criteria?: ImageContent['review_prompts'];
}) {
  const url = '/api/agent/study-image-comment?' + new URLSearchParams({ work, asset });
  const [copy, set] = useState<ReturnType<typeof imageWork.parse> | null>(null),
    [note, write] = useState(''),
    [msg, status] = useState(''),
    [busy, lock] = useState(false);
  async function request(save = false) {
    lock(true);
    status('');
    try {
      const r = await fetch(
        url,
        save
          ? {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ version: copy?.version, comment: note }),
            }
          : { cache: 'no-store' }
      );
      const data = await r.json();
      if (!r.ok) throw Error(data.message);
      const value = data.copy ? imageWork.parse(data.copy) : null;
      set(value);
      write(value?.feedback?.comment ?? '');
      status(save ? 'Votre commentaire est enregistré. Votre enfant le verra avec sa copie.' : value ? '' : 'Votre enfant n’a pas encore enregistré de copie.');
    } catch (e) {
      status(errorMessage(e, save
        ? 'Votre commentaire n’est pas enregistré. Vérifiez votre connexion à Internet, puis réessayez.'
        : 'La copie ne peut pas s’ouvrir. Refermez cette partie, puis rouvrez-la pour réessayer.'));
    } finally {
      lock(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void request();
      }}
    >
      <summary className="tap">Relire la copie de votre enfant</summary>
      {copy && (
        <div className="space-y-2">
          <h5>Premier essai</h5>
          <Attempt answer={copy.first} />
          <h5>Dernière copie (version {copy.version})</h5>
          <Attempt answer={copy.current} />
          <details>
            <summary className="tap">Préparer une relecture de cette version avec Claude</summary>
            <p>
              Téléchargez les pièces ci-dessous, puis joignez-les à votre conversation avec Claude. Vous pourrez
              reprendre sa question dans votre commentaire.
            </p>
            <a
              className="tap block underline"
              href={'/api/agent/study-image-preview?asset=' + asset}
              download="document-etudie.webp"
            >
              Télécharger le document à étudier
            </a>
            {copy.current.paper && (
              <a className="tap block underline" href={copy.current.paper} download="copie-eleve.jpg">
                Télécharger la photo de cette version
              </a>
            )}
            <label className="block">
              Consigne et indices à transmettre
              <textarea
                className="block w-full rounded border p-2"
                readOnly
                rows={6}
                value={visualReviewRequest(title, instruction, criteria, copy.current, copy.version)}
              />
            </label>
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    visualReviewRequest(title, instruction, criteria, copy.current, copy.version)
                  );
                  status('Demande de relecture copiée.');
                } catch {
                  status('Sélectionnez le texte de la demande pour le copier.');
                }
              }}
            >
              Copier la demande de relecture
            </Button>
          </details>
          <label>
            Mon commentaire pour mon enfant
            <textarea
              className="block w-full rounded border p-2"
              value={note}
              maxLength={900}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <Button disabled={busy || !note.trim()} onClick={() => request(true)}>
            Enregistrer mon commentaire
          </Button>
        </div>
      )}
      <p role="status">{msg}</p>
    </details>
  );
}
