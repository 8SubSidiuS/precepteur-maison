'use client';

import { ModelObservatory } from '../ModelObservatory';
import Link from 'next/link';
import { ObservatoryPortrait } from '../ObservatoryPortrait';
import { resolveObservatoireOrigin } from '../entryOrigin';
import { modelHref } from '../modelTopics';
import { GalaxyAtlas } from './Atlas';
import { GALAXY_LABS } from './ExcursionLabs';
import { GALAXY_GUIDES } from './guide';
import { GALAXY_TOPICS, galaxyHref, type GalaxyTopic } from './topics';

import { AndromedaDiscovery } from './GalaxyDiscoveries';
import { RotationDiscovery } from './RotationEvidence';
const graphics = { m31: AndromedaDiscovery, 'matiere-noire': RotationDiscovery };

export function GalaxyObservatory({ entryOrigin, topic, guided }: { entryOrigin: string | null; topic: GalaxyTopic; guided: boolean }) {
  const nav = resolveObservatoireOrigin(entryOrigin);
  return <ModelObservatory home="galaxies" subject="andromeda" navigation={nav} guided={guided} topic={topic === 'galaxies' ? null : topic}
    indexTitle={guided ? 'Ateliers des galaxies' : 'Les galaxies'}
    indexLinkTitle={guided ? 'Ateliers des galaxies' : 'Atlas des galaxies'}
    titles={GALAXY_TOPICS} guides={GALAXY_GUIDES} labs={GALAXY_LABS} graphics={graphics} baseKey="cosmos/galaxies/v1" catalog={<GalaxyAtlas flightHref={modelHref(nav.origin,'vol-planetaire')} />}
    catalogPortrait={<ObservatoryPortrait subject="andromeda" title="Les galaxies">
      <a href="#galaxy-atlas-title">Ouvrir la carte des galaxies</a>
      <Link href={galaxyHref(nav.origin, 'galaxies', true)}>Choisir un atelier guidé</Link>
    </ObservatoryPortrait>}
    href={(id, mode) => galaxyHref(nav.origin, id ?? 'galaxies', mode)}
  />;
}
