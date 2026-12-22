'use client';

import { useState, type ReactNode } from 'react';
import { useIdLocal } from './Decor';
import type { DossierId } from '@/ui/hors-piste/progression';
import type { ResolvedUnivers } from '@/ui/univers';
import type { VehicleId } from '../dojo/jeux';
import type { EmblemKind } from '../lecons/emblems';

type Paysage = 'paroi' | 'relais' | 'portique' | 'chenal' | 'refuge' | 'port' | 'station' | ResolvedUnivers | EmblemKind | 'enquete' | 'studio' | 'retour' | 'lagon' | 'profondeurs';
type Figurine = 'degaine' | 'fleche-virage' | 'lune-annelee' | 'randonnee-pas' | 'grimpe-appui' | 'brume-marine' | 'bouee' | 'passerelle' | 'randonnee' | 'grimpe' | 'kart' | 'fusee' | 'voilier' | 'phare' | 'cairn' | 'cairn-brume' | 'ile';
type Etude = 'tarte-quarts' | 'boussole' | 'trousse-geometrie' | `escale-${EmblemKind | 'barque'}` | 'randonnee-repos' | 'ponton-permis' | 'ancre' | 'ecume' | 'pont-acier' | 'asphalte' | VehicleId | Figurine | DossierId | 'navire' | 'escalade' | 'telescope' | 'defis' | 'lecteur' | 'conjugaison' | 'ecouteurs' | 'boite' | 'bois' | 'papier' | 'pelage' | 'cuir';

interface Cadre {
  width: number;
  height: number;
  x?: number;
  y?: number;
  preserveAspectRatio?: string;
  opacity?: number;
}

const ETUDES_NOCTURNES: ReadonlySet<Etude> = new Set([
  'escale-barque', 'escale-maths', 'escale-francais', 'escale-histoire', 'escale-svt', 'escale-anglais',
  'boussole', 'randonnee-repos', 'asphalte', 'degaine', 'fleche-virage', 'grimpe', 'grimpe-appui', 'randonnee', 'randonnee-pas', 'kart', 'voilier', 'bouee', 'passerelle']);

const DOSSIER = '/illustrations/gouache-v1';

function Calque({ fichier, classe, secours, ...cadre }: Cadre & { fichier: string; classe?: string; secours?: ReactNode }) {
  const [absent, setAbsent] = useState('');
  return (
    <>
      {absent === fichier && secours ? <g className={classe}>{secours}</g> : null}
      <image {...cadre} href={fichier} className={classe}
        onError={secours ? () => setAbsent(fichier) : undefined}
        onLoad={absent === fichier ? () => setAbsent('') : undefined} />
    </>
  );
}

/** Deux éclairages peints du même lieu. Le thème est local au cadre, y compris sur les planches multi-thèmes. */
export function PaysagePeint({ nom, children, preserveAspectRatio = 'xMidYMid slice', ...cadre }: Cadre & { nom: Paysage; children?: ReactNode }) {
  return (
    <>
      <Calque {...cadre} fichier={`${DOSSIER}/${nom}-jour.webp`} preserveAspectRatio={preserveAspectRatio} classe="il-j" secours={children} />
      <Calque {...cadre} fichier={`${DOSSIER}/${nom}-soir.webp`} preserveAspectRatio={preserveAspectRatio} classe="il-n" secours={children} />
    </>
  );
}

/** Nature morte ou matière fixe. Les repères interactifs et les traits du visage sont peints par-dessus. */
export function EtudePeinte({ nom, children, preserveAspectRatio = 'xMidYMid slice', ...cadre }: Cadre & { nom: Etude; children?: ReactNode }) {
  const fichier = `${DOSSIER}/${nom}`;
  const commun = { ...cadre, preserveAspectRatio };
  if (!ETUDES_NOCTURNES.has(nom)) return <Calque {...commun} fichier={`${fichier}.webp`} secours={children} />;
  return (
    <>
      <Calque {...commun} classe="il-j" fichier={`${fichier}.webp`} secours={children} />
      <Calque {...commun} classe="il-n" fichier={`${fichier}-nuit.webp`} secours={<Calque {...commun} fichier={`${fichier}.webp`} secours={children} />} />
    </>
  );
}

/** La matière se répète à taille constante et suit les deux bords calculés du circuit. */
export function AsphaltePeint({ d, fond }: { d: string; fond: string }) {
  const grain = useIdLocal('bitume');
  return (
    <>
      <defs>
        <pattern id={grain.id} patternUnits="userSpaceOnUse" width={244} height={70}>
          <EtudePeinte nom="asphalte" width={244} height={70} preserveAspectRatio="none" />
        </pattern>
      </defs>
      <path d={d} fill={fond} />
      <path d={d} fill={grain.url} />
    </>
  );
}
