'use client';

import { useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { EARTH_SEASON_EVENTS_2026, seasonGarden } from '@/engines/cosmos/physics/seasons';
import { useReadingPace } from '../SkyPlayback';
import { NoonGarden, shadowLength, shadowPercent } from './NoonGarden';

const [, june] = EARTH_SEASON_EVENTS_2026;
const rounds = [
  { title: 'En juin au nord', garden: seasonGarden(june.utcMs, 45),
    why: 'Le Soleil est haut. L’ombre reste près du bâton.' },
  { title: 'Le même jour au sud', garden: seasonGarden(june.utcMs, -45),
    why: 'Le Soleil est plus bas. L’ombre va plus loin.' },
  { title: 'La Terre redressée', garden: seasonGarden(june.utcMs, 45, true),
    why: 'Dans les deux jardins, le Soleil est à mi-hauteur. L’ombre est aussi longue que le bâton.' },
];
const marks = rounds.map(({ garden }) => garden.shadowM).sort((a,b) => a-b);
const letters = ['A', 'B', 'C'];
const options = ['ombre courte', 'ombre aussi longue que le bâton', 'ombre longue'];

function Puzzle({ close, title }: { close: () => void; title: string }) {
  const [step, setStep] = useState(0);
  const [pick, choose] = useState<number | null>(null);
  const [shown, reveal] = useState(false);
  const { calm, pace } = useReadingPace();
  const heading = useRef<HTMLHeadingElement>(null);
  const round = rounds[step];
  const target = marks.indexOf(round.garden.shadowM);
  const last = step === rounds.length - 1;
  function reset(next: number) {
    setStep(next);
    choose(null);
    reveal(false);
    heading.current?.focus({ preventScroll: true });
  }
  return <>
    <div className="shadow-heading">
      <h3 id={title}>Le défi des ombres</h3>
      <button type="button" aria-label="Fermer le défi des ombres" onClick={close}><X size={21} aria-hidden="true"/></button>
    </div>
    <h4 tabIndex={-1} ref={heading} aria-live="polite">{step+1} sur {rounds.length} · {round.title}</h4>
    <p>Où finit l’ombre à midi ?</p>
    <div className="shadow-puzzle" data-pace={calm ? 'steps' : pace}>
      <NoonGarden garden={round.garden} marks={marks} choice={pick} view={shown ? 'answer' : 'guess'}/>
      <div role="group" aria-label="Fin de l’ombre">
        {letters.map((letter, i) => <button key={letter} type="button" aria-label={letter + ' · ' + options[i]}
          aria-pressed={pick === i} aria-disabled={shown} data-solution={shown && i === target}
          style={{ left: shadowPercent(marks[i])+'%' }} onClick={() => { if (!shown) choose(i); }}>
          {letter}
        </button>)}
      </div>
    </div>
    <p role="status" className="shadow-note">
      {shown ? <><strong>{pick === target ? 'Bien vu ! ' : ''}L’ombre finit en {letters[target]} ({shadowLength(round.garden.shadowM)}).</strong> {round.why}</>
        : pick === null ? 'Choisis A, B ou C. Imagine un rayon qui frôle le haut du bâton de 1 m.'
        : <>Tu as choisi <strong>{letters[pick]}</strong>. Tu peux encore changer d’avis avant de vérifier.</>}
    </p>
    <div className="shadow-actions">
      <button type="button" disabled={!shown && pick === null} onClick={() => {
        if (!shown) reveal(true);
        else if (last) close();
        else reset(step + 1);
      }}>{!shown ? 'Vérifier' : last ? 'Terminer' : 'Continuer'}</button>
      {shown && <button type="button" onClick={() => reset(last ? 0 : step)}>{last ? 'Rejouer' : 'Réessayer'}</button>}
    </div>
  </>;
}

export function ShadowChallenge({ onOpen }: { onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  return <>
    <button className="shadow-open" type="button" aria-haspopup="dialog" onClick={() => {
      onOpen();
      setOpen(true);
      dialog.current?.showModal();
    }} aria-label="Défi des ombres">Défi<span> des ombres</span></button>
    <dialog className="shadow-dialog" ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}>
      {open && <Puzzle title={title} close={() => dialog.current?.close()}/>}
    </dialog>
  </>;
}
