'use client';

import { useId, useMemo } from 'react';
import { ratCmp, ratDiv, ratMul, ratPow10, ratToNumber, type Rat } from '@/engines/numbers/rational';
import { extractQuantities, quantityValue } from '@/engines/numbers/statement';
import { UNIT_SYSTEMS, findUnit, systemOfUnit, type SystemId } from '@/engines/numbers/units';
import { recomposePastedHomework } from '@/engines/pasted-text';

interface Measure {
  label: string;
  value: Rat;
}

// Garder les mesures simples, sans reprendre une partie d'une écriture composée (« m/h », « 10^3 m »).
const COMPOUND_PREFIX = /[-−–—\/⁄∕^·⋅]\s*$/u;
const COMPOUND_SUFFIX = /^\s*(?:[\/⁄∕^·⋅⁻⁺¹²³⁰⁴-⁹]|\.\p{L})/iu;
const PER = /^\s*par\s+/iu;
const FR_PERCENT = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 2 });

function comparableMeasures(statement: string) {
  const text = recomposePastedHomework(statement);
  const quantities = extractQuantities(text);
  const groups = new Map<SystemId, Measure[]>();
  for (const [index, quantity] of quantities.entries()) {
    const suffix = text.slice(quantity.end);
    if (!quantity.unit || COMPOUND_PREFIX.test(text.slice(0, quantity.start)) ||
        COMPOUND_SUFFIX.test(suffix)) continue;
    // « 1 m 25 cm » est une seule longueur, avec deux unités.
    const prev = quantities[index - 1];
    const next = quantities[index + 1];
    const gap = next ? text.slice(quantity.end, next.start).trim() : '';
    if ((prev?.unit && !text.slice(prev.end, quantity.start).trim()) ||
        (next?.unit && !gap)) continue;
    // « 5 m par 3 m » indique deux côtés. « 5 m par heure » est une vitesse.
    if (PER.test(suffix) && (gap.toLowerCase() !== 'par' || next?.dimension !== quantity.dimension)) continue;
    const system = systemOfUnit(quantity.unit);
    if (!system) continue;
    const unit = findUnit(UNIT_SYSTEMS[system], quantity.unit);
    const value = quantityValue(quantity);
    if (!unit || !value || value.n < 0n) continue;
    const measures = groups.get(system) ?? [];
    if (!measures.some((measure) => measure.label === quantity.label)) {
      measures.push({ label: quantity.label, value: ratMul(value, ratPow10(unit.exp)) });
      groups.set(system, measures);
    }
  }
  return [...groups].flatMap(([system, measures]) => {
    if (measures.length < 2) return [];
    const max = measures.reduce((largest, measure) => ratCmp(measure.value, largest) > 0 ? measure.value : largest, measures[0].value);
    return max.n > 0n ? [{ system, max, measures }] : [];
  });
}

function barDescription(value: Rat, max: Rat, ratio: number) {
  if (value.n === 0n) return 'barre vide';
  if (ratCmp(value, max) === 0) return 'barre entière';
  if (ratio < 0.0001) return 'moins de 0,01 % de la barre';
  if (ratio > 0.9999) return 'presque toute la barre';
  return `environ ${FR_PERCENT.format(ratio)} de la barre`;
}

export function StatementNumberCues({ text, system, compact = false }: { text: string; system?: SystemId; compact?: boolean }) {
  const headingId = useId();
  const groups = useMemo(() => comparableMeasures(text).filter(group => !system || group.system === system), [text, system]);
  if (!groups.length) return null;

  return (
    <section aria-labelledby={headingId} className={compact ? 'min-w-0' : 'space-y-3 rounded-card border border-line bg-surface p-3 sm:p-4'}>
      <h3 id={headingId} className={compact ? 'sr-only' : 'font-display text-lg'}>Repères visuels pour les nombres</h3>
      {!compact && <p className="text-sm text-ink-soft">Les barres partent de zéro. Dans chaque groupe, la barre la plus longue montre la plus grande mesure.</p>}
      {groups.map(({ system, max, measures }) => (
        <div key={system} className="space-y-2">
          <h4 className={compact && groups.length === 1 ? 'sr-only' : 'text-sm font-semibold'}>{UNIT_SYSTEMS[system].label}</h4>
          <ul className="space-y-1.5" role="list">
            {measures.map(({ label, value }) => {
              const ratio = ratToNumber(ratDiv(value, max));
              return (
                <li key={label} className={compact ? 'grid grid-cols-[6em_minmax(0,1fr)] items-center gap-2' : 'space-y-0.5'}>
                  <span className="text-sm font-medium tabular-nums text-ink">{label}</span>
                  <span className="sr-only">, {barDescription(value, max, ratio)}</span>
                  <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full border border-ink-soft/60 bg-raised">
                    <div className="h-full bg-ink forced-colors:[background:CanvasText] forced-colors:[forced-color-adjust:none]" style={{ width: `${ratio * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
