'use client';

/**
 * Champs de formulaire de l'Espace Parents. Le kit n'a pas de champ texte :
 * on les définit ici, avec les mêmes jetons, des libellés toujours visibles
 * et une taille de police ≥ 16 px (pas de zoom automatique sur iPhone).
 */

import { Check } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/ui/cn';

const CONTROL =
  'w-full min-h-11 rounded-btn border-2 border-ink-faint bg-raised px-3 py-2 text-base text-ink placeholder:text-ink-faint ' +
  'hover:border-ink-faint focus-visible:border-accent disabled:cursor-not-allowed disabled:opacity-50';

interface FieldFrameProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /**
   * Rang de l'erreur quand elle répond à un geste (un second essai donne le MÊME texte que le premier) : l'alerte est recréée à
   * chaque nouveau rang, donc ré-annoncée. Absent : l'erreur se déduit de l'état, elle est annoncée quand elle apparaît.
   */
  errorKey?: string | number;
  className?: string;
}

/**
 * Ce que le lecteur d'écran lit après le nom du champ : l'indication, la limite si elle est atteinte, puis l'erreur (sinon l'erreur
 * n'est dite qu'à son apparition).
 */
function describedBy(hint: ReactNode, error: ReactNode, hintId: string, errorId: string, limit?: ReactNode, limitId?: string): string | undefined {
  const ids = [hint ? hintId : null, limit && limitId ? limitId : null, error ? errorId : null].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

/**
 * Un champ à `maxLength` COUPE la saisie sans rien dire : la frappe en trop est perdue, un texte collé perd sa fin. Quand le champ est
 * plein, il le dit et donne la limite. (Un code à 4 chiffres ou un nombre sont pleins par nature : les champs `password` et numériques ne le disent pas.)
 */
function limitNote(maxLength: number | undefined, value: unknown, type: string | undefined, inputMode: string | undefined): string | null {
  // Un nombre (« 13,75 » dans un champ de 5 caractères) est plein par nature, comme un code.
  if (typeof maxLength !== 'number' || typeof value !== 'string' || type === 'password') return null;
  if (inputMode === 'numeric' || inputMode === 'decimal') return null;
  return value.length >= maxLength ? `Limite atteinte : ${maxLength} caractères au plus.` : null;
}

function FieldFrame({
  label,
  hint,
  error,
  errorKey,
  className,
  htmlFor,
  hintId,
  errorId,
  limit,
  limitId,
  children,
}: FieldFrameProps & { htmlFor: string; hintId: string; errorId: string; limit?: string | null; limitId?: string; children: ReactNode }) {
  return (
    <div className={cn('family-field space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-[0.88rem] font-medium text-ink">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={hintId} className="text-[0.8rem] text-ink-soft">
          {hint}
        </p>
      ) : null}
      {limit ? (
        <p id={limitId} role="status" className="text-[0.8rem] text-ink-soft">
          {limit}
        </p>
      ) : null}
      {error ? (
        <p key={errorKey} id={errorId} role="alert" className="text-[0.8rem] font-medium text-hint">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  errorKey,
  className,
  inputClassName,
  ...rest
}: FieldFrameProps & { inputClassName?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const limitId = `${id}-limit`;
  const limit = limitNote(rest.maxLength, rest.value, rest.type, rest.inputMode);
  return (
    <FieldFrame
      label={label}
      hint={hint}
      error={error}
      errorKey={errorKey}
      className={className}
      htmlFor={id}
      hintId={hintId}
      errorId={errorId}
      limit={limit}
      limitId={limitId}
    >
      <input
        id={id}
        aria-describedby={describedBy(hint, error, hintId, errorId, limit, limitId)}
        aria-invalid={error ? true : undefined}
        className={cn(CONTROL, inputClassName)}
        {...rest}
      />
    </FieldFrame>
  );
}

export function TextArea({
  label,
  hint,
  error,
  className,
  ...rest
}: FieldFrameProps & TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <FieldFrame label={label} hint={hint} error={error} className={className} htmlFor={id} hintId={hintId} errorId={errorId}>
      <textarea
        id={id}
        aria-describedby={describedBy(hint, error, hintId, errorId)}
        aria-invalid={error ? true : undefined}
        className={cn(CONTROL, 'min-h-28 resize-y leading-relaxed')}
        {...rest}
      />
    </FieldFrame>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...rest
}: FieldFrameProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <FieldFrame label={label} hint={hint} error={error} className={className} htmlFor={id} hintId={hintId} errorId={errorId}>
      <select
        id={id}
        aria-describedby={describedBy(hint, error, hintId, errorId)}
        aria-invalid={error ? true : undefined}
        className={cn(CONTROL, 'cursor-pointer pr-8')}
        {...rest}
      >
        {children}
      </select>
    </FieldFrame>
  );
}

/** Case à cocher en bouton large (cible tactile confortable) avec libellé et description. */
export function CheckRow({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'flex w-full cursor-pointer items-start gap-3 rounded-card border-2 p-3 text-left transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-60',
        checked ? 'border-accent bg-accent-soft' : 'border-line bg-raised hover:border-ink-faint',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border-2',
          checked ? 'border-accent bg-accent text-on-accent' : 'border-ink-faint bg-surface'
        )}
      >
        {checked ? <Check className="size-4" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[0.95rem] font-medium text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-[0.85rem] text-ink-soft">{description}</span> : null}
      </span>
    </button>
  );
}
