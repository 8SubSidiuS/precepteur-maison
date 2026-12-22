'use client';

import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { evaluateHullInspectorChallenge } from '@/engines/hardware-ergonomics/dojo-engine';
import { useUiSound } from '@/ui/hooks';
import { Button, Kbd } from '@/ui/kit';
import { useAppleKeyboard } from '../useAppleKeyboard';
import { Illustration } from './Illustration';
import { Dots, Hint } from './parts';
import type { GameProps } from '../scale';

const START = 'Le commandant verifi les stabilisateurs du grand ferry avant le départ.';

export function HullGame({ onWin, scale }: GameProps) {
  const play = useUiSound();
  const apple = useAppleKeyboard();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [sentence, setSentence] = useState(START);
  const [caret, setCaret] = useState(START.length);
  const [jumps, setJumps] = useState(0);
  const result = evaluateHullInspectorChallenge({ editedSentence: sentence, ctrlArrowJumpsCount: jumps });

  function focusEnd() {
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    setCaret(el.value.length);
  }
  useEffect(focusEnd, []);

  useEffect(() => {
    if (!result.isValidated) return;
    play('step');
    const id = window.setTimeout(onWin, 700);
    return () => window.clearTimeout(id);
  }, [result.isValidated, onWin, play]);

  const progress = Number(result.hasCorrectedVerb && result.hasPreservedTail) + Number(result.hasUsedCtrlArrow);
  // Un saut part du bout de la phrase. La consigne change seulement quand
  // le curseur atteint le mot, même si on le dépasse ou qu'on revient dessus.
  const target = /\bv[ée]rifi\b/iu.exec(sentence);
  const before = target && caret < target.index;
  const navigating = target && (before || caret > target.index + target[0].length);
  const jump = <span className="whitespace-nowrap"><Kbd>{apple ? 'Option' : 'Ctrl'}</Kbd> + <Kbd>{before || caret === 0 ? '→' : '←'}</Kbd></span>;

  let message: React.ReactNode;
  let tone: 'hint' | 'info' | 'good' = 'info';
  if (result.isValidated) {
    tone = 'good';
    message = /\bverifie\b/iu.test(sentence)
      ? 'Tu as réussi le déplacement. Le mot s’écrit « vérifie », avec un é.'
      : 'Réparation réussie, et la fin de la phrase est intacte !';
  } else if (!result.hasPreservedTail) {
    tone = 'hint';
    message = <>La fin a changé. Annule avec <Kbd>{apple ? '⌘' : 'Ctrl'}</Kbd> + <Kbd>Z</Kbd>.</>;
  } else if (result.hasCorrectedVerb) {
    message = <>Mot corrigé ! Maintenant, saute d’un mot avec {jump}.</>;
  } else if (navigating) {
    message = <>Rejoins « verifi » avec {jump}.</>;
  } else {
    message = target ? 'Corrige « verifi » en « vérifie ».' : 'Écris « vérifie » juste après « Le commandant ».';
  }

  return (
    <div className="space-y-3">
      <Dots done={progress} total={2} label="Étapes de la réparation" />
      <div id="aide-reparation"><Hint tone={tone}>{message}</Hint></div>
      <div className="grid gap-3 md:rounded-card md:border md:border-line/70 md:bg-surface md:p-3 md:grid-cols-[minmax(13rem,.8fr)_minmax(0,1.6fr)] md:items-center">
        <Illustration motif="atelier" className="hidden md:block md:h-full md:min-h-44" />
        <label className="min-w-0 space-y-2">
          <span className="block font-semibold text-ink max-sm:sr-only">La phrase à réparer</span>
          <textarea
            ref={inputRef}
            rows={4}
            value={sentence}
            aria-describedby="aide-reparation"
            onChange={(e) => {
              setSentence(e.currentTarget.value.replace(/[\r\n]+/g, ' '));
              setCaret(e.currentTarget.selectionStart);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyUp={(e) => setCaret(e.currentTarget.selectionStart)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault();
              if ((e.ctrlKey || e.metaKey || e.altKey) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                setJumps((j) => j + 1);
              }
            }}
            spellCheck={false}
            autoComplete="off"
            className={`block min-h-32 w-full resize-none rounded-btn border-2 border-line bg-raised px-3 py-2 leading-snug text-ink md:leading-relaxed outline-none [field-sizing:content] focus:border-accent ${scale.large ? 'text-[1.25rem]' : 'text-[1.1rem]'}`}
          />
        </label>
      </div>
      {sentence !== START && !result.isValidated && (
        <Button variant="ghost" icon={<RotateCcw />} onClick={() => {
          setSentence(START);
          requestAnimationFrame(focusEnd);
        }}>
          Remettre la phrase
        </Button>
      )}
    </div>
  );
}
