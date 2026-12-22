'use client';

import { useState } from 'react';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { getPreset6eHomeworkMissions } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { CadreEtude, ChoixEtude, LectureRepere, PointsEtude } from '@/ui/illustrations/etudes/Planche';

const catalogue = new Map(getPreset6eHomeworkMissions().map(m => [m.missionId, m]));
const LONGUEURS = 'M14.3 17 H85.7 M14.3 76.3 H85.7';
const LARGEURS = 'M14.3 17 V76.3 M85.7 17 V76.3';
const CLOTURE = 'M47.1 76.3 H14.3 V17 H85.7 V76.3 H53.1';

function Terrain({ numero }: { numero: number }) {
  const [actif, changer] = useState(0);
  const choix = numero === 1 ? ['Les longueurs', 'Les largeurs'] : numero === 2 ? ['Tour complet', 'Grillage seul'] : ['Un mètre', 'Deux mètres'];
  const contour = numero === 1 ? (actif ? LARGEURS : LONGUEURS) : CLOTURE;
  let legende: string;
  if (numero === 1) legende = actif ? 'Chacun des deux petits côtés mesure 25 m.' : 'Chacun des deux grands côtés mesure 48 m.';
  else if (numero === 2) legende = actif ? 'Le trait s’arrête aux deux montants. Les 3,5 m du portail restent libres.' : 'Suis le tour du terrain. Il passe aussi devant le portail.';
  else legende = actif ? 'Deux mètres de grillage, à 10 € chacun.' : 'Un mètre de grillage coûte 10 €.';
  return <figure className="mission-etude planche-etude" data-etude="terrain">
    <p className="planche-question">{numero === 1 ? 'Quels côtés ont la même longueur ?' : numero === 2 ? 'Où le grillage doit-il s’arrêter ?' : 'Combien coûte chaque mètre de grillage ?'}</p>
    <CadreEtude nom="terrain" alt="Le terrain vu de dessus. Deux montants encadrent le portail au milieu du côté du bas.">
      {numero < 3 ? <svg className="planche-trace" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <g key={numero + '-' + actif}>
          <path className="planche-contour" d={contour} />
          <path className="planche-trait-dessine" d={contour} pathLength="1" />
          {numero === 2 && !actif && <path className="planche-portail" d="M47.1 76.3 H53.1" />}
        </g>
      </svg> : <div className="planche-echantillon" aria-hidden="true">{Array.from({ length: actif + 1 }, (_, i) =>
        <span key={i}><b>1 m</b><small>10 €</small></span>)}</div>}
      {numero === 1 && <span className="planche-mesure" data-largeur={Boolean(actif)} aria-hidden="true">{actif ? '25 m' : '48 m'}</span>}
      {numero === 2 && <span className="planche-portail-repere" aria-hidden="true">Portail · 3,5 m</span>}
    </CadreEtude>
    <ChoixEtude nom="Observer le grillage" choix={choix} actif={actif} changer={changer} />
    <figcaption aria-live="polite">{legende}</figcaption>
  </figure>;
}

function Grotte({ numero }: { numero: number }) {
  const [actif, changer] = useState(0);
  const points = numero === 1 ? [
    { nom: 'Ulysse', x: 16, y: 59, texte: 'Ulysse parle au Cyclope. Retrouve dans le récit le nom qu’il choisit.' },
    { nom: 'Polyphème', x: 43, y: 29, texte: 'Le Cyclope écoute le voyageur. Quel nom pourra-t-il répéter ?' },
  ] : [
    { nom: 'Dans la grotte', x: 43, y: 29, texte: 'Polyphème appelle ses frères. Pense au nom qu’il vient d’entendre.' },
    { nom: 'Au-dehors', x: 93, y: 51, texte: 'Ses frères entendent son appel depuis l’extérieur. Comment comprennent-ils ses mots ?' },
  ];
  return <figure className="mission-etude planche-etude" data-etude="cyclope">
    <p className="planche-question">{numero === 1 ? 'Qui parle et qui écoute ?' : 'Que comprennent les frères du Cyclope ?'}</p>
    <CadreEtude nom="cyclope" alt="Dans la grotte, Ulysse parle à Polyphème. Au loin, ses frères sont près des moutons.">
      <PointsEtude points={points} actif={actif} changer={changer} />
    </CadreEtude>
    <LectureRepere points={points} actif={actif} changer={changer} />
  </figure>;
}

function Cabotage({ numero }: { numero: number }) {
  const [actif, changer] = useState(0);
  const premier = numero === 1;
  const legende = premier ? 'La distance de ce repère reste la même quand on change son unité.' :
    actif ? 'À la fin du premier trajet, le navire parcourt encore 200 m pour atteindre le quai.' : 'Le navire longe d’abord la côte sur 4 500 m.';
  return <figure className="mission-etude planche-etude" data-etude="cabotage">
    <p className="planche-question">{premier ? 'La distance change-t-elle quand tu passes des kilomètres aux mètres ?' : 'Quel morceau du trajet reste-t-il avant le quai ?'}</p>
    <CadreEtude nom="cabotage" alt="Un phare marque le départ sur la côte. Le quai se trouve à droite.">
      <div className="planche-regle" aria-hidden="true">
        {premier ? <><span>Repère</span><div className="planche-unite"><b>{actif ? '1 000 m' : '1 km'}</b></div></> :
          <><span>{actif ? 'Approche du quai · 200 m' : 'Le long de la côte · 4 500 m'}</span>
          <div className="planche-distance"><i data-actif={!actif} /><i data-actif={!!actif} /></div></>}
      </div>
    </CadreEtude>
    <ChoixEtude nom={premier ? 'Unité du repère' : 'Portion du voyage'} choix={premier ? ['Kilomètres', 'Mètres'] : ['Le long de la côte', 'Approche du quai']} actif={actif} changer={changer} />
    <figcaption aria-live="polite">{premier ? (actif ? '1 000 m. ' : '1 km. ') : ''}{legende}</figcaption>
  </figure>;
}

export function hasEtudeMission(mission: SlicedHomeworkMission, step: MonoconsigneStep): boolean {
  const modele = catalogue.get(mission.missionId);
  const source = modele?.steps.find(item => item.stepNumber === step.stepNumber);
  if (!modele || mission.sourceOrigin !== modele.sourceOrigin || mission.aidsSource === 'agent' || mission.provenance ||
      mission.rawStatementText !== modele.rawStatementText || step.stepKind === 'check' ||
      !source || source.planAHighEnergy.instructionLine !== step.planAHighEnergy.instructionLine) return false;
  return mission.missionId === 'mission_6e_maths_terrain_01'
    || mission.missionId === 'mission_6e_fr_ulysse_02'
    || mission.missionId === 'mission_6e_conversions_piege_03';
}

export function EtudeMission({ mission, step }: { mission: SlicedHomeworkMission; step: MonoconsigneStep }) {
  if (!hasEtudeMission(mission, step)) return null;
  switch (mission.missionId) {
    case 'mission_6e_maths_terrain_01': return <Terrain numero={step.stepNumber} />;
    case 'mission_6e_fr_ulysse_02': return <Grotte numero={step.stepNumber} />;
    case 'mission_6e_conversions_piege_03': return <Cabotage numero={step.stepNumber} />;
    default: return null;
  }
}
