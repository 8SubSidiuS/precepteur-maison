'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, X } from 'lucide-react';
import { cometFrame, encounter } from './cometFrame';
import { CometOrbit } from './CometPassage';

const directions = [
  { icon: ArrowLeft, angle: -172, label: 'À gauche' },
  { icon: ArrowUp, angle: -90, label: 'En haut' },
  { icon: ArrowRight, angle: -8, label: 'À droite' },
];
const steps = ['À l’approche', 'Au plus près du Soleil', 'Au retour'];

function WindPuzzle({ close, title }: { close: () => void; title: string }) {
  const [step, setStep] = useState(0);
  const [guess, choose] = useState<number | null>(null);
  const [checked, check] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const frame = useMemo(() => cometFrame(encounter[step]), [step]);
  const [dx,dy] = frame.ions;
  const correct = Math.abs(dy) > Math.abs(dx) ? 1 : dx < 0 ? 0 : 2;
  const last = step === steps.length-1;
  function reset(next: number) {
    setStep(next);
    choose(null);
    check(false);
    heading.current?.focus({ preventScroll: true });
  }
  return <>
    <div className="wind-title">
      <h3 id={title}>Le défi du vent</h3>
      <button type="button" aria-label="Fermer le défi du vent" onClick={close}><X size={21} aria-hidden="true"/></button>
    </div>
    <h4 ref={heading} tabIndex={-1} aria-live="polite">{step+1} sur 3 · {steps[step]}</h4>
    <p>Où va pointer la queue bleue ?</p>
    <div className="wind-trial">
      <CometOrbit frame={frame} wind predict={!checked}/>
      {guess !== null && !checked && <svg aria-hidden="true" viewBox="0 0 344 181">
        <path d="M12 0H54m-8 -5 8 5-8 5" transform={`translate(${frame.x} ${frame.y}) rotate(${directions[guess].angle})`}
          stroke="#62d8ff" strokeLinecap="round" strokeWidth="3" strokeDasharray="3 4" fill="none"/>
      </svg>}
    </div>
    <div className="wind-options" role="group" aria-label="Direction de la queue bleue">
      {directions.map(({ icon: Icon, label }, i) => <button key={label} type="button"
        aria-pressed={guess === i} aria-disabled={checked} data-correct={checked && i === correct}
        onClick={() => { if (!checked) choose(i); }}>
        <Icon size={20} aria-hidden="true"/>{label}
      </button>)}
    </div>
    <p className="wind-note" role="status">{checked ? <>
      <strong>{guess === correct ? 'Bien vu ! ' : ''}{directions[correct].label}.</strong>{' '}
      {last ? 'Le Soleil est maintenant à gauche de Halley. Le vent solaire pousse la queue vers la droite, devant la comète !'
        : step === 1 ? 'Halley va vers la droite. Le vent solaire, lui, vient d’en bas.'
        : 'Le Soleil est à droite de Halley. Son vent entraîne le gaz chargé vers la gauche.'}
    </> : guess === null ? 'La flèche blanche montre le voyage de Halley. Cherche d’où vient le vent solaire.'
      : 'Les pointillés bleus montrent ton idée. Tu peux encore changer de direction.'}</p>
    <div className="wind-actions">
      <button type="button" disabled={guess === null} onClick={() => {
        if (!checked) check(true);
        else if (last) close();
        else reset(step+1);
      }}>{!checked ? 'Vérifier' : last ? 'Terminer' : 'Continuer'}</button>
      {checked && <button type="button" onClick={() => reset(last && guess === correct ? 0 : step)}>
        {last && guess === correct ? 'Rejouer' : 'Réessayer'}
      </button>}
    </div>
  </>;
}

export function CometChallenge({ onOpen }: { onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  return <>
    <button className="wind-open" type="button" aria-haspopup="dialog" onClick={() => {
      onOpen();
      setOpen(true);
      dialog.current?.showModal();
    }}>Défi du vent</button>
    <dialog className="wind-dialog" ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}>
      {open && <WindPuzzle title={title} close={() => dialog.current?.close()}/>}
    </dialog>
  </>;
}
