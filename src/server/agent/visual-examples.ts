import type { LessonSubject } from '@/shared/agent/college-subjects';
import type { CardGraphic, VisualCard } from '@/engines/lesson-visual/activities/visual-cards';
import type { VisualDocument } from './visual-composer';

function cards(title: string, context: string, ...cards: VisualCard[]): VisualDocument {
  return { title, context, source: 'Exemples créés pour cet exercice.', material: { type: 'visual_cards', cards } };
}
function draw(graphic: CardGraphic, clue: string, label: string, explanation: string) {
  return { graphic, clue, label, explanation };
}
function mark(clue: string, focus: string, label: string, explanation: string) {
  return { clue, focus, label, explanation };
}
function hours(language: string, three: string, six: string) {
  return cards('Dire l’heure en ' + language, 'La petite aiguille indique les heures. La grande indique les minutes.',
    draw({ type: 'clock', hour: 3, minute: 0 }, 'Comment dire cette heure ?', three, 'La petite aiguille vise le 3. Il est trois heures.'),
    draw({ type: 'clock', hour: 6, minute: 30 }, 'Comment dire cette heure ?', six, 'La petite aiguille a dépassé le 6. La grande a fait un demi-tour. Il est six heures et demie.'));
}

// These are editable starting points, independent of the family and of the curriculum.
export const visualExamples: Record<LessonSubject | 'autre', VisualDocument> = {
  maths: cards('Partager une bande', 'Compte les parts égales, puis celles qui sont hachurées. Le nombre du bas donne le total des parts.',
    draw({ type: 'fraction', parts: 4, filled: 3 }, 'Quelle fraction de la bande est hachurée ?', '3/4', 'Trois parts sur quatre sont hachurées. On lit « trois quarts ».'),
    draw({ type: 'fraction', parts: 4, filled: 1 }, 'Quelle fraction de la bande est hachurée ?', '1/4', 'Une part sur quatre est hachurée. On lit « un quart ».'),
    draw({ type: 'fraction', parts: 3, filled: 1 }, 'Quelle fraction de la bande est hachurée ?', '1/3', 'La bande est partagée en trois parts égales. Une seule est hachurée.')),
  francais: cards('Qui fait quoi ?', 'Repère le rôle du groupe souligné dans la phrase.',
    mark('Le renard traverse le jardin.', 'Le renard', 'Sujet', 'Qui traverse le jardin ? C’est le renard.'),
    mark('Le renard traverse le jardin.', 'traverse', 'Verbe', 'Au futur, on dira « traversera ». Ce mot change avec le temps.'),
    mark('Les enfants observent le renard.', 'Les enfants', 'Sujet', 'Ce sont les enfants qui observent le renard.')),
  histoire_geo: { title: 'Du nord au sud de la France', context: 'Le nord est en haut de la carte. Repère les trois villes et cherche celle qui borde la Méditerranée.',
    material: { type: 'map', base: 'france', places: [
      { label: 'Paris', lon: 2.35, lat: 48.86 }, { label: 'Marseille', lon: 5.37, lat: 43.30 }, { label: 'Lyon', lon: 4.84, lat: 45.76 },
    ] } },
  svt: { title: 'Observer une cellule animale', context: 'Ce schéma simplifié montre une cellule et son noyau. Les couleurs servent à distinguer les parties.',
    material: { type: 'diagram', description: 'Un grand ovale délimité par la membrane contient le cytoplasme. Un petit ovale dans le cytoplasme représente le noyau.',
      shapes: [
        { form: 'ellipse', x: 7, y: 7, end_x: 93, end_y: 93, color: 'green' },
        { form: 'ellipse', x: 51, y: 26, end_x: 78, end_y: 74, color: 'pink' },
      ], zones: [{ label: 'Noyau', x: 64, y: 50 }, { label: 'Cytoplasme', x: 30, y: 50 }, { label: 'Membrane', x: 50, y: 93 }] } },
  anglais: hours('anglais', 'It’s three o’clock.', 'It’s half past six.'),
  physique_chimie: { title: 'Un verre d’eau se réchauffe', context: 'Lis le temps en minutes sur l’axe horizontal et la température en degrés Celsius sur l’axe vertical.',
    source: 'Mesures inventées pour cet exercice.', material: { type: 'chart', style: 'line', task: 'read', target_x: 4,
      x_label: 'Temps', x_unit: 'min', y_label: 'Température', unit: '°C',
      data: [{ x: 0, y: 8 }, { x: 2, y: 12 }, { x: 4, y: 14 }, { x: 6, y: 16 }] } },
  emc: cards('Une règle ou un avis ?', 'Dans ce conseil de classe inventé, lis chaque phrase. Cherche si elle vaut pour tout le monde ou pour une seule personne.',
    mark('Chacun doit attendre son tour.', 'doit', 'Règle', 'La phrase dit ce que tout le monde doit faire.'),
    mark('Je préfère parler en premier.', 'Je préfère', 'Avis personnel', 'La personne dit ce qu’elle préfère.')),
  technologie: { title: 'Une lampe automatique', context: 'Suis les flèches de haut en bas pour comprendre ce qui se passe quand une personne entre dans la pièce.',
    material: { type: 'chain', arrow_meaning: 'Chaque flèche explique comment une étape déclenche la suivante.',
      start: 'Une personne entre', links: [
        { label: 'Elle bouge devant le capteur', to: 'Le capteur détecte le mouvement' },
        { label: 'Le capteur envoie un signal', to: 'Le boîtier commande la lampe' },
        { label: 'La lampe reçoit du courant', to: 'La pièce est éclairée' },
      ] } },
  enseignement_complementaire: { title: 'Le trajet d’un message', context: 'La flèche indique dans quel sens le message circule entre deux appareils.',
    material: { type: 'diagram', description: 'Le boîtier de gauche émet un message. La flèche va vers le boîtier de droite, qui le reçoit.',
      shapes: [
        { form: 'box', x: 4, y: 29, end_x: 30, end_y: 71, color: 'blue' },
        { form: 'arrow', x: 32, y: 50, end_x: 67, end_y: 50, color: 'grey' },
        { form: 'box', x: 70, y: 29, end_x: 96, end_y: 71, color: 'gold' },
      ], zones: [{ label: 'Émetteur', x: 17, y: 50 }, { label: 'Récepteur', x: 83, y: 50 }] } },
  arts_plastiques: cards('Cadrer un paysage', 'La ligne d’horizon sépare le ciel et la mer. Sa place modifie la part de ciel dans le cadre.',
    draw({ type: 'composition', horizon: 70, sun: 30 }, 'Où se trouve l’horizon ?', 'En bas du cadre', 'Le ciel occupe la plus grande partie du dessin.'),
    draw({ type: 'composition', horizon: 30, sun: 65 }, 'Où se trouve l’horizon ?', 'En haut du cadre', 'La mer occupe la plus grande partie du dessin.')),
  education_musicale: cards('Quatre pulsations', 'Suis les ronds de gauche à droite à vitesse régulière. Frappe seulement sur les ronds pleins.',
    draw({ type: 'rhythm', beats: ['hit','rest','hit','rest'] }, 'Quand frappes-tu ?', 'Sur 1 et 3', 'Une frappe alterne avec un silence.'),
    draw({ type: 'rhythm', beats: ['hit','hit','rest','rest'] }, 'Quand frappes-tu ?', 'Sur 1 et 2', 'Deux frappes se suivent avant deux silences.')),
  eps: cards('Suivre une course sur un plan', 'Suis les flèches depuis le départ. Imagine que tu avances dans le sens de la première flèche.',
    draw({ type: 'route', moves: ['up','up','left','left'] }, 'Dans quel sens tournes-tu ?', 'À gauche', 'Tu avances vers le haut du plan, puis vers le bord gauche.'),
    draw({ type: 'route', moves: ['up','right','right'] }, 'Dans quel sens tournes-tu ?', 'À droite', 'Tu avances vers le haut du plan, puis vers le bord droit.')),
  espagnol: hours('espagnol', 'Son las tres.', 'Son las seis y media.'),
  allemand: hours('allemand', 'Es ist drei Uhr.', 'Es ist halb sieben.'),
  italien: hours('italien', 'Sono le tre.', 'Sono le sei e mezza.'),
  portugais: hours('portugais', 'São três horas.', 'São seis e meia.'),
  langue_vivante: cards('Se présenter en anglais', 'Observe le groupe souligné pour savoir quelle information est donnée. Adapte les phrases à la langue étudiée.',
    mark('My name is Robin.', 'My name', 'Prénom', '« My name » introduit le nom de la personne.'),
    mark('I am ten years old.', 'years old', 'Âge', '« Ten years old » signifie « dix ans ».')),
  langue_regionale: cards('Les lieux sur un panneau bilingue', 'À chaque nom breton correspond le nom français d’une ville. Observe leurs lettres.',
    mark('Direction Roazhon', 'Roazhon', 'Rennes', 'Roazhon est le nom breton de Rennes. Les deux noms commencent par R.'),
    mark('Direction Naoned', 'Naoned', 'Nantes', 'Naoned est le nom breton de Nantes. Les deux noms commencent par Na.')),
  latin: cards('Les nombres romains', 'Observe la position du I par rapport au V qui vaut cinq.',
    mark('IV', 'I', 'Quatre', 'Le I placé avant V enlève une unité à cinq.'),
    mark('VI', 'I', 'Six', 'Le I placé après V ajoute une unité à cinq.')),
  grec: cards('Les premières lettres grecques', 'Observe le couple formé par la majuscule et la minuscule.',
    mark('Α α', 'α', 'Alpha', 'La minuscule alpha forme une boucle.'),
    mark('Β β', 'β', 'Bêta', 'La minuscule bêta présente deux boucles.')),
  histoire_des_arts: { title: 'L’histoire d’une fresque', context: 'Une fresque est une peinture faite sur un mur. Celle-ci est inventée. Elle a été restaurée, c’est-à-dire réparée. Cherche la date juste avant et la date juste après cette réparation.',
    source: 'Dates inventées pour cet exercice.', material: { type: 'timeline', period: 'century', events: [
      { year: 1850, label: 'Restauration de la fresque' }, { year: 1472, label: 'Création de la fresque' }, { year: 2020, label: 'Photographie de la fresque' },
    ] } },
  chant_choral: cards('Entrer au bon moment', 'Sur chaque rond plein, chante « la ». Sur un rond vide, garde le silence.',
    draw({ type: 'rhythm', beats: ['rest','hit','hit','hit'] }, 'Quand commence le chant ?', 'Au deuxième temps', 'Tu laisses passer un temps avant de chanter.'),
    draw({ type: 'rhythm', beats: ['rest','rest','hit','hit'] }, 'Quand commence le chant ?', 'Au troisième temps', 'Tu laisses passer deux temps avant de chanter.')),
  cultures_europeennes: { title: 'Trois capitales européennes', context: 'Observe la position de ces trois capitales par rapport à la mer et aux frontières.',
    material: { type: 'map', base: 'europe', places: [
      { label: 'Lisbonne', lon: -9.14, lat: 38.72 }, { label: 'Berlin', lon: 13.40, lat: 52.52 }, { label: 'Rome', lon: 12.50, lat: 41.90 },
    ] } },
  education_aux_medias: cards('Lire un article', 'Dans ce journal imaginaire, cherche ce qu’on peut vérifier et ce qui est seulement un avis.',
    mark('Le film dure 90 minutes.', '90 minutes', 'Information vérifiable', 'On peut mesurer la durée du film.'),
    mark('Le film est passionnant.', 'passionnant', 'Opinion', 'Un autre spectateur peut avoir un avis différent.')),
  autre: cards('Comparer des ouvertures', 'Compare la zone colorée au coin d’une feuille rectangulaire.',
    draw({ type: 'angle', degrees: 45 }, 'Quelle est la nature de cet angle ?', 'Aigu', 'Son ouverture est plus petite que celle d’un angle droit.'),
    draw({ type: 'angle', degrees: 90 }, 'Quelle est la nature de cet angle ?', 'Droit', 'Il a la même ouverture que le coin de la feuille.'),
    draw({ type: 'angle', degrees: 135 }, 'Quelle est la nature de cet angle ?', 'Obtus', 'Il est plus ouvert qu’un angle droit et moins ouvert qu’un angle plat.')),
};
