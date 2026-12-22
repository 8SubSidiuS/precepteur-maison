'use client';

import { ArrowRight } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { Button, Kbd } from '@/ui/kit';
import { revealPracticeResult } from '@/ui/lecons/practiceFocus';
import { DemoCursor } from '../DemoCursor';
import { Illustration } from './Illustration';
import { Dots, Hint } from './parts';
import type { GameProps } from '../scale';

const SINGLE_CLICK = 'Fais deux clics rapides.';

function story(name: string) {
  return [
    { words: ['Le', 'ferry', 'traverse', 'la', 'mer.'], verb: 'traverse', clue: 'Que fait le ferry ?' },
    { words: [name, 'observe', 'la', 'côte.'], verb: 'observe', clue: `Que fait ${name} ?` },
    { words: ['Le', 'gardien', 'allume', 'le', 'phare.'], verb: 'allume', clue: 'Que fait le gardien ?' },
    { words: ['Le', 'navire', 'accoste', 'au', 'port.'], verb: 'accoste', clue: 'Que fait le navire ?' },
  ] as const;
}

export function CluesGame({ onWin, scale }: GameProps) {
  const play = useUiSound();
  const childName = useProfileStore((s) => s.childName);
  const scenes = story(childName || 'Quelqu’un');
  const [index, setIndex] = useState(0);
  const [solved, setSolved] = useState(false);
  const [hint, setHint] = useState('');
  const [keyboard, setKeyboard] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const demoWordRef = useRef<HTMLSpanElement>(null);
  const [demo, setDemo] = useState(true);
  const stopDemo = useCallback(() => setDemo(false), []);
  const scene = scenes[index];
  const complete = solved && index === scenes.length - 1;

  useEffect(() => {
    if (!complete) return;
    play('step');
    const id = window.setTimeout(onWin, 700);
    return () => window.clearTimeout(id);
  }, [complete, onWin, play]);

  // Le mot reste surligné jusqu'au choix de la suite. Aucun changement de
  // phrase entre les deux clics, ni d'attente imposée pour lire le résultat.
  useLayoutEffect(() => {
    if (solved) wrapRef.current?.querySelector('button')?.focus();
    else if (index > 0) wrapRef.current?.querySelector<HTMLElement>('[role="button"]')?.focus();
  }, [index, solved]);

  useLayoutEffect(() => {
    // Ne jamais faire défiler sur le premier clic d’un double-clic.
    if (guideRef.current && hint !== SINGLE_CLICK && (keyboard || hint)) {
      revealPracticeResult(guideRef.current);
    }
  }, [hint, keyboard]);

  function choose(word: string) {
    if (solved) return;
    if (word !== scene.verb) {
      setHint(scene.clue);
      return;
    }
    play('pick');
    setHint('');
    setSolved(true);
  }

  return (
    <div className="space-y-3">
      <Dots done={index + Number(solved)} total={scenes.length} label="Verbes trouvés" />
      <div ref={wrapRef} className="relative grid items-start gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6">
        <Illustration motif={scene.verb} className="h-[clamp(5rem,14dvh,12rem)] md:h-auto md:aspect-[5/4]" />
        {/* La zone d’aide change de taille selon le geste. Après les mots,
            elle ne déplace aucune cible pendant un double-clic. */}
        <div className="min-w-0 space-y-3 md:pt-8">
          <p key={index} className={cn(
            'flex flex-wrap gap-1 rounded-card border border-line/70 bg-surface p-1.5 sm:p-4',
            scale.large ? 'text-[1.4rem]' : 'text-[1.25rem]'
          )}>
            {scene.words.map((word, i) => {
              const isVerb = word === scene.verb;
              const found = solved && isVerb;
              return (
                <span
                  key={i}
                  ref={isVerb ? demoWordRef : undefined}
                  role="button"
                  tabIndex={solved ? -1 : 0}
                  aria-disabled={solved}
                  aria-pressed={found}
                  aria-describedby={solved ? undefined : 'geste-verbe'}
                  aria-label={word.replace(/\.$/, '') + (found ? ', trouvé' : '')}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible')) {
                      setKeyboard(true);
                      setHint('');
                    }
                  }}
                  onPointerDown={() => { if (!solved) setKeyboard(false); }}
                  onClick={(event) => {
                    if (event.detail === 0) choose(word);
                    else if (!solved) setHint(SINGLE_CLICK);
                  }}
                  onDoubleClick={() => choose(word)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!e.repeat) choose(word);
                    }
                  }}
                  className={cn(
                    'inline-flex min-h-11 min-w-11 max-w-full select-none items-center justify-center rounded-lg px-0.5 sm:px-2 sm:py-1 [overflow-wrap:anywhere]',
                    !solved && 'cursor-pointer hover:bg-accent-soft',
                    found && 'bg-kelp-soft text-ink ring-2 ring-kelp/50'
                  )}
                >
                  {word}
                </span>
              );
            })}
          </p>
          {demo && index === 0 && !solved && !keyboard && (
            <DemoCursor containerRef={wrapRef} targets={[{ ref: demoWordRef, clicks: 2 }]} onDone={stopDemo} />
          )}
          {solved && !complete ? (
            <Button iconRight={<ArrowRight />} variant="primary" onKeyDown={(e) => {
              if (e.key === 'Enter' && e.repeat) e.preventDefault();
            }} onClick={() => {
              setIndex(index + 1);
              setSolved(false);
            }}>
              Phrase suivante
            </Button>
          ) : (
            <div ref={guideRef} id="geste-verbe">
              <Hint tone={complete ? 'good' : hint ? 'hint' : 'info'}>
                {complete ? 'Les 4 verbes sont trouvés !' : hint || (keyboard
                  ? <>Au clavier, avance avec <Kbd>Tab</Kbd>. Choisis le verbe avec <Kbd>Entrée</Kbd> ou <Kbd>Espace</Kbd>.</>
                  : 'Double-clique sur le verbe.')}
              </Hint>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
