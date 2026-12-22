'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_OBSERVER_SITES, WORLD_OBSERVER_SITES, getObserverSiteById } from '@/engines/cosmos/physics/constants';
import type { ObserverSite } from '@/engines/cosmos/types';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { otherCityNames } from './cityNames';

const places = [...DEFAULT_OBSERVER_SITES, ...WORLD_OBSERVER_SITES];
const radians = Math.PI / 180;

function siteAtPosition(latitude: number, longitude: number): ObserverSite {
  let best = Infinity;
  let city = places[0];
  for (const place of places) {
    const distance = Math.sin((latitude - place.latitudeDeg) * radians / 2) ** 2
      + Math.cos(latitude * radians) * Math.cos(place.latitudeDeg * radians)
        * Math.sin((longitude - place.longitudeDeg) * radians / 2) ** 2;
    if (distance < best) { best = distance; city = place; }
  }
  // The catalogue is sparse on islands and in rural areas. Never move a
  // child's horizon hundreds of kilometres just to display a city name.
  const distanceKm = 12742 * Math.asin(Math.min(1, Math.sqrt(best)));
  return distanceKm <= 25 ? city : {
    id: 'position-appareil', nameFr: 'Ma position', latitudeDeg: latitude, longitudeDeg: longitude,
    altitudeMeters: 0, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

function zoneKey(zone: string) {
  try { return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone; }
  catch { return zone; }
}
const zoneCities = new Map<string, ObserverSite[]>();
function exampleInZone(zone: string) {
  const key = zoneKey(zone);
  if (!zoneCities.size) {
    const aliases = new Map<string, string>();
    for (const city of places) {
      const canonical = aliases.get(city.timeZone) ?? zoneKey(city.timeZone);
      aliases.set(city.timeZone, canonical);
      const list = zoneCities.get(canonical) ?? [];
      list.push(city);
      zoneCities.set(canonical, list);
    }
  }
  const candidates = zoneCities.get(key) ?? [];
  const cityName = key.split('/').pop()?.replaceAll('_', ' ').toLowerCase();
  return candidates.find(place => [place.nameFr, ...(otherCityNames[place.nameFr]?.split(', ') ?? [])]
    .some(name => name.toLowerCase() === cityName)) ?? candidates[0];
}

export function calendarDate(instant: number, timeZone?: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

// The server and the first client render both wait for the device clock.
export function useDeviceClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function read() {
      clearTimeout(timer);
      const ms = Date.now();
      setNow(ms);
      timer = setTimeout(read, 60000 - ms % 60000);
    }
    read();
    window.addEventListener('pageshow', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);
  return now;
}

let pending: Promise<ObserverSite | null> | undefined;
function locate() {
  if (!pending) pending = new Promise<ObserverSite | null>(resolve => {
    if (!navigator.geolocation) { resolve(null); return; }
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve(Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
          ? siteAtPosition(coords.latitude, coords.longitude) : null),
        () => resolve(null), { maximumAge: 300000, timeout: 10000 },
      );
    } catch { resolve(null); }
  }).finally(() => { pending = undefined; });
  return pending;
}

const manualKey = 'cosmos/ville-choisie';
const isCity = (s: unknown): s is string => typeof s === 'string' && !!getObserverSiteById(s);
export function useLocalObserver(enabled: boolean, legacyCity?: string) {
  const [manual, save, clear] = useToolDraft(manualKey, '', isCity);
  const [result, setResult] = useState<ObserverSite | null | undefined>();
  const [zone, setZone] = useState('');
  const [attempt, retry] = useState(0);
  const selected = getObserverSiteById(manual || legacyCity || '');
  useEffect(() => {
    if (!enabled) return;
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (selected) return;
    let active = true;
    setResult(undefined);
    void locate().then(site => { if (active) setResult(site); });
    return () => { active = false; };
  }, [enabled, selected, attempt]);
  const example = zone === 'UTC' ? getObserverSiteById('ville-3413829') : zone ? exampleInZone(zone) : undefined;
  const site = selected ?? result ?? example ?? getObserverSiteById('montreal')!;
  const note = selected ? '' : result?.id === 'position-appareil' ? 'Voici le ciel là où tu es, à l’heure de ton appareil.'
    : result ? 'C’est la ville de notre liste la plus proche de ta position.'
    : result === undefined ? 'Autorise la localisation ou choisis ta ville.'
    : example ? 'Ville devinée d’après l’heure de ton appareil. Tu peux choisir la tienne.' : 'Ville d’exemple. Tu peux choisir la tienne.';
  return { site, note, clockZone: selected || result ? site.timeZone : zone || undefined, choose: (city: ObserverSite) => save(city.id),
    detect: () => { clear(); retry(n => n + 1); } };
}

export const solarDateMin = '2000-01-01';
export const solarDateMax = '2099-12-31';
export function validSolarDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && s >= solarDateMin && s <= solarDateMax
    && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
}
