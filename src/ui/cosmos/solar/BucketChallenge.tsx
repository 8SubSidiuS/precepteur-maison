'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { beachLengthM, bucketTrial } from '@/engines/cosmos/physics/tidalBeach';
import { useReadingPace } from '../SkyPlayback';
import { TidalBeach } from './TidalBeach';
import { formatSolarNumber } from './solarControls';

interface Props {
  bucketM: number;
  onPlace: (distance: number) => void;
  onOpen: () => void;
}

function Challenge({ bucketM, onPlace, close, title }: Omit<Props, 'onOpen'> & { close: () => void; title: string }) {
  const [metres, move] = useState(bucketM);
  const { calm, pace } = useReadingPace();
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const checked = progress === 1;
  useEffect(() => {
    if (!running) return;
    let request = 0;
    const start = performance.now();
    function tick(now: number) {
      const fraction = Math.min(1, Math.max(0, now - start) / (pace === 'slow' ? 3600 : 1800));
      setProgress(fraction);
      if (fraction < 1) request = requestAnimationFrame(tick);
      else setRunning(false);
    }
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [running, pace]);
  const [near, far] = useMemo(() => [bucketTrial(1), bucketTrial(2)], []);
  const slider = useId();
  if (!near || !far) return <button type="button" onClick={close}>Revenir à la plage</button>;
  const reach = Math.max(near.high.travelM, far.high.travelM);
  // Merely touching the water counts. Keep exact metres for the test, round only for display.
  const goal = Math.floor(reach) + 1;
  const success = goal === metres;
  const feedback = running ? 'Regarde où arrive l’eau sur chaque plage.'
    : !checked ? 'Choisis une distance puis teste-la.'
    : success ? `Trouvé ! À ${metres} m, les deux restent au sec. Un mètre plus près, l’eau en touche un.`
    : metres > goal ? 'Au sec ! Peux-tu te rapprocher encore ?'
    : metres > far.high.travelM ? 'La mer touche le premier seau. Éloigne-les encore.'
    : 'La mer touche les deux seaux. Éloigne-les encore.';
  function place(next: number) {
    move(next);
    setRunning(false);
    setProgress(0);
  }
  return <>
    <div className="bucket-title">
      <h3 id={title}>Le défi du seau</h3>
      <button type="button" onClick={close} aria-label="Fermer le défi du seau"><X size={20} /></button>
    </div>
    <p>Garde les deux seaux au sec, le plus près possible de la mer.</p>
    <div className="bucket-pair">
      {[near, far].map((trial, index) => {
        const name = index === 0 ? 'Lune à sa distance habituelle' : 'Lune deux fois plus loin';
        const frame = running ? trial.at(progress) : checked ? trial.high : trial.low;
        const touched = frame.travelM >= metres;
        return <figure key={name}>
          <figcaption>{name}</figcaption>
          <TidalBeach frame={frame} bucketM={metres} label={running ? 'La mer monte' : checked ? 'Marée la plus haute' : 'Marée basse'} compact />
          <p data-wet={touched}>
            <strong>{touched ? 'Mouillé' : running ? 'La mer monte' : checked ? 'Au sec' : 'Marée basse'}</strong>
            <span>Mer à {formatSolarNumber(frame.travelM, 2)} m</span>
          </p>
        </figure>;
      })}
    </div>
    <div className="bucket-setting">
      <label htmlFor={slider}>Distance au départ <strong>{metres} m</strong></label>
      <div>
        <button type="button" disabled={metres <= 1} aria-label="Rapprocher les seaux de 1 m" onClick={() => place(metres - 1)}>−</button>
        <input id={slider} type="range" min="1" max={beachLengthM} step="1" value={metres}
          aria-valuetext={metres + (metres > 1 ? ' mètres' : ' mètre') + ' du bord de l’eau'} onChange={event => place(event.target.valueAsNumber)} />
        <button type="button" disabled={metres >= beachLengthM} aria-label="Éloigner les seaux de 1 m" onClick={() => place(metres + 1)}>+</button>
      </div>
    </div>
    <p className="bucket-answer" role="status">{feedback}</p>
    <div className="bucket-actions">
      <button type="button" onClick={() => {
        if (checked) place(metres);
        else if (calm || running) {
          setRunning(false);
          setProgress(1);
        } else setRunning(true);
      }}>
        {checked ? 'Revoir le départ' : running ? 'Voir le résultat' : 'Tester la marée'}
      </button>
      <button type="button" onClick={() => { onPlace(metres); close(); }}>Garder {metres} m</button>
    </div>
    <details>
      <summary>Comment comparer les plages ?</summary>
      <p>Le point à la base du seau doit rester au sec. Les deux essais partent à marée basse, avec les réglages habituels de la Terre et du Soleil. On garde le moment où la mer avance le plus dans chaque essai. La Lune plus lointaine déforme moins l’océan. Le Soleil agit aussi.</p>
    </details>
  </>;
}

export function BucketChallenge({ onOpen, ...props }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  return <>
    <button type="button" className="bucket-open" aria-haspopup="dialog" onClick={() => {
      onOpen();
      setOpen(true);
      dialog.current?.showModal();
    }}>Défi du seau</button>
    <dialog ref={dialog} className="bucket-dialog" aria-labelledby={title} onClose={() => setOpen(false)}>
      {open && <Challenge {...props} title={title} close={() => dialog.current?.close()} />}
    </dialog>
  </>;
}
