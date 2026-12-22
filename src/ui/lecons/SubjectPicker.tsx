'use client';

import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { cn } from '@/ui/cn';
import { useUiSound } from '@/ui/hooks';
import { SUBJECTS, SubjectDot } from '@/ui/kit';
import { radioTargetIndex } from '@/ui/kit/Controls';
import { SUBJECT_ORDER } from './subjects';

/**
 * Choix de la matière en grosses pastilles (icône + nom), un seul clic.
 * « Autre » accueille les contrôles et copies d’espagnol, d’arts plastiques, de musique ou d’EPS.
 */
export function SubjectPicker({
  value,
  onChange,
  label,
}: {
  value: SubjectBridgeColor | null;
  onChange: (subject: SubjectBridgeColor) => void;
  label: string;
}) {
  const play = useUiSound();
  return (
    <div data-options="" role="radiogroup" aria-label={label} className="subject-picker grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {SUBJECT_ORDER.map((id, index) => {
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!value && index === 0) ? 0 : -1}
            onKeyDown={event => {
              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              const next = radioTargetIndex(event.key, index, SUBJECT_ORDER.length);
              if (next < 0) return;
              event.preventDefault();
              event.stopPropagation();
              const radios = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
              radios?.[next]?.focus();
              if (SUBJECT_ORDER[next] !== value) {
                play('pick');
                onChange(SUBJECT_ORDER[next]);
              }
            }}
            onClick={() => {
              play('pick');
              onChange(id);
            }}
            className={cn(
              'tap flex cursor-pointer items-center gap-2.5 rounded-btn border-2 px-3 py-2 text-left font-medium transition-colors',
              selected ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-raised text-ink-soft hover:border-ink-faint hover:text-ink'
            )}
          >
            <SubjectDot subject={id} size={36} />
            <span className="text-[0.92rem] leading-tight">{SUBJECTS[id].short}</span>
          </button>
        );
      })}
    </div>
  );
}
