'use client';

import { ArrowRight, Check, Volume2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { Button } from '@/ui/kit';
import { Ecoute } from './Ecoute';
import { revealPanel } from '../reveal';
import { revisionChoices, type MotAnglais } from './etat';

type Listen = (text: string, slow: boolean) => void;

export function Revision({ title, words, onListen }: {
  title: RefObject<HTMLHeadingElement | null>; words: MotAnglais[]; onListen: Listen;
}) {
  const { maxChoices } = useAgeUi();
  const [cursor, setCursor] = useState(0);
  const target = words[cursor % words.length];
  const choicesRef = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const lastRead = useRef<{ cursor: number; id: string; text: string } | null>(null);
  // Ni les essais ni la fin de l’enregistrement ne doivent déplacer les choix.
  useLayoutEffect(() => {
    const focus = cursor === 0 ? title.current : choicesRef.current?.querySelector('button');
    if (panel.current) revealPanel(panel.current, focus);
  }, [cursor, title]);

  useEffect(() => {
    if (!target) {
      lastRead.current = null;
      return;
    }
    // Le même effet peut être rejoué au montage. Une seconde lecture interromprait la première.
    const alreadyRead = lastRead.current;
    if (alreadyRead?.cursor === cursor && alreadyRead.id === target.id && alreadyRead.text === target.en) return;
    lastRead.current = { cursor, id: target.id, text: target.en };
    onListen(target.en, false);
    // Le choix d’une voix a sa propre préécoute. Seule une nouvelle fiche lance cette lecture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, target?.id, target?.en]);

  if (!target) return null;

  return (
    <section aria-label="Écoute et retrouve" ref={panel} tabIndex={-1} className="space-y-4">
      <Round key={`${cursor}-${target.id}`} target={target} choices={revisionChoices(words, cursor, maxChoices)}
        onListen={onListen} choicesRef={choicesRef} onNext={() => setCursor(c => c + 1)} />
    </section>
  );
}

function Round({ target, choices, onListen, choicesRef, onNext }: {
  target: MotAnglais; choices: MotAnglais[]; onListen: Listen; choicesRef: RefObject<HTMLDivElement | null>; onNext: () => void;
}) {
  const young = useAgeUi().band === 'explorateur';
  const [tried, setTried] = useState<string[]>([]);
  const [phase, setPhase] = useState<'choix' | 'retrouve' | 'comparaison'>('choix');
  const nextRef = useRef<HTMLButtonElement>(null);
  const comparisonTitle = useRef<HTMLHeadingElement>(null);
  const found = phase === 'retrouve';

  useLayoutEffect(() => {
    const next = nextRef.current;
    if (phase === 'retrouve' && next?.parentElement) revealPanel(next.parentElement, next);
    if (phase === 'comparaison') comparisonTitle.current?.focus();
  }, [phase]);

  function pick(choice: MotAnglais) {
    if (phase !== 'choix' || tried.includes(choice.id)) return;
    if (choice.id === target.id) setPhase('retrouve');
    else setTried(previous => [...previous, choice.id]);
  }

  return (
    <>
      {found && (
        <div role="status" className="space-y-1 rounded-btn bg-kelp-soft p-3 text-center text-ink">
          <p className="flex items-center justify-center gap-2 font-semibold">
            <Check aria-hidden="true" className="size-5 shrink-0 text-kelp" /> Mot trouvé !
          </p>
          <p lang="en" className="font-display text-2xl">{target.en}</p>
          {target.fr && <p className="text-lg">{target.fr}</p>}
        </div>
      )}
      {phase === 'choix' && <p className={cn('text-ink', young ? 'text-[1.25rem]' : 'text-[1.05rem]')}>
        Quel mot as-tu entendu ?
      </p>}
      {phase !== 'comparaison' && <Ecoute again onListen={slow => onListen(target.en, slow)} />}
      {phase === 'choix' && <>
        <div ref={choicesRef} role="group" aria-label="Quel mot as-tu entendu ?" className="flex flex-wrap gap-3">
          {choices.map(choice => {
            const attempted = tried.includes(choice.id);
            return (
              <Button key={choice.id} variant="secondary" size={young ? 'xl' : 'lg'}
                aria-disabled={attempted || undefined} aria-pressed={attempted}
                className={cn(attempted && 'opacity-50')} onClick={() => pick(choice)}>
                <span lang="en">{choice.en}</span>
              </Button>
            );
          })}
        </div>
        {tried.length > 0 && <Hint tone="info">Pas encore. Réécoute le mot lentement.</Hint>}
        <Button variant="ghost" onClick={() => setPhase('comparaison')}>J’hésite entre deux mots</Button>
      </>}

      {phase === 'comparaison' && <div className="space-y-3">
        <h3 ref={comparisonTitle} tabIndex={-1} className="font-display text-lg text-ink">Comparer les mots</h3>
        <p>Deux mots peuvent avoir le même son. Regarde leur écriture, et leur sens si tu l’as noté.</p>
        <ul className="space-y-2">
          {[target, ...choices.filter(choice => choice.id !== target.id)].map(choice => (
            <li key={choice.id} className="space-y-1 rounded-card border border-line bg-raised p-3">
              {choice.id === target.id && <p className="text-sm font-medium">Le mot que tu as entendu</p>}
              <p className="break-words"><strong lang="en">{choice.en}</strong>{choice.fr && <> · {choice.fr}</>}</p>
              <Button variant="ghost" size={young ? 'lg' : 'md'} icon={<Volume2 />} onClick={() => onListen(choice.en, true)}>
                Réécouter <span lang="en">{choice.en}</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>}

      {phase !== 'choix' && <Button ref={nextRef} variant="primary" size={young ? 'xl' : 'lg'} iconRight={<ArrowRight />} onClick={onNext}>
        Un autre mot
      </Button>}
    </>
  );
}
