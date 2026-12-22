'use client';

import { useId, useLayoutEffect } from 'react';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { AU_METERS, KM_TO_M, SECONDS_PER_DAY } from '@/engines/cosmos/physics/constants';
import {
  BELT, BELT_SOURCE, BELT_TRACERS, CERES_ORBIT_SOURCE, DWARF_IDS, GM_SOURCE,
  JUPITER_RESONANCES, JUPITER_RESONANCE_SOURCE, MOON_IDS, PLANET_IDS, PLANET_ORBIT_SOURCE, PLUTO_ORBIT_SOURCE,
  SATELLITE_ORBIT_SOURCE, SHAPE_SOURCE, SOLAR_CATALOG_BASE, SOLAR_CATALOG_VERSION, WORKSHOP_SOLAR_CATALOG,
  beltParticlePosition, circularOrbitalMotion, orbitOf,
} from '@/engines/cosmos/labs/solarCatalog';
import { isPlanetId } from '@/engines/cosmos/labs/planets';
import { deLabel } from '@/ui/text';
import { PlanetGallery } from './PlanetGallery';
import { Planetarium } from './Planetarium';
import { RingSystemView } from './RingSystemView';
import { VenusObservations } from './VenusObservations';
import { formatBodyRadius, formatSolarNumber, formatSpinPeriod, inSolarRange, solarDraftKey, type SolarLabProps } from './solarControls';

const fmt = (value: number, digits = 2) => formatSolarNumber(value, digits);
const bodies = WORKSHOP_SOLAR_CATALOG.bodies;
const articles: Readonly<Record<string, string>> = { sun: 'le Soleil', earth: 'la Terre', moon: 'la Lune' };
const named = (id: string) => articles[id] ?? bodies[id].nameFr;
const catalogGroups = [
  { name: 'Soleil et planètes', ids: ['sun', ...PLANET_IDS] },
  { name: 'Planètes naines', ids: DWARF_IDS },
  { name: 'Lunes', ids: MOON_IDS },
  { name: 'Comète', ids: ['halley'] },
  { name: 'Particules', ids: ['belt', 'saturn-rings', 'uranus-rings'] },
];
// Le catalogue ne décrit pas toutes les lunes : Jupiter et Saturne en ont des dizaines d’autres.
const moonsLabel: Readonly<Record<string, string>> = {
  earth: 'Explorer sa seule lune',
  mars: 'Explorer ses deux lunes',
  jupiter: 'Explorer ses quatre plus grandes lunes',
  saturn: 'Explorer deux de ses lunes',
  neptune: 'Explorer sa plus grande lune',
};
const extraNames: Readonly<Record<string, string>> = {
  belt: 'Ceinture principale d’astéroïdes',
  'saturn-rings': 'Anneaux de Saturne',
  'uranus-rings': 'Anneaux d’Uranus',
};
const allIds = new Set(catalogGroups.flatMap(group => group.ids));
type CatalogDraft = { body: string; elapsedDays: number; beltRadiusAu: number };
const INITIAL: CatalogDraft = { body: 'jupiter', elapsedDays: 0, beltRadiusAu: 2.7 };
const EXERCISE: CatalogDraft = { ...INITIAL, body: 'belt', beltRadiusAu: BELT.outerAU };
function isCatalogDraft(value: unknown): value is CatalogDraft {
  const draft = value as Partial<CatalogDraft> | null;
  return !!draft && typeof draft.body === 'string' && allIds.has(draft.body)
    && inSolarRange(draft.elapsedDays, 0, 3650)
    && inSolarRange(draft.beltRadiusAu, BELT.innerAU, BELT.outerAU);
}

const diagramClass = 'w-full rounded-xl bg-[#111c2f] text-[#e0ebfc]';

function OrbitRuler({ selected }: { selected: string }) {
  const orbit = orbitOf(selected);
  const moons = orbit?.unit === 'km';
  const plottedIds = moons ? MOON_IDS.filter(id => orbitOf(id)?.primaryId === orbit.primaryId) : [...PLANET_IDS, ...DWARF_IDS];
  const maximum = moons ? Math.max(...plottedIds.map(id => orbitOf(id)!.radius)) * 1.14 : 50;
  // Une échelle logarithmique héliocentrique garde les planètes internes séparables.
  const rulerX = (r: number) => 43 + 425 * (moons ? r / maximum : Math.log(r / 0.3) / Math.log(maximum / 0.3));
  const isBelt = selected === 'belt';
  const isRing = selected === 'saturn-rings' || selected === 'uranus-rings';
  const activeBody = isRing ? selected.replace('-rings', '') : selected;
  const ticks = moons ? [0, maximum / 2] : [0.3, 1, 2, 5, 10, 20, 40];
  const plotRow = (i: number) => 18 + (i % 3) * 20;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-semibold">
        {moons ? `Orbites autour ${deLabel(named(orbit.primaryId))}` : 'Les orbites autour du Soleil, de la plus petite à la plus grande'}
      </figcaption>
      <svg viewBox="0 0 510 122" role="img" aria-label={moons ? 'Taille moyenne de l’orbite de chaque lune, en kilomètres' : 'Taille moyenne de l’orbite de chaque planète. Le repère 1 est celui de la Terre. Les grands écarts sont resserrés.'} className={diagramClass}>
        {!moons && <rect x={rulerX(BELT.innerAU)} y="64" width={rulerX(BELT.outerAU) - rulerX(BELT.innerAU)} height="25" fill={isBelt ? '#ffd193' : '#7b603f'} opacity="0.75" />}
        <path d="M43 85h425" stroke="#91a5bc" />
        {ticks.map(tick => (
          <g key={tick} fill="#cbd5e1">
            <path d={`M${rulerX(tick)} 84v7`} stroke="currentColor" />
            <text x={rulerX(tick)} y="108" textAnchor="middle" fontSize="11.5">{fmt(tick, moons ? 0 : 1)}</text>
          </g>
        ))}
        <text x="498" y="108" textAnchor="end" fill="#e2e8f0" fontSize="11.5" fontWeight="600">{moons ? 'km' : 'UA'}</text>
        {plottedIds.map((id, i) => {
          const x = rulerX(orbitOf(id)!.radius);
          const y = plotRow(i);
          const active = id === activeBody;
          return (
            <g key={id} fill={active ? '#ffdb9f' : 'currentColor'}>
              <path d={`M${x} ${y + 5}V82`} stroke={active ? '#ffdb9f' : '#526780'} strokeDasharray={active ? undefined : '2 3'} />
              {active && <circle cx={x} cy="85" r="8.5" fill="none" stroke="#ffdb9f" strokeWidth="2"/>}
              <circle cx={x} cy="85" r={active ? 5 : 3} />
              <text x={x} y={y} textAnchor="middle" fontSize="11.5" fontWeight={active ? 700 : 500} paintOrder="stroke" stroke="#111c2f" strokeWidth="3">{bodies[id].nameFr}</text>
            </g>
          );
        })}
      </svg>
      <p className="text-sm text-ink-soft">
        {moons ? 'Plus le point est à droite, plus l’orbite de cette lune est grande. Ici, la même longueur représente toujours le même nombre de kilomètres.' : 'Lis les nombres sous la ligne. La Terre est au repère 1. À 2, une orbite est deux fois plus grande. Les grands écarts sont resserrés pour faire tenir toutes les planètes. La bande colorée montre où sont les astéroïdes.'}
      </p>
    </figure>
  );
}

function BeltView({ draft, update }: { draft: CatalogDraft; update: (values: Partial<CatalogDraft>) => void }) {
  const diagramId = useId();
  const { speedMPerS, periodSec } = circularOrbitalMotion(draft.beltRadiusAu * AU_METERS);
  const size = 47;
  const cx = 190;
  const cy = 176;
  const jupiterRadius = orbitOf('jupiter')!.radius;
  const [testX, testY] = beltParticlePosition(draft.beltRadiusAu, -0.7, draft.elapsedDays * SECONDS_PER_DAY);
  return (
    <section aria-label="Ceinture principale d’astéroïdes" className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <h3 className="text-base font-semibold">La ceinture principale d’astéroïdes</h3>
      <p className="text-sm text-ink-soft">Entre Mars et Jupiter, de nombreux rochers tournent autour du Soleil : ce sont les astéroïdes. Avance le temps. Compare la vitesse des astéroïdes près des deux bords de la ceinture.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <figure>
          <svg role="img" aria-labelledby={diagramId} viewBox="0 0 380 352" className={diagramClass}>
            <title id={diagramId}>Ceinture principale, orbites autour du Soleil et astéroïde suivi</title>
            <circle cx={cx} cy={cy} r={size * (BELT.innerAU + BELT.outerAU) / 2} fill="none" stroke="#533b32" strokeWidth={size * (BELT.outerAU - BELT.innerAU)} />
            <circle cx={cx} cy={cy} r={size * orbitOf('mars')!.radius} fill="none" stroke="#a26f69" strokeDasharray="4 4" />
            <circle cx={cx} cy={cy} r={size * draft.beltRadiusAu} fill="none" stroke="#ffe8bc" strokeOpacity="0.71" />
            {JUPITER_RESONANCES.map(({ name, au }) => au < BELT.outerAU && <circle key={name} cx={cx} cy={cy} r={size * au} fill="none" stroke="#c69ffc" strokeDasharray="4 3" />)}
            {BELT_TRACERS.map(({ radiusAU, angleRad }, i) => {
              const [x, y] = beltParticlePosition(radiusAU, angleRad, draft.elapsedDays * SECONDS_PER_DAY);
              return <circle key={i} cx={cx + size * x} cy={cy - size * y} r="1.25" fill="#d8a86e" />;
            })}
            <circle cx={cx} cy={cy} r="6" fill="#ffd380" />
            <text x={cx} y={cy + 24} textAnchor="middle" fontSize="13" fill="currentColor">Soleil</text>
            <text x={cx} y={cy - size * orbitOf('mars')!.radius + 15} textAnchor="middle" fontSize="12" fill="#ffc4b5">Orbite de Mars</text>
            <circle cx={cx + size * testX} cy={cy - size * testY} r="10" fill="none" stroke="#fff4d0" strokeWidth="2" />
            <circle cx={cx + size * testX} cy={cy - size * testY} r="5" stroke="#111c2f" strokeWidth="1.5" fill="#ffecd2" />
            <text x="20" y="334" fill="currentColor" fontSize="12" fontWeight="600" paintOrder="stroke" stroke="#111c2f" strokeWidth="3">Jupiter est plus loin, à {fmt(jupiterRadius, 1)} UA</text>
          </svg>
          <figcaption className="mt-2 text-xs text-ink-soft">Le petit cercle blanc entoure ton astéroïde. Avance le temps et suis-le sur son chemin. Sur le cercle violet, un astéroïde ferait trois tours du Soleil pendant que Jupiter en fait un.</figcaption>
        </figure>
        <div className="flex flex-col justify-center gap-4 text-sm text-ink">
          <label className="flex flex-col gap-1">
            Temps écoulé · <output>{fmt(draft.elapsedDays, 0)} jours</output>
            <input className="min-h-11 w-full cursor-pointer accent-cyan-400" type="range" min="0" max="3650" step="5" value={draft.elapsedDays} onChange={event => update({ elapsedDays: Number(event.currentTarget.value) })} aria-label="Temps écoulé dans la ceinture" />
          </label>
          <label className="flex flex-col gap-1">
            Distance de ton astéroïde au Soleil · <output>{fmt(draft.beltRadiusAu)} UA</output>
            <input className="min-h-11 w-full cursor-pointer accent-cyan-400" type="range" min={BELT.innerAU} max={BELT.outerAU} step=".01" value={draft.beltRadiusAu} onChange={event => update({ beltRadiusAu: Number(event.currentTarget.value) })} aria-label="Distance de ton astéroïde au Soleil" />
          </label>
          <p>Rapproche ton astéroïde du Soleil avec le deuxième curseur. Regarde le nombre de jours pour un tour. Plus près, ton astéroïde a moins de chemin à faire et il avance plus vite.</p>
          <dl className="rounded-xl border border-line p-3">
            <dt className="text-ink-soft">Vitesse de ton astéroïde</dt><dd className="mb-1 font-semibold">{fmt(speedMPerS / 1000, 1)} km/s</dd>
            <dt className="text-ink-soft">Durée d’un tour</dt><dd className="font-semibold">{fmt(periodSec / SECONDS_PER_DAY, 0)} jours</dd>
          </dl>
        </div>
      </div>
      <p className="text-sm text-ink-soft">Les points représentent des astéroïdes imaginaires qui tournent en cercle autour du Soleil. Dans la vraie ceinture, Jupiter attire aussi les astéroïdes. Sur certaines orbites, il les tire toujours au même endroit de leur chemin. Peu à peu, il les fait changer d’orbite. C’est pourquoi certaines bandes contiennent moins d’astéroïdes.</p>
      <p className="text-xs text-ink-soft"><a className="underline" href={BELT_SOURCE}>NASA, mission Dawn</a> · <a className="underline" href={JUPITER_RESONANCE_SOURCE}>NASA, les bandes presque vides de la ceinture</a></p>
    </section>
  );
}

function updatePlanetAddress(body: string) {
  const url = new URL(window.location.href);
  if (url.pathname !== '/observatoire' || url.searchParams.get('scene') !== 'systeme-solaire') return;
  if (isPlanetId(body)) url.searchParams.set('planete', body);
  else url.searchParams.delete('planete');
  if (url.href !== window.location.href) window.history.replaceState(null, '', url);
}

export function SolarCatalogPortrait({ guideHref, requestedPlanet, voyageHref = '/observatoire?mode=libre&scene=vol-planetaire' }: { voyageHref?: string; guideHref: string; requestedPlanet?: string | null }) {
  const [draft, setDraft] = useToolDraft(solarDraftKey('catalogue', false, false), INITIAL, isCatalogDraft);
  useLayoutEffect(() => {
    if (isPlanetId(requestedPlanet)) setDraft(current => ({ ...current, body: requestedPlanet }));
  }, [requestedPlanet, setDraft]);
  return <PlanetGallery selected={draft.body} guideHref={guideHref} voyageHref={voyageHref}
    onSelect={body => {
      setDraft(current => ({ ...current, body }));
      updatePlanetAddress(body);
    }} />;
}

export function SolarCatalog({ onManipulate, exercise, guided }: SolarLabProps) {
  const [draft, setDraft, reset] = useToolDraft(
    solarDraftKey('catalogue', !!guided, !!exercise),
    exercise ? EXERCISE : INITIAL, isCatalogDraft,
  );
  const update = (values: Partial<CatalogDraft>) => {
    if (Object.entries(values).every(([key, value]) => draft[key as keyof CatalogDraft] === value)) return;
    setDraft({ ...draft, ...values });
    if (values.body && !guided && !exercise) updatePlanetAddress(values.body);
    onManipulate?.();
  };
  const body = bodies[draft.body];
  const orbit = orbitOf(draft.body);
  const primary = orbit ? bodies[orbit.primaryId] : undefined;
  const ringPlanet = draft.body === 'saturn' || draft.body === 'saturn-rings' ? 'saturn' : draft.body === 'uranus' || draft.body === 'uranus-rings' ? 'uranus' : undefined;
  const satellites = MOON_IDS.filter(id => orbitOf(id)?.primaryId === draft.body);
  const mapSelection = ringPlanet ?? (orbit?.unit === 'km' ? orbit.primaryId : body?.id !== 'halley' ? body?.id : undefined);
  const selectMapBody = (bodyId: string) => {
    if (allIds.has(bodyId) && bodyId !== draft.body) update({ body: bodyId });
  };
  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="Catalogue du Système solaire">
      <Planetarium selectedPlanet={mapSelection} onSelectPlanet={selectMapBody} />
      <div>
        <h2 id="fiche-astre" tabIndex={-1} className="cosmos-anchor text-lg font-semibold text-ink">Fiches des astres</h2>
        <p className="text-sm text-ink-soft">Choisis une planète ou une lune. Repère son nom en doré sur la règle. Plus il est à droite, plus son orbite est grande.</p>
      </div>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-ink">
        Astre ou ensemble à explorer
        <select value={draft.body} onChange={event => update({ body: event.currentTarget.value })} className="min-h-11 max-w-full self-start rounded-btn border border-line bg-surface px-3 py-2">
          {catalogGroups.map(group => (
            <optgroup key={group.name} label={group.name}>
              {group.ids.map(id => <option key={id} value={id}>{bodies[id]?.nameFr ?? extraNames[id]}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {!guided && !exercise && <a href="#galerie-planetes" className="tap inline-flex w-fit items-center text-sm font-semibold text-accent underline">Revenir à la galerie</a>}
      <OrbitRuler selected={draft.body} />
      {body && (
        <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
          <h3 className="text-base font-semibold">{body.nameFr}</h3>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-ink-soft">Du centre à la surface (rayon moyen)</dt><dd className="font-semibold">{formatBodyRadius(body.meanRadiusM / KM_TO_M)}</dd></div>
            <div><dt className="text-ink-soft">Un tour sur soi-même</dt><dd className="font-semibold">{body.rotationPeriodSec ? formatSpinPeriod(body.rotationPeriodSec) : 'Il tourne de façon irrégulière'}</dd></div>
            {orbit && primary && <div><dt className="text-ink-soft">Taille moyenne de l’orbite autour {deLabel(named(primary.id))}</dt><dd className="font-semibold">{fmt(orbit.radius, 3)} {orbit.unit}</dd></div>}
            {body.id === 'halley' && <div><dt className="text-ink-soft">Au plus près du Soleil en 1986</dt><dd className="font-semibold">0,587 UA</dd></div>}
          </dl>
          <details className="text-sm text-ink-soft">
            <summary className="tap inline-flex min-h-11 cursor-pointer items-center">Comment calcule-t-on son attraction ?</summary>
            {body.kind === 'tracer' ? <p>Le calcul suit cet astre, attiré par le Soleil. Il est trop léger pour déplacer les planètes : on ne compte pas son effet sur elles.</p>
              : <p>Pour calculer combien cet astre en attire un autre, on utilise sa masse et la distance entre les deux. Plus un astre contient de matière, plus il attire son voisin. Si tu éloignes les deux astres, ils s’attirent moins fort.</p>}
            {body.kind !== 'tracer' && <details><summary className="tap inline-flex min-h-11 cursor-pointer items-center">Le nombre utilisé dans le calcul</summary><p>Les astronomes l’appellent GM. C’est la masse de l’astre multipliée par un nombre fixe, la constante de gravitation. Plus GM est grand, plus l’astre attire fort. Pour {named(body.id)}, il vaut {fmt(body.muOriginalValue, 8)} km³/s².</p></details>}
          </details>
          {satellites.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm"><span>{moonsLabel[draft.body] ?? 'Explorer ses lunes'}</span>{satellites.map(id => <button type="button" key={id} className="tap min-h-11 rounded-btn border border-line px-3 py-1.5 hover:bg-wash" onClick={() => update({ body: id })}>{bodies[id].nameFr}</button>)}</div>}
          {orbit?.unit === 'km' && primary && <button type="button" className="tap min-h-11 self-start rounded-btn border border-line px-3 py-1.5 text-sm hover:bg-wash" onClick={() => update({ body: primary.id })}>Revenir à {named(primary.id)}</button>}
        </div>
      )}
      {draft.body === 'venus' && <VenusObservations />}
      {draft.body === 'belt' && <BeltView draft={draft} update={update} />}
      {ringPlanet && <RingSystemView key={ringPlanet} planet={ringPlanet} />}
      <details className="rounded-xl border border-line px-3 py-2 text-sm">
        <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold">D’où viennent ces nombres ?</summary>
        <p className="my-2">Ils viennent du JPL, un laboratoire de la NASA. Les tailles des orbites des planètes et des lunes sont des moyennes, calculées pour l’année 2000. Celles de Pluton et de Cérès sont calculées pour un jour précis : le 19 juillet 2016 et le 9 juin 2026. Les astéroïdes dessinés sont imaginaires, et l’application calcule leur place. Versions des données : {SOLAR_CATALOG_VERSION} et {SOLAR_CATALOG_BASE} (Soleil, Terre et Lune).</p>
        <p className="text-xs"><a className="underline" href={GM_SOURCE}>JPL, force d’attraction</a> · <a className="underline" href={SHAPE_SOURCE}>JPL, taille et rotation</a> · <a className="underline" href={PLANET_ORBIT_SOURCE}>JPL, planètes</a> · <a className="underline" href={SATELLITE_ORBIT_SOURCE}>JPL, lunes</a> · <a className="underline" href={CERES_ORBIT_SOURCE}>JPL, Cérès</a> · <a className="underline" href={PLUTO_ORBIT_SOURCE}>JPL, Pluton</a> · <a className="underline" href={bodies.halley.provenance.url}>JPL, Halley</a></p>
      </details>
      <button type="button" onClick={() => { reset(); if (!guided && !exercise) updatePlanetAddress(INITIAL.body); }} className="tap self-start rounded-btn border border-line px-3 py-2 text-sm hover:bg-wash">Rétablir les réglages</button>
    </section>
  );
}
