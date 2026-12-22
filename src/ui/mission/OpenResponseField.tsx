'use client';
import { useId, useRef, useEffect, useImperativeHandle, type Ref } from 'react';

export interface OpenResponseEditor {
  focus: (options?: FocusOptions) => void;
  insert: (text: string) => void;
}

function spaceBetween(left: string, right: string) {
  if (!left || !right || /[\s(\[’'-]$/u.test(left) || /^[\s.,…)\]}]/u.test(right)) return '';
  return ' ';
}

export function OpenResponseField({ value, onChange, criteria, firstDraft, disabled, starter, editorRef, label }: {
  value: string; onChange: (text: string) => void; criteria: string[]; firstDraft: string; disabled: boolean;
  label?: string; starter?: string; editorRef: Ref<OpenResponseEditor>;
}) {
  const id = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const visited = useRef(false);
  useImperativeHandle(editorRef, () => ({
    focus: options => fieldRef.current?.focus(options),
    insert: text => {
      const field = fieldRef.current;
      if (!field || field.disabled || !text) return;
      // Avant la première visite du champ, compléter le brouillon retrouvé à sa fin.
      const start = visited.current ? field.selectionStart : field.value.length;
      const end = visited.current ? field.selectionEnd : field.value.length;
      const left = field.value.slice(0, start);
      const right = field.value.slice(end);
      const before = spaceBetween(left, text);
      const after = right ? spaceBetween(text, right) : ' ';
      field.setRangeText(before + text + after, start, end, 'end');
      if (right) {
        // Un textarea ramène notamment les fins de ligne CRLF d’un extrait à un seul caractère.
        const caret = field.value.length - right.length - after.length;
        field.setSelectionRange(caret, caret);
      }
      onChange(field.value);
      field.focus();
    },
  }), [onChange]);
  const heading = useRef<HTMLHeadingElement>(null);
  const wasReviewing = useRef(Boolean(firstDraft));
  useEffect(() => {
    if (firstDraft && !wasReviewing.current) heading.current?.focus();
    wasReviewing.current = Boolean(firstDraft);
  }, [firstDraft]);

  const checklist = <ul className="list-disc space-y-1 ps-5">{criteria.map((criterion, i) => <li key={i}>{criterion}</li>)}</ul>;
  return <div className="space-y-3">
    {criteria.length > 0 && (firstDraft ? <div className="space-y-2 rounded-btn bg-bg-deep/60 p-3">
      <h3 ref={heading} tabIndex={-1} className="font-semibold">Relis ton texte</h3>
      {checklist}
      <p className="text-sm">Tu peux préciser ton idée ou garder ton texte tel quel.</p>
      <details><summary className="tap cursor-pointer py-1">Revoir ma première réponse</summary>
        <p className="reading whitespace-pre-wrap break-words">{firstDraft}</p></details>
    </div> : <details className="rounded-btn bg-bg-deep/60 px-3">
      <summary className="tap cursor-pointer py-2">Que doit contenir ma réponse ?</summary>
      <div className="pb-3">{checklist}</div>
    </details>)}
    {!firstDraft && starter?.trim() && <div className="space-y-1">
      <p className="text-sm text-ink-soft">Une idée pour commencer</p>
      <p className="reading whitespace-pre-wrap break-words">{starter.trim()}</p>
    </div>}
    <label htmlFor={id} className="block font-medium">{label ?? (firstDraft ? 'Ma réponse après relecture' : 'Ma première réponse')}</label>
    <textarea id={id} ref={fieldRef} rows={label ? 8 : 5} value={value} onFocus={() => { visited.current = true; }}
      onChange={event => onChange(event.target.value)} disabled={disabled}
      className="reading w-full rounded-btn border-2 border-line bg-raised p-3 text-ink focus:border-accent" />
    {firstDraft && !value.trim() && <button type="button" disabled={disabled}
      className="tap rounded-btn bg-accent-soft px-3 font-semibold" onClick={() => {
        onChange(firstDraft);
        fieldRef.current?.focus();
      }}>Reprendre ma première réponse</button>}
  </div>;
}
