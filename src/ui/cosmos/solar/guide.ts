import type { SolarLab } from './topics';

import type { ModelGuide } from '../GuidedModelLab';

export const SOLAR_GUIDES: Record<SolarLab, ModelGuide> = {
  crepuscule: {
    retryHints: {
      0: 'Appuie sur « Juste après le coucher », puis sur « Nuage haut · 12 km ». Quel astre vois-tu dans la petite fenêtre ?',
      2: 'Appuie sur « Juste après le coucher », puis sur « Nuage haut · 12 km ». Regarde la petite fenêtre du dessin : y vois-tu la Lune ?',
    },
    intro: 'Quand la Terre tourne, ta ville passe du jour à la nuit. Regardons ce qui se passe juste après que le Soleil a disparu sous l’horizon.',
    predict: { prompt: 'Juste après la disparition du Soleil sous l’horizon, comment est le ciel ?', choices: ['Il reste un peu de lumière.', 'Il devient noir tout de suite.', 'Il garde les couleurs du midi.'] },
    test: 'Appuie sur « Juste après le coucher », puis compare « Nuage bas · 1 km » et « Nuage haut · 12 km ».',
    observation: 'Au sol, il fait déjà plus sombre. Plus haut, le Soleil éclaire encore l’air et les nuages.',
    compare: { prompt: 'Pourquoi reste-t-il une lueur après le coucher du Soleil ?', choices: ['Les océans brillent.', 'Le Soleil éclaire encore l’air en altitude.', 'La Lune éclaire toujours le ciel.'] },
    correct: 1, hint: 'Appuie sur « Juste après le coucher », puis passe de « Nuage bas · 1 km » à « Nuage haut · 12 km ».',
    conclusion: 'Le sol entre dans l’ombre en premier. Plus haut, l’air reçoit encore les rayons du Soleil, car la Terre est ronde. Il renvoie une lueur vers nous : c’est le crépuscule.',
  },
  'fuseaux-horaires': {
    retryHints: {
      0: 'Lis l’heure de la ville à comparer. Choisis une autre ville, puis relis son horloge. Est-ce toujours la même heure ?',
      1: 'Lis la date de la ville à comparer. Choisis ensuite une ville très loin, comme Tokyo. Est-ce toujours la même date ?',
    },
    intro: 'Tu téléphones en direct à un ami qui habite loin sur la Terre. Regarde vos deux horloges et vos deux fenêtres au même moment.',
    predict: { prompt: 'Quand il est midi chez toi, quelle heure peut-il être ailleurs sur Terre ?',
      choices: ['Toujours midi.', 'Une autre heure.', 'Toujours minuit.'] },
    test: 'Appuie sur « Avancer les deux horloges de 6 h », puis compare les heures et les dates des deux villes.',
    observation: 'C’est le même instant dans les deux villes, mais leurs horloges n’affichent pas la même heure. Parfois, même la date est différente.',
    compare: { prompt: 'Change la « Ville à comparer » sans toucher au temps. Qu’est-ce qui ne change pas ?',
      choices: ['L’heure sur l’horloge.', 'La date sur le calendrier.', 'L’instant observé.'] },
    correct: 2, hint: 'Choisis une autre « Ville à comparer ». Lis son horloge et sa date avant, puis après ton choix.',
    conclusion: 'À un même instant, une moitié de la Terre est face au Soleil et l’autre est dans la nuit. Chaque région règle donc ses horloges à peu près sur le Soleil qu’elle voit. Une région où toutes les horloges montrent la même heure s’appelle un fuseau horaire.',
  },
  marees: {
    retryHints: {
      0: 'Compte les morceaux de la première bande. La deuxième bande en couvre-t-elle la moitié ?',
      1: 'La deuxième bande est plus courte. Combien de ses longueurs peux-tu ranger dans la première ?',
    },
    intro: 'Imagine la Terre couverte d’un océan lisse. La Lune attire cette eau et soulève deux bosses de marée.',
    predict: { prompt: 'Si tu éloignes la Lune de la Terre, que font les bosses de marée ?',
      choices: ['Elles grandissent.', 'Elles diminuent.', 'Elles restent identiques.'] },
    observation: 'Plus la Lune s’éloigne, moins elle étire l’océan : la bosse d’eau rétrécit très vite.',
    test: 'Appuie sur « Deux fois la distance moyenne » pour comparer les deux bandes sous le dessin.',
    compare: { prompt: 'Quand la Lune est deux fois plus loin, que devient la hauteur de sa bosse d’eau ?',
      choices: ['Elle est divisée par deux.', 'Elle double.', 'Elle est divisée par huit.'] },
    correct: 2, hint: 'Choisis « Deux fois la distance moyenne ». La deuxième bande mesure un seul morceau de la première. Compte les morceaux.',
    conclusion: 'Quand la Lune est deux fois plus loin, sa bosse d’eau est huit fois plus petite. On compare ici l’effet de la Lune seule. Sur la plage, le Soleil agit aussi.',
  },
  cometes: {
    retryHints: {
      0: 'Appuie sur « Couper le vent ». Regarde les petits grains. Les vois-tu toujours ?',
      2: 'Garde la lumière allumée. Coupe le vent solaire et cherche les grains orange et crème.',
    },
    intro: 'Le noyau de Halley contient de la glace et des poussières. Suis la comète quand elle passe près du Soleil.',
    predict: { prompt: 'Quand Halley s’approche du Soleil, que reçoit chaque mètre carré de sa surface éclairée ?',
      choices: ['Davantage de lumière.', 'La même lumière.', 'Moins de lumière.'] },
    observation: 'Plus Halley se rapproche du Soleil, plus elle reçoit de lumière. De la glace se transforme en gaz qui entraîne des grains de poussière.',
    test: 'Appuie sur « Au plus près du Soleil » et repère la queue bleue (gaz) et les grains de poussière.',
    compare: { prompt: 'Coupe le vent solaire en gardant la lumière allumée. Quelle queue disparaît ?',
      choices: ['La queue de poussières.', 'La queue de gaz chargé d’électricité.', 'Les deux queues.'] },
    correct: 1, hint: 'Garde la lumière allumée, appuie sur « Couper le vent », puis regarde si la queue bleue est encore là.',
    conclusion: 'Le vent solaire entraîne les ions, des particules de gaz chargées d’électricité, loin du Soleil. Les grains de poussière, poussés par la lumière, suivent un chemin courbe.',
  },
  saisons: {
    retryHints: {
      0: 'Appuie sur « Solstice de décembre » et « Axe réel (23,4°) », puis compare les durées du jour. Dans quel jardin la bande dorée est-elle la plus longue ?',
      2: 'Vérifie que « Axe réel (23,4°) » et « Solstice de décembre » sont bien choisis. Puis relis les deux durées du jour. Sont-elles égales ?',
    },
    intro: 'Deux jardins sont à la même distance de l’équateur : l’un au nord, l’autre au sud. Sous chacun, la bande dorée indique les heures de jour.',
    predict: { prompt: 'En juin, le pôle Nord penche vers le Soleil. Où fait-il jour le plus longtemps ?',
      choices: ['Au nord.', 'Au sud.', 'Aussi longtemps dans les deux jardins.'] },
    observation: 'En juin, le jardin du nord reste plus longtemps au soleil. Si on redresse l’axe, nos deux jardins ont chacun 12 h de jour.',
    test: 'Appuie sur « Axe à 0° » pour redresser la Terre et regarde les durées du jour devenir égales.',
    compare: { prompt: 'Choisis « Solstice de décembre » avec « Axe réel (23,4°) ». Où le jour dure-t-il le plus longtemps ?',
      choices: ['Au nord.', 'Au sud.', 'Aussi longtemps dans les deux jardins.'] },
    correct: 1, hint: 'Appuie sur « Axe réel (23,4°) » puis « Solstice de décembre », et lis la durée du jour sous chaque jardin.',
    conclusion: 'L’axe de la Terre est incliné. En décembre, le pôle Sud penche vers le Soleil. Au sud, les journées sont plus longues et les rayons arrivent plus directement.',
  },
  orbites: {
    retryHints: {
      0: 'Le chemin est 2 fois plus long, et la planète y avance moins vite. Appuie sur « 3 UA » et lis la phrase sous les boutons. Le tour dure-t-il seulement 2 fois plus longtemps ?',
      1: 'Appuie sur « 3 UA » et lis la phrase sous les boutons. Elle dit par combien la durée d’un tour est multipliée.',
    },
    intro: 'Cette planète suit une orbite ovale. On la regarde à deux endroits, pendant la même durée : près du Soleil (orange) et loin du Soleil (violet).',
    predict: { prompt: 'Sur son orbite ovale, où la planète va-t-elle le plus vite ?',
      choices: ['Près du Soleil.', 'Loin du Soleil.', 'Elle garde la même vitesse.'] },
    observation: 'Près du Soleil, l’attraction est plus forte : la planète va plus vite et fait plus de chemin dans le même temps.',
    test: 'Appuie sur « Voir les deux passages complets » pour comparer la longueur des deux bandes.',
    compare: { prompt: 'Compare l’orbite à 1,5 UA et celle deux fois plus large à 3 UA. Par combien est multipliée la durée d’un tour ?',
      choices: ['Par 2.', 'Par 4.', 'Par environ 2,83.'] },
    correct: 2, hint: 'Appuie sur « 3 UA », puis lis la phrase qui compare les deux durées juste sous les boutons.',
    conclusion: 'Sur une orbite deux fois plus large, le tour dure environ 2,83 fois plus longtemps. Le chemin est deux fois plus long. En plus, la planète avance moins vite, car le Soleil l’attire de plus loin.',
  },
};
