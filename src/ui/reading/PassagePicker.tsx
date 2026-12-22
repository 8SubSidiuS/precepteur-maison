'use client';

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { revealExcerpt, useExcerptPanel } from './useExcerptPanel';
import { Button } from '@/ui/kit';
import { SelectedTextProviderReview } from '@/ui/delegation/SelectedTextProviderReview';
import type { SelectedTextCapture, SelectedTextSource } from '@/ui/delegation/useSelectedTextProviderReview';
import { errorMessage } from '@/shared/errorMessage';

type Source<C extends SelectedTextCapture> = SelectedTextSource<C> & {
  read(): { text: string; revision: number };
  capture(start: number, end: number, revision: number): C;
};

// Les indices portent sur le texte affiché, jamais sur une version recomposée ou sur les réponses cachées.
function passages(text: string) {
  const segments = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('fr', { granularity: 'sentence' }).segment(text))
    : Array.from(text.matchAll(/[^\n]+/gu), match => ({ segment: match[0], index: match.index! }));
  return segments.flatMap(({ segment, index }) => {
    const start = index + segment.length - segment.trimStart().length;
    const end = index + segment.trimEnd().length;
    return start < end ? [{ start, end }] : [];
  });
}

// S'abonner dans le composant qui possède la source, après son activation.
export function usePassagePicker<C extends SelectedTextCapture>(source: Source<C>, text: string, changed: string) {
  const [capture, setCapture] = useState<C | null>(null);
  const [chosen, setChosen] = useState(false);
  const [message, setMessage] = useState('');
  const range = useRef<{ start: number; end: number; revision: number } | null>(null);
  const clear = () => {
    range.current = null;
    setChosen(false);
    setCapture(null);
    setMessage('');
  };
  useLayoutEffect(() => {
    const off = source.subscribe(clear);
    return () => { off(); range.current = null; };
  }, [source]);

  function choose(start: number, end: number, displayed: string) {
    clear();
    try {
      const current = source.read();
      if (current.text !== displayed || displayed !== text) throw new Error();
      if (end > start) {
        range.current = { start, end, revision: current.revision };
        setChosen(true);
      }
    } catch { setMessage(changed); }
  }
  function show() {
    const selected = range.current;
    if (!selected) return;
    try {
      const next = source.capture(selected.start, selected.end, selected.revision);
      source.assertCurrent(next);
      setCapture(next);
      setMessage('');
    } catch (error) {
      setCapture(null);
      setMessage(errorMessage(error, changed));
    }
  }
  return { source, text, capture, chosen, message, clear, choose, show };
}

const PAGE = 3;

export function PassagePicker<C extends SelectedTextCapture>({ picker, flash = false, compressed = false }: {
  picker: ReturnType<typeof usePassagePicker<C>>;
  flash?: boolean;
  compressed?: boolean;
}) {
  const { text, source, capture, chosen, message, clear, choose, show } = picker;
  const [open, setOpen] = useState(false);
  const [manual, setManual] = useState(false);
  const [offset, setOffset] = useState(0);
  const id = useId();
  const panel = useExcerptPanel(open);
  const moveFocus = useRef(false);
  const pieces = useMemo(() => open ? passages(text) : [], [open, text]);
  const start = offset < pieces.length ? offset : 0;
  const free = manual || !pieces.length || pieces.some(piece => piece.end - piece.start > 1500);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const next = panel.current?.querySelector<HTMLElement>('[data-choices] :is([role="alert"], [role="status"], textarea, button)');
    if (!next) return;
    next.focus({ preventScroll: true });
    revealExcerpt(next);
  });
  const switchMode = (next: boolean) => {
    clear();
    setManual(next);
    moveFocus.current = true;
  };

  return <section ref={panel} aria-label={flash ? 'Passage de la question' : 'Passage à relire'}
    className={open ? 'min-w-0 space-y-3 rounded-card border border-line/70 bg-surface p-4' : 'pt-0.5'}>
    <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={id} onClick={() => {
      clear(); setOffset(0); setManual(false); setOpen(!open);
    }}>{open ? 'Fermer les passages' : flash ? 'Relire un passage de la question' : 'Relire un passage'}</Button>
    {open && <div data-choices="" id={id} className="space-y-3">
      {message && <p role="alert" tabIndex={-1}>{message}</p>}
      {capture ? (
        <>
          <div role="status" tabIndex={-1} className="space-y-2 rounded-btn focus-visible:outline-accent">
            <p className="text-sm text-ink-soft">{flash ? 'Passage de la question' : compressed ? 'Passage du texte essentiel' : 'Passage du texte complet'}</p>
            <blockquote className="whitespace-pre-wrap border-l-4 border-accent pl-3 text-[1.14rem] leading-relaxed [overflow-wrap:anywhere]">{capture.selection.task.sourceText}</blockquote>
          </div>
          <Button variant="secondary" size="sm" onClick={() => switchMode(manual)}>Choisir un autre passage</Button>
          <p className="text-sm text-ink-soft">Ce passage disparaît quand tu fermes. Il n’est pas envoyé à une IA.</p>
          <SelectedTextProviderReview source={source} capture={capture} />
        </>
      ) : free ? (
        <>
          <label className="block" htmlFor={id + '-text'}>Surligne le passage à relire.</label>
          {text.length > 1500 && <p className="text-sm text-ink-soft">Le texte est long. Choisis seulement quelques phrases.</p>}
          <textarea id={id + '-text'} readOnly value={text} rows={4} className="w-full whitespace-pre-wrap rounded-lg border border-line p-3"
            onSelect={event => choose(event.currentTarget.selectionStart, event.currentTarget.selectionEnd, event.currentTarget.value)} />
          <div className="flex flex-wrap gap-2">
            {text.length <= 1500 && <Button variant="ghost" size="sm" onClick={() => choose(0, text.length, text)}>Tout sélectionner</Button>}
            <Button variant="primary" size="sm" disabled={!chosen} onClick={() => { moveFocus.current = true; show(); }}>Afficher mon passage</Button>
            {manual && <Button variant="ghost" size="sm" onClick={() => switchMode(false)}>Revoir les phrases</Button>}
          </div>
        </>
      ) : (
        <>
          <p>Choisis le passage à relire en grand.</p>
          {pieces.slice(start, start + PAGE).map(piece => (
            <button type="button" key={piece.start} className="tap block w-full cursor-pointer whitespace-pre-wrap rounded-btn border border-line bg-raised px-3 py-2.5 text-left leading-relaxed text-ink hover:border-accent [overflow-wrap:anywhere]"
              onClick={() => { moveFocus.current = true; choose(piece.start, piece.end, text); show(); }}>
              {text.slice(piece.start, piece.end)}
            </button>
          ))}
          <div className="flex flex-wrap gap-2">
            {start > 0 && <Button size="sm" onClick={() => { moveFocus.current = true; setOffset(start - PAGE); }}>Phrases précédentes</Button>}
            {start + PAGE < pieces.length && <Button size="sm" onClick={() => { moveFocus.current = true; setOffset(start + PAGE); }}>Phrases suivantes</Button>}
            <Button variant="ghost" size="sm" onClick={() => switchMode(true)}>Sélectionner un autre passage</Button>
          </div>
        </>
      )}
    </div>}
  </section>;
}
