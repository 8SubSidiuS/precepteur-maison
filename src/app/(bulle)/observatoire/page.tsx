'use client';
import {isUranianMoon} from '@/engines/cosmos/renderer/uranianSites';
import { isMartianMoon } from '@/engines/cosmos/renderer/martianSites';
import {isSaturnMoon} from '@/engines/cosmos/renderer/saturnSites';

/**
 * Page de l'Observatoire cosmique (`/observatoire`, groupe `(bulle)` protégé par `ChildGate`).
 *
 * Lit les paramètres `?depuis=`, `?mode=`, `?atelier=` et `?scene=` à l'intérieur d'un `<Suspense>`
 * (requis par Next.js App Router pour préserver le rendu statique de la coque) et délègue tout le
 * cycle de vie à `ObservatoireView`.
 */

import { halleyDayParam } from '@/engines/cosmos/labs/comet';
import {isDustId} from '@/engines/cosmos/renderer/localDust';
import { isSpacecraft } from '@/engines/cosmos/physics/webb';
import {isProxima} from '@/engines/cosmos/physics/proxima';
import { isTrappist } from '@/engines/cosmos/physics/trappist';
import { Suspense, useEffect } from 'react';
import { LocalSky } from '@/ui/cosmos/LocalSky';
import { PlanetVoyage } from '@/ui/cosmos/voyage/PlanetVoyage';
import { useSearchParams } from 'next/navigation';
import { ObservatoryMenuRouter } from '@/ui/cosmos/ObservatoryNavigation';
import { ObservatoryCompanion } from '@/ui/cosmos/useSceneObservation';
import { ObservatoireView } from '@/ui/cosmos/ObservatoireView';
import { GalaxyObservatory } from '@/ui/cosmos/galaxies/GalaxyObservatory';
import { resolveGalaxyTopic } from '@/ui/cosmos/galaxies/topics';
import { SolarObservatory } from '@/ui/cosmos/solar/SolarObservatory';
import { resolveSolarTopic } from '@/ui/cosmos/solar/topics';

function ObservatoirePageInner() {
  const searchParams = useSearchParams();
  const origin = searchParams.get('depuis');
  const mode = searchParams.get('mode');
  const atelier = searchParams.get('atelier');
  const scene = searchParams.get('scene');
  const oldLunation = (!mode || mode === 'libre') && !atelier && scene === 'lunation-2026-05';
  useEffect(() => {
    if (!oldLunation) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('scene');
    window.history.replaceState(null, '', url);
  }, [oldLunation]);
  if (oldLunation || ((!mode || mode === 'libre') && !atelier && (!scene || scene === 'ciel-local')))
    return <LocalSky entryOrigin={origin} />;
  if (mode !== 'guide' && scene === 'vol-planetaire') {
    const pilot = searchParams.get('pilotage');
    return <PlanetVoyage saturnBand={searchParams.get('filtre-saturne')==='indice'?'indice':searchParams.get('filtre-saturne')==='727'?'727':'visible'} neptuneBand={searchParams.get('filtre-neptune')==='889'?'889':'visible'} venusBand={searchParams.get('filtre-venus') === '365' ? 'uv365' : 'visible'} halleyEntry={pilot==='halley' ? {day:halleyDayParam(searchParams.get('jour-halley')),earth:searchParams.get('poste')==='terre'} : undefined} requestedPilot={pilot==='io' || pilot==='ganymede' || pilot==='callisto' || pilot==='europa' || pilot==='moon' || pilot==='cassini-lunes' || pilot==='voyager-uranus' || pilot==='tvashtar' || pilot==='relief-terre' || pilot==='relief-pluton' || pilot==='relief-charon' || pilot==='radar-titan' || pilot==='radar-venus' || isUranianMoon(pilot) || pilot==='triton' || isMartianMoon(pilot) || isSaturnMoon(pilot) || pilot==='nuages-saturne' || pilot==='nuages-neptune' || pilot==='nuages-venus' || pilot==='raditladi' || pilot === 'olympus' || pilot === 'tempete' || pilot === 'halley' || pilot === 'pleiades' || pilot === 's2' || pilot === 'sgr-a' || pilot === 'himalaya' || pilot === 'disque-galactique' || pilot === 'gaia' || pilot === 'anneaux' || pilot === 'orbite' || isDustId(pilot) || isSpacecraft(pilot) || isTrappist(pilot) || isProxima(pilot) ? pilot : pilot === '1'} requestedSite={searchParams.get('site')} requestedMoon={searchParams.get('satellite')} origin={origin} requestedPlanet={searchParams.get('astre') ?? searchParams.get('planete')} date={searchParams.get('date')} />;
  }
  const galaxy = resolveGalaxyTopic(mode, atelier, scene);
  if (galaxy) return <GalaxyObservatory entryOrigin={origin} topic={galaxy.topic} guided={galaxy.guided} />;
  const solar = resolveSolarTopic(mode, atelier, scene);
  if (solar) return <SolarObservatory entryOrigin={origin} topic={solar.topic} guided={solar.guided} requestedPlanet={searchParams.get('planete')} />;

  // Les scènes et ateliers datés conservent leur point de départ ou leur progression.
  const initialPanelMode =
    mode === 'guide'
      ? 'guided'
      : mode === 'libre'
        ? 'free'
        : atelier
          ? 'guided'
          : scene || !origin
            ? 'free'
            : undefined;

  return (
    <ObservatoireView
      entryOriginParam={origin}
      initialPanelMode={initialPanelMode}
      initialAtelierParam={atelier}
      initialSceneParam={scene}
    />
  );
}

export default function ObservatoirePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-6 text-center text-ink-soft">
          Préparation de l’Observatoire cosmique…
        </div>
      }
    >
      <ObservatoryMenuRouter><ObservatoryCompanion><ObservatoirePageInner /></ObservatoryCompanion></ObservatoryMenuRouter>
    </Suspense>
  );
}
