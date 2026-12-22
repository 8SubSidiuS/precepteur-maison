'use client';

/**
 * 3.3 · Copier-coller — copier deux phrases d'un texte (Ctrl + C) et les coller dans la zone « Mes citations »
 * (Ctrl + V). La zone ne garde que les vraies citations, entre guillemets. (Tome 14, B-13 : ni « transbordeur » ni « coffre » :
 * aucun n'est dessiné, le titre et les mots nomment ce que le jeu montre.)
 * Remplace l'ancien bloc « Transbordeur de Conteneurs » du DojoErgotherapyHub.
 */

import { Illustration } from './Illustration';
import { RotateCcw } from 'lucide-react';
import { useAppleKeyboard } from '../useAppleKeyboard';
import { revealPracticeResult } from '@/ui/lecons/practiceFocus';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import { Dots, Hint } from './parts';
import type { GameProps } from '../scale';

const TEXT: Array<{ id: number | null; text: string }> = [
  { id: null, text: 'Dans l’Odyssée, Ulysse et ses compagnons sont prisonniers du Cyclope.' },
  { id: 0, text: 'Ulysse s’accroche sous le bélier.' },
  { id: 1, text: 'Polyphème garde l’entrée de la grotte.' },
  { id: null, text: 'Au matin, les moutons sortent un par un.' },
];
const QUOTES = TEXT.filter((t) => t.id !== null).map((t) => t.text);

function normalize(value: string): string {
  return value
    .replace(/[«»"]/g, '')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.]$/, '')
    .toLowerCase();
}

/** Quelle citation correspond à ce texte copié ? (une seule phrase entière, ponctuation finale facultative) */
function matchQuote(value: string): number | null {
  const v = normalize(value);
  if (v.length < 10) return null;
  const index = QUOTES.findIndex((q) => {
    const n = normalize(q);
    return v === n;
  });
  return index >= 0 ? index : null;
}

export function TransshipGame({ onWin }: GameProps) {
  const play = useUiSound();
  const apple = useAppleKeyboard();
  const actionRef = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [fullText, setFullText] = useState(false);
  const [chest, setChest] = useState<number[]>([]);
  const [hint, setHint] = useState<{ text: string; tone: 'hint' | 'good' | 'info' } | null>(null);

  // L’événement copy doit finir avant de changer le focus, sinon le
  // navigateur peut perdre la sélection qu’il vient de prendre en charge.
  useEffect(() => {
    if (copied === null) return;
    const frame = requestAnimationFrame(() => {
      field.current?.focus({ preventScroll: true });
      if (actionRef.current) revealPracticeResult(actionRef.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [copied]);

  function focusQuote() {
    const next = sourceRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed]:not(:disabled)');
    next?.focus({ preventScroll: true });
    if (sourceRef.current) revealPracticeResult(sourceRef.current);
  }

  function selectQuote(button: HTMLButtonElement, index: number) {
    // Sélection locale uniquement. L’enfant fait lui-même le copier puis le coller.
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(button);
    selection.removeAllRanges();
    selection.addRange(range);
    setFullText(false);
    setSelected(index);
    setCopied(null);
    setHint(null);
  }

  // Le texte copié est repéré où qu'il parte : on regarde seulement ce qui était sélectionné dans le texte source.
  useEffect(() => {
    const onCopy = () => {
      const selection = window.getSelection();
      const source = sourceRef.current;
      if (!selection || !source || !selection.anchorNode || !source.contains(selection.anchorNode)) return;
      const match = matchQuote(selection.toString());
      if (match === null || chest.includes(match)) {
        setSelected(null);
        setCopied(null);
        setHint({ text: match === null ? 'Clique sur une phrase jaune pour la sélectionner en entier.' : 'Cette phrase est déjà rangée. Choisis l’autre.', tone: 'hint' });
        return;
      }
      setSelected(null);
      setCopied(match);
      setHint(null);
      play('pick');
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [chest, play]);

  useEffect(() => {
    if (chest.length < QUOTES.length) return;
    play('step');
    const id = window.setTimeout(onWin, 700);
    return () => window.clearTimeout(id);
  }, [chest.length, onWin, play]);

  const onPaste = (event: React.ClipboardEvent) => {
    event.preventDefault();
    const text = event.clipboardData.getData('text');
    const match = matchQuote(text);
    if (match === null) {
      setHint({ text: 'Choisis une phrase jaune et copie-la en entier.', tone: 'hint' });
      return;
    }
    if (chest.includes(match)) {
      setHint({ text: 'Cette phrase est déjà rangée. Choisis l’autre.', tone: 'hint' });
      return;
    }
    setSelected(null);
    setChest((c) => [...c, match]);
    if (chest.length + 1 < QUOTES.length) requestAnimationFrame(focusQuote);
    setCopied(null);
    setHint(null);
    play('step');
  };

  const complete = chest.length === QUOTES.length;
  const modifier = apple ? '⌘' : 'Ctrl';
  // Un raccourci reste sur une ligne, y compris avec le texte agrandi.
  const nextStep = complete ? 'Les deux citations sont rangées.'
    : copied !== null ? `Colle la phrase avec ${modifier}\u00a0+\u00a0V.`
    : selected !== null ? `Copie la phrase avec ${modifier}\u00a0+\u00a0C.`
    : chest.length ? 'Choisis l’autre phrase jaune.'
    : 'Clique sur une des deux phrases jaunes.';

  return (
    <div className="space-y-3">
      <Dots done={chest.length} total={QUOTES.length} label="Phrases collées" />
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:gap-5">
        {/* En colonne, la première citation passe sous les choix pendant
            la recherche de la suivante. L’indice reste près du geste. */}
        <div ref={actionRef} className={cn('min-w-0 self-start md:col-start-2 md:row-start-1 md:space-y-3',
          copied !== null || complete ? 'space-y-3' : 'max-md:contents')}>
          <div id="aide-citations">
            <Hint tone={hint?.tone ?? (complete ? 'good' : 'info')}>{hint?.text ?? nextStep}</Hint>
          </div>
          {(copied !== null || chest.length > 0) && (
            <div className="order-last space-y-2">
              <label htmlFor="citations" className="block font-semibold text-ink">Mes citations</label>
              <textarea
                ref={field}
                id="citations"
                value={chest.map((i) => `« ${QUOTES[i].replace(/\.$/, '')} »`).join('\n')}
                onChange={() => undefined}
                onPaste={onPaste}
                rows={3}
                inputMode="none"
                aria-describedby="aide-citations"
                className="dojo-carnet-citations block w-full resize-none rounded-btn border-2 border-line bg-raised px-3 py-2 text-[1.05rem] text-ink outline-none focus:border-accent"
              />
              {chest.length > 0 && !complete && (
                <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={() => {
                  setChest([]);
                  setSelected(null);
                  setCopied(null);
                  setHint(null);
                  requestAnimationFrame(focusQuote);
                }}>
                  Vider mes citations
                </Button>
              )}
            </div>
          )}
        </div>
        <div ref={sourceRef} className="min-w-0 space-y-2 rounded-card border border-line/70 bg-surface p-3 md:col-start-1 md:row-start-1 md:p-4">
          <Illustration motif="odyssee" className="hidden h-[clamp(5rem,15dvh,8.5rem)] sm:block" />
          {TEXT.map(({ id, text }) => id === null ? (
            <p key={text} className={cn('text-[0.94rem] text-ink-soft', !fullText && 'max-sm:hidden')}>{text}</p>
          ) : (
            <button key={text} type="button" onClick={e => selectQuote(e.currentTarget, id)}
              aria-pressed={selected === id} disabled={chest.includes(id)}
              className={cn('tap block w-full cursor-pointer select-text rounded-lg px-2 py-1 text-left font-medium text-ink ring-1',
                chest.includes(id) ? 'cursor-default bg-kelp-soft ring-kelp' :
                  copied === id ? 'bg-accent-soft ring-accent' : 'bg-wax-soft ring-wax/40')}>
              {text}
            </button>
          ))}
          <button type="button" className="tap min-h-11 text-sm font-medium text-ink-soft underline underline-offset-4 sm:hidden"
            aria-expanded={fullText} onClick={() => setFullText(!fullText)}>
            {fullText ? 'Revoir les deux phrases' : 'Lire tout l’extrait'}
          </button>
        </div>
      </div>
    </div>
  );
}
