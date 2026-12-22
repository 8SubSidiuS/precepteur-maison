import type { ObservatoryLab } from './ObservatoryNavigation';

interface Discovery {
  question: string;
  context: string;
  guess: string;
  choices: [string, string, string];
  views: [string, string];
  actions: [string, string];
  look: string;
  readings: [string, string];
  check: string;
  answers: [string, string, string];
  correct: number;
  retryHints: Partial<Record<number, string>>;
  why: string;
}

export const firstDiscoveries: Record<ObservatoryLab, Discovery> = {
  marees: {
    views: ['La Lune à sa distance habituelle', 'La Lune deux fois plus loin'],
    question: 'La Lune peut-elle soulever la mer de très loin ?',
    context: 'Ici, on regarde seulement l’effet de la Lune. Le trait bleu indique la hauteur de l’eau face à elle. Les pointillés dorés gardent la première mesure.',
    guess: 'Si la Lune était deux fois plus loin, où arriverait l’eau ?',
    choices: ['Elle dépassera la marque.', 'Elle descendra sous la marque.', 'Elle restera à la marque.'],
    actions: ['Ramener la Lune', 'Éloigner la Lune'], look: 'Compare le bord bleu de l’eau à la marque dorée.',
    readings: ['Au départ, le bord bleu de l’eau touche la marque dorée.', 'Deux fois plus loin, la bosse dépasse encore 0 cm, mais reste bien sous la marque dorée.'],
    check: 'Quand la Lune était loin, où arrivait l’eau ?', answers: ['Plus haut que la marque.', 'Tout en bas, au niveau zéro.', 'Entre zéro et la marque.'],
    correct: 2, retryHints: {
      0: 'Quand la Lune est loin, le bord bleu est-il au-dessus ou en dessous des pointillés dorés ?',
      1: 'Regarde le trait à 0 cm. Vois-tu encore de l’eau bleue juste au-dessus ?',
    },
    why: 'La Lune tire plus fort sur l’eau proche d’elle que sur le centre de la Terre. Cela soulève l’océan ! Plus la Lune est loin, plus cette bosse d’eau devient petite.',
  },
  orbites: {
    question: 'Pourquoi la planète fait-elle le tour du Soleil ?',
    context: 'Comme une balle déjà lancée dans l’espace, la planète avance. À côté d’elle part une copie imaginaire que le Soleil n’attire pas.',
    views: ['Au même point de départ', '90 jours plus tard'],
    guess: 'Quel chemin prendra la copie, que le Soleil n’attire pas ?',
    choices: ['Elle continuera tout droit.', 'Elle tournera vers le Soleil.', 'Elle restera sur place.'],
    actions: ['Revenir au départ', 'Avancer de 90 jours'],
    look: 'La planète et le cercle vide suivent-ils le même chemin ?',
    readings: ['La planète et sa copie partent vers la droite. Le Soleil attire seulement la planète.', 'Sans gravité, le cercle vide a filé tout droit. Attirée par le Soleil, la planète a tourné !'],
    check: 'Qu’est-ce qui courbe le chemin de la planète ?',
    answers: ['La planète tourne sur elle-même.', 'Le Soleil la pousse en avant.', 'Le Soleil l’attire vers lui.'],
    correct: 2, retryHints: {
      0: 'Tourner sur soi-même crée le jour et la nuit, mais ne courbe pas la route dans l’espace ! Vers quel astre le disque plein tourne-t-il ?',
      1: 'Regarde la ligne droite de la copie : de quel côté la planète s’en écarte-t-elle ? Vers le Soleil !',
    },
    why: 'Sans gravité, la planète filerait tout droit. Comme elle avance vite pendant que le Soleil la tire vers lui, elle tombe sans jamais le toucher : c’est une orbite !',
  },
  crepuscule: {
    views: ['Au sol, à 0 km', 'Sur le nuage, à 6 km'],
    question: 'Pourquoi ce nuage est-il encore éclairé quand le Soleil s’est couché ?',
    context: 'À Montréal, le Soleil vient de se coucher. Imagine que tu montes à 6 km de haut sans laisser passer une seule seconde.',
    guess: 'Tout en haut du nuage, que verrais-tu vers l’horizon ?', choices: ['Encore un bout de Soleil.', 'Toujours le même ciel qu’au sol.', 'Deux soleils.'],
    actions: ['Redescendre au sol', 'Monter sur le nuage'], look: 'Au même instant, regarde entre les flèches.',
    readings: ['Depuis le sol, l’arrondi de la Terre cache déjà tout le Soleil.', 'À 6 km de haut, au même instant, un morceau du Soleil dépasse encore de l’horizon !'],
    check: 'Comment le nuage peut-il rester éclairé après le coucher ?', answers: ['Le nuage fabrique de la lumière.', 'Là-haut, le Soleil l’éclaire encore.', 'Le Soleil est remonté dans le ciel.'],
    correct: 1, retryHints: {
      0: 'Le nuage ne brille pas tout seul. Quelle lumière vois-tu entre les deux flèches ?',
      2: 'C’est la même seconde sur les deux images. Qui a bougé, toi ou le Soleil ?',
    },
    why: 'La Terre est ronde. En montant, tu vois plus loin par-dessus son bord. Le Soleil éclaire encore le haut du nuage alors que le sol est déjà dans l’ombre.',
  },
  'fuseaux-horaires': {
    views: ['Le premier appel', 'Six heures plus tard'],
    question: 'Peut-il faire jour chez ton amie quand il fait nuit chez toi ?',
    context: 'À Montréal, il fait nuit. Tu appelles au téléphone une amie qui habite Tokyo, de l’autre côté de la Terre.',
    guess: 'Pendant votre appel, vos deux horloges affichent-elles la même heure ?',
    choices: ['Oui, la même heure.', 'Non, deux heures différentes.', 'Oui, minuit toutes les deux.'],
    actions: ['Revenir au premier appel', 'Rappeler six heures plus tard'], look: 'À chaque appel, lis la date et l’heure dans les deux villes.',
    readings: ['1er appel : 22 h à Montréal (14 janvier, nuit) et midi à Tokyo (15 janvier, plein jour) !', '6 heures plus tard : 4 h à Montréal et 18 h à Tokyo. Six heures ont passé sur les deux horloges.'],
    check: 'Qu’est-ce qui était pareil pour vous deux ?', answers: ['L’heure affichée.', 'La position du Soleil dans la fenêtre.', 'Le temps écoulé entre les appels.'],
    correct: 2, retryHints: {
      0: 'Compare 22 h et 12 h : les heures affichées sont différentes ! En revanche, combien d’heures ont passé entre les deux appels ?',
      1: 'Il faisait nuit à Montréal et jour à Tokyo ! Compte plutôt de combien d’heures chaque horloge a avancé.',
    },
    why: 'La Terre tourne devant le Soleil : une moitié est au jour pendant que l’autre est dans la nuit. Vous vivez le même instant. Mais chaque région règle ses horloges pour que midi tombe en plein jour.',
  },
  saisons: {
    views: ['Les jardins en juin', 'Les jardins en décembre'],
    question: 'Dans quel jardin peut-on jouer dehors le plus longtemps au grand jour ?',
    context: 'Un ami vit au nord de l’équateur, l’autre au sud. Dans chaque jardin, regarde l’ombre du même bâton à midi. La bande dorée mesure la durée du jour.',
    guess: 'Quand on passe de juin à décembre, quel jardin gagne des heures de jour ?',
    choices: ['Le jardin du nord.', 'Le jardin du sud.', 'Les deux jardins.'],
    actions: ['Revenir en juin', 'Passer en décembre'], look: 'Quel jardin a le plus d’heures de jour ?',
    readings: ['En juin au nord, le Soleil monte plus haut. L’ombre est plus courte et le jour dure plus longtemps.', 'En décembre, regarde le sud. C’est là que l’ombre est courte et que le jour dure le plus longtemps.'],
    check: 'En décembre, où le jour dure-t-il le plus longtemps ?', answers: ['Au nord.', 'Au sud.', 'Les deux journées durent autant.'],
    correct: 1, retryHints: {
      0: 'En décembre, compare les bandes dorées. Laquelle est la plus longue ?',
      2: 'En décembre, lis la durée du jour dans chaque jardin. Dans lequel dépasse-t-elle 15 heures ?',
    },
    why: 'En juin, le pôle Nord penche vers le Soleil. Au nord, les rayons arrivent plus directement et les jours sont plus longs. En décembre, c’est le tour du sud !',
  },
  cometes: {
    views: ['Avec le vent solaire', 'Sans vent solaire'],
    question: 'Pourquoi la comète a-t-elle deux queues différentes ?',
    context: 'La glace de Halley chauffe. Du gaz et des poussières s’échappent. Le Soleil éclaire la comète et envoie des particules qui forment le vent solaire.',
    guess: 'Si tu coupes le vent solaire en gardant la lumière, quelle queue disparaît ?',
    choices: ['La queue dorée (poussières).', 'La queue bleue (gaz).', 'Les deux queues.'],
    actions: ['Remettre le vent solaire', 'Couper le vent solaire'], look: 'Quelle queue disparaît ?',
    readings: ['La comète a deux queues. La bleue est faite de gaz, la dorée de poussières. Repère la direction de chacune.', 'Sans vent solaire, la queue bleue disparaît. La queue dorée brille encore dans la lumière du Soleil.'],
    check: 'Quelle queue reste quand tu coupes le vent ?', answers: ['La queue bleue (gaz).', 'La queue dorée (poussières).', 'Aucune queue.'],
    correct: 1, retryHints: {
      0: 'Regarde la seconde image. Vois-tu encore la longue queue bleue ?',
      2: 'Pars du point clair. Retrouves-tu la queue dorée sur la deuxième image ?',
    },
    why: 'Le vent solaire entraîne les ions, des particules de gaz chargées d’électricité. Leur queue bleue pointe à l’opposé du Soleil. Les grains de poussière avancent déjà avec la comète. La lumière les pousse un peu et ils dessinent une queue courbe.',
  },
  'matiere-noire': {
    views: ['Sans halo', 'Avec le halo de matière noire'],
    question: 'Comment le halo change-t-il la vitesse du gaz ?',
    context: 'Voici une simulation. Le cercle doré avance comme si la galaxie contenait seulement des étoiles et du gaz. Le point turquoise suit ton essai.',
    guess: 'On ajoute une grande masse invisible autour de la galaxie. Pour rester sur le même cercle, à quelle vitesse le gaz doit-il avancer ?',
    choices: ['Plus vite.', 'À la même vitesse.', 'Moins vite.'],
    actions: ['Sans halo', 'Avec halo'], look: 'Quel repère prend de l’avance ?',
    readings: ['Le point et le cercle se superposent. Leur vitesse est la même.', 'Le point turquoise dépasse le cercle doré. Le gaz du modèle avec halo va plus vite.'],
    check: 'Quand tu ajoutes le halo, quel repère avance plus vite ?', answers: ['Le cercle doré.', 'Le point turquoise.', 'Aucun des deux.'],
    correct: 1, retryHints: {
      0: 'Le cercle doré garde la vitesse du premier essai. Quelle bande s’allonge ?',
      2: 'Compare les deux nombres dans la deuxième image.',
    },
    why: 'Le halo attire le gaz plus fort. Il faut aller plus vite pour garder la même orbite.',
  },
  m31: {
    views: ['Au départ', '10 milliards d’années plus tard'],
    question: 'Deux galaxies qui se rapprochent vont-elles forcément se rejoindre ?',
    context: 'Andromède se rapproche de notre galaxie, la Voie lactée. Elle glisse aussi de côté. On ne sait pas exactement de combien. Explore deux futurs possibles.',
    guess: 'Dans 10 milliards d’années, les deux galaxies auront-elles forcément fusionné ?', choices: ['À la fin, elles forment toujours une seule galaxie.', 'À la fin, elles sont toujours séparées.', 'Les deux fins sont possibles.'],
    actions: ['Revoir les deux départs', 'Voir la fin des deux voyages'], look: 'Combien de centres vois-tu dans chaque essai ?',
    readings: ['Aujourd’hui, les galaxies se rapprochent. Avance le temps. Les deux essais vont-ils finir de la même façon ?', 'Après 10 milliards d’années, les galaxies ont fusionné dans l’essai 1. Elles sont encore séparées dans l’essai 2. On ne sait pas encore ce qui arrivera.'],
    check: 'En voyant Andromède se rapprocher aujourd’hui, que peux-tu conclure ?', answers: ['Je connais déjà la fin.', 'Plusieurs fins sont encore possibles.', 'Les galaxies restent immobiles.'],
    correct: 1, retryHints: {
      0: 'À la fin, combien de centres vois-tu dans l’essai 1 ? Et dans l’essai 2 ?',
      2: 'Compare l’écart entre les centres au départ puis à la fin. Est-il resté le même ?',
    },
    why: 'La vitesse de côté et l’attraction des galaxies voisines peuvent changer la suite du voyage. On ne sait pas encore si les deux galaxies vont fusionner dans les 10 prochains milliards d’années.',
  },
};

// Earlier saved predictions compare speed at two places on the same orbit.
export const earlierOrbitDiscovery: Discovery = {
  views: ['Au départ des deux passages', 'Après la même durée'],
  question: 'Une planète va-t-elle toujours à la même vitesse ?',
  context: 'Cette planète suit une orbite ovale. On la regarde deux fois, pendant la même durée. En orange, elle est près du Soleil. En violet, elle en est loin.',
  guess: 'Pendant la même durée, où parcourra-t-elle le plus de chemin ?',
  choices: ['Près du Soleil.', 'Loin du Soleil.', 'Autant aux deux endroits.'],
  actions: ['Revenir aux deux départs', 'Laisser passer le même temps'], look: 'Compare la longueur des deux traits épais.',
  readings: ['Au départ, les deux points sont dans leurs cercles.', 'Pendant le même temps, le trait orange (près du Soleil) est bien plus long que le trait violet !'],
  check: 'Dans quel passage la planète a-t-elle été la plus rapide ?', answers: ['Le violet, loin du Soleil.', 'Les deux sont aussi rapides.', 'L’orange, près du Soleil.'],
  correct: 2, retryHints: {
    0: 'Compare la longueur du trait orange et du trait violet : le plus long montre où la planète est allée le plus vite.',
    1: 'La durée est identique pour les deux traits, mais l’un des deux est nettement plus long !',
  },
  why: 'Plus la planète s’approche du Soleil, plus l’attraction la tire fort et l’accélère. En s’éloignant, cette même attraction la freine.',
};
