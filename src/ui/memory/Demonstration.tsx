'use client';

import { useState } from 'react';
import { ArrowDown, ArrowRight, ChevronLeft, RotateCcw } from 'lucide-react';
import { perimeterSteps, type Demonstration, type Perimeter } from '@/shared/agent/demonstration';
import { barSolution } from '@/shared/agent/bar-model';
import { BarDiagram, BarWalkthrough } from './BarDiagram';
import { Distinguish, ExampleText } from './Distinguish';
import { Button, ReadAloudButton } from '@/ui/kit';
import { cn } from '@/ui/cn';

// Même échelle pour les deux axes. Les mesures restent en dehors du tracé.
// Le contour parcouru reste visible, la dernière portion est marquée par un point.
// Avant le choix, pas d’étape ni de calcul. Le croquis reprend seulement les données de l’énoncé.
export function Rectangle({ figure, step }: { figure: Perimeter; step?: number }) {
  const { width, height, unit, opening = 0 } = figure;
  const scale = Math.min(202 / width, 128 / height);
  const w = width * scale,
    h = height * scale;
  const left = 160 - w / 2,
    right = 160 + w / 2,
    top = 102 - h / 2,
    bottom = 102 + h / 2;
  const points = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
    [left, top],
  ];
  const halfGap = (scale * opening) / 2;
  const [x, y] = points[Math.min((step ?? 3) + 1, 4)];
  const visible = points
    .slice(0, (step ?? 3) + 2)
    .map(([a, b]) => a + ',' + b)
    .join(' ');
  const sketch = step === undefined;
  const gap = step === 4 || (sketch && opening > 0);
  const description = gap
    ? 'Ouverture de ' + opening + ' ' + unit + ' en bas.'
    : sketch
      ? ''
      : 'Côté ' + (step + 1) + ' sur 4.';
  const labels = [
    [160, top - 16, width],
    [right + 28, 102, height],
    [160, bottom + 20, width],
    [left - 28, 102, height],
  ];
  return (
    <figure className="@container mx-auto w-full max-w-[23rem] overflow-hidden rounded-btn bg-[#edf6f1] text-[#173e43]">
      <svg
        viewBox="0 0 320 204"
        role="img"
        aria-label={`Rectangle de ${width} ${unit} sur ${height} ${unit}. ${description}`}
        className="block w-full"
      >
        <g className="origin-center @max-[16rem]:scale-[1.24]">
          <rect
            x={left}
            y={top}
            width={w}
            height={h}
            fill="#d0ebe1"
            stroke="#688b86"
            strokeWidth="2"
            strokeDasharray="4 5"
          />
          <polyline
            points={visible}
            fill="none"
            stroke="#106756"
            strokeWidth={sketch ? 4 : 6}
            strokeLinejoin="round"
          />
          {gap ? (
            <>
              <line
                x1={160 - halfGap}
                x2={160 + halfGap}
                y1={bottom}
                y2={bottom}
                stroke="#edf6f1"
                strokeWidth="10"
              />
              {[-1, 1].map((side) => (
                <circle key={side} cx={160 + side * halfGap} cy={bottom} r={4} fill="#af4a15" />
              ))}
            </>
          ) : (
            step !== undefined && (
              <>
                <line
                  x1={points[step][0]}
                  y1={points[step][1]}
                  x2={x}
                  y2={y}
                  stroke="#ad4815"
                  strokeWidth={6}
                  strokeLinecap="round"
                />
                <circle cx={x} cy={y} r={7} fill="#ad4815" stroke="white" strokeWidth={2.5} />
              </>
            )
          )}
        </g>
        <g className="@max-[16rem]:hidden">
          {labels.map(([x, y, n], i) =>
            sketch && (i === 3 || (i === 2 && !gap)) ? null : (
              <text
                key={i}
                x={x}
                y={y}
                dominantBaseline="middle"
                textAnchor="middle"
                fontSize={17}
                fontWeight={700}
                fill={step === i || (i === 2 && gap) ? '#973b10' : '#173e43'}
              >
                {i === 2 && gap ? 'Ouverture de ' + opening : n} {unit}
              </text>
            )
          )}
        </g>
      </svg>
      {/* À fort grossissement, sortir les mesures du dessin pour suivre la taille de texte de l’enfant. */}
      <figcaption className="px-1 pb-2 text-center font-bold leading-snug tabular-nums @min-[16rem]:hidden">
        <span className="inline-block">
          {width} {unit}
        </span>{' '}
        ×{' '}
        <span className="inline-block">
          {height} {unit}
        </span>
        {gap && (
          <span className="block text-[#973b10]">
            Ouverture de {opening} {unit}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

function Frame({ model, spoken }: { model: Demonstration; spoken: boolean }) {
  const [step, move] = useState(0);
  const path = model.type === 'perimeter' ? perimeterSteps(model) : undefined;
  const card = model.type !== 'perimeter' ? model.items?.[step] : undefined;
  const side = path?.[step];
  const count = path?.length ?? (model.type !== 'perimeter' ? (model.items?.length ?? 0) : 0);
  const comparison = model.type === 'compare';
  const last = step === count - 1;
  if (model.type === 'bars' && !model.items) return <BarWalkthrough data={model} spoken={spoken} />;
  const solution = last && model.type === 'bars' ? barSolution(model) : undefined;
  return (
    <div className="space-y-3">
      {comparison && (
        <div role="group" aria-label="Choisir la situation" className="flex flex-wrap gap-2">
          {model.items.map((f, i) => (
            <button
              type="button"
              key={f.label}
              aria-pressed={i === step}
              onClick={() => move(i)}
              className={cn(
                'tap min-h-11 min-w-0 flex-[1_1_6rem] rounded-btn border-2 px-2 py-2 font-semibold leading-snug',
                i === step ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      {!comparison && (
        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
          <span>{side?.label ?? card?.label}</span>
          <span className="text-sm tabular-nums text-ink-soft">
            {step + 1} sur {count}
          </span>
        </div>
      )}
      {model.type === 'perimeter' && <Rectangle figure={model} step={step} />}
      <div aria-live="polite" aria-atomic="true" className="space-y-2">
        {side && (
          <p className="text-center text-lg font-bold tabular-nums">
            <span className="sr-only">{side.label}. </span>
            {side.calculation}
          </p>
        )}
        {card && (
          <>
            <p className="reading rounded-btn bg-surface px-3 py-2">
              <ExampleText item={card} />
            </p>
            <ArrowDown className="mx-auto size-5 text-ink-soft" aria-hidden />
            {model.type === 'bars' && solution && (
              <>
                <BarDiagram data={model} solved />
                <p className="text-center text-lg font-bold tabular-nums">{solution.calculation}</p>
              </>
            )}
            <p className="reading font-semibold">{card.result}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!comparison && (
          <>
            <Button
              size="sm"
              variant="secondary"
              aria-label="Étape précédente"
              disabled={step === 0}
              onClick={() => move(step - 1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="soft"
              className="border-ink/40"
              iconRight={last ? <RotateCcw /> : <ArrowRight />}
              onClick={() => move(last ? 0 : step + 1)}
            >
              {last
                ? 'Refaire'
                : path
                  ? step === 3
                    ? 'Laisser l’ouverture'
                    : 'Côté suivant'
                  : 'Étape suivante'}
            </Button>
          </>
        )}
        {spoken && (
          <ReadAloudButton
            text={
              side?.narration ??
              (card ? [card.text, ...(solution ? [solution.narration] : []), card.result] : [])
            }
            about="cette étape"
          />
        )}
      </div>
    </div>
  );
}

export function DemonstrationPanel({ model, spoken = true }: { model?: Demonstration; spoken?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!model) return null;
  const exercise = model.type === 'compare' && model.challenge;
  const title = {
    compare: exercise ? 'Comment faire la différence ?' : 'Comparer deux situations',
    perimeter: 'Suivre le tour pas à pas',
    steps: 'Voir les étapes',
    bars: model.type === 'bars' && model.items ? 'Voir les étapes' : 'Comprendre le calcul',
  }[model.type];
  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className={cn(
        'rounded-btn bg-accent-soft/50 px-3 open:pb-3 [overflow-wrap:anywhere] print:hidden',
        exercise && 'max-sm:-mx-1 max-sm:px-1.5'
      )}
    >
      <summary className="tap min-h-11 cursor-pointer py-2 font-semibold text-accent-deep dark:text-ink">
        {title}
      </summary>
      {open &&
        (model.type === 'compare' && model.challenge ? (
          <Distinguish
            key={JSON.stringify(model)}
            items={model.items}
            challenge={model.challenge}
            spoken={spoken}
          />
        ) : (
          <Frame key={JSON.stringify(model)} model={model} spoken={spoken} />
        ))}
    </details>
  );
}
