'use client';

/**
 * 5.3 · La fiche redressée — redresser une photo de fiche en 1 clic, écrire dans la zone blanche,
 * la ranger puis la retrouver dans le cartable avec la recherche.
 * Remplace les anciens blocs « Redresser & Annoter » et « Mon Cartable » du DojoErgotherapyHub.
 */

import { Illustration } from './Illustration';
import { motion } from 'framer-motion';
import { FolderInput, Search, SquareCheckBig } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { cn } from '@/ui/cn';
import { useCalmMotion, useUiSound } from '@/ui/hooks';
import { Button } from '@/ui/kit';
import { Dots, folderLabel, Hint } from './parts';
import type { GameProps } from '../scale';

const KEYWORD = 'Annotee';

function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

type Step = 'straighten' | 'write' | 'search' | 'done';

export function CartableGame({ onWin }: GameProps) {
  const play = useUiSound();
  const calm = useCalmMotion();
  const files = usePrecepteurStore((s) => s.cartableFiles);
  const fileDocument = usePrecepteurStore((s) => s.fileDocumentInBridgeCartable);
  const writeRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const winTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(winTimer.current), []);
  const [step, setStep] = useState<Step>('straighten');
  const [answer, setAnswer] = useState('');
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (step === 'write') writeRef.current?.focus();
    if (step === 'search') searchRef.current?.focus();
  }, [step]);

  const straighten = () => {
    play('pick');
    setStep('write');
  };

  const store = () => {
    if (!/^\d{2}$/u.test(answer.trim())) {
      setHint('Écris deux chiffres, par exemple « 38 ».');
      return;
    }
    const entry = fileDocument({ subjectBridgeColor: 'ROUGE_MATHS', exerciseNumber: 'Ex4p52', childKeyword: KEYWORD });
    setMine(entry.id);
    setHint(null);
    play('step');
    setStep('search');
  };

  const found = (id: string) => {
    if (step === 'done') return;
    if (id !== mine) {
      setHint('Cherche la fiche de maths d’aujourd’hui. Son nom se termine par « Annotee.pdf ».');
      return;
    }
    setHint(null);
    setStep('done');
    play('step');
    winTimer.current = window.setTimeout(onWin, 650);
  };

  const rangee = step === 'search' || step === 'done';
  const q = fold(query.trim());
  const visible = files.filter((f) => !q || fold(`${f.displayLabel} ${f.normalizedPdfFilename} ${folderLabel(f.targetBridgeFolder)}`).includes(q));
  const plusieursFiches = visible.filter(f => fold(f.normalizedPdfFilename).endsWith('annotee.pdf')).length > 1;
  const stepIndex = { straighten: 0, write: 1, search: 2, done: 3 }[step];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Dots done={stepIndex} total={3} label="Étapes" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <motion.div
          animate={{ rotate: step === 'straighten' ? -4 : 0, scale: step === 'straighten' ? 0.97 : 1 }}
          transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 220, damping: 18 }}
          className={cn('rounded-card border border-line bg-raised p-4 shadow-soft', step === 'straighten' && 'opacity-90')}
        >
          <div className="relative mb-2 aspect-[3/1] overflow-hidden rounded-btn bg-surface">
            <Illustration motif="bureau" className="absolute inset-0 h-full" />
            <motion.div
              initial={false}
              animate={{ scale: rangee ? 0.12 : 1, opacity: rangee ? 0 : 1 }}
              transition={{ duration: calm ? 0 : 0.32, ease: 'easeInOut' }}
              style={{ transformOrigin: '83% 43%' }}
              className="absolute inset-0"
            >
              <Illustration motif="fiche" className="h-full rounded-none" />
            </motion.div>
          </div>
          <p className="text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Fiche · Maths · exercice 4, page 52</p>
          <p className="mt-1 text-[0.98rem] text-ink">
            {rangee ? 'Ta fiche est dans le cartable.' : 'Le pont du ferry peut accueillir 38 voitures.'}
          </p>
          <div hidden={step !== 'write'} className="mt-3 rounded-btn border-2 border-dashed border-accent bg-accent-soft/60 p-2.5">
            <label htmlFor="zone-blanche" className="block text-[0.72rem] font-semibold uppercase tracking-[0.1em] text-ink-soft">
              Écris ici
            </label>
            <input
              id="zone-blanche"
              ref={writeRef}
              type="text"
              value={answer}
              onChange={(e) => { setHint(null); setAnswer(e.target.value); }}
              disabled={step !== 'write'}
              placeholder="Deux chiffres"
              inputMode="numeric"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  store();
                }
              }}
              className="mt-1 w-full rounded-lg border border-line bg-raised px-3 py-2 text-ink outline-none focus:border-accent disabled:opacity-70"
            />
          </div>
        </motion.div>

        <div className="space-y-3">
          {step === 'straighten' ? (
            <>
              <p className="text-ink">Commence par remettre la fiche droite.</p>
              <Button variant="primary" icon={<SquareCheckBig />} onClick={straighten}>
                Redresser la photo
              </Button>
            </>
          ) : null}
          {step === 'write' ? (
            <>
              <p className="text-ink">
                Écris deux chiffres dans la case, par exemple « 38 », puis range la fiche.
              </p>
              <Button variant="primary" icon={<FolderInput />} onClick={store} hint="Entrée">
                Ranger la fiche
              </Button>
            </>
          ) : null}
          {step === 'search' || step === 'done' ? (
            <>
              <label htmlFor="recherche-cartable" className="block text-ink">
                Tape « Annotee », sans accent comme dans le nom du fichier. Puis ouvre la fiche de maths d’aujourd’hui.
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
                <input
                  id="recherche-cartable"
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => { setHint(null); setQuery(e.target.value); }}
                  placeholder="Recherche par nom"
                  className="w-full rounded-btn border-2 border-line bg-raised py-3 pl-10 pr-3 text-ink outline-none focus:border-accent"
                />
              </div>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto" aria-label="Fichiers du cartable">
                {visible.length === 0 ? <li className="text-ink-soft">Aucun fichier trouvé. Essaie « Annotee ».</li> : null}
                {visible.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => found(f.id)}
                      className={cn(
                        'tap flex w-full cursor-pointer flex-col items-start rounded-btn border px-3 py-2 text-left transition-colors',
                        f.id === mine && step === 'done' ? 'border-kelp bg-kelp-soft' : 'border-line bg-surface hover:border-accent'
                      )}
                    >
                      <span className="break-all font-semibold text-ink">{f.normalizedPdfFilename}</span>
                      <span className="text-[0.8rem] text-ink-soft">{folderLabel(f.targetBridgeFolder)}
                        {f.id === mine && plusieursFiches && ' · Ta fiche du jour'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>
      <Hint tone={hint ? 'hint' : step === 'done' ? 'good' : 'info'}>{hint ?? (step === 'done' ? 'Retrouvée en un éclair !' : undefined)}</Hint>
    </div>
  );
}
