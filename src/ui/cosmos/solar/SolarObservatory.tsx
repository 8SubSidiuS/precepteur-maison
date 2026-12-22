'use client';

import { modelHref } from '../modelTopics';
import { ModelObservatory } from '../ModelObservatory';
import { resolveObservatoireOrigin } from '../entryOrigin';
import { CometsExperience } from './CometStory';
import { CometDiscovery } from './CometPassage';
import { OrbitsLab, OrbitDiscovery } from './OrbitsLab';
import { SeasonsExperience } from './SeasonStory';
import { SeasonDiscovery } from './SeasonViews';
import { SolarCatalog, SolarCatalogPortrait } from './SolarCatalog';
import { TimeZonesLab, ClockDiscovery } from './TimeZonesLab';
import { SunsetLab } from './SunsetLab';
import { TidesLab, TideDiscovery } from './TidesLab';
import { SOLAR_GUIDES } from './guide';
import { solarHref, SOLAR_TOPICS, SOLAR_WORKSHOPS, type SolarTopic } from './topics';

import { SunsetDiscovery } from './CloudLight';
const graphics = { marees: TideDiscovery, saisons: SeasonDiscovery, cometes: CometDiscovery, orbites: OrbitDiscovery, crepuscule: SunsetDiscovery, 'fuseaux-horaires': ClockDiscovery };

const portraits = { crepuscule: 'earth', 'fuseaux-horaires': 'earth', marees: 'moon', saisons: 'earth', cometes: 'halley', orbites: 'earth', 'systeme-solaire': 'saturn' } as const;
const LABS = { crepuscule: SunsetLab, 'fuseaux-horaires': TimeZonesLab, marees: TidesLab, cometes: CometsExperience, saisons: SeasonsExperience, orbites: OrbitsLab };
export function SolarObservatory({ entryOrigin, topic, guided, requestedPlanet }: { entryOrigin: string | null; topic: SolarTopic; guided: boolean; requestedPlanet?: string | null }) {
  const nav = resolveObservatoireOrigin(entryOrigin);
  return <ModelObservatory home="systeme-solaire" subject={portraits[topic]} navigation={nav} guided={guided} topic={topic === 'systeme-solaire' ? null : topic}
    indexTitle={guided ? 'Ateliers du Système solaire' : 'Le Système solaire'}
    indexLinkTitle={guided ? 'Tous les ateliers solaires' : 'Catalogue du Système solaire'}
    titles={guided ? SOLAR_WORKSHOPS : SOLAR_TOPICS} guides={SOLAR_GUIDES} labs={LABS} graphics={graphics} baseKey="cosmos/solaire/v1" catalog={<SolarCatalog />}
    catalogPortrait={<SolarCatalogPortrait voyageHref={modelHref(nav.origin, 'vol-planetaire')} requestedPlanet={requestedPlanet} guideHref={solarHref(nav.origin, 'systeme-solaire', true)} />}
    href={(id, mode) => solarHref(nav.origin, id ?? 'systeme-solaire', mode)}
  />;
}
