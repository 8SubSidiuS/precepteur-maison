'use client';
import { useId, useRef } from 'react';
import { ZoomIn } from 'lucide-react';
import { QuestionPainting, sketch, type Subject } from './QuestionPainting';
import { skyQuestions } from './questionCatalogue';

export function ObservationPhoto({ subject }: { subject: Subject }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const question = skyQuestions[subject];
  return <>
    <button type="button" className="observation-zoom" aria-haspopup="dialog"
      aria-label={'Agrandir le schéma · ' + question.label} onClick={() => dialog.current?.showModal()}>
      <QuestionPainting subject={subject} /><ZoomIn aria-hidden="true" size={27}/>
    </button>
    <dialog ref={dialog} className="observation-photo" aria-labelledby={title}>
      <div className="observation-bar"><strong id={title}>{question.label}</strong>
        <button type="button" onClick={() => dialog.current?.close()}>Fermer</button></div>
      <QuestionPainting subject={subject} className="mx-auto w-full max-w-xl rounded-lg" />
      <p className="py-3">{sketch(question.art).caption}</p>
      <small>Schéma simplifié · tailles et distances exagérées pour mieux voir.</small>
    </dialog>
  </>;
}
