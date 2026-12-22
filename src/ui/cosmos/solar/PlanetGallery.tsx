'use client';

import { useDeviceClock } from '../localObserver';
import { ExploreEarthLink } from '../ExploreEarthLink';

import { useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, BookOpen, Orbit, Expand, MapPin, X } from 'lucide-react';
import { PLANET_IDS, WORKSHOP_SOLAR_CATALOG } from '@/engines/cosmos/labs/solarCatalog';
import { EarthDisc } from '../EarthDisc';
import { subsolarPoint } from '@/engines/cosmos/physics/daylight';
import { BLUE_MARBLE_SOURCE } from '@/engines/cosmos/renderer/earthSurface';
import venus from '@/engines/cosmos/labs/venus-observations.json';
import { deLabel } from '@/ui/text';
import { ObservatoryPortrait } from '../ObservatoryPortrait';

type Planet = typeof PLANET_IDS[number];

const portraits = {
  mercury: {
    src: '/cosmos/portraits/messenger-mercure.webp', mission: 'MESSENGER', treatment: 'Couleurs accentuées',
    detail: 'Les bleus et les ocres révèlent des différences entre les roches de Mercure.',
    credit: 'NASA / Johns Hopkins University Applied Physics Laboratory / Carnegie Institution of Washington',
    source: 'https://science.nasa.gov/photojournal/colors-of-the-innermost-planet-view-1/',
  },
  venus: {
    src: `${venus.clouds.path}?sha256=${venus.clouds.sha256}`, mission: 'Galileo', treatment: 'Photo prise avec un filtre violet · 1990',
    detail: 'Les rubans clairs dessinent les nuages qui cachent le sol. La couleur bleue a été ajoutée après coup.',
    credit: 'NASA / JPL', source: venus.clouds.source,
  },
  earth: {
    src: '/cosmos/portraits/apollo-terre.webp', mission: 'Apollo 17', treatment: 'Photographie · 1972',
    detail: 'Depuis leur vaisseau, les astronautes voient l’Afrique, des tourbillons de nuages et la glace de l’Antarctique.',
    credit: 'NASA / Johnson Space Center', source: 'https://science.nasa.gov/resource/the-blue-marble/',
  },
  mars: {
    src: '/cosmos/portraits/viking-mars.webp', mission: 'Viking', treatment: 'Photos prises en orbite, puis assemblées',
    detail: 'La longue entaille qui traverse le disque est Valles Marineris, un ensemble de canyons.',
    credit: 'NASA / JPL-Caltech / USGS', source: 'https://science.nasa.gov/resource/viking-1-orbiter-partial-image-of-mars/',
  },
  jupiter: {
    src: '/cosmos/portraits/cassini-jupiter.webp', mission: 'Cassini', treatment: 'Photos assemblées, couleurs naturelles · 2000',
    detail: 'Suis les bandes de nuages jusqu’à la Grande Tache rouge, le grand ovale au sud de l’équateur.',
    credit: 'NASA / JPL / Space Science Institute', source: 'https://science.nasa.gov/resource/cassini-jupiter-portrait/',
  },
  saturn: {
    src: '/cosmos/portraits/cassini-saturne.webp', mission: 'Cassini', treatment: 'Photos assemblées, couleurs naturelles',
    detail: 'Suis les anneaux jusque dans l’ombre de Saturne. Un immense arc y disparaît dans la nuit.',
    credit: 'NASA / JPL-Caltech / Space Science Institute', source: 'https://science.nasa.gov/photojournal/jewel-of-the-solar-system/',
  },
  uranus: {
    src: '/cosmos/portraits/voyager-uranus.webp', mission: 'Voyager 2', treatment: 'Photo prise en passant près d’Uranus · 1986',
    detail: 'Sur ce disque bleu-vert, les bandes de nuages sont très difficiles à distinguer.',
    credit: 'NASA / JPL', source: 'https://science.nasa.gov/resource/uranus-as-seen-by-nasas-voyager-2/',
  },
  neptune: {
    src: '/cosmos/portraits/voyager-neptune.webp', mission: 'Voyager 2', treatment: 'Photo retouchée · 1989',
    detail: 'Près de la Grande Tache sombre, de minces nuages blancs se détachent. L’image a été retouchée pour qu’on les voie mieux.',
    credit: 'NASA / JPL', source: 'https://science.nasa.gov/resource/neptune-full-disk-view/',
  },
} satisfies Record<Planet, { src: string; mission: string; treatment: string; detail: string; credit: string; source: string }>;

function ArchivePlate({ planet, guideHref, onSelect }: { planet: Planet; guideHref: string; onSelect: (id: Planet) => void }) {
  const photo = portraits[planet];
  const [earthHours, setEarthHours] = useState(0);
  const now = useDeviceClock();
  const earthUtc = (now ?? Date.UTC(2026, 0, 1)) + earthHours * 3600000;
  const sun = planet === 'earth' ? subsolarPoint(earthUtc) : null;
  const name = WORKSHOP_SOLAR_CATALOG.bodies[planet].nameFr;
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [failedPlanet, setFailedPlanet] = useState<Planet | null>(null);
  const unavailable = failedPlanet === planet;
  const index = PLANET_IDS.indexOf(planet);
  const previous = PLANET_IDS[(index + PLANET_IDS.length - 1) % PLANET_IDS.length];
  const next = PLANET_IDS[(index + 1) % PLANET_IDS.length];
  const source = <a href={photo.source} target="_blank" rel="noreferrer" className="planet-credit">{photo.credit}</a>;
  const retry = <button type="button" onClick={() => setFailedPlanet(null)}>Réessayer</button>;
  return <>
    <div className="planet-plate" data-planet={planet}>
      {sun ? <div className="planet-negative planet-earth" role="img" aria-label="Terre en rotation, calculée par l’Observatoire">
        <EarthDisc view={{latitude: 15, longitude: sun.longitude + 30}} sun={sun} resolution={640} />
      </div> : unavailable ? <div className="planet-unavailable" role="status">
        <p>Cette photo ne s’affiche pas. Vérifie la connexion, puis réessaie.</p>
        {retry}
      </div> : <img key={planet} className="planet-negative" src={photo.src} alt={`${name} vue par la sonde ${photo.mission}`} onError={() => setFailedPlanet(planet)} />}
      <div className="planet-notes">
        <h1>Le Système solaire</h1>
        <h2>{name}</h2>
        <p className="planet-exposure">{sun ? new Intl.DateTimeFormat('fr-FR', {day:'numeric', month:'long', hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).format(earthUtc)+', heure mondiale (UTC)' : 'Sonde '+photo.mission+' · '+photo.treatment}</p>
        <p className="planet-detail">{sun ? 'Avance de six heures. Quelle partie de la Terre arrive face au Soleil ?' : photo.detail}</p>
        <div className="planet-actions">
          {sun && <ExploreEarthLink instant={earthUtc} point={{latitude:15,longitude:sun.longitude+30}} />}
          {sun && <button type="button" onClick={() => setEarthHours(h => h === 24 ? 0 : h + 6)}>{earthHours === 24 ? 'Revenir au début' : 'Avancer de 6 h'}</button>}
          <button type="button" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
            <Expand size={16} aria-hidden="true" /> {sun ? 'Photo d’Apollo 17' : unavailable ? 'Parcourir les photos' : 'Agrandir la photo'}
          </button>
          <Link href={guideHref}>Choisir un atelier guidé</Link>
        </div>
      </div>
      {sun ? <a className="planet-credit" href={BLUE_MARBLE_SOURCE}>Images de la surface · NASA</a> : source}
    </div>
    <dialog ref={dialog} className="planet-lightbox" aria-label={`Photo ${deLabel(planet === 'earth' ? 'la Terre' : name)}`}
      onClose={() => setOpen(false)}
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        onSelect(event.key === 'ArrowLeft' ? previous : next);
      }}>
      <div className="planet-lightbox-bar">
        <p aria-live="polite" aria-atomic="true"><strong>{name}</strong> <span>· {index + 1} sur {PLANET_IDS.length}</span></p>
        <button type="button" onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /> Fermer</button>
      </div>
      <div className="planet-lightbox-image">
        {open && (unavailable ? <div role="status"><p>Cette photo ne s’affiche pas. Vérifie la connexion, puis réessaie.</p>{retry}</div> :
          <img key={planet} src={photo.src} alt={`${name} · ${photo.detail}`} onError={() => setFailedPlanet(planet)} />)}
      </div>
      <div className="planet-lightbox-nav" role="group" aria-label="Parcourir les photos">
        <button type="button" aria-label={`Planète précédente : ${WORKSHOP_SOLAR_CATALOG.bodies[previous].nameFr}`} onClick={() => onSelect(previous)}>
          <ArrowLeft aria-hidden="true" size={18} />{WORKSHOP_SOLAR_CATALOG.bodies[previous].nameFr}
        </button>
        <button type="button" aria-label={`Planète suivante : ${WORKSHOP_SOLAR_CATALOG.bodies[next].nameFr}`} onClick={() => onSelect(next)}>
          {WORKSHOP_SOLAR_CATALOG.bodies[next].nameFr}<ArrowRight aria-hidden="true" size={18} />
        </button>
      </div>
      <div className="planet-lightbox-footer"><p>{planet === 'earth' ? '' : 'Sonde '}{photo.mission} · {photo.treatment}</p>{source}</div>
    </dialog>
  </>;
}

export function PlanetGallery({ selected, onSelect, guideHref, voyageHref }: {
  selected: string; onSelect: (id: Planet) => void; guideHref: string; voyageHref: string;
}) {
  const active = PLANET_IDS.find(id => id === selected);
  return <section id="galerie-planetes" tabIndex={-1} className="planet-gallery cosmos-anchor" aria-label="Galerie des planètes">
    {active ? <ArchivePlate planet={active} guideHref={guideHref} onSelect={onSelect} /> :
      <ObservatoryPortrait subject="saturn" title="Le Système solaire">
        <Link href={guideHref}>Choisir un atelier guidé</Link>
      </ObservatoryPortrait>}
    <div className="planet-strip" role="group" aria-label="Parcourir les huit planètes">
      {PLANET_IDS.map((id, index) => <button key={id} type="button" aria-pressed={id === active}
        style={{ '--thumb-x': `${index * 100 / (PLANET_IDS.length - 1)}%` } as CSSProperties}
        onClick={() => onSelect(id)}>
        <span className="planet-thumb" aria-hidden="true" />{WORKSHOP_SOLAR_CATALOG.bodies[id].nameFr}
      </button>)}
    </div>
    <nav className="planet-jumps" aria-label="Dans le catalogue">
      <Link href={voyageHref + '&planete=' + (active ?? 'earth')}><Orbit size={16} aria-hidden="true" />Partir en voyage</Link>
      <a href="#carte-planetes"><MapPin size={16} aria-hidden="true" />Voir la carte</a>
      <a href="#fiche-astre"><BookOpen size={16} aria-hidden="true" />Ouvrir la fiche</a>
    </nav>
  </section>;
}
