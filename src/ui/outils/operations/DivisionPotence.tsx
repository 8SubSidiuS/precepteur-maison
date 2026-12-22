'use client';

/**
 * La division posée en potence, guidée étape par étape, avec UNE question à la fois :
 * « Combien de fois 4 dans 17 ? », puis le produit, la soustraction, puis « J'abaisse le 3 ».
 * La case en cours est surlignée ; les réponses justes s'écrivent dans la potence au fur et à mesure.
 */

import { spokenDivisionQuestion } from '@/ui/lib/spokenText';
import { useCalmMotion } from '@/ui/hooks';
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { checkVerification, groupThousands, type DivisionPlan } from '@/engines/arithmetic';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { Hint } from '@/ui/dojo/games/parts';
import { Button, CompanionSays, ReadAloudButton } from '@/ui/kit';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import { useDigitFromKey } from '../DigitCell';
import { AzertyInput } from '../shared';
import { buildPotenceView } from './potence';

/**
 * Une zone de saisie en plusieurs cases : un seul champ (invisible) reçoit les chiffres, qui s'écrivent de
 * droite à gauche comme dans une opération posée. Retour arrière efface le dernier chiffre.
 */
function StepInput({
  length,
  pending,
  label,
  wrong,
  onDigits,
  onBackspace,
  size,
}: {
  length: number;
  pending: string;
  label: string;
  wrong: boolean;
  onDigits: (digits: string[]) => void;
  onBackspace: () => void;
  size: string;
}) {
  const toDigit = useDigitFromKey();
  const input = useRef<HTMLInputElement>(null);
  const typed = pending.padEnd(length, ' ');
  const nextIndexFromRight = Math.min(pending.length, length - 1);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      onBackspace();
      return;
    }
    if (event.key.length !== 1) return;
    event.preventDefault();
    // Une touche tenue enfoncée répète la frappe : un seul chiffre par appui (voir DigitCell).
    if (event.repeat) return;
    const digit = toDigit(event.key);
    if (digit) onDigits([digit]);
  };

  return (
    <div className="relative flex gap-1" onClick={() => input.current?.focus()}>
      {Array.from({ length }, (_, j) => {
        const fromRight = length - 1 - j;
        const char = typed[fromRight]?.trim();
        const isNext = fromRight === nextIndexFromRight && pending.length < length;
        return (
          <span
            key={j}
            aria-hidden="true"
            className={cn(
              'grid place-items-center rounded-btn border-2 font-display font-bold tabular-nums',
              size,
              wrong ? 'border-hint bg-hint-soft text-ink' : isNext ? 'border-accent bg-raised ring-4 ring-accent/30 text-ink' : 'border-accent/50 bg-raised text-ink'
            )}
          >
            {char || (isNext ? '' : '')}
          </span>
        );
      })}
      <input
        ref={input}
        data-autofocus="true"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        value=""
        onChange={(event) => {
          // Clavier tactile, dictée ou collage : tous les chiffres reçus, dans l'ordre.
          const digits = Array.from(event.target.value)
            .map((char) => toDigit(char))
            .filter((d): d is string => d !== null);
          if (digits.length > 0) onDigits(digits);
        }}
        onKeyDown={onKeyDown}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  );
}

export function DivisionPotence({
  plan,
  doneCount,
  pending,
  hint,
  wrong,
  verify,
  onDigits,
  onBackspace,
  onAction,
  onVerify,
}: {
  plan: DivisionPlan;
  doneCount: number;
  pending: string;
  hint: string;
  wrong: boolean;
  verify: string;
  onDigits: (digits: string[]) => void;
  onBackspace: () => void;
  /** Étape qui n'a pas de réponse à écrire : abaisser un chiffre, mettre la virgule. */
  onAction: () => void;
  onVerify: (value: string) => void;
}) {
  const { band, companionInstructions } = useAgeUi();
  const big = band === 'explorateur';
  const view = buildPotenceView(plan, doneCount);
  const step = plan.steps[doneCount];
  const finished = step === undefined;
  const spokenQuestion = step ? spokenDivisionQuestion(step.question) : '';
  const round = step ? plan.rounds[step.round] : undefined;
  const root = useRef<HTMLDivElement>(null);

  const calm = useCalmMotion();
  const descent = useRef<{ column: number; destination: string } | null>(null);
  function performAction() {
    if (step?.kind === 'bring' && round && !calm) {
      descent.current = { column: round.column, destination: `${round.workRow}-${round.column}` };
    }
    onAction();
  }
  useLayoutEffect(() => {
    const move = descent.current;
    descent.current = null;
    if (!move || calm) return;
    // Relire les deux positions sur la même mise en page : le focus peut avoir fait défiler la page.
    const target = root.current?.querySelector<HTMLElement>(`[data-chiffre-abaisse="${move.destination}"]`);
    const origin = root.current?.querySelector<HTMLElement>(`[data-div-col="${move.column}"]`);
    if (!origin || !target) return;
    const dy = origin.getBoundingClientRect().top - target.getBoundingClientRect().top;
    target.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
      { duration: 420, easing: 'cubic-bezier(.3,0,.25,1)' });
  }, [doneCount, calm]);

  // À chaque nouvelle étape, le focus va à la bonne commande : le champ de saisie ou le bouton d'action.
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-autofocus="true"]')?.focus();
  }, [doneCount]);

  const cell = big ? '3.25rem' : '2.75rem';
  const box = big ? 'size-13 text-[2rem]' : 'size-11 text-[1.6rem]';
  const n = plan.columns.length;
  const isAction = step?.kind === 'bring' || step?.kind === 'comma';
  const actionLabel = step
    ? step.kind === 'comma'
      ? 'Mettre la virgule au quotient'
      : plan.rounds[step.round]?.addedZero
      ? 'J’ajoute un 0'
      : step.question.replace(/\.$/, '')
    : '';

  const inputLength = step?.kind === 'times' ? 1 : (view.input?.length ?? 1);

  return (
    <div ref={root} className="space-y-4">
      {plan.shift ? <Hint tone="info">{plan.shift.sentence}</Hint> : null}

      {!finished ? (
        <div className="space-y-2 rounded-card border-2 border-accent/40 bg-accent-soft p-4" aria-live="polite">
          <p className="text-[0.78rem] font-semibold uppercase tracking-[0.14em] text-ink-soft">
            Étape {doneCount + 1} sur {plan.steps.length}
          </p>
          {companionInstructions ? (
            <CompanionSays mood="curieux" text={spokenQuestion} autoRead className={WRAPPING_SPEECH}>
              <span className="font-display text-[1.35rem]">{step.question}</span>
            </CompanionSays>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-display text-[1.35rem] text-ink">{step.question}</p>
              <ReadAloudButton text={spokenQuestion} label="Lis-moi" autoRead />
            </div>
          )}
          {round?.note && step.kind === 'times' && step.round === 0 ? (
            <p className="text-[0.95rem] text-ink-soft">{round.note}</p>
          ) : null}
          {isAction ? (
            <Button variant="primary" data-autofocus="true" onClick={performAction}>
              {actionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div
        role="note"
        aria-label="Sens du partage dans la potence"
        className="grid grid-cols-2 gap-2 rounded-card border border-line bg-raised/70 p-2.5 text-[0.8rem] sm:grid-cols-4"
      >
        <div className="rounded-lg border border-line/70 bg-surface px-2.5 py-1.5">
          <span className="block font-semibold text-ink">Ce qu’on partage</span>
          <span className="text-ink-soft">dividende · à gauche</span>
        </div>
        <div className="rounded-lg border border-line/70 bg-surface px-2.5 py-1.5">
          <span className="block font-semibold text-ink">Nombre de parts</span>
          <span className="text-ink-soft">diviseur · en haut à droite</span>
        </div>
        <div className="rounded-lg border border-accent/40 bg-accent-soft/50 px-2.5 py-1.5">
          <span className="block font-semibold text-ink">Chaque part reçoit</span>
          <span className="text-ink-soft">quotient · sous le diviseur</span>
        </div>
        <div className="rounded-lg border border-line/70 bg-surface px-2.5 py-1.5">
          <span className="block font-semibold text-ink">Ce qu’il reste</span>
          <span className="text-ink-soft">reste · en bas à gauche</span>
        </div>
      </div>

      <div className="maths-cahier relative overflow-x-auto rounded-card border border-line/70 bg-surface p-3">
        <div className="mx-auto flex w-max items-start" aria-label={`Potence : ${plan.dividend.text} divisé par ${plan.divisor.text}`} role="group">
          <div
            className="grid"
            style={{
              gridTemplateColumns: `1.75rem repeat(${n}, ${cell})`,
              gridAutoRows: cell,
            }}
          >
            {view.leadingZeroComma ? (
              <div style={{ gridRow: 1, gridColumn: 1 }} className="flex items-center justify-end pr-0.5 font-display text-2xl text-ink">
                0,
              </div>
            ) : null}

            {view.slice ? (
              <div
                aria-hidden="true"
                style={{ gridRow: view.slice.row + 1, gridColumn: `${view.slice.from + 2} / ${view.slice.to + 3}` }}
                className="m-0.5 rounded-btn bg-accent-soft ring-2 ring-accent/40"
              />
            ) : null}

            {view.rules.map((rule) => (
              <div
                key={`rule-${rule.row}`}
                aria-hidden="true"
                style={{ gridRow: rule.row + 1, gridColumn: `${rule.from + 2} / ${rule.to + 3}` }}
                className="pointer-events-none border-b-4 border-ink/60"
              />
            ))}

            {view.minusRows.map((row) => (
              <div
                key={`minus-${row}`}
                aria-hidden="true"
                style={{ gridRow: row + 1, gridColumn: 1 }}
                className="flex items-center justify-end pr-1 font-display text-2xl text-ink-soft"
              >
                −
              </div>
            ))}

            {view.digits.map((d) => {
              const isBring = view.bringTarget && view.bringTarget.row === d.row && view.bringTarget.col === d.col;
              const withComma = d.row === 0 && view.commaAfterColumn === d.col;
              const classes = cn(
                'relative grid place-items-center font-display tabular-nums',
                big ? 'text-[2rem]' : 'text-[1.6rem]',
                d.tone === 'ghost' ? 'text-ink-faint/50' : 'text-ink',
                d.tone === 'remainder' && 'font-bold',
                d.tone === 'brought' && 'text-accent-deep dark:text-accent'
              );
              const content = (
                <>
                  {d.text}
                  {withComma ? (
                    <span aria-hidden="true" className="absolute -right-1 bottom-1.5 text-ink">
                      ,
                    </span>
                  ) : null}
                </>
              );
              const style = { gridRow: d.row + 1, gridColumn: d.col + 2 };
              if (isBring) {
                return (
                  <button
                    key={`${d.row}-${d.col}`}
                    type="button"
                    style={style}
                    onClick={performAction}
                    aria-label={`Abaisser le ${d.text}`}
                    className={cn(classes, 'cursor-pointer rounded-btn ring-4 ring-accent/60 motion-safe:animate-pulse')}
                  >
                    {content}
                  </button>
                );
              }
              return (
                <div key={`${d.row}-${d.col}`} style={style} className={classes}
                  data-div-col={d.row === 0 ? d.col : undefined}
                  data-chiffre-abaisse={d.tone === 'brought' ? `${d.row}-${d.col}` : undefined}>
                  {content}
                </div>
              );
            })}

            {view.input && step && step.kind !== 'times' && !isAction ? (
              <div
                style={{ gridRow: view.input.row + 1, gridColumn: `${view.input.col + 2} / span ${view.input.length}` }}
                className="flex items-center justify-end"
              >
                <StepInput
                  length={inputLength}
                  pending={pending}
                  label={step.question}
                  wrong={wrong}
                  onDigits={onDigits}
                  onBackspace={onBackspace}
                  size={big ? 'h-13 w-12 text-[2rem]' : 'h-11 w-10 text-[1.6rem]'}
                />
              </div>
            ) : null}
          </div>

          <div className="ml-1 border-l-4 border-ink/70">
            <div
              className={cn('flex items-center border-b-4 border-ink/70 px-3 font-display text-ink', big ? 'text-[2rem]' : 'text-[1.6rem]')}
              style={{ height: cell }}
              aria-label={`Diviseur : ${plan.divisorValue}`}
            >
              {groupThousands(plan.divisorValue)}
            </div>
            <div className="flex items-center gap-1 px-2 pt-1" style={{ minHeight: cell }} aria-label="Quotient">
              {view.quotient.map((item, k) => {
                if (item.slot.type === 'comma') {
                  if (item.state === 'current') {
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={performAction}
                        aria-label="Mettre la virgule au quotient"
                        className="grid size-11 cursor-pointer place-items-center rounded-btn ring-4 ring-accent/60 font-display text-3xl text-ink motion-safe:animate-pulse"
                      >
                        ,
                      </button>
                    );
                  }
                  return (
                    <span key={k} className="w-3 text-center font-display text-3xl text-ink" aria-hidden={item.text === ''}>
                      {item.text}
                    </span>
                  );
                }
                if (item.state === 'current' && step?.kind === 'times') {
                  return (
                    <StepInput
                      key={k}
                      length={1}
                      pending={pending}
                      label={step.question}
                      wrong={wrong}
                      onDigits={onDigits}
                      onBackspace={onBackspace}
                      size={box}
                    />
                  );
                }
                return (
                  <span
                    key={k}
                    className={cn(
                      'grid place-items-center rounded-btn font-display font-bold tabular-nums text-ink',
                      box,
                      item.text === '' && 'border-2 border-dashed border-line bg-bg/50'
                    )}
                  >
                    {item.text}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {!finished && hint ? <Hint tone="hint">Pas encore. {hint}</Hint> : null}

      {finished ? <FinalCard plan={plan} verify={verify} onVerify={onVerify} /> : null}
    </div>
  );
}

/** La fin de la division : le quotient, le reste, et la vérification « diviseur × quotient + reste ». */
function FinalCard({ plan, verify, onVerify }: { plan: DivisionPlan; verify: string; onVerify: (value: string) => void }) {
  const v = plan.verification;
  const length = v ? v.answer.length : 0;
  const status = v && verify.length >= length ? checkVerification(plan, verify) : null;

  return (
    <div className="space-y-3 rounded-card border border-kelp/30 bg-kelp-soft p-4">
      {plan.mode === 'euclidienne' ? (
        <div className="space-y-1">
          <p className="text-ink">
            C’est fini : le quotient est <strong className="font-display text-xl">{groupThousands(plan.quotient)}</strong> et le reste est{' '}
            <strong className="font-display text-xl">{groupThousands(plan.remainder)}</strong>.
          </p>
          <p className="text-[0.9rem] text-ink-soft">
            En partageant {groupThousands(plan.dividend.text)} en {groupThousands(plan.divisorValue)} {plan.divisorValue === '1' ? 'seule part' : 'parts égales'}, chaque part reçoit{' '}
            {groupThousands(plan.quotient)} et il reste {groupThousands(plan.remainder)}.
          </p>
        </div>
      ) : plan.exact ? (
        <p className="text-ink">
          Ça tombe juste : le quotient est <strong className="font-display text-xl">{groupThousands(plan.quotient)}</strong>.
        </p>
      ) : (
        <p className="text-ink">
          Cette division ne tombe pas juste. On s’arrête ici : le quotient est environ{' '}
          <strong className="font-display text-xl">{groupThousands(plan.quotient)}</strong> (à {`0,${'0'.repeat(Math.max(plan.quotientDecimals - 1, 0))}1`}{' '}
          près). C’est une valeur approchée par défaut : elle est un peu plus petite que le quotient exact.
          {plan.rounded ? ` En arrondissant, on obtient ${groupThousands(plan.rounded)}.` : ''}
        </p>
      )}
      {v ? (
        <div className="space-y-2">
          <label className="flex flex-wrap items-center gap-2 text-ink">
            <span>
              Pour vérifier, calcule <strong className="font-semibold tabular-nums">{v.question.replace(/\d+/g, (m) => groupThousands(m))}</strong> =
            </span>
            <AzertyInput
              value={verify}
              onValueChange={(raw) => onVerify(raw.replace(/\D/g, '').slice(0, 12))}
              inputMode="numeric"
              autoComplete="off"
              aria-label={`Résultat de ${v.question}`}
              className={cn(
                'tap w-32 text-center font-display text-lg',
                status ? (status.ok ? 'border-kelp bg-kelp-soft' : 'border-hint bg-hint-soft') : ''
              )}
            />
          </label>
          {status?.ok ? (
            <Hint tone="good">Oui : {v.sentence.replace(/\d+/g, (m) => groupThousands(m))}. Tu retrouves bien le dividende.</Hint>
          ) : status ? (
            <Hint tone="hint">Pas encore. {status.hint}</Hint>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
