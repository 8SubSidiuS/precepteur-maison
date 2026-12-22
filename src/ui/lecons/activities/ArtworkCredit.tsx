import { artworks, photoCredits } from '@/engines/lesson-visual/activities/artworks';

export function ArtworkCredit({ image }: { image: keyof typeof artworks }) {
  const { title, artist, year } = artworks[image];
  const photo = image === 'beech' || image === 'magnolia' ? photoCredits[image] : undefined;
  return <p className="text-sm text-ink-soft">{title} · {artist}, {year}
    {photo && <> · <a className="underline" href={photo.source} target="_blank" rel="noreferrer">Photographie originale</a>
      {' · '}<a className="underline" href={photo.url} target="_blank" rel="noreferrer">{photo.license}</a> (image convertie pour l’écran)</>}
  </p>;
}
