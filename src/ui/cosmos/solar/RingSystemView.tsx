'use client';
import { useEffect, useRef } from 'react';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { circularOrbitalMotion, WORKSHOP_SOLAR_CATALOG } from '@/engines/cosmos/labs/solarCatalog';
import { ringTransmission, RING_PROFILES, type RingPlanet } from '@/engines/cosmos/physics/rings';
import { drawRingPortrait, renderRingSurface } from '@/engines/cosmos/renderer/ringPortrait';

export function RingSystemView({ planet }: { planet: RingPlanet }) {
  const profile = RING_PROFILES[planet];
  const ofPlanet = planet === 'saturn' ? 'de Saturne' : 'd’Uranus';
  const defaultBand = planet === 'saturn' ? RING_PROFILES.saturn.bands[2] : RING_PROFILES.uranus.bands[10];
  const initial = { elevation: 18, hours: 0, markBand: true, bandName: defaultBand.name as string };
  const [settings, setSettings] = useToolDraft(`cosmos/solaire/v1/anneaux/${planet}`, initial, (raw): raw is typeof initial => {
    if (!raw || typeof raw !== 'object') return false;
    const s = raw as Partial<typeof initial>;
    return typeof s.markBand === 'boolean' && typeof s.hours === 'number' && s.hours >= 0 && s.hours <= 36 &&
      typeof s.elevation === 'number' && s.elevation >= -60 && s.elevation <= 60 && profile.bands.some((b) => b.name === s.bandName);
  });
  const { elevation, hours, markBand, bandName } = settings;
  const active = profile.bands.find((b) => b.name === bandName) ?? defaultBand;
  const radiusKm = (active.innerKm + active.outerKm) / 2;
  const {periodSec, speedMPerS} = circularOrbitalMotion(radiusKm * 1000, WORKSHOP_SOLAR_CATALOG.bodies[planet].muM3PerS2);
  const grainPhaseRad = active.tau > 0 ? 2 * Math.PI * hours * 3600 / periodSec : null;
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<ImageData | null>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    surface.current = context ? renderRingSurface(context, planet, elevation) : null;
  }, [planet, elevation]);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (context && surface.current) drawRingPortrait(context, planet, surface.current, {radiusKm, showBand: markBand, grainPhaseRad});
  }, [planet, elevation, radiusKm, markBand, grainPhaseRad]);
  return (
    <section className="space-y-3 rounded-card border border-line bg-surface p-4" aria-label={`Anneaux ${ofPlanet}`}>
      <h3 className="text-xl font-semibold">Les anneaux {ofPlanet}</h3>
      <p className="text-sm">Un anneau est fait de milliards de petits morceaux de glace et de roche qui tournent autour de la planète. Change la hauteur du Soleil : où l’ombre des anneaux se dessine-t-elle sur la planète ?</p>
      <canvas ref={canvas} width={960} height={420} role="img" aria-label={`Ombres ${ofPlanet} et de ses anneaux, hauteur du Soleil ${elevation} degrés`}
        className="w-full rounded-btn" />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {markBand && <span><span aria-hidden="true" className="mr-2 inline-block w-6 border-t-2 border-dashed border-cyan-400 align-middle"/>Milieu de la bande choisie</span>}
        {grainPhaseRad !== null && <span><span aria-hidden="true" className="mr-2 inline-block size-2.5 rounded-full bg-orange-300"/>Grain que tu peux suivre</span>}
      </div>
      {active.tau > 0 && <div className="grid justify-items-start gap-2">
        <button type="button" className="tap rounded-btn border border-line px-3 text-sm font-semibold"
          onClick={() => setSettings({ ...settings, hours: hours + 1 <= 36 ? hours + 1 : 0 })}>{hours + 1 <= 36 ? 'Suivre le grain pendant une heure' : 'Replacer le grain au départ'}</button>
        <p className="text-sm">Suis le point orange. Il reste dans la même bande pendant que la planète l’attire et qu’il tourne autour d’elle.</p>
      </div>}
      <label className="grid gap-2">Hauteur du Soleil au-dessus des anneaux ({elevation}°)
        <input type="range" min={-60} max={60} step={1} value={elevation}
          onChange={(e) => setSettings({ ...settings, elevation: e.target.valueAsNumber })} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={markBand} onChange={(e) => setSettings({ ...settings, markBand: e.target.checked })} />
        Repérer la bande choisie en pointillés
      </label>
      <p className="text-sm text-ink-soft">Dans l’ombre de la planète, une partie des anneaux devient sombre. Choisis une bande et coche la case. Le trait turquoise passe au milieu de cette bande.</p>
      <label className="flex flex-wrap items-center gap-2">Examiner une bande
        <select className="min-h-11 rounded-btn border border-line bg-raised px-3 py-2 text-ink" value={active.name} onChange={(e) => setSettings({ ...settings, bandName: e.target.value })}>
          {profile.bands.map((b) => <option key={b.name}>{b.name}</option>)}
        </select>
      </label>
      <p className="text-sm">Compare deux bandes : si presque toute la lumière passe, les morceaux laissent de grands espaces entre eux. Dans une bande plus serrée, ils cachent davantage le Soleil.</p>
      <p aria-live="polite">{(active.outerKm - active.innerKm).toLocaleString('fr-FR', {maximumFractionDigits: 2})} km de large ·
        {' '}{(100 * ringTransmission(active.tau, 1)).toLocaleString('fr-FR', {maximumFractionDigits: 2})} % de la lumière passe à travers, si elle arrive tout droit.</p>
      {active.tau > 0 ? <>
        <label className="grid gap-2">Suivre un grain de l’anneau ({hours} h)
          <input type="range" min={0} max={36} step={0.25} value={hours} onChange={(e) => setSettings({ ...settings, hours: e.target.valueAsNumber })} />
        </label>
        <p className="text-sm">Le point orange représente un grain qui tourne en rond autour {ofPlanet}.
          {' '}Sa vitesse est de {(speedMPerS / 1000).toLocaleString('fr-FR', {maximumFractionDigits: 2})} km/s et son tour dure
          {' '}{(periodSec / 3600).toLocaleString('fr-FR', {maximumFractionDigits: 2})} h. On ne compte pas sa masse dans le calcul.</p>
      </> : <p className="text-sm">Cette bande est un espace presque vide. Sur le dessin, la lumière passe et il n’y a aucun grain à suivre.</p>}
      <p className="text-sm text-ink-soft">Le globe est aplati aux pôles. Les nuages sont dessinés. Pour chaque bande, on a choisi une valeur typique de la lumière qui passe. <a className="underline" href={profile.source}>Données des anneaux, archives de la NASA</a>.
        {planet === 'saturn' && <> Les couleurs des anneaux principaux viennent d’une <a className="underline" href="https://science.nasa.gov/resource/panoramic-rings-2/">image assemblée avec des photos de la sonde Cassini</a>.</>}</p>
    </section>
  );
}
