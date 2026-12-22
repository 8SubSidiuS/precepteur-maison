'use client';
import { useState } from 'react';
import type { HardwareProgram } from '@/engines/hardware';
import { Button } from '@/ui/kit';
import { CONTROL } from '@/ui/programming/BlockEditor';
import { LIGHT_PRESETS } from './HardwareSimulationView';
import { LedMatrix } from './LedMatrix';

export function HardwareEditor({ program, onChange }: { program: HardwareProgram; onChange: (program: HardwareProgram) => void }) {
  const [branch, setBranch] = useState<'onPattern' | 'offPattern'>('onPattern');
  const pattern = program.mode === 'display' ? program.pattern : program[branch];
  const setPattern = (next: string) => onChange(program.mode === 'display' ? { ...program, pattern: next } : { ...program, [branch]: next });
  return <section className="space-y-3 rounded-card border border-line bg-raised p-4">
    <h2 className="sr-only">Mon programme lumineux</h2>
    <p>{program.mode === 'display'
      ? 'Touche une case pour allumer ou éteindre sa lumière. Puis teste ton dessin à l’écran.'
      : program.mode === 'button'
        ? 'Prépare deux dessins. Le premier apparaît quand tu appuies sur le bouton. Le second apparaît quand tu le relâches.'
        : 'Prépare deux dessins. Choisis ensuite un seuil : c’est le nombre que la lumière doit atteindre. À partir de ce nombre, tu vois le premier dessin. En dessous, tu vois le second.'}</p>
    <div className={program.mode === 'display' ? 'space-y-2.5' : 'grid grid-cols-1 items-start gap-5 lg:grid-cols-2'}>
      {program.mode !== 'display' && <div className="space-y-3">
        {program.mode === 'button' && (
          <label className="block text-sm font-medium">
            1. Quel bouton veux-tu utiliser ?
            <select className={CONTROL} value={program.button} onChange={e => onChange({ ...program, button: e.target.value as 'A' | 'B' })}>
              <option value="A">Bouton A (à gauche)</option>
              <option value="B">Bouton B (à droite)</option>
            </select>
          </label>
        )}
        {program.mode === 'light-threshold' && (
          <div className="space-y-2.5 rounded-xl border border-line bg-surface p-3.5">
            <p className="text-sm font-semibold text-ink">1. Choisis le seuil qui déclenche le 1er dessin</p>
            <div role="group" aria-label="Paliers pour le seuil de lumière" className="flex flex-wrap gap-2">
              {LIGHT_PRESETS.map(preset => (
                <Button key={preset.value} size="sm" variant={program.threshold === preset.value ? 'primary' : 'secondary'}
                  aria-pressed={program.threshold === preset.value} onClick={() => onChange({ ...program, threshold: preset.value })}>
                  {preset.label}
                </Button>
              ))}
            </div>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-ink">Seuil de lumière : {program.threshold} sur 255</span>
              <input type="range" aria-label="Seuil de lumière, de 0 à 255" min={0} max={255} step={1}
                value={program.threshold}
                className="tap block min-h-11 w-full cursor-pointer accent-accent"
                onChange={e => onChange({ ...program, threshold: Number(e.target.value) })} />
            </label>
            <p className="text-xs text-ink-soft">0 = nuit noire · 255 = plein soleil. Si tu fais de l’ombre avec ta main, ce nombre baisse.</p>
          </div>
        )}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">2. Choisis quel dessin tu modifies</p>
          <div role="group" aria-label="Image à modifier" className="flex flex-wrap gap-2">
            <Button size="sm" variant={branch === 'onPattern' ? 'primary' : 'secondary'} aria-pressed={branch === 'onPattern'} onClick={() => setBranch('onPattern')}>
              1er dessin · si {program.mode === 'button' ? `le bouton ${program.button} est appuyé` : `la lumière atteint ${program.threshold}`}
            </Button>
            <Button size="sm" variant={branch === 'offPattern' ? 'primary' : 'secondary'} aria-pressed={branch === 'offPattern'} onClick={() => setBranch('offPattern')}>
              2e dessin · sinon
            </Button>
          </div>
        </div>
      </div>}
      <div className="space-y-2.5">
        <LedMatrix label={program.mode === 'display' ? 'Mon affichage' : branch === 'onPattern' ? '1er dessin' : '2e dessin'} pattern={pattern} onChange={setPattern} />
        <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => setPattern('1'.repeat(25))}>Tout allumer</Button><Button size="sm" onClick={() => setPattern('0'.repeat(25))}>Tout éteindre</Button></div>
      </div>
    </div>
    {program.mode !== 'display' && <details className="child-options">
      <summary>Comment la carte change-t-elle de dessin ?</summary>
      <p>Dix fois par seconde, la carte {program.mode === 'button' ? 'vérifie si tu appuies sur le bouton' : 'mesure la lumière'} pour choisir le dessin à afficher.</p>
    </details>}
  </section>;
}
