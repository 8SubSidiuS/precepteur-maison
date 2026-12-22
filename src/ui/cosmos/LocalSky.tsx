'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { currentLunation, lunationStartDay } from '@/engines/cosmos/physics/currentLunation';
import { createCosmosWorld } from '@/engines/cosmos/physics/world';
import { getLunationPrincipalPhases, sampleLunarOrbitGeocentric } from '@/engines/cosmos/physics/ephemeris';
import { craterMorning } from '@/engines/cosmos/physics/lunarLandmark';
import type { ObserverSite } from '@/engines/cosmos/types';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { FocusShell } from '@/ui/shell/FocusShell';
import { CityPicker } from './CityPicker';
import { LunationDiscovery } from './LunationDiscovery';
import { ObservatoryNavigation } from './ObservatoryNavigation';
import { LunarOrbitalDiagram2D } from './LunarDiagram2D';
import { OrbitalMap } from './OrbitalMap';
import { SkyQuestions } from './SkyQuestions';
import { resolveObservatoireOrigin } from './entryOrigin';
import { useDeviceClock, useLocalObserver } from './localObserver';
import { modelHref } from './modelTopics';
import { firstOrdinalFr } from './formatTime';

function MoonNow({ now, site, clockZone, origin }: { now: number; site: ObserverSite; clockZone?: string; origin: ReturnType<typeof resolveObservatoireOrigin>['origin'] }) {
  const [selection, select] = useState<number | null>(null);
  const [replay, resetFilm] = useState(0);
  const [anchor, setAnchor] = useState<number | null>(null);
  const instant = selection ?? now;
  const anchorTime = anchor ?? now;
  const start = useMemo(() => lunationStartDay(anchorTime), [anchorTime]);
  const dataset = useMemo(() => currentLunation(start), [start]);
  const orbit = useMemo(() => sampleLunarOrbitGeocentric(dataset, 192).pointsM, [dataset]);
  const phases = useMemo(() => getLunationPrincipalPhases(dataset), [dataset]);
  const shortcuts = useMemo(() => phases.list.map(ev => ({
    id: ev.phaseKey, phaseKey: ev.phaseKey, label: ev.labelFr, utcIso: ev.utcIso,
  })), [phases]);
  // The engine stays on the same lunation while the child runs or scrubs the film.
  const [world] = useState(() => createCosmosWorld({ dataset, initialSite: site, initialUtcIso: new Date(instant).toISOString() }));
  const [snapshot, setSnapshot] = useState(() => world.getSnapshot());
  useEffect(() => {
    const iso = new Date(instant).toISOString();
    if (world.getSnapshot().meta.datasetId !== dataset.datasetId)
      world.setDataset(dataset, { initialSite: site, initialUtcIso: iso });
    else {
      const previous = world.getSnapshot().meta.site;
      if (previous.id !== site.id || previous.timeZone !== site.timeZone || previous.latitudeDeg !== site.latitudeDeg || previous.longitudeDeg !== site.longitudeDeg)
        world.setObserverSite(site);
      if (world.getSnapshot().meta.instantUtcIso !== iso) world.setInstantUtcIso(iso);
    }
    setSnapshot(world.getSnapshot());
  }, [world, dataset, site, instant]);
  function move(iso: string) {
    setAnchor(previous => previous ?? now);
    select(Date.parse(iso));
  }
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <time dateTime={new Date(instant).toISOString()}>{firstOrdinalFr(new Intl.DateTimeFormat('fr-FR', {
        timeZone: clockZone, dateStyle: 'full', timeStyle: 'short',
      }).format(instant))}</time>
      {selection !== null && <button className="tap underline" onClick={() => { select(null); setAnchor(null); resetFilm(n => n + 1); }}>Revenir à maintenant</button>}
    </div>
    <LunationDiscovery key={start + '/' + replay} live={selection === null} snapshot={snapshot} phases={shortcuts} cycleEnd={phases.nextNewMoon?.utcIso}
      morningDate={() => craterMorning(dataset, site, phases.newMoon.tdbSec, phases.fullMoon.tdbSec)}
      onFilmDate={move} onDate={move} />
    <details className="rounded-card border border-line p-3">
      <summary className="tap min-h-11 flex cursor-pointer items-center font-semibold">Voir la Terre et la Lune à cet instant</summary>
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <LunarOrbitalDiagram2D snapshot={snapshot} selectedScale="earth-moon" compact />
        <OrbitalMap snapshot={snapshot} orbit={orbit} />
      </div>
    </details>
    <SkyQuestions origin={origin} current="ciel-local" earth={{ instant, city: site.id }} />
    <Link className="tap underline" href={modelHref(origin, 'lunation-2026-05')}>Phases de la Lune en mai et juin 2026 : la carte et les réglages</Link>
  </>;
}

export function LocalSky({ entryOrigin }: { entryOrigin: string | null }) {
  const nav = resolveObservatoireOrigin(entryOrigin);
  const local = useLocalObserver(true);
  const now = useDeviceClock();
  const child = useFamilyStore(s => s.activeProfileId);
  return <FocusShell exitHref={nav.exitHref} exitLabel={nav.exitLabel} showRemote={false} className="max-w-6xl pt-3"
    title={<ObservatoryNavigation origin={nav.origin} here="ciel-local" guided={false} />}>
    <div className="flex flex-col gap-3">
      <CityPicker label="Ma ville" site={local.site} locationNote={local.note} onSelect={local.choose} onDetect={local.detect} />
      {now !== null && <MoonNow key={child} now={now} site={local.site} clockZone={local.clockZone} origin={nav.origin} />}
    </div>
  </FocusShell>;
}
