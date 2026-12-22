import type { ReactNode, Ref } from 'react';
import { subsolarPoint } from '@/engines/cosmos/physics/daylight';
import { BLUE_MARBLE_SOURCE } from '@/engines/cosmos/renderer/earthSurface';
import { EarthDisc } from './EarthDisc';

const plates = {
  moon: {
    label: 'La Lune en couleurs accentuées · Galileo',
    credit: 'NASA / JPL / USGS',
    source: 'https://science.nasa.gov/photojournal/earths-moon/',
  },
  earth: {
    label: 'Surface terrestre · NASA',
    credit: 'NASA Earth Observatory',
    source: BLUE_MARBLE_SOURCE,
  },
  halley: {
    label: 'Noyau de Halley · Giotto',
    credit: 'NASA / ESA / Giotto Project',
    source: 'https://science.nasa.gov/photojournal/comet-halley/',
  },
  saturn: {
    label: 'Saturne et ses anneaux · Cassini',
    credit: 'NASA / JPL-Caltech / Space Science Institute',
    source: 'https://science.nasa.gov/photojournal/jewel-of-the-solar-system/',
  },
  andromeda: {
    label: 'Andromède en ultraviolet · Swift',
    credit: 'NASA / Swift / Stefan Immler (GSFC) et Erin Grand (UMCP)',
    source: 'https://science.nasa.gov/image-detail/m31-layered-uv-and-optical/',
  },
} as const;

export type ObservatorySubject = keyof typeof plates;

interface PortraitProps {
  subject: ObservatorySubject;
  title: string;
  heading?: 'h1' | 'h2' | 'p';
  headingRef?: Ref<HTMLHeadingElement>;
  description?: string;
  children?: ReactNode;
  compact?: boolean;
}

export function ObservatoryPortrait({ subject, title, heading = 'h1', headingRef, description, children, compact }: PortraitProps) {
  const plate = plates[subject];
  const sun = subject === 'earth' ? subsolarPoint(Date.UTC(2026, 4, 23, 12)) : null;
  const Heading = heading === 'h2' ? 'h2' : 'h1';
  return (
    <div className={`observatory-plate observatory-${subject}${compact ? ' observatory-compact' : ''}`}>
      {sun && <div className="observatory-earth-globe" aria-hidden="true">
        <EarthDisc resolution={320} view={{ latitude: 18, longitude: sun.longitude + 52 }} sun={sun} />
      </div>}
      <div className="observatory-content">
        {heading === 'p' ? <p className="observatory-title">{title}</p> : (
          <Heading ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="observatory-title">{title}</Heading>
        )}
        {description && <p className="observatory-description">{description}</p>}
        {children && <div className="observatory-actions">{children}</div>}
      </div>
      <a className="observatory-caption tap min-h-11 inline-flex items-center" href={plate.source} target="_blank" rel="noreferrer"
        aria-label={`${sun ? 'Données de surface' : 'Photographie d’archive'} · ${plate.label}. ${plate.credit} (nouvel onglet)`} title={plate.credit}>
        {plate.label}
      </a>
    </div>
  );
}
