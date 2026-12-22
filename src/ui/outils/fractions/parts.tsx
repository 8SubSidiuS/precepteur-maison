'use client';

/**
 * Les dessins de l'outil Fractions : une fraction écrite (numérateur sur dénominateur), un compteur « − / + »,
 * une bande ou un disque dont on colorie les parts, et des bandes alignées pour comparer ou voir des fractions égales.
 */

import { Minus, Plus } from 'lucide-react';
import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { cn } from '@/ui/cn';
import { useCalmMotion } from '@/ui/hooks';
import { IconButton } from '@/ui/kit';
import { useRoving } from '../nombres/useRoving';
import { AzertyInput } from '../shared';

/** Une fraction avec sa barre : 3 au-dessus de 4. */
export function Frac({ n, d, size = 'lg', className }: { n: number; d: number; size?: 'md' | 'lg' | 'xl'; className?: string }) {
  const text = size === 'xl' ? 'text-[2.6rem]' : size === 'lg' ? 'text-[1.9rem]' : 'text-[1.3rem]';
  return (
    <span role="img" aria-label={`${n} sur ${d}`} className={cn('inline-flex flex-col items-center align-middle font-display leading-none text-ink', text, className)}>
      <span className="px-1.5 pb-1">{n}</span>
      <span className="h-[3px] w-full min-w-[1.4em] rounded-full bg-ink" />
      <span className="px-1.5 pt-1">{d}</span>
    </span>
  );
}

/** Un nombre qu'on change avec « − » et « + », ou avec les flèches du clavier. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  unit,
  decLabel,
  incLabel,
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
  /** « parts » : le mot lu après le nombre. */
  unit?: string;
  decLabel?: string;
  incLabel?: string;
  className?: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const adjust = (event: MouseEvent<HTMLButtonElement>, next: number) => {
    // À la limite, le bouton devient inactif. Au clavier, le champ garde la
    // valeur à portée des flèches et du lecteur d’écran.
    if (event.detail === 0 && (next === min || next === max)) {
      event.currentTarget.closest('[role=group]')?.querySelector('input')?.focus();
    }
    setTyped(null);
    onChange(clamp(next));
  };
  const onKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
    if (step) {
      event.preventDefault();
      setTyped(null);
      onChange(clamp(value + step));
    }
  };
  return (
    // `flex-wrap` : à 320 px avec le texte à 130 %, « − 4 parts + » fait 286 px pour 234 px de place.
    <div role="group" aria-label={label} className={cn('inline-flex flex-wrap items-center gap-2', className)}>
      <IconButton
        label={decLabel ?? `${label} : moins`}
        icon={<Minus />}
        disabled={value <= min}
        onClick={event => adjust(event, value - 1)}
        className="size-12 border-2 border-line bg-raised disabled:opacity-40"
      />
      <span className="inline-flex items-center gap-1.5">
        <AzertyInput
          role="spinbutton"
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={unit ? `${value} ${unit}` : String(value)}
          value={typed ?? String(value)}
          onValueChange={(raw) => {
            // On tape des chiffres (ceux du haut du clavier marchent sans Maj) ; une valeur hors limites est ramenée dans les limites.
            const digits = raw.replace(/[^0-9]/g, '').slice(0, 3);
            setTyped(digits);
            if (digits !== '') onChange(clamp(Number(digits)));
          }}
          onKeyDown={onKey}
          onBlur={() => setTyped(null)}
          onFocus={(event) => event.currentTarget.select()}
          className="tap w-16 text-center font-display text-[1.5rem]"
        />
        {unit ? <span className="text-[0.9rem] font-medium text-ink-soft">{unit}</span> : null}
      </span>
      <IconButton
        label={incLabel ?? `${label} : plus`}
        icon={<Plus />}
        disabled={value >= max}
        onClick={event => adjust(event, value + 1)}
        className="size-12 border-2 border-line bg-raised disabled:opacity-40"
      />
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Colorier des parts                                                         */
/* ------------------------------------------------------------------------- */

interface PartsProps {
  /** Nombre de parts dans un tout. */
  d: number;
  /** Nombre de touts (plus d'un pour une fraction plus grande que 1). */
  wholes: number;
  colored: ReadonlySet<number>;
  onToggle: (index: number) => void;
}

const partLabel = (index: number, d: number, wholes: number, on: boolean) => {
  const whole = Math.floor(index / d);
  const inWhole = (index % d) + 1;
  return `Part ${inWhole} sur ${d}${wholes > 1 ? `, dans la figure n° ${whole + 1}` : ''} : ${on ? 'coloriée' : 'blanche'}`;
};

/** La bande : un rectangle coupé en parts égales, que l'on colorie d'un clic. */
export function BandParts({ d, wholes, colored, onToggle }: PartsProps) {
  const roving = useRoving(d * wholes);
  return (
    <div role="group" aria-label={`Bande coupée en ${d} parts${wholes > 1 ? `, ${wholes} bandes` : ''}`} className="flex flex-col gap-3">
      {Array.from({ length: wholes }, (_, w) => (
        <div key={w} className="fraction-ruban grid overflow-hidden rounded-card border-[3px] border-ink" style={{ gridTemplateColumns: `repeat(${d}, minmax(0,1fr))` }}>
          {Array.from({ length: d }, (_, k) => {
            const index = w * d + k;
            const on = colored.has(index);
            return (
              <button
                key={index}
                ref={roving.setRef(index)}
                type="button"
                aria-pressed={on}
                aria-label={partLabel(index, d, wholes, on)}
                tabIndex={roving.tabIndexFor(index)}
                onFocus={roving.onFocus(index)}
                onKeyDown={roving.onKeyDown(index)}
                onClick={() => onToggle(index)}
                className={cn(
                  'h-16 min-w-0 flex-1 cursor-pointer border-r-2 border-ink/70 outline-none transition-colors last:border-r-0 sm:h-20',
                  on ? 'bg-accent hover:bg-accent-deep' : 'bg-raised hover:bg-accent-soft',
                  'focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-wax'
                )}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function sector(cx: number, cy: number, r: number, i: number, d: number): string {
  const a0 = -Math.PI / 2 + (i / d) * 2 * Math.PI;
  const a1 = -Math.PI / 2 + ((i + 1) / d) * 2 * Math.PI;
  const [x0, y0] = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)];
  const [x1, y1] = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

/** Le disque : un cercle coupé en parts égales (des « parts de gâteau »), que l'on colorie d'un clic. */
export function DiskParts({ d, wholes, colored, onToggle }: PartsProps) {
  const roving = useRoving(d * wholes);
  return (
    <div role="group" aria-label={`Disque coupé en ${d} parts${wholes > 1 ? `, ${wholes} disques` : ''}`} className="flex flex-wrap items-center justify-center gap-4">
      {Array.from({ length: wholes }, (_, w) => (
        <svg key={w} viewBox="0 0 200 200" className="fraction-assiette h-auto w-full max-w-[13rem]">
          <circle cx="100" cy="100" r="98" fill="var(--assiette)" stroke="var(--bord-assiette)" strokeWidth="2" />
          <image href="/illustrations/gouache-v1/atelier-tarte.webp" x="8" y="8" width="184" height="184" preserveAspectRatio="none" aria-hidden="true" />
          {Array.from({ length: d }, (_, k) => {
            const index = w * d + k;
            const on = colored.has(index);
            return (
              <path
                key={index}
                ref={roving.setRef(index)}
                role="button"
                aria-pressed={on}
                aria-label={partLabel(index, d, wholes, on)}
                tabIndex={roving.tabIndexFor(index)}
                onFocus={roving.onFocus(index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onToggle(index);
                    return;
                  }
                  roving.onKeyDown(index)(event);
                }}
                onClick={() => onToggle(index)}
                d={sector(100, 100, 92, k, d)}
                fill="var(--assiette)"
                fillOpacity={on ? 0 : 1}
                stroke="var(--bord-assiette)"
                strokeWidth={2}
                strokeLinejoin="round"
                className="cursor-pointer outline-none focus-visible:[stroke-width:8px] focus-visible:[stroke:var(--c-wax)]"
              />
            );
          })}
        </svg>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Bandes alignées                                                            */
/* ------------------------------------------------------------------------- */

const BAND_FILL = { ruban: 'color-mix(in srgb, var(--c-kelp) 46%, var(--c-surface))', accent: 'var(--c-accent)', lilac: 'var(--c-lilac)', kelp: 'var(--c-kelp)' } as const;

/**
 * Une bande en lecture seule : `d` parts par tout, `n` parts coloriées depuis la gauche, sur `total` touts.
 * Toutes les bandes ont la même largeur : deux bandes l'une sous l'autre sont alignées au pixel.
 */
export function FractionBand({
  d,
  n,
  total = 1,
  previousDenominator,
  tone = 'accent',
  label,
  className,
}: {
  d: number;
  n: number;
  total?: number;
  previousDenominator?: number;
  tone?: keyof typeof BAND_FILL;
  label: string;
  className?: string;
}) {
  const calm = useCalmMotion();
  const parts = d * total;
  // Les anciennes séparations restent en place. Seuls les traits ajoutés ou retirés bougent.
  const before = (previousDenominator ?? d) * total;
  const divisions = Math.max(parts, before);
  const lines = Array.from({ length: divisions - 1 }, (_, i) => i + 1);
  return (
    <svg viewBox="0 0 1000 64" preserveAspectRatio="none" role="img" aria-label={label} className={cn('block h-14 w-full', className)}>
      <rect x={0} y={0} width={1000} height={64} fill="var(--c-raised)" />
      <rect x={0} y={0} height={64} width={(1000 * n) / parts} fill={BAND_FILL[tone]} style={{ transition: calm ? 'none' : 'width 450ms ease' }} />
      {lines.map(i => {
        const kept = (i * parts) % divisions === 0;
        const existed = (i * before) % divisions === 0;
        if (!kept && (!existed || calm)) return null;
        const wholeEdge = (i * total) % divisions === 0;
        return <line key={i} x1={1000 * i / divisions} x2={1000 * i / divisions}
          y1={0} y2={64} stroke="var(--c-ink)" vectorEffect="non-scaling-stroke"
          strokeWidth={wholeEdge ? 4 : previousDenominator && !existed ? 1.4 : 2}
          strokeOpacity={wholeEdge ? 1 : .75}
          className={calm || kept === existed ? undefined : kept ? 'fraction-nouvelle-coupe' : 'fraction-coupe-effacee'} />;
      })}
      <rect x={0} y={0} width={1000} height={64} fill="none" stroke="var(--c-ink)" strokeWidth={4} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
