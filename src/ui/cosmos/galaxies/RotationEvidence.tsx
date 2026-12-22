import { KPC_METERS, spiralCircularSpeedMps } from '@/engines/cosmos/galaxies/rotation';
import { KM_TO_M } from '@/engines/cosmos/physics/constants';
import { ComparedLengths } from '../ComparedLengths';
import { GasOrbitGraphic, GAS_TRAVEL_MAX_MYR } from './GasOrbit';

// Même orbite et même durée dans les deux simulations. Aucun relevé de télescope.
export function orbitalSpeed(radius: number, halo: boolean) {
  return spiralCircularSpeedMps(radius * KPC_METERS, { halo: halo ? 1 : 0 }) / KM_TO_M;
}

export function RotationEvidence({ halo, years, radius = 30 }: { halo: boolean; years: number; radius?: number }) {
  const reference = orbitalSpeed(radius, false);
  const model = orbitalSpeed(radius, halo);
  return <div className="rotation-evidence">
    <GasOrbitGraphic radius={radius} model={model} reference={reference} years={years} measured={false}/>
    <ComparedLengths caption="Vitesse sur la même orbite" maximum={300} unit="km/s" readings={[
      {label: '○ Sans halo', value: reference, display: Math.round(reference) + ' km/s'},
      {label: halo ? '● Avec halo' : '● Ton essai sans halo', value: model, display: Math.round(model) + ' km/s'},
    ]}/>
  </div>;
}

export function RotationDiscovery({after}: {after: boolean}) {
  return <RotationEvidence halo={after} years={GAS_TRAVEL_MAX_MYR}/>;
}
