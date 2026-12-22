import type { ModelGuide } from '../GuidedModelLab';
import { M31_GUIDED_DRAFTS, type GalaxyLab } from './topics';

export const GALAXY_GUIDES: Record<GalaxyLab, ModelGuide> = {
  'matiere-noire': {
    retryHints: {0: 'Compare les nombres en km/s avec et sans halo.', 2: 'Le cercle doré garde sa vitesse. Regarde le point turquoise.'},
    intro: 'On simule du gaz qui tourne autour du centre d’une galaxie. Une boule de matière invisible peut aussi attirer le gaz. On l’appelle un halo.',
    predict: {
      prompt: 'Le halo attire le gaz plus fort vers le centre. Quelle vitesse lui faut-il pour conserver son orbite ?',
      choices: ['Une vitesse plus grande.', 'La même vitesse.', 'Une vitesse plus petite.'],
    },
    test: 'Choisis « Avec halo ». Compare les vitesses. Repasse à « Sans halo » pour vérifier.',
    observation: 'Dans cette simulation, le gaz tourne plus vite avec le halo.',
    compare: {
      prompt: 'Tu observes une autre galaxie. Le gaz y tourne plus vite que dans ton calcul sans halo. Quelle idée pourrais-tu tester ?',
      choices: ['Enlever de la matière au calcul.', 'Ajouter un halo qui attire le gaz.', 'Faire passer plus de temps sans changer la vitesse.'],
    },
    correct: 1,
    hint: 'Quel réglage fait avancer le point turquoise plus vite ?',
    conclusion: 'La gravité du halo peut expliquer une vitesse plus élevée. Il faut comparer le modèle aux observations pour le vérifier.',
  },
  m31: {
    retryHints: {
      0: 'Lis la ligne « Premier passage » sous chaque carte. Sans M33, tu lis 488 000 années-lumière. Avec M33, tu lis 657 000. Les deux distances sont différentes !',
      2: 'Au premier passage, tu lis 488 000 années-lumière sans M33 et 657 000 avec M33. Le plus petit nombre indique le passage le plus proche.',
    },
    caseDraftKeys: M31_GUIDED_DRAFTS,
    intro: 'La galaxie d’Andromède se rapproche de notre Voie lactée. Quand deux galaxies se réunissent pour en former une seule, on dit qu’elles fusionnent.',
    predict: {
      prompt: 'Andromède se rapproche de nous. Est-ce qu’on connaît déjà la fin de l’histoire ?',
      choices: ['Oui, elles vont forcément fusionner.', 'Oui, elles vont forcément se manquer.', 'Non, il faut aussi connaître leur mouvement de côté et ce qui les attire.'],
    },
    test: 'Appuie sur « Fin à 10 milliards d’années » et compte combien de centres il reste sur chacune des deux cartes.',
    observation: 'Les galaxies se rapprochent dans les deux essais. À la fin du premier, elles ont un centre commun. Dans le second, on voit encore deux centres.',
    compare: {
      prompt: 'Compare la carte « Sans M33 au départ » et la carte « Avec M33 au départ ». Quand on enlève la galaxie voisine M33, comment est le premier passage ?',
      choices: ['Il a lieu à la même distance.', 'Le premier passage est plus proche.', 'Le premier passage est plus lointain.'],
    },
    correct: 1,
    hint: 'Vérifie que les deux cartes sont affichées. Sous chacune, lis la distance de la ligne « Premier passage ». Le plus petit nombre indique le passage le plus proche.',
    conclusion: 'Dans cet essai, Andromède passe plus près sans M33 (488 000 années-lumière au lieu de 657 000). L’attraction d’une petite galaxie peut changer la route de ses grandes voisines.',
  },
};
