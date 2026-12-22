'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Block, Program } from '@/engines/programming';
import { Button } from '@/ui/kit';
import { blockNumber, branchPrefix, appendBlock, changeBlock, destinations, freshBlock, moveBlock, OP_HELP, OP_LABELS, removeBlock } from './editing';

export const CONTROL = 'min-h-11 w-full min-w-0 rounded-xl border-2 border-ink-faint bg-raised p-2 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

export type ProgramEditorIntent = (field: object, pending: boolean) => void;

/** Le « - » transitoire n'est pas un nombre invalide à remplacer silencieusement par un positif. */
function SignedNumberField({ value, label, disabled, onCommit, onEditIntent }: {
  value: number; label: string; disabled: boolean; onCommit: (value: number) => void; onEditIntent?: ProgramEditorIntent;
}) {
  const [text, setText] = useState(String(value));
  const [error, setError] = useState('');
  const descriptionId = useId(), field = useRef({}), element = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => () => onEditIntent?.(field.current, false), [onEditIntent]);
  useLayoutEffect(() => { if (text === String(value) && element.current?.value === String(value)) onEditIntent?.(field.current, false); });
  useLayoutEffect(() => { setText(String(value)); setError(''); }, [value]);
  const commit = () => {
    const next = /^-?\d+$/u.test(text) ? Number(text) : NaN;
    if (!Number.isInteger(next) || next < -999 || next > 999) {
      setText(String(value));
      setError(`Ce nombre ne marche pas. Écris un nombre entier entre −999 et 999. Pour l’instant, ton programme garde ${value}.`);
      return;
    }
    setText(String(next)); setError('');
    if (next !== value) onCommit(next);
  };
  return <span className="block min-w-0 space-y-1">
    <input ref={element} className={`${CONTROL} max-w-28`} type="text" inputMode="decimal" role="spinbutton" aria-label={label}
      aria-valuemin={-999} aria-valuemax={999} aria-valuenow={value} aria-describedby={descriptionId}
      aria-invalid={Boolean(error)} disabled={disabled} value={text} maxLength={6}
      onChange={event => { const next = event.target.value; onEditIntent?.(field.current, true); setText(next); setError(''); }} onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit(); }
        if (event.key === 'Escape') { event.preventDefault(); onEditIntent?.(field.current, true); setText(String(value)); setError(''); }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault(); onEditIntent?.(field.current, true);
          const parsed = /^-?\d+$/u.test(text) ? Number(text) : value;
          const next = Math.max(-999, Math.min(999, parsed + (event.key === 'ArrowUp' ? 1 : -1)));
          setText(String(next)); setError(''); onCommit(next);
        }
      }} />
    <span id={descriptionId} className="block text-xs text-ink-soft" role={error ? 'alert' : undefined}>
      {error || (text !== String(value) ? `Appuie sur Entrée pour garder ce nombre (actuel : ${value}).` : 'Nombre entier de −999 à 999 (appuie sur Entrée pour valider).')}
    </span>
  </span>;
}

/** Native move/repeat retains its original integer-only commit; empty/NaN is an unresolved UI intent. */
function NativeNumberField({ value, label, disabled, onCommit, onEditIntent }: {
  value: number; label: string; disabled: boolean; onCommit(value: number): void; onEditIntent?: ProgramEditorIntent;
}) {
  const field = useRef({}), element = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => () => onEditIntent?.(field.current, false), [onEditIntent]);
  useLayoutEffect(() => { if (element.current?.value === String(value)) onEditIntent?.(field.current, false); });
  return <input ref={element} className={`${CONTROL} max-w-28`} type="number" aria-label={label} min={1} max={20} step={1}
    disabled={disabled} value={value} onChange={event => {
      const next = event.currentTarget.valueAsNumber; onEditIntent?.(field.current, true);
      if (Number.isInteger(next)) onCommit(next);
    }} onBlur={event => { if (event.currentTarget.value === String(value)) onEditIntent?.(field.current, false); }} />;
}

export function BlockEditor({ program, allowedOps, currentBlockId, disabled, onChange, onEditIntent }: {
  program: Program; allowedOps: Block['op'][]; currentBlockId: string | null; disabled: boolean; onChange: (p: Program) => void; onEditIntent?: ProgramEditorIntent;
}) {
  const [destination, setDestination] = useState('root');
  const container = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const focusBlock = (id: string) => { pendingFocus.current = id; };
  useLayoutEffect(() => {
    const id = pendingFocus.current;
    pendingFocus.current = null;
    if (!id) return;
    if (id === '__add__') { container.current?.querySelector<HTMLButtonElement>('[data-add]')?.focus(); return; }
    const block = Array.from(container.current?.querySelectorAll<HTMLElement>('[data-block-id]') ?? []).find(element => element.dataset.blockId === id);
    block?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')?.focus();
  }, [program]);
  const update = (id: string, fn: (b: Block) => Block) => onChange(changeBlock(program, id, fn));
  const choices = [{ value: 'root', label: 'À la fin du programme' }, ...destinations(program.blocks)];
  const effectiveDestination = choices.some(c => c.value === destination) ? destination : 'root';
  const list = (blocks: Block[], prefix = '') => <ol className="space-y-3" aria-label={prefix ? `Instructions du groupe ${prefix}` : 'Mes instructions'}>
    {blocks.map((b, i) => {
      const number = blockNumber(i, prefix);
      return <li key={b.id} data-block-id={b.id} className={`min-w-0 rounded-2xl border-2 p-3 ${currentBlockId === b.id ? 'border-accent bg-accent-soft' : 'border-line bg-raised'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{number}. {OP_LABELS[b.op]}{currentBlockId === b.id ? ' · en cours' : ''}</strong>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" disabled={disabled || i === 0} aria-label={`Monter le bloc ${number}`} onClick={() => { onChange(moveBlock(program, b.id, -1)); focusBlock(b.id); }}>Monter</Button>
            <Button size="sm" variant="ghost" disabled={disabled || i === blocks.length - 1} aria-label={`Descendre le bloc ${number}`} onClick={() => { onChange(moveBlock(program, b.id, 1)); focusBlock(b.id); }}>Descendre</Button>
            <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Retirer le bloc ${number}`} onClick={() => {
              const next = blocks[i + 1]?.id ?? blocks[i - 1]?.id;
              onChange(removeBlock(program, b.id));
              focusBlock(next ?? '__add__');
            }}>Retirer</Button>
          </div>
        </div>
        {(b.op === 'move' || b.op === 'repeat' || b.op === 'set' || b.op === 'change') && <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {b.op === 'move' ? 'Nombre de cases' : b.op === 'repeat' ? 'Nombre de répétitions' : b.op === 'set' ? 'Nouvelle valeur du compteur' : 'Nombre à ajouter au compteur'}
          {b.op === 'set' || b.op === 'change' ? <SignedNumberField label={`Valeur du bloc ${number}`} value={b.value} disabled={disabled} onEditIntent={onEditIntent}
            onCommit={value => update(b.id, old => old.op === 'set' || old.op === 'change' ? { ...old, value } : old)} /> :
            <NativeNumberField label={`Valeur du bloc ${number}`} disabled={disabled} value={b.op === 'move' ? b.steps : b.op === 'repeat' ? b.count : 0} onEditIntent={onEditIntent}
              onCommit={value => update(b.id, old => old.op === 'move' ? { ...old, steps: value } : old.op === 'repeat' ? { ...old, count: value } : old)} />}
        </label>}
        {b.op === 'turn' && <label className="mt-2 block text-sm">Direction du bloc {number}<select className={CONTROL} value={b.angle} disabled={disabled} onChange={e => update(b.id, old => old.op === 'turn' ? { ...old, angle: Number(e.target.value) } : old)}>
          <option value={90}>Un quart de tour à droite (90°)</option><option value={-90}>Un quart de tour à gauche (90°)</option><option value={180}>Un demi-tour (180°)</option><option value={270}>Trois quarts à droite (270°)</option><option value={-180}>Un demi-tour à gauche (180°)</option><option value={-270}>Trois quarts à gauche (270°)</option>
        </select></label>}
        {b.op === 'signal' && <label className="mt-2 block text-sm">Lumière du bloc {number}<select className={CONTROL} value={String(b.on)} disabled={disabled} onChange={e => update(b.id, old => old.op === 'signal' ? { ...old, on: e.target.value === 'true' } : old)}><option value="true">Allumer</option><option value="false">Éteindre</option></select></label>}
        {b.op === 'if' && <label className="mt-2 block text-sm">Condition du bloc {number}<select className={CONTROL} value={b.condition.kind} disabled={disabled} onChange={e => update(b.id, old => old.op === 'if' ? { ...old, condition: e.target.value === 'variable-at-least' ? { kind: 'variable-at-least', value: 1 } : { kind: e.target.value as 'path-clear' | 'signal-on' | 'at-goal' } } : old)}>
          <option value="path-clear">Le passage devant est libre</option><option value="signal-on">La lumière est allumée</option><option value="at-goal">Cap est au quai</option><option value="variable-at-least">Le compteur atteint une valeur</option>
        </select></label>}
        {b.op === 'if' && b.condition.kind === 'variable-at-least' && <label className="block text-sm">Valeur à atteindre du bloc {number}<SignedNumberField label={`Valeur à atteindre du bloc ${number}`} value={b.condition.value} disabled={disabled} onEditIntent={onEditIntent}
          onCommit={value => update(b.id, old => old.op === 'if' ? { ...old, condition: { kind: 'variable-at-least', value } } : old)} /></label>}
        {b.op === 'repeat' && <div className="mt-3 border-l-2 border-kelp pl-2"><p className="mb-2 text-sm">À répéter</p>{list(b.body, branchPrefix(number, 'body'))}</div>}
        {b.op === 'if' && <div className="mt-3 space-y-3 border-l-2 border-kelp pl-2"><p className="text-sm">Si la condition est vraie</p>{list(b.then, branchPrefix(number, 'then'))}<p className="text-sm">Sinon</p>{list(b.else ?? [], branchPrefix(number, 'else'))}</div>}
      </li>;
    })}
  </ol>;
  return <div ref={container} className="space-y-4">
    {program.blocks.length ? list(program.blocks) : <p className="rounded-2xl border-2 border-dashed border-line p-5 text-ink-soft">Ton programme est vide. Touche un bouton « Ajouter » pour poser ton premier bloc.</p>}
    <div className="space-y-3 rounded-2xl bg-surface p-3">
      {choices.length > 1 && <label className="block text-sm">Où ajouter le prochain bloc ?<select className={CONTROL} value={effectiveDestination} disabled={disabled} onChange={e => setDestination(e.target.value)}>{choices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>}
      <div className="flex flex-wrap gap-2">{allowedOps.map(op => <Button key={op} data-add size="sm" disabled={disabled} onClick={() => {
        const block = freshBlock(op); onChange(appendBlock(program, effectiveDestination, block)); focusBlock(block.id);
      }}>Ajouter : {OP_LABELS[op]}</Button>)}</div>
      <details className="text-sm"><summary className="tap flex min-h-11 cursor-pointer items-center font-medium">À quoi sert chaque bloc ?</summary>
        <ul className="list-disc space-y-1 pl-5">{allowedOps.map(op => <li key={op}>{`${OP_LABELS[op]} : ${OP_HELP[op]}`}</li>)}</ul>
      </details>
    </div>
  </div>;
}
