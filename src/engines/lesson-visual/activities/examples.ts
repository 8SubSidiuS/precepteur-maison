import type { Workshop } from './schema';

const workshop = (
  instruction: string,
  activity: Workshop['activity'],
  response?: Workshop['response']
): Workshop => ({
  kind: 'learning_activity',
  version: 1,
  instruction,
  activity,
  ...(response && { response }),
});

// These working examples are also rendered and validated by the connector contract tests.
export const workshopExamples = [
  workshop(
    'Mesure l’ouverture de l’angle BOA avec le rapporteur.',
    {
      type: 'geometry',
      points: [
        { name: 'B', x: 3, y: 4 },
        { name: 'O', x: 10, y: 4 },
        { name: 'A', x: 10, y: 10 },
      ],
      segments: [
        ['B', 'O'],
        ['O', 'A'],
      ],
      angles: [],
      lengths: [],
    },
    { type: 'number', prompt: 'Combien mesure l’angle BOA (en degrés) ?', value: 90, unit: '°', tolerance: 1 }
  ),
  workshop('Place Paris et Marseille sur la carte de France.', {
    type: 'map',
    base: 'france',
    places: [
      { label: 'Paris', lon: 2.35, lat: 48.86 },
      { label: 'Marseille', lon: 5.37, lat: 43.3 },
    ],
  }),
  workshop('Place chaque zone de cette grande ville sur le croquis.', {
    type: 'diagram',
    shapes: [
      { form: 'ellipse', color: 'green', x: 8, y: 8, end_x: 94, end_y: 94 },
      { form: 'ellipse', color: 'gold', x: 24, y: 20, end_x: 77, end_y: 78 },
      { form: 'ellipse', color: 'pink', x: 43, y: 34, end_x: 62, end_y: 63 },
      { form: 'line', color: 'blue', x: 0, y: 75, end_x: 100, end_y: 48 },
    ],
    zones: [
      { label: 'Centre-ville', x: 53, y: 45 },
      { label: 'Banlieue proche', x: 32, y: 55 },
      { label: 'Villages autour (périurbain)', x: 78, y: 32 },
    ],
  }),
  workshop('Place les deux repères sur ce tableau d’Édouard Manet.', {
    type: 'diagram',
    image: 'railway',
    shapes: [],
    zones: [
      { label: 'Livre devant (premier plan)', x: 34, y: 73 },
      { label: 'Fumée au loin (arrière-plan)', x: 68, y: 12 },
    ],
  }),
  workshop('Dans cette simulation, choisis « Avec le fil ». Compare les deux valeurs de l’intensité du courant.', {
    type: 'electric_meter',
    voltage: 4.5,
    load_ohm: 10,
    internal_ohm: 2,
  }),
  workshop('Lis sur la courbe la température à 12 h (midi).', {
    type: 'chart',
    style: 'line',
    x_label: 'Heure',
    y_label: 'Température',
    unit: '°C',
    data: [
      { x: 8, y: 8 },
      { x: 10, y: 12 },
      { x: 12, y: 16 },
      { x: 14, y: 18 },
    ],
    target: 2,
    task: 'read',
  }),
  workshop(
    'Écoute la phrase. Tu peux la réécouter avant de vérifier.',
    { type: 'listening', lines: [{ language: 'fr-FR', text: 'La lune éclaire le jardin.' }] },
    { type: 'short_text', prompt: 'Écris la phrase que tu viens d’entendre.', accepted: ['La lune éclaire le jardin.'] }
  ),
  workshop('Reproduis le rythme des quatre coups de tambour.', {
    type: 'rhythm',
    bpm: 90,
    beats: [1, 1, 2, 1],
    timbre: 'drum',
  }),
  workshop('Place le rôle de chaque morceau de la phrase.', {
    type: 'annotation',
    segments: [
      { text: 'Le petit renard', tag: 'Qui fait l’action (sujet)' },
      { text: 'traverse', tag: 'Action (verbe)' },
      { text: 'la clairière', tag: 'Ce qu’il traverse (complément)' },
      { text: '.' },
    ],
  }),
  workshop('Fais tourner la petite roue pour observer comment tourne la grande roue.', {
    type: 'simulation',
    model: 'gears',
    factor: 2,
  }),
  workshop('Lance les blocs un par un pour voir où arrive Cap.', {
    type: 'blocks',
    scene: 'cap-quai-sequence',
  }),
  workshop(
    'Déplie la boîte à plat pour compter toutes ses faces.',
    { type: 'solid_net', width: 4, height: 3, depth: 2 },
    { type: 'number', prompt: 'Combien de faces comptes-tu sur cette boîte ?', value: 6, unit: '', tolerance: 0 }
  ),
  workshop('Regarde le bas du creux de l’eau pour lire le volume.', {
    type: 'graduated_reading',
    instrument: 'cylinder',
    start: 0,
    step: 2,
    divisions: 10,
    tick: 6,
    unit: 'mL',
  }),
  workshop('Monte le curseur de lumière verte pour voir quelle couleur apparaît avec le rouge.', {
    type: 'light_mix',
    rgb: [100, 0, 0],
  }),
  workshop('Déplace le point de fuite F pour voir quelles lignes pivotent avec lui.', {
    type: 'perspective',
    vanishing_x: 50,
    horizon: 30,
  }),
  workshop('Augmente le zoom du microscope pour observer de près une cellule d’oignon.', {
    type: 'microscope',
    specimen: 'onion_epidermis',
    zoom: 1,
  }),
  workshop('Écoute chaque extrait sonore pour reconnaître le son des instruments.', {
    type: 'recorded_listening',
    tracks: [
      { clip: 'violin', caption: 'Premier instrument' },
      { clip: 'clarinet', caption: 'Deuxième instrument' },
      {
        clip: 'ode',
        caption: 'Mélodie à la flûte',
        markers: [
          { seconds: 0, label: 'Début du thème' },
          { seconds: 8, label: 'Suite du thème' },
        ],
      },
    ],
  }),
  workshop(
    'La médiatrice coupe le segment [AB] en son milieu et forme un angle droit avec lui.',
    { type: 'practice' },
    {
      type: 'order',
      prompt: 'Remets les étapes de la construction dans l’ordre.',
      items: [
        'Tracer le segment [AB].',
        'Tracer deux cercles de centres A et B, rayon AB.',
        'Tracer la droite qui joint leurs intersections.',
      ],
    }
  ),
  workshop(
    'Tu veux mesurer une durée, une longueur et une masse.',
    { type: 'practice' },
    {
      type: 'pairs',
      prompt: 'Quelle unité convient à chaque mesure ?',
      pairs: [
        { left: 'Durée d’une course', right: 'seconde (s)' },
        { left: 'Longueur d’une table', right: 'mètre (m)' },
        { left: 'Masse d’un cartable', right: 'kilogramme (kg)' },
      ],
    }
  ),
];
