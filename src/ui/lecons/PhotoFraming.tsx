'use client';
import { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { Button } from '@/ui/kit';
import { cropPhoto, rotateFrame, rotatedPreview, type Framing } from './photograph';
import { errorMessage } from '@/shared/errorMessage';
const full: Framing = { left: 0, right: 0, top: 0, bottom: 0 };
const sides = { left: 'Gauche', right: 'Droite', top: 'Haut', bottom: 'Bas' };

export function PhotoFraming({
  source,
  onApply,
  onCancel,
}: {
  source: string;
  onApply: (photo: string) => void;
  onCancel: () => void;
}) {
  const [crop, setCrop] = useState(full);
  const [turns, setTurns] = useState(0);
  const [preview, setPreview] = useState(source);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function edit(rotate: boolean) {
    setBusy(true);
    setMessage('');
    try {
      if (rotate) {
        const next = (turns + 1) % 4;
        setPreview(await rotatedPreview(source, next));
        setCrop(rotateFrame(crop, 1));
        setTurns(next);
      } else {
        onApply(await cropPhoto(source, rotateFrame(crop, -turns), turns));
      }
    } catch (error) {
      setMessage(errorMessage(error, 'La photo n’a pas pu être modifiée. Réessaie ou reprends une photo.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="font-semibold">Cadrer et redresser ma feuille</legend>
      <p>Déplace les curseurs. Tu garderas la partie claire.</p>
      <div className="paper-comparison grid items-center gap-3">
        <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-lg">
          <img src={preview} alt="Aperçu du cadrage" className="block max-h-[34dvh] max-w-full" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute border-2 border-dashed border-white outline outline-2 outline-black"
            style={{
              left: crop.left + '%',
              right: crop.right + '%',
              top: crop.top + '%',
              bottom: crop.bottom + '%',
              boxShadow: '0 0 0 100vmax #071a2bb3',
            }}
          />
        </div>
        <div className="grid min-w-0 grid-cols-2 items-end gap-x-3 gap-y-1">
          {(Object.keys(sides) as (keyof Framing)[]).map((side) => (
            <label key={side} className="min-w-0 text-sm">
              {sides[side]} · {crop[side]} %
              <input
                className="block min-h-11 w-full min-w-0"
                type="range"
                min={0}
                max={40}
                value={crop[side]}
                onChange={(e) => setCrop({ ...crop, [side]: Number(e.target.value) })}
              />
            </label>
          ))}
          <Button
            className="col-span-full"
            variant="secondary"
            icon={<RotateCw aria-hidden />}
            onClick={() => edit(true)}
          >
            Tourner de 90°
          </Button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="paper-actions flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => edit(false)}>
          Appliquer<span className="sr-only"> ce cadrage</span>
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annuler<span className="sr-only"> le cadrage</span>
        </Button>
      </div>
    </fieldset>
  );
}
