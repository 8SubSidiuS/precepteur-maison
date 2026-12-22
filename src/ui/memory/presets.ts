import { examExampleFor } from '@/engines/daily-life/examExamples';
import type { MemoryItem } from './items';

type Pin = [x: number, y: number, label: string, detail: string];
export type Scene = {
  type: 'scene';
  painting: 'racines' | 'feuille' | 'pots-couverts' | 'athenes' | 'habitants' | 'assemblee' | 'terrain' | 'cyclope' | 'cabotage';
  pins: [Pin, Pin];
  gate?: boolean;
};

function scene(question: string, takeaway: string, painting: Scene['painting'], first: Pin, second: Pin, gate?: boolean): MemoryItem {
  return { question, takeaway, visual: { type: 'scene', painting, pins: [first, second], gate } };
}

function pair(question: string, takeaway: string, a: string, b: string, example: string, other: string, focus?: string): MemoryItem {
  return { question, takeaway, visual: { type: 'compare', items: [
    { label: a, text: example }, { label: b, text: other, focus },
  ] } };
}

const roots = scene('Que captent les racines et les feuilles ?', 'Les racines puisent l’eau et les sels minéraux dans le sol. Les feuilles captent la lumière et absorbent le CO₂ de l’air.',
  'racines', [49, 78, 'Racines', 'Eau et sels minéraux'], [67, 32, 'Feuilles', 'Lumière et CO₂']);
const leaf = scene('Que fabrique la feuille à la lumière ?', 'Avec l’énergie de la lumière, la plante transforme l’eau et le CO₂ en sucres.',
  'feuille', [73, 48, 'Feuille éclairée', 'Elle produit des sucres.'], [21, 41, 'Jeune pousse', 'Elle les utilise pour grandir.']);
const pots = scene('Comment tester le rôle de la lumière ?', 'Les deux plantes reçoivent autant d’eau. Seule la lumière change.',
  'pots-couverts', [27, 44, 'Pot témoin', 'À la lumière'], [73, 44, 'Pot testé', 'Dans le noir']);
const places = scene('Où sont le temple et le marché ?', 'Le Parthénon domine la ville depuis l’Acropole. Le marché se tient sur l’Agora.',
  'athenes', [26, 20, 'Acropole', 'Le temple en haut'], [70, 69, 'Agora', 'Le marché en bas']);
const votes = scene('Qui vote les lois à Athènes ?', 'Dans l’Athènes antique, habiter la cité ne suffit pas pour voter.',
  'habitants', [22, 59, 'Citoyen', 'Il peut voter.'], [49, 45, 'Métèque', 'Il est libre et ne vote pas.']);
const assembly = scene('Où les citoyens votent-ils les lois ?', 'La Boulè prépare le projet. L’Ecclésia vote sur la colline de la Pnyx.',
  'assemblee', [19, 43, 'Débat', 'Un citoyen prend la parole.'], [72, 54, 'Vote', 'Les mains se lèvent.']);
const ending = pair('Que devient « check » avec « she » ?', 'Au présent simple, avec he, she ou it, le verbe prend généralement un -s.',
  'Je', 'Elle', 'I check the radar.', 'She checks the radar.', 'checks');
const frequency = pair('Où place-t-on « usually » avec le verbe « take » ?', 'Le mot d’habitude se place ici juste avant le verbe.',
  'Je prends le ferry.', 'D’habitude', 'I take the ferry.', 'I usually take the ferry.', 'usually');
const distance = pair('Comment passer des kilomètres aux mètres ?', 'La distance reste la même. En mètres, le nombre est mille fois plus grand.',
  'Un kilomètre', 'Quatre kilomètres et demi', '1 km = 1 000 m', '4,5 km = 4 500 m', '4 500');
const fence = scene('Pourquoi retirer la largeur du portail ?', 'Le portail occupe une partie du tour. À cet endroit, on ne pose pas de grillage. Il reste 146 m − 3,5 m = 142,5 m à couvrir.',
  'terrain', [84, 40, 'Tour du terrain', '146 m'], [50, 54, 'Ouverture', '3,5 m à retirer'], true);
const trick = scene('Pourquoi Ulysse choisit-il le nom « Personne » ?', 'Pour le Cyclope, « Personne » est un nom. Pour ses frères, ce mot veut dire qu’il n’y a aucun agresseur.',
  'cyclope', [16, 59, 'Ulysse', 'Il donne un faux nom.'], [43, 29, 'Le Cyclope', 'Il appelle à l’aide.']);

const lessons: Record<string, MemoryItem[]> = {
  'lecon-svt-plantes-6e': [roots, leaf, pots],
  'lecon-histoire-athenes-6e': [places, votes, assembly],
  'lecon-anglais-ferry-routine-6e': [frequency, ending],
};
const traps: Record<string, MemoryItem[]> = {
  'lecon-svt-plantes-6e': [pots, roots, leaf, roots, pots],
  'lecon-histoire-athenes-6e': [votes, assembly, votes, places, places],
  'lecon-anglais-ferry-routine-6e': [
    pair('Où va « always » ?', 'Il se place juste avant le verbe.', 'Sujet et verbe', 'Avec « toujours »',
      'She checks the compass.', 'She always checks the compass.', 'always'),
    frequency,
    pair('Quel mot signifie « jamais » ?', '« Never » veut dire « jamais ». « Always » veut dire « toujours ».', 'Never', 'Always', 'Jamais', 'Toujours'),
    pair('Que devient « watch » avec « she » ?', 'Après -ch, on ajoute -es.', 'Je', 'Elle', 'I watch the sea.', 'She watches the sea.', 'es'),
    pair('Comment dire « parfois » ?', '« Sometimes » veut dire « parfois ». « Usually » veut dire « d’habitude » : c’est plus souvent.', 'Sometimes', 'Usually', 'Parfois', 'D’habitude'),
  ],
};
const missions: Record<string, MemoryItem[]> = {
  mission_6e_maths_terrain_01: [
    scene('Comment compter tous les côtés ?', 'Le tour du rectangle comprend deux longueurs et deux largeurs.',
      'terrain', [50, 17, 'Longueurs', '2 × 48 m'], [85, 47, 'Largeurs', '2 × 25 m']),
    fence,
    pair('Comment trouver le prix du grillage ?', 'Multiplie la longueur à acheter par le prix d’un mètre.',
      'Pour un mètre', 'Pour tout le grillage', '1 m → 10 €', '142,5 m → 1 425 €'),
  ],
  mission_6e_fr_ulysse_02: [trick, pair('Que comprennent les frères du Cyclope ?', 'Le mot « personne » a deux sens. C’est ce qui fait réussir la ruse.',
    'Le Cyclope veut dire', 'Ses frères comprennent', '« Personne » est le nom de mon agresseur.', 'Il n’y a aucun agresseur.')],
  mission_6e_conversions_piege_03: [
    distance,
    scene('Pourquoi convertir avant de faire la somme ?', 'Une fois les deux distances en mètres, on peut additionner 4 500 m et 200 m pour obtenir 4 700 m.',
      'cabotage', [36, 48, 'Premier trajet', '4,5 km = 4 500 m'], [86, 53, 'Vers le quai', 'Encore 200 m']),
  ],
};

export function builtInLesson(id: string, number: number): MemoryItem | undefined {
  return Object.hasOwn(lessons, id) ? lessons[id][number - 1] : undefined;
}
export function builtInTrap(id: string, statement: string): MemoryItem | undefined {
  const prefix = { 'lecon-svt-plantes-6e': 'svt', 'lecon-histoire-athenes-6e': 'ath', 'lecon-anglais-ferry-routine-6e': 'en' }[id];
  const match = /^trap-(ath|svt|en)-([1-5])$/u.exec(statement);
  return match && match[1] === prefix ? traps[id][Number(match[2]) - 1] : undefined;
}
export function builtInRole(id: string) {
  return builtInLesson(id, id === 'lecon-histoire-athenes-6e' ? 3 : id === 'lecon-anglais-ferry-routine-6e' ? 2 : 1);
}
export function builtInMission(id: string, number: number): MemoryItem | undefined {
  return Object.hasOwn(missions, id) ? missions[id][number - 1] : undefined;
}
export function flashItem(id: string): MemoryItem | undefined {
  if (id === 'mission_6e_conversions_piege_03') return distance;
  if (id === 'mission_6e_maths_terrain_01') return fence;
  if (id === 'mission_6e_fr_ulysse_02') return trick;
}

export function examVisual(source:string, question:string):MemoryItem|undefined {
  const example=examExampleFor(source,question);
  if (!example) return;
  if (source==='echo-lecon-anglais-ferry-routine-6e-e1')
    return {question,takeaway:example[1]==='always'?'Always = toujours.':'Sometimes = parfois.',
      visual:{type:'week',every:example[1]==='always'}};
  if (source==='echo-lecon-svt-plantes-6e-e1')
    return pair(question,'À la lumière, la feuille fabrique des sucres.','Gaz utilisé','Gaz libéré',
      'Dioxyde de carbone (CO₂)','Dioxygène (O₂)');
  return pair(question,'Chaque colline a son rôle.','Acropole','Pnyx','Le Parthénon','Le vote des citoyens');
}
