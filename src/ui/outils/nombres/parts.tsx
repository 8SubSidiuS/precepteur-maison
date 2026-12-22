'use client';

/**
 * Petites briques communes aux outils de nombres (conversions, fractions, droite graduée) :
 * un geste en deux temps (« Voir la réponse » puis « Oui, montre-moi »), une barre « Annuler / Recommencer »,
 * le guide d'étape (« Étape 2 sur 4 »), et un champ de nombre qui accepte les chiffres du haut du clavier AZERTY.
 */

import { RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useAgeUi } from '@/ui/age';
import { cn } from '@/ui/cn';
import { useAppleKeyboard } from '@/ui/dojo/useAppleKeyboard';
import { spokenStepGuide } from '@/ui/lib/spokenText';
import { Button, CompanionSays, Eyebrow, ReadAloudButton, type ButtonVariant } from '@/ui/kit';
import { WRAPPING_SPEECH } from '@/ui/lecons/parts';
import { sanitizeDecimalText } from '@/engines/numbers/decimal';
import { sanitizeSignedText } from '@/engines/numbers/number-line';
import { AzertyInput } from '../shared';

/**
 * Entrée tenue : le navigateur clique sur le bouton à chaque répétition de la touche. Or ce bouton vient de recevoir le focus d'une
 * question « Sûr ? » qui s'ouvre (le bouton « Oui » prend le focus) ou qui se ferme (le bouton du départ le retrouve) : les répétitions
 * armaient puis confirmaient toutes seules, et « Recommencer » effaçait le travail (et « Voir la réponse » la montrait) sans que l'enfant
 * ait fait un second geste. Seul un nouvel appui compte.
 */
export const ignoreHeldEnter = (event: KeyboardEvent<HTMLButtonElement>) => {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
};

/**
 * Un bouton qui demande « Sûr ? » avant d'agir. Sert aux gestes qui font perdre du travail (« Recommencer ») et
 * à voir la réponse : on ne la montre jamais d'un seul clic.
 */
export function TwoStepButton({
  label,
  confirmLabel,
  cancelLabel = 'Non',
  question,
  onConfirm,
  icon,
  variant = 'ghost',
  size = 'md',
  disabled,
}: {
  label: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** La question posée quand le bouton est armé (« Tout effacer ? »). */
  question?: string;
  onConfirm: () => void;
  icon?: ReactNode;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const giveFocusBack = useRef(false);

  useEffect(() => {
    // Une annulation (Ctrl+Z) peut vider le travail pendant la question.
    // Ne pas laisser « Non » renvoyer le focus sur un déclencheur désactivé.
    if (armed && disabled) setArmed(false);
    else if (armed) confirmRef.current?.focus();
    else if (giveFocusBack.current) {
      // « Non » ou Échap : le bouton du départ revient, et le focus avec lui (sinon il tombe sur la page, tout en haut).
      giveFocusBack.current = false;
      triggerRef.current?.focus();
    }
  }, [armed, disabled]);

  const cancel = () => {
    giveFocusBack.current = true;
    setArmed(false);
  };

  if (!armed || disabled) {
    return (
      <Button ref={triggerRef} variant={variant} size={size} icon={icon} disabled={disabled} onClick={() => setArmed(true)} onKeyDown={ignoreHeldEnter}>
        {label}
      </Button>
    );
  }
  return (
    <span
      role="group"
      aria-label={question ?? label}
      className="inline-flex flex-wrap items-center gap-2"
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          cancel();
        }
      }}
    >
      {question ? <span className="text-[0.92rem] font-medium text-ink">{question}</span> : null}
      <Button
        ref={confirmRef}
        variant="primary"
        size={size}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        onKeyDown={ignoreHeldEnter}
      >
        {confirmLabel}
      </Button>
      <Button variant="ghost" size={size} onClick={cancel} onKeyDown={ignoreHeldEnter}>
        {cancelLabel}
      </Button>
    </span>
  );
}

/** « Annuler » (Ctrl + Z) et « Recommencer » (avec confirmation quand il y a du travail à perdre). */
export function UndoBar({
  onUndo,
  canUndo,
  onRestart,
  hasWork,
  hideInactive = false,
  restartLabel = 'Recommencer',
  restartQuestion = 'Tout effacer ?',
}: {
  onUndo: () => void;
  canUndo: boolean;
  onRestart: () => void;
  hasWork: boolean;
  hideInactive?: boolean;
  restartLabel?: string;
  restartQuestion?: string;
}) {
  const shortcut = useAppleKeyboard() ? '⌘ + Z' : 'Ctrl + Z';
  if (hideInactive && !canUndo && !hasWork) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" icon={<Undo2 />} disabled={!canUndo} onClick={onUndo} hint={shortcut} aria-label={`Annuler (${shortcut})`}>
        Annuler
      </Button>
      <TwoStepButton
        label={restartLabel}
        confirmLabel="Oui, recommencer"
        question={restartQuestion}
        icon={<RotateCcw />}
        disabled={!hasWork}
        onConfirm={onRestart}
      />
    </div>
  );
}

/**
 * Le guide d'étape : « Étape 2 sur 4 » et une seule consigne, lue toute seule à tout âge (lecture automatique allumée).
 * Pour les plus jeunes, le compagnon la porte dans sa bulle ; pour les autres, son bouton « Lis-moi » la relit.
 */
export function StepGuide({
  step,
  total,
  title,
  text,
  tone = 'info',
}: {
  step: number;
  total: number;
  title: string;
  text: string;
  tone?: 'info' | 'good' | 'hint';
}) {
  const { companionInstructions } = useAgeUi();
  const spoken = spokenStepGuide(title, text);
  // Une modification d’unité ou du nombre de parts ne doit pas relire la même étape.
  const [presented, setPresented] = useState<number>();
  useEffect(() => { setPresented(step); }, [step]);
  const readStep = tone === 'info' && presented !== step;
  const dots = (
    <span className="flex items-center gap-1.5" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            'size-2.5 rounded-full border-2 transition-colors',
            i + 1 < step ? 'border-kelp bg-kelp' : i + 1 === step ? 'border-accent bg-accent' : 'border-line bg-transparent'
          )}
        />
      ))}
    </span>
  );
  if (companionInstructions) {
    return (
      <div role="status" aria-live="polite" className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Eyebrow className="whitespace-nowrap">
            Étape {step} sur {total}
          </Eyebrow>
          {dots}
        </div>
        <CompanionSays
          key={step}
          text={spoken}
          autoRead={readStep}
          mood={tone === 'good' ? 'joie' : tone === 'hint' ? 'soutien' : 'curieux'}
          size={52}
          scene="ambient"
          className={WRAPPING_SPEECH}
        >
          <strong className="font-semibold">{title}.</strong> {text}
        </CompanionSays>
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'space-y-1.5 rounded-card border-2 p-4',
        tone === 'good' ? 'border-kelp/40 bg-kelp-soft' : tone === 'hint' ? 'border-hint/40 bg-hint-soft' : 'border-accent/40 bg-accent-soft/60'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Eyebrow className="whitespace-nowrap text-ink-soft">
            Étape {step} sur {total}
          </Eyebrow>
          {dots}
        </div>
        <ReadAloudButton text={spoken} compact autoRead={readStep} />
      </div>
      <p className="font-display text-[1.15rem] leading-snug text-ink">{title}</p>
      <p className="reading text-ink-soft">{text}</p>
    </div>
  );
}

/**
 * Un champ de nombre : les touches du haut du clavier écrivent les chiffres sans Maj, le point devient une virgule.
 * Avec `signed`, un « - » au tout début écrit le signe moins (partout ailleurs, cette touche écrit 6).
 */
export function NumberField({
  value,
  onValueChange,
  label,
  signed = false,
  maxLength = 12,
  className,
  placeholder,
  id,
  onEnter,
}: {
  value: string;
  onValueChange: (next: string) => void;
  label: string;
  signed?: boolean;
  maxLength?: number;
  className?: string;
  placeholder?: string;
  id?: string;
  onEnter?: () => void;
}) {
  const auto = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  const clean = (raw: string) => (signed ? sanitizeSignedText(raw, maxLength) : sanitizeDecimalText(raw, maxLength));
  return (
    <AzertyInput
      id={id}
      value={value}
      inputMode={signed ? 'text' : 'decimal'}
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      onValueChange={(next) => onValueChange(clean(next))}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && onEnter) {
          event.preventDefault();
          onEnter();
          return;
        }
        if (signed && (event.key === '-' || event.key === '−') && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const input = event.currentTarget;
          const atStart = (input.selectionStart ?? 0) === 0;
          // La touche « - » du haut du clavier écrit 6 ; au tout début d'un nombre, elle écrit le signe moins.
          if (atStart) {
            event.preventDefault();
            if (!value.startsWith('−')) onValueChange(clean(`−${value.slice(input.selectionEnd ?? 0)}`));
          } else if (!auto) {
            // Sans l'aide des chiffres, « - » ne peut pas écrire 6 : un signe moins ne va qu'au début, on l'ignore
            // (il effaçait tout ce qui était écrit avant le curseur).
            event.preventDefault();
          }
        }
      }}
      className={cn('tap text-center font-display text-xl', className)}
    />
  );
}

/** Un choix d'unité en gros boutons (jamais une liste déroulante : un clic, pas deux). */
export function UnitChoice({
  label,
  units,
  value,
  onPick,
  tone,
}: {
  label: string;
  units: string[];
  value: string | null;
  onPick: (unit: string) => void;
  tone: 'from' | 'to';
}) {
  const labelId = useId();
  return (
    <div className="space-y-1">
      <span className="block text-[0.85rem] font-medium text-ink-soft" id={labelId}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {units.map((unit) => {
          const selected = unit === value;
          return (
            <button
              key={unit}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${label} ${unit}`}
              onClick={() => onPick(unit)}
              // Le focus arrive ici quand on choisit un exemple (« 375 cm ») : une Entrée tenue ne choisit pas l'unité à sa place.
              onKeyDown={ignoreHeldEnter}
              className={cn(
                'tap min-w-[2.75rem] cursor-pointer rounded-btn border-2 px-2.5 font-display text-[1.05rem] transition-colors',
                selected
                  ? tone === 'to'
                    ? 'border-kelp bg-kelp text-on-kelp'
                    : 'border-wax bg-wax-soft text-ink ring-2 ring-wax'
                  : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink'
              )}
            >
              {unit}
            </button>
          );
        })}
      </div>
    </div>
  );
}
