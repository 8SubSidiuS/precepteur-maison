'use client';
import { useState } from 'react';
import { readPassageQuote, type StudyDocumentData } from '@/shared/agent/study-support';
import { CopyResultButton } from '@/ui/outils/shared';

type TextPassage = Extract<StudyDocumentData['content'], { type: 'text' }>;

export function PassageQuotation({ content, heading, numbers, onInsertQuote }: { content: TextPassage; heading: string; numbers: number[]; onInsertQuote?: (quote: string) => void }) {
  const [first, setFirst] = useState<number>();
  const [last, setLast] = useState<number>();
  const quote = first === undefined ? undefined : readPassageQuote(content, first, last);
  const verse = content.numbering?.unit === 'verse';
  const selectStyle = 'tap mt-1 block w-full min-w-0 rounded-btn border border-line bg-surface px-2 text-ink';
  return <details>
    <summary className="tap cursor-pointer py-2 font-medium">Choisir une citation</summary>
    <p className="reading text-sm text-ink-soft">
      Choisis {verse ? 'le premier vers' : 'la première ligne'} à citer, puis la fin du passage si besoin.
      Pour justifier ta réponse, explique ce que ces mots prouvent.
    </p>
    <div className="my-2 grid gap-2 sm:grid-cols-2">
      <label className="min-w-0 text-sm font-medium">{verse ? 'Premier vers' : 'Première ligne'}
        <select className={selectStyle} value={first ?? ''} onChange={event => {
          setFirst(event.target.value ? Number(event.target.value) : undefined);
          setLast(undefined);
        }}>
          <option value="">Choisir</option>
          {numbers.map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm font-medium">{verse ? 'Dernier vers' : 'Dernière ligne'}
        <select className={selectStyle} disabled={first === undefined} value={last ?? first ?? ''} onChange={event => setLast(Number(event.target.value))}>
          {first === undefined ? <option value="">Choisir le début</option> :
            numbers.filter(n => n >= first).map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
    </div>
    <output aria-live="polite" aria-atomic="true" className="reading block">
      {quote && <><span className="text-sm font-semibold">{heading} · {quote.location}</span>
        <span className="my-2 block select-text whitespace-pre-wrap border-s-2 border-accent ps-3"
          lang={content.language} dir={content.language && 'auto'}>{quote.text}</span></>}
    </output>
    {quote && onInsertQuote && <>
      <p className="text-sm text-ink-soft">Touche d’abord ta réponse, là où tu veux la citation. Si tu as sélectionné des mots, elle les remplacera.</p>
      <button type="button" className="tap my-2 block rounded-btn bg-accent-soft px-3 font-semibold"
        onClick={() => onInsertQuote(`« ${quote.text} » (${quote.location})`)}>Ajouter cette citation à ma réponse</button>
    </>}
    {quote && <CopyResultButton key={quote.location} text={quote.text} label="Copier les mots choisis" showText={false}
      copiedHint="Tu peux maintenant coller ces mots dans ta réponse." />}
  </details>;
}
