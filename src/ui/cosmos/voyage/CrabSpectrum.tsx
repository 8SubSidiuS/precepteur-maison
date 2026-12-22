import type { CrabBand } from '@/engines/cosmos/renderer/crabSurvey';

export function CrabSpectrum({ band, change }: { band: CrabBand; change: (band: CrabBand) => void }) {
  return (
    <label>
      Ce que tu observes{' '}
      <select value={band} onChange={(e) => change(e.target.value as CrabBand)}>
        <option value="optical">Lumière des filaments</option>
        <option value="velocity">Vitesse du gaz</option>
        <option value="approaching">Gaz qui s’approche de la Terre</option>
        <option value="receding">Gaz qui s’éloigne de la Terre</option>
      </select>
    </label>
  );
}
