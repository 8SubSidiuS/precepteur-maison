'use client';

import { useToolDraft } from '@/ui/outils/useToolDraft';
import { GAS_TRAVEL_MAX_MYR } from './GasOrbit';
import { RotationEvidence } from './RotationEvidence';

const first = { halo: false, years: 200, radius: 30 };
function isTrial(value: unknown): value is typeof first {
  const v = value as Partial<typeof first> | null;
  return !!v && typeof v.halo === 'boolean' && (v.radius === 20 || v.radius === 30)
    && typeof v.years === 'number' && Number.isInteger(v.years) && v.years >= 0 && v.years <= GAS_TRAVEL_MAX_MYR;
}

export function RotationExperience({ guided, exercise, onManipulate }: {
  guided?: boolean; exercise?: boolean; onManipulate?: () => void;
}) {
  const key = guided ? 'cosmos/galaxies/v1/matiere-noire/guide/' + (exercise ? 'comparaison' : 'pratique')
    : 'cosmos/galaxies/spirale/libre';
  const [trial, setTrial] = useToolDraft(key, first, isTrial);
  const { halo, years, radius } = trial;
  function change(patch: Partial<typeof first>) {
    setTrial(old => ({ ...old, ...patch }));
    if (patch.halo !== undefined && patch.halo !== halo) onManipulate?.();
  }
  return <section className="sky-manipulation rotation-story" aria-label="Simulation de la rotation">
    <h2>Pourquoi le gaz tourne-t-il si vite ?</h2>
    <p>Dans cette galaxie simulée, le cercle doré avance sous l’effet des étoiles et du gaz.
      Ajoute une boule de matière invisible, le halo, au calcul du point turquoise.</p>
    <div className="mx-auto w-full max-w-xl">
      <RotationEvidence {...trial}/>
      <div className="rotation-stops" role="group" aria-label="Comparer les deux calculs">
        <button type="button" aria-pressed={!halo} onClick={() => change({ halo: false })}>Sans halo</button>
        <button type="button" aria-pressed={halo} onClick={() => change({ halo: true })}>Avec halo</button>
      </div>
    </div>
    <p role="status">{!years ? 'Les deux repères sont au départ. Avance le temps.'
      : halo ? 'Le point turquoise prend de l’avance. Le halo attire le gaz plus fort. Pour rester sur le même cercle, il doit aller plus vite.'
      : 'Les deux repères se superposent. Choisis « Avec halo » et compare les deux vitesses.'}</p>
    <label className="grid gap-1">Temps écoulé · {years} millions d’années
      <input className="min-h-11 w-full" type="range" min="0" max={GAS_TRAVEL_MAX_MYR} step="10"
        value={years} onChange={event => change({years: event.currentTarget.valueAsNumber})}/>
    </label>
    {!guided && <details>
      <summary className="tap cursor-pointer">Et plus près du centre ?</summary>
      <div className="rotation-stops">
        <button type="button" aria-pressed={radius === 20} onClick={() => change({radius:20})}>Plus près</button>
        <button type="button" aria-pressed={radius === 30} onClick={() => change({radius:30})}>Plus loin</button>
      </div>
      <p>Ces vitesses viennent d’un modèle. Pour le tester, les astronomes comparent leurs calculs à des mesures faites au télescope.</p>
    </details>}
  </section>;
}
