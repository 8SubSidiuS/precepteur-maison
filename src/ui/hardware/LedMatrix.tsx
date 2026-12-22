'use client';

export function LedMatrix({ pattern, label, onChange }: { pattern: string; label: string; onChange?: (pattern: string) => void }) {
  const lit = [...pattern].filter(value => value === '1').length;
  return <div className="space-y-2">
    <p className="text-sm font-medium">{label} · {lit} {lit > 1 ? 'lumières allumées' : 'lumière allumée'} sur 25</p>
    <div className="hp-circuit-cadre">
      <div aria-hidden="true" className="flex items-center justify-between px-4 text-xs text-ink-soft">
        <span>← Bouton A</span>
        <span className="font-semibold text-ink">Haut de la carte</span>
        <span>Bouton B →</span>
      </div>
      <div aria-hidden="true" className="grid max-w-[18rem] grid-cols-5 px-4 text-center text-[0.7rem] font-semibold text-ink-soft">
        {[1, 2, 3, 4, 5].map(col => <span key={col}>C{col}</span>)}
      </div>
      <div className="flex items-center gap-1.5">
        <div aria-hidden="true" className="grid h-full content-around py-4 text-[0.7rem] font-semibold text-ink-soft">
          {[1, 2, 3, 4, 5].map(row => <span key={row}>L{row}</span>)}
        </div>
        <div className="hp-circuit" role="group" aria-label={label}>
          {[...pattern].map((value, index) => {
            const position = `ligne ${Math.floor(index / 5) + 1}, colonne ${index % 5 + 1}`;
            const allumee = value === '1';
            return onChange ? <button type="button" key={index} aria-label={`${label}, ${position}`}
              aria-pressed={allumee} data-allumee={allumee} className="hp-diode min-h-11"
              onClick={() => onChange(pattern.slice(0, index) + (allumee ? '0' : '1') + pattern.slice(index + 1))}>
              {allumee ? '●' : '·'}
            </button> : <span key={index} data-allumee={allumee} className="hp-diode"
              aria-label={`${position} : ${allumee ? 'allumée' : 'éteinte'}`}>{allumee ? '●' : '·'}</span>;
          })}
        </div>
      </div>
    </div>
  </div>;
}
