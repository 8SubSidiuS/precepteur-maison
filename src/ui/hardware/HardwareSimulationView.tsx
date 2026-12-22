'use client';
import { simulateHardware, type HardwareInputs, type HardwareProgram } from '@/engines/hardware';
import { Button } from '@/ui/kit';
import { LedMatrix } from './LedMatrix';

export const LIGHT_PRESETS = [
  { value: 0, label: 'Nuit noire (0)' },
  { value: 60, label: 'Ombre (60)' },
  { value: 140, label: 'Pièce éclairée (140)' },
  { value: 255, label: 'Plein soleil (255)' },
] as const;

export function HardwareSimulationView({ program, inputs, onChange, onSave }: { program: HardwareProgram; inputs: HardwareInputs; onChange: (inputs: HardwareInputs) => void; onSave: () => void }) {
  const result = simulateHardware(program, inputs);
  return <section className="space-y-4 rounded-card border border-line bg-surface p-4 sm:p-5">
    <div className="space-y-1">
      <h2 className="font-display text-xl">J’essaie en simulation</h2>
      <p className="text-sm text-ink-soft">{program.mode === 'display' ? 'Voici ce que la carte affichera.' : program.mode === 'button' ? 'Appuie sur le bouton et regarde le dessin changer.' : 'Change la lumière et regarde le dessin changer.'}</p>
    </div>
    <div className={program.mode === 'display' ? 'space-y-3' : 'grid grid-cols-1 items-start gap-5 lg:grid-cols-2'}>
      {program.mode === 'button' && <div className="space-y-3 rounded-xl border border-line bg-raised p-4">
        <p className="text-sm font-semibold text-ink">1. Appuie ou relâche un bouton</p>
        <div className="flex flex-wrap gap-2">{(['A', 'B'] as const).map(button => {
          const key = button === 'A' ? 'buttonA' : 'buttonB';
          return <Button className="hp-poussoir" key={button} aria-pressed={inputs[key]} onClick={() => onChange({ ...inputs, [key]: !inputs[key] })}>Bouton {button} : {inputs[key] ? 'appuyé' : 'relâché'}</Button>;
        })}</div>
      </div>}
      {program.mode === 'light-threshold' && <div className="space-y-3 rounded-xl border border-line bg-raised p-4">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-ink">1. Choisis un éclairage ou déplace le curseur</p>
          <div role="group" aria-label="Paliers de lumière" className="flex flex-wrap gap-2 pt-1">
            {LIGHT_PRESETS.map(preset => (
              <Button key={preset.value} size="sm" variant={inputs.light === preset.value ? 'primary' : 'secondary'}
                aria-pressed={inputs.light === preset.value} onClick={() => onChange({ ...inputs, light: preset.value })}>
                {preset.label}
              </Button>
            ))}
            <Button size="sm" variant={inputs.light === null ? 'soft' : 'ghost'}
              aria-pressed={inputs.light === null} onClick={() => onChange({ ...inputs, light: null })}>
              Pas de mesure
            </Button>
          </div>
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">
            Lumière simulée {inputs.light == null ? '(pas encore choisie)' : `· ${inputs.light} sur 255`}
          </span>
          <input type="range" aria-label="Lumière simulée" min={0} max={255} step={1}
            value={inputs.light ?? program.threshold}
            className="tap block min-h-11 w-full cursor-pointer accent-accent"
            onChange={e => onChange({ ...inputs, light: Number(e.target.value) })} />
        </label>
        <figure className="space-y-1.5 pt-1">
          <figcaption className="flex flex-wrap justify-between gap-2 text-sm">
            <span>{inputs.light == null ? 'Aucune mesure reçue' : `Lumière choisie : ${inputs.light} / 255`}</span>
            <strong>Ton seuil : {program.threshold}</strong>
          </figcaption>
          <div className="hp-photometre" aria-hidden="true">
            {inputs.light != null && <span className="hp-lecture" style={{ left: `${inputs.light / 255 * 100}%` }} />}
            <i style={{ left: `${program.threshold / 255 * 100}%` }} />
          </div>
          <div aria-hidden="true" className="flex flex-wrap justify-between gap-1 px-1 text-xs text-ink-soft">
            <span>0 · Nuit noire</span>
            <span>Sous {program.threshold} : 2e dessin · Dès {program.threshold} : 1er dessin</span>
            <span>255 · Plein soleil</span>
          </div>
        </figure>
      </div>}
      <div className="space-y-3">
        {result.valid ? <>
          <LedMatrix pattern={result.value.pattern} label="Résultat simulé" />
          <p className="text-sm">
            {program.mode === 'display' || result.value.condition === null
              ? 'La carte affiche directement ton dessin.'
              : program.mode === 'button'
                ? `Bouton ${program.button} ${result.value.condition ? 'appuyé : le 1er dessin s’allume.' : 'relâché : le 2e dessin s’allume.'}`
                : `La lumière (${inputs.light}) ${result.value.condition ? `atteint ou dépasse ton seuil (${program.threshold}) : le 1er dessin s’allume.` : `reste sous ton seuil (${program.threshold}) : le 2e dessin s’allume.`}`}
          </p>
        </> : <p role="alert">{result.error.message}</p>}
        <Button variant="primary" disabled={!result.valid} onClick={onSave}>Garder cet essai simulé</Button>
      </div>
    </div>
    <p className="text-xs text-ink-soft">Ici, c’est l’écran qui imite la carte.{program.mode === 'light-threshold' && ' Sur la vraie carte, la lumière mesurée change un peu tout le temps. Et « Pas de mesure » ne veut pas dire zéro.'}</p>
  </section>;
}
