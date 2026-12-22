'use client';

/**
 * Démonstration visuelle d'un raccourci : les touches s'enfoncent l'une après l'autre, une seule fois,
 * puis restent affichées. « Revoir » rejoue la démonstration (rien ne boucle tout seul).
 */

import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/ui/cn';
import { useCalmMotion } from '@/ui/hooks';
import { Button, Kbd } from '@/ui/kit';

export function KeyCombo({
  steps,
  className,
}: {
  /** Chaque étape est une combinaison, par exemple [['Ctrl', 'C'], ['Ctrl', 'V']]. */
  steps: string[][];
  className?: string;
}) {
  const calm = useCalmMotion();
  const [run, setRun] = useState(0);
  const [active, setActive] = useState(-1);
  const [chord, setChord] = useState(false);

  // Clé stable : les appelants passent un tableau neuf à chaque rendu, la démo ne doit pas repartir pour autant.
  const signature = steps.map((combo) => combo.join('+')).join('|');
  const count = steps.length;

  useEffect(() => {
    if (calm) {
      setActive(-1);
      return;
    }
    const timers: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const start = 350 + i * 1650;
      timers.push(window.setTimeout(() => { setActive(i); setChord(false); }, start));
      timers.push(window.setTimeout(() => setChord(true), start + 550));
    }
    timers.push(window.setTimeout(() => setActive(-1), 350 + count * 1650));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [run, calm, signature, count]);

  const description = steps.map((combo) => combo.join(' + ')).join(', puis ');
  const shownKeys = steps.length === 1 ? steps[0] : steps[active];

  return (
    <div className={cn('flex flex-wrap items-center justify-center gap-x-3 gap-y-2', className)}>
      <div role="img" aria-label={`Touches : ${description}`} className="flex flex-wrap items-center justify-center gap-3">
        {steps.map((combo, i) => (
          <div key={i} className="flex items-center gap-2.5">
            {i > 0 ? <span className="text-[0.85rem] font-medium text-ink-soft" aria-hidden="true">→ puis</span> : null}
            {steps.length > 1 ? (
              <span
                aria-hidden="true"
                className="inline-flex size-5 items-center justify-center rounded-full bg-bg-deep text-[0.75rem] font-bold text-ink"
              >
                {i + 1}
              </span>
            ) : null}
            <span className="flex items-center gap-1.5" aria-hidden="true">
              {combo.map((key, k) => (
                <span key={k} className="flex items-center gap-1.5">
                  {k > 0 ? <span className="font-bold text-ink-soft">+</span> : null}
                  <Kbd
                    className={cn(
                      'min-w-12 px-3 py-2 text-[1rem] transition-all duration-150',
                      active === i && (k === 0 || chord) && 'translate-y-[3px] border-b border-accent bg-accent-soft text-ink'
                    )}
                  >
                    {key}
                  </Kbd>
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <span className="text-[0.84rem] text-ink-soft">
        {shownKeys?.length === 2 ? (
          <>Garde <strong>{shownKeys[0]}</strong> enfoncé, puis tape <strong>{shownKeys[1]}</strong>.</>
        ) : shownKeys?.length === 1 ? (
          <>Appuie sur <strong>{shownKeys[0]}</strong>, puis relâche.</>
        ) : (
          <>Suis les numéros dans l’ordre. Le signe + veut dire « ensemble ».</>
        )}
      </span>
      {!calm ? (
        <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={() => { setActive(-1); setRun((r) => r + 1); }} sound="soft">
          Revoir
        </Button>
      ) : null}
    </div>
  );
}
