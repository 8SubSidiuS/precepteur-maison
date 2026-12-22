'use client';

import { useState } from 'react';
import { CadreEtude, ChoixEtude, LectureRepere, PointsEtude, type PointEtude } from '@/ui/illustrations/etudes/Planche';
import { frequencesFerry, SchemaEscale } from '@/ui/illustrations/lecons/SchemaEscale';

import type { PlayableLesson } from './data';

const ETUDES: Record<string, readonly string[]> = {
  'lecon-histoire-athenes-6e': ['athenes', 'habitants', 'assemblee'],
  'lecon-svt-plantes-6e': ['racines', 'feuille', 'pots'],
  'lecon-anglais-ferry-routine-6e': ['traversees', 'passerelle'],
};

export function peintureEscale(lesson: PlayableLesson, index: number) {
  if (lesson.provenance || !Object.hasOwn(ETUDES, lesson.lessonId)) return undefined;
  return ETUDES[lesson.lessonId][index];
}

const OBSERVATIONS: Record<string, { question: string; description: string; points: PointEtude[] }> = {
  athenes: {
    question: 'Que fait-on en haut et en bas d’Athènes ?',
    description: 'En haut, la colline sacrée des temples domine la grande place du marché en bas.',
    points: [
      { nom: 'La colline', x: 26, y: 20, texte: 'En haut, sur l’Acropole, se dresse le Parthénon, le grand temple d’Athéna.' },
      { nom: 'La place', x: 70, y: 69, texte: 'En bas, sur l’Agora, les habitants font leurs achats et débattent.' },
    ],
  },
  habitants: {
    question: 'Qui peut voter parmi ces trois habitants ?',
    description: 'Trois habitants d’Athènes au marché des potiers : un seul a le droit de voter.',
    points: [
      { nom: 'Le citoyen', x: 22, y: 59, texte: 'Parmi ces trois habitants, lui seul peut voter les lois. Il est citoyen d’Athènes.' },
      { nom: 'Le marchand', x: 49, y: 45, texte: 'Ce marchand libre vient d’une autre cité : c’est un métèque. Il ne vote pas.' },
      { nom: 'L’artisane', x: 80, y: 60, texte: 'Cette artisane vit à Athènes, mais les femmes n’avaient pas le droit de voter.' },
    ],
  },
  assemblee: {
    question: 'Comment les citoyens décident-ils d’une loi ?',
    description: 'Sur la colline de la Pnyx, un citoyen parle devant l’assemblée qui vote à main levée.',
    points: [
      { nom: 'Prendre la parole', x: 19, y: 43, texte: 'Regarde l’homme debout. Il explique aux autres pourquoi il propose de voter pour la loi.' },
      { nom: 'Voter', x: 72, y: 54, texte: 'Après le débat, les citoyens votent à main levée. Leur assemblée s’appelle l’Ecclésia.' },
    ],
  },
  racines: {
    question: 'Où la plante trouve-t-elle ce qu’il lui faut pour pousser ?',
    description: 'Un plant de haricot vu en coupe, avec ses feuilles dans l’air et ses racines dans le sol.',
    points: [
      { nom: 'Les racines', x: 50, y: 76, etiquette: { x: 8, y: 68 }, texte: 'Suis les flèches sous la terre. L’eau du sol entre dans les racines avec les sels minéraux dissous.' },
      { nom: 'Les feuilles', x: 66, y: 31, etiquette: { x: 62, y: 14 }, texte: 'Au-dessus du sol, les feuilles reçoivent la lumière du soleil. Elles prennent aussi un gaz dans l’air, le CO₂.' },
    ],
  },
  feuille: {
    question: 'Comment une grande feuille aide-t-elle la petite à pousser ?',
    description: 'Une grande feuille éclairée fabrique la nourriture qui fait pousser la jeune feuille.',
    points: [
      { nom: 'La feuille déployée', x: 72, y: 48, etiquette: { x: 76, y: 66 }, texte: 'Grâce à la lumière, la grande feuille utilise l’eau et le CO₂ pour fabriquer des sucres.' },
      { nom: 'La jeune pousse', x: 21, y: 41, etiquette: { x: 8, y: 18 }, texte: 'Suis la flèche jusqu’à la petite pousse. Elle reçoit des sucres de la grande feuille et les utilise pour grandir.' },
    ],
  },
};

/** Les traits fléchés suivent la coupe du sol et la tige réellement peintes. */
function TrajetPlante({ nom, actif }: { nom: string; actif: number }) {
  let trajets: string[];
  let pointes: string[];
  if (nom === 'racines') {
    trajets = actif === 0
      ? ['M30 90 Q36 80 42 79 T49 70', 'M64 88 Q58 77 54 77 T49 70']
      : ['M82 18 Q76 19 70 26', 'M82 29 Q77 28 73 31'];
    pointes = actif === 0
      ? ['M46 73 L49 70 L50 74']
      : ['M70 22 L70 26 L74 26', 'M74 28 L73 31 L77 32'];
  } else if (nom === 'feuille') {
    trajets = actif === 0
      ? ['M94 19 Q91 24 86 29', 'M93 28 Q92 28 89 31']
      : ['M55 49 Q44 61 32 69 Q27 65 23 52'];
    pointes = actif === 0
      ? ['M86 25 L86 29 L90 29']
      : ['M21 56 L23 52 L26 55'];
  } else return null;
  return (
    <svg aria-hidden="true" className="planche-flux" viewBox="0 0 100 100" preserveAspectRatio="none">
      {trajets.map(d => <path key={d} d={d} pathLength="1" />)}
      {pointes.map(d => <path key={d} d={d} style={{ strokeDasharray: 'none', animation: 'none' }} />)}
    </svg>
  );
}

function SchemaDetail({ nom, actif }: { nom: string; actif: number }) {
  return <details className="planche-schema">
    <summary>Voir le schéma complet</summary>
    <SchemaEscale nom={nom} actif={actif} />
  </details>;
}

export function EtudeEscale({ nom }: { nom: string }) {
  const [actif, changer] = useState(0);
  const observation = OBSERVATIONS[nom];
  if (observation) {
    return (
      <figure className="escale-etude planche-etude" data-etude={nom}>
        <p className="planche-question">{observation.question}</p>
        <CadreEtude nom={nom} alt={observation.description}>
          <TrajetPlante nom={nom} actif={actif} />
          <PointsEtude points={observation.points} actif={actif} changer={changer} />
        </CadreEtude>
        <LectureRepere points={observation.points} actif={actif} changer={changer} />
        <SchemaDetail nom={nom} actif={actif} />
      </figure>
    );
  }
  if (nom === 'pots') {
    return (
      <figure className="escale-etude planche-etude" data-etude={nom}>
        <p className="planche-question">
          Qu’est-ce qui change si on couvre le pot de droite ?
        </p>
        <CadreEtude nom={nom} alt="Deux plants identiques, sur le même établi.">
          {actif === 1 && (
            <img
              className="planche-variante"
              src="/illustrations/gouache-v1/etude-pots-couverts.webp"
              width={900}
              height={450}
              alt="Un cache opaque recouvre le plant de droite."
            />
          )}
        </CadreEtude>
        <ChoixEtude nom="Lumière du pot de droite" choix={['Éclairer les deux pots', 'Couvrir le pot de droite']} actif={actif} changer={changer} />
        <figcaption aria-live="polite">
          {actif === 0 ? 'Les deux pots reçoivent la même lumière.' : 'Seul le pot de gauche reçoit de la lumière.'} L’eau et les sels minéraux restent identiques.
        </figcaption>
        <SchemaDetail nom={nom} actif={actif} />
      </figure>
    );
  }
  if (nom === 'traversees') {
    const { en, fr, jours } = frequencesFerry[actif];
    return (
      <figure className="escale-etude planche-etude" data-etude={nom}>
        <p className="planche-question">
          Sur dix jours, combien de fois prends-tu le ferry ?
        </p>
        <CadreEtude nom={nom} alt="Le ferry rejoint le quai.">
          <div className="planche-trajets" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <span data-traversee={i < jours} key={i}>{i < jours ? '✓' : '–'}</span>
            ))}
          </div>
        </CadreEtude>
        <ChoixEtude nom="Fréquence des traversées" choix={frequencesFerry.map(mot => mot.en)} actif={actif} changer={changer} />
        <figcaption aria-live="polite">
          <span lang="en">I <strong>{en.toLowerCase()}</strong> take the ferry.</span> Ici, « {fr} » correspond à {jours} {jours > 1 ? 'jours' : 'jour'} sur dix.
        </figcaption>
        <SchemaDetail nom={nom} actif={actif} />
      </figure>
    );
  }
  return (
    <figure className="escale-etude planche-etude" data-etude={nom}>
      <p className="planche-question">
        Qui parle : la capitaine ou toi ?
      </p>
      <CadreEtude nom={nom} alt="Sur la passerelle, la capitaine vérifie son radar.">
        <span aria-hidden="true" className="planche-pronom" data-voix={actif ? 'temoin' : 'capitaine'} lang="en">{actif ? 'She' : 'I'}</span>
      </CadreEtude>
      <ChoixEtude nom="Qui vérifie le radar ?" choix={['I', 'She']} actif={actif} changer={changer} />
      <figcaption aria-live="polite" aria-atomic="true">
        <strong lang="en">{actif ? 'She' : 'I'} check{actif === 1 && <mark className="planche-encre">s</mark>} the radar.</strong>
        <p>{actif ? 'Tu parles de la capitaine. Avec « she », tu ajoutes un s à « check ».' : 'La capitaine dit « je ». En anglais, elle dit « I check ».'}</p>
      </figcaption>
      <SchemaDetail nom={nom} actif={actif} />
    </figure>
  );
}
