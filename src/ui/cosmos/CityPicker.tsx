'use client';

import { useId, useRef, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import type { ObserverSite } from '@/engines/cosmos/types';
import { DEFAULT_OBSERVER_SITES, WORLD_OBSERVER_SITES } from '@/engines/cosmos/physics/constants';
import { otherCityNames } from './cityNames';

const countries = new Intl.DisplayNames('fr', { type: 'region' });
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const baseCountries: Record<string,string> = { paris:'FR', leon:'ES', montreal:'CA', sydney:'AU' };
const entries = [...DEFAULT_OBSERVER_SITES.map(site => ({...site, country:baseCountries[site.id]})), ...WORLD_OBSERVER_SITES]
  .map(site => {
    const country = countries.of(site.country) ?? site.country;
    const name = normalize(site.nameFr);
    const names = [name, normalize(otherCityNames[site.nameFr] ?? '')].filter(Boolean);
    return { site, country, names, search: names.map(n => n + ' ' + normalize(country)) };
  });
const suggestions = ['montreal','ville-1850147','sydney','paris','ville-5128581','ville-4033936','ville-2996944','ville-2643743'];
export function CityPicker({ label, site, onSelect, onOpen, disabled, onDetect, locationNote }: {
  label: string; site?: ObserverSite; onSelect: (site: ObserverSite) => void; onOpen?: () => void; disabled?: boolean; onDetect?: () => void; locationNote?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const q = normalize(query.trim());
  const results = !open ? [] : q ? entries.filter(e => e.search.some(text => text.includes(q)))
    .sort((a,b) => Number(b.names.includes(q)) - Number(a.names.includes(q))
      || Number(b.names.some(n => n.startsWith(q))) - Number(a.names.some(n => n.startsWith(q))))
    .slice(0,35) : suggestions.map(id => entries.find(e => e.site.id === id)!);
  return <>
    <button type="button" aria-haspopup="dialog" disabled={disabled} aria-label={site ? label + ' · ' + site.nameFr : label}
      className="city-trigger" onClick={() => { onOpen?.(); setQuery(''); setOpen(true); dialog.current?.showModal(); }}>
      <MapPin size={16}/>{label}{site && ' · ' + site.nameFr}
    </button>
    {locationNote && <small role="status" className="block text-sm">{locationNote}</small>}
    <dialog ref={dialog} aria-labelledby={heading} className="city-dialog" onClose={() => setOpen(false)}>
      <div className="flex items-center justify-between gap-3"><h2 id={heading}>{label}</h2>
        <button type="button" aria-label="Fermer le choix de ville" onClick={() => dialog.current?.close()}><X size={22}/></button></div>
      {onDetect && <button className="city-trigger" type="button" onClick={() => { onDetect(); dialog.current?.close(); }}><MapPin size={16} />Détecter ma ville</button>}
      <label className="city-query"><Search size={18}/><input type="search" autoFocus aria-label="Chercher une ville ou un pays"
        value={query} onChange={e => setQuery(e.target.value)} placeholder="Ville ou pays" /></label>
      <div className="city-results">
        {results.map(({site: place, country}) => <button type="button" key={place.id} onClick={() => { onSelect(place); dialog.current?.close(); }}>
          {place.nameFr}<span>{country}</span></button>)}
        {open && !results.length && <p>Aucune ville dans cette liste. Essaie un pays ou une grande ville proche.</p>}
      </div>
      <small>Positions adaptées de <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></small>
    </dialog>
  </>;
}
