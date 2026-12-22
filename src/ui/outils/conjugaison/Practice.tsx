'use client';

/**
 * « Je m'entraîne » : une forme à retrouver, sans score et sans chrono.
 *
 * - on commence par il et ils (la 3e personne, ce que demande la 6e), puis les autres personnes ;
 * - « Vérifier » ne se déclenche que quand l'enfant le demande ; une erreur s'affiche en ambre (« Pas encore »),
 *   avec un indice qu'il choisit d'ouvrir : d'abord la terminaison, puis le début de la forme ;
 * - voir la réponse demande un geste délibéré (deux temps) ; son travail n'est jamais effacé.
 */

import { ArrowRight, Check, Lightbulb } from 'lucide-react';
import { useLayoutEffect, useId, useMemo, useRef, useState } from 'react';
import { checkAnswer, conjugate, type AnswerCheck, type ConjugationRow, type TenseId, type VerbInfo } from '@/engines/french/conjugaison';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { Button } from '@/ui/kit';
import { ignoreHeldEnter, TwoStepButton } from '../nombres/parts';
import { revealPanel } from '../reveal';
import { PRACTICE_ORDER } from './etat';

/** Le début de la forme (jusqu'à la terminaison) : « finiss… », « ai mang… ». */
function beginning(row: ConjugationRow): string {
  const firstEnding = row.segments.findIndex((s) => s.kind === 'fin');
  if (firstEnding > 0) return `${row.segments.slice(0, firstEnding).map((s) => s.text).join('')}…`;
  return `${row.answer.slice(0, Math.max(1, Math.min(2, row.answer.length - 1)))}…`;
}

/** Utiliser le découpage du moteur, sans deviner de terminaison pour les formes irrégulières. */
function clue(verb: VerbInfo, tense: TenseId, row: ConjugationRow): string {
  if (tense === 'passe-compose') {
    return `Conjugue d’abord ${verb.aux === 'etre' ? 'être' : 'avoir'} au présent. Ajoute le participe passé.`;
  }
  const ending = row.segments.find(s => s.kind === 'fin')?.text;
  if (ending && ending.length < row.answer.length) {
    const subject = row.label.replace(/[()]/g, '');
    return `Avec « ${subject} », termine par « ${ending} ».`;
  }
  if (row.answer.length === 1) return 'Il suffit d’une seule lettre.';
  return `Cherche un mot de ${row.answer.replace(/[^\p{L}]/gu, '').length} lettres.`;
}

export function Practice({ verb, tense }: { verb: VerbInfo; tense: TenseId }) {
  const { band } = useAgeUi();
  const young = band === 'explorateur';
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const practice = useRef<HTMLElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const table = useMemo(() => conjugate(verb, tense), [verb, tense]);
  const order = useMemo(() => {
    const available = table.rows.filter((r) => !r.missing);
    // Il / ils d'abord ; à l'impératif, l'ordre naturel (tu, nous, vous).
    const ranked = [...available].sort(
      (a, b) => PRACTICE_ORDER.indexOf(a.person as 0) - PRACTICE_ORDER.indexOf(b.person as 0)
    );
    return tense === 'imperatif' ? available : ranked;
  }, [table, tense]);

  const [cursor, setCursor] = useState(0);
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState<AnswerCheck | null>(null);
  const [hint, setHint] = useState<0 | 1 | 2>(0);
  const [reveal, setReveal] = useState<'non' | 'oui'>('non');

  const row = order[cursor % Math.max(1, order.length)];

  const focusOnReset = useRef(false);
  const previousHint = useRef(0);
  // Le retour vient sous les commandes. On ne défile jamais pendant la saisie.
  useLayoutEffect(() => {
    const newHint = hint > previousHint.current;
    previousHint.current = hint;
    if (focusOnReset.current) {
      // Le champ est de nouveau actif. Ne pas reporter ce focus à une image
      // ultérieure, il pourrait alors voler celui de « Une autre forme ».
      focusOnReset.current = false;
      inputRef.current?.focus();
      return;
    }
    if (!practice.current || (!status && !newHint && reveal === 'non')) return;
    if (status === 'ok' || reveal === 'oui') revealPanel(practice.current, nextRef.current);
    else if (feedback.current) revealPanel(feedback.current);
  }, [status, hint, reveal]);

  if (!row) {
    return <Hint tone="info">{table.unavailable ?? 'Il n’y a rien à retrouver pour ce temps. Choisis un autre temps.'}</Hint>;
  }

  const reset = (advance: boolean) => {
    focusOnReset.current = true;
    if (advance) {
      setCursor((c) => c + 1);
      setTyped('');
    }
    setStatus(null);
    setHint(0);
    setReveal('non');
  };

  const verify = () => {
    if (typed.trim() === '') {
      setStatus('no');
      return;
    }
    setStatus(checkAnswer(verb, row, typed));
  };

  const solved = status === 'ok';
  const revealed = reveal === 'oui';
  const canStart = row.answer.length > 1;
  const hasHint = hint > 0;
  const showAnswer = hasHint || (Boolean(typed.trim()) && status !== null);

  return (
    <section ref={practice} tabIndex={-1} aria-label="Je m’entraîne" className="verbe-essai">
      <div className="flex flex-wrap items-center gap-2" data-pratique-ligne={row.person}>
        <label htmlFor={id} className={cn('font-semibold text-ink', young ? 'text-[1.6rem]' : 'text-[1.3rem]')}>
          {row.label}
        </label>
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setStatus(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              // Entrée tenue un peu trop longtemps : le navigateur répète la touche, mais une seule action doit partir
              // (sinon la forme réussie défile toute seule jusqu'à la suivante, puis réclame « Pas encore » pour un champ vide).
              if (event.repeat) return;
              if (solved) reset(true);
              else verify();
            }
          }}
          disabled={reveal === 'oui'}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          aria-describedby={`${id}-retour`}
          className={cn(
            'tap min-w-0 flex-1 basis-44 rounded-btn border-2 border-line bg-raised px-4 text-ink outline-none focus:border-accent',
            young ? 'min-h-[3.5rem] text-[1.5rem]' : 'text-[1.2rem]'
          )}
        />
      </div>

      {!solved && !revealed && (
        <div className="verbe-actions">
          <Button variant="primary" icon={<Check />} onClick={verify} disabled={!typed.trim()}>
            Vérifier
          </Button>
          {(hint === 0 || (hint === 1 && canStart)) && (
            <Button
              variant="secondary"
              icon={<Lightbulb />}
              onKeyDown={ignoreHeldEnter}
              onClick={event => {
                // Quand le dernier indice remplace son bouton, revenir au champ au clavier seulement.
                if (event.detail === 0 && (hint || !canStart)) inputRef.current?.focus({ preventScroll: true });
                setStatus(null);
                setHint(hint ? 2 : 1);
              }}
            >
              {hint ? 'Un autre indice' : 'Un indice'}
            </Button>
          )}
        </div>
      )}

      <div ref={feedback} id={`${id}-retour`} aria-live="polite" className="empty:hidden">
        {solved ? (
          <Hint tone="good">Oui, c’est ça : {row.text}.</Hint>
        ) : revealed ? (
          <Hint tone="info">La réponse : {row.text}.</Hint>
        ) : status === 'accents' ? (
          <Hint>Presque ! Les lettres sont bonnes, regarde les accents.</Hint>
        ) : status === 'no' && !typed.trim() ? (
          <Hint tone="info">Écris le verbe dans la case avant de vérifier.</Hint>
        ) : hasHint ? (
          <Hint tone={status === 'no' ? 'hint' : 'info'}>
            {status === 'no' && 'Pas encore. '}
            {hint === 1 ? clue(verb, tense, row) : `Ça commence par « ${beginning(row)} ».`}
          </Hint>
        ) : status === 'no' ? (
          <Hint>Pas encore. Réessaie.</Hint>
        ) : null}
      </div>

      {solved || revealed ? (
        <div className="flex flex-wrap items-center gap-2">
          {revealed && (
            <Button ref={nextRef} variant="primary" onKeyDown={ignoreHeldEnter} onClick={() => reset(false)}>
              Cacher la réponse et réessayer
            </Button>
          )}
          <Button ref={solved ? nextRef : undefined} variant={solved ? 'primary' : 'soft'} iconRight={<ArrowRight />}
            onClick={() => reset(true)} onKeyDown={ignoreHeldEnter}>
            Une autre forme
          </Button>
        </div>
      ) : showAnswer ? (
        <div onFocus={event => {
          const question = event.currentTarget.querySelector<HTMLElement>('[role="group"]');
          if (question) revealPanel(question);
        }}>
          <TwoStepButton
            key={typed}
            label="Voir la réponse"
            confirmLabel="Oui, je la veux"
            cancelLabel="Non, je cherche encore"
            question="Tu veux voir la réponse ?"
            onConfirm={() => setReveal('oui')}
          />
        </div>
      ) : null}
    </section>
  );
}
