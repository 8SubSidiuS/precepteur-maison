'use client';

import { useState } from 'react';
import { ArrowDown, RotateCcw } from 'lucide-react';
import { barSolution, quantity, type Bars } from '@/shared/agent/bar-model';
import { Button, ReadAloudButton } from '@/ui/kit';
import { cn } from '@/ui/cn';

// Même motif dans la légende et la barre. Les mesures restent à l'extérieur
// pour qu'une petite part soit représentée à sa vraie proportion.
const inks = [
  { background: '#f7bc5e repeating-linear-gradient(130deg,transparent 0 4px,#ac570f 4px 6px)' },
  { background: '#228475' },
  { background: '#b2cdee radial-gradient(#405a8d 1.4px,transparent 1.6px)', backgroundSize: '7px 7px' },
  { background: '#cbafd9 repeating-linear-gradient(0deg,transparent 0 5px,#725186 5px 7px)' },
];
const unknown = { background: '#fff9ec', border: '2px dashed #93470a' };
export function BarDiagram({ data, solved = false }: { data: Bars; solved?: boolean }) {
  const { model, unit } = data;
  const { values, total } = barSolution(data);
  const equal = model.kind === 'groups' || model.kind === 'share';
  const measure = (n: number) => quantity(n, unit);
  const full = solved || model.kind === 'missing' || model.kind === 'share' ? measure(total) : '?';
  const names = values.map((value, i) => {
    const part = model.kind === 'sum' ? model.parts[i].name : undefined;
    const hidden = !solved && (model.kind === 'share' || (model.kind === 'missing' && i === 1));
    return { hidden, name: part, display: hidden ? '?' : measure(value) };
  });
  const labels = equal
    ? [model.count + ' parts égales', 'Une part · ' + names[0].display]
    : names.map(({ name, display }) => (name ? name + ' · ' + display : display));
  const summary =
    labels.map((s) => s.replace(' · ', ' ').replace('?', 'à trouver')).join(equal ? '. ' : ', ') +
    '. Total ' +
    (full === '?' ? 'à trouver' : full) +
    '.';
  return (
    <figure
      role="img"
      aria-label={summary}
      className="mx-auto w-full max-w-[25rem] rounded-btn border border-[#ccdfd6] bg-[#f3faf6] p-3 text-[#173e43] max-sm:p-2 [overflow-wrap:anywhere]"
    >
      <div aria-hidden="true" className="space-y-2.5 max-sm:space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-center gap-x-4 gap-y-1 text-[1rem] font-semibold leading-snug">
          {equal ? (
            <>
              <span>{labels[0]}</span>
              <span className="text-center">
                Une part <b className="inline-block">{names[0].display}</b>
              </span>
            </>
          ) : (
            names.map(({ name, display, hidden }, i) => (
              <span key={i} className="inline-flex min-w-0 items-center gap-1.5">
                <span className="size-4 shrink-0 rounded-sm" style={hidden ? unknown : inks[i]} />
                <span>
                  {name && <span className="capitalize">{name} </span>}
                  <b className="inline-block tabular-nums">{display}</b>
                </span>
              </span>
            ))
          )}
        </div>
        <div
          className="grid h-9 overflow-hidden max-sm:h-8 rounded-md border border-[#254953]"
          style={{
            gridTemplateColumns: values.map((v) => 'minmax(3px,' + (equal ? 1 : v / total) + 'fr)').join(' '),
          }}
        >
          {names.map(({ hidden }, i) => (
            <span
              key={i}
              style={hidden ? unknown : equal ? { background: i % 2 ? '#21796e' : '#105e56' } : inks[i]}
              className={cn(
                'flex items-center justify-center font-bold [container-type:inline-size]',
                i > 0 && !hidden && 'border-s-2 border-white'
              )}
            >
              {hidden && (
                <span className={equal ? undefined : 'hidden [@container(min-width:1.5rem)]:inline'}>?</span>
              )}
              {equal && !hidden && (
                <span className="hidden text-base tabular-nums text-white [@container(min-width:2.5rem)]:inline">
                  {values[i]}
                </span>
              )}
            </span>
          ))}
        </div>
        <div className="relative mx-0.5 h-2 rounded-b-sm border-x-2 border-b-2 border-[#49736c]">
          <span className="absolute -bottom-2 left-1/2 h-2 border-l-2 border-[#49736c]" />
        </div>
        <div className="pt-0.5 text-center font-semibold">
          Total{' '}
          <strong
            className={cn(
              'inline-block rounded-md px-2 tabular-nums',
              full === '?'
                ? 'border border-dashed border-[#93470a] bg-[#fff9ec] text-[#803d09]'
                : 'bg-[#d3ede4]'
            )}
          >
            {full}
          </strong>
        </div>
      </div>
    </figure>
  );
}

export function BarWalkthrough({ data, spoken }: { data: Bars; spoken: boolean }) {
  const [solved, reveal] = useState(false);
  const solution = barSolution(data);
  return (
    <div
      className="space-y-3"
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.stopPropagation();
      }}
    >
      <BarDiagram data={data} solved={solved} />
      <div aria-live="polite" aria-atomic="true">
        {solved && (
          <>
            <p className="reading">{solution.reason}</p>
            <p className="mt-1 text-center text-lg font-bold tabular-nums">{solution.calculation}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          aria-expanded={solved}
          icon={solved ? <RotateCcw aria-hidden /> : <ArrowDown aria-hidden />}
          onClick={() => reveal(!solved)}
        >
          {solved ? 'Cacher le calcul' : 'Voir le calcul'}
        </Button>
        {solved && spoken && <ReadAloudButton text={solution.narration} about="le calcul" />}
      </div>
    </div>
  );
}
