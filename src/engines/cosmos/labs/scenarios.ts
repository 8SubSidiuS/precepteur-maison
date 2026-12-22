/**
 * Registre versionné des expériences pédagogiques guidées de l'Observatoire cosmique.
 *
 * Jalon 1 : Expérience 1 — « Phases de la Lune » (lunaison du 16 mai 2026 20 h 01 TU
 * au 15 juin 2026 02 h 54 TU), en 3 étapes : prédiction -> manipulation -> comparaison
 * sur une nouvelle date et un autre site.
 *
 * Adaptation stricte aux paliers Précepteur (`explorateur` 5-8 ans ≤ 3 choix,
 * `aventurier` 9-12 ans ≤ 4 choix, `pilote` 13+ ans ≤ 5 choix).
 */

import type {
  AgeAdaptedText,
  CosmosAgeBand,
  CosmosDatasetId,
  CosmosSceneId,
  GuidedLabChoice,
  GuidedLabScenario,
  GuidedLabStep,
  SameInstantComparisonQuestion,
  SkyTargetBody,
} from '../types';
import { COSMOS_CATALOG_ID, COSMOS_CATALOG_VERSION } from '../physics/catalog';
import { MEAN_SIDEREAL_MONTH_DAYS, MEAN_SYNODIC_MONTH_DAYS } from '../physics/constants';
import { COSMOS_MODEL_ID, COSMOS_MODEL_VERSION } from '../physics/world';

export const COSMOS_SCENARIO_SCHEMA_VERSION = 'cosmos-scenario/1.0' as const;

export const MAX_VISIBLE_CHOICES_BY_AGE: Readonly<Record<CosmosAgeBand, number>> = Object.freeze({
  explorateur: 3,
  aventurier: 4,
  pilote: 5,
});

export const LUNATION_2026_START_UTC = '2026-05-16T20:01:00Z';
export const LUNATION_2026_END_UTC = '2026-06-15T02:54:00Z';

export function formatLunationDurationFr(startUtcIso: string, endUtcIso: string): string {
  const minutes = Math.round((Date.parse(endUtcIso) - Date.parse(startUtcIso)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 0) return 'indisponible';
  return `${Math.floor(minutes / 1440)} j ${Math.floor((minutes % 1440) / 60)} h ${minutes % 60} min`;
}

export const EXACT_LUNATION_DURATION_FR = formatLunationDurationFr(
  LUNATION_2026_START_UTC,
  LUNATION_2026_END_UTC
);

/** Observation du soir utilisée pour l'exercice de prédiction (7 h 49 après le premier quartier exact). */
export const PREDICTION_EVENING_OBSERVATION = Object.freeze({
  utcIso: '2026-05-23T19:00:00Z',
  siteId: 'paris',
  labelFr: 'Soirée du 23 mai · près du premier quartier',
});

const PREDICT_CHOICES_ALL: readonly GuidedLabChoice[] = Object.freeze([
  Object.freeze({
    id: 'predict-new-moon',
    phaseKey: 'new-moon',
    isCorrect: false,
    label: {
      explorateur: 'Toute sombre (nouvelle lune)',
      aventurier: 'Nouvelle lune (disque sombre)',
      pilote: 'Nouvelle lune, côté éclairé tourné à l’opposé de nous',
    },
    feedback: {
      explorateur:
        'Regarde la petite Lune sous tes réponses. Une nouvelle lune serait toute noire. Ici, vois-tu une moitié claire ?',
      aventurier:
        'Une nouvelle lune serait toute sombre. Sur le schéma, suis le trait bleu depuis la Terre. Vois-tu seulement le côté sombre de la Lune ?',
      pilote:
        'À la nouvelle lune, la Lune est du même côté que le Soleil. Ici, elle est presque à angle droit du Soleil. Quelle part de son côté clair vois-tu de profil ?',
    },
  }),
  Object.freeze({
    id: 'predict-first-quarter',
    phaseKey: 'first-quarter',
    isCorrect: true,
    label: {
      explorateur: 'À moitié éclairée (près du premier quartier)',
      aventurier: 'Près du premier quartier (environ la moitié claire)',
      pilote: 'Près du premier quartier, un peu plus de la moitié du disque éclairée',
    },
    feedback: {
      explorateur:
        'Bravo ! Ce soir-là, la Lune est près du premier quartier. Une moitié brille : c’est le côté tourné vers le Soleil.',
      aventurier:
        'Exact ! Le 23 mai au soir, la Lune est près du premier quartier, qui a eu lieu à 13 h 11. Depuis Paris, 53,7 % du disque brille, du côté du Soleil.',
      pilote:
        'Exact ! À Paris, le premier quartier a eu lieu à 13 h 11. À 21 h, 53,7 % du disque est éclairé, du côté du Soleil.',
    },
  }),
  Object.freeze({
    id: 'predict-full-moon',
    phaseKey: 'full-moon',
    isCorrect: false,
    label: {
      explorateur: 'Tout le disque paraît clair (pleine lune)',
      aventurier: 'Pleine lune (tout le disque éclairé)',
      pilote: 'Pleine lune, disque entier éclairé',
    },
    feedback: {
      explorateur:
        'À la pleine lune, tout le rond brille. Ici, une moitié de la Lune reste dans la nuit. Quelle réponse montre une moitié claire ?',
      aventurier:
        'La pleine lune aura lieu le 31 mai. Le 23 mai, une partie du disque est encore dans la nuit. Suis le trait bleu : quelle part du côté clair vois-tu ?',
      pilote:
        'La pleine lune aura lieu le 31 mai, quand la Lune sera à l’opposé du Soleil. Où est-elle sur le schéma du 23 mai ?',
    },
  }),
  Object.freeze({
    id: 'predict-waxing-crescent',
    phaseKey: 'waxing-crescent',
    isCorrect: false,
    label: {
      explorateur: 'Fin croissant',
      aventurier: 'Fin croissant (un mince bord éclairé)',
      pilote: 'Un mince croissant du disque éclairé',
    },
    feedback: {
      explorateur: 'Regarde le trait bleu depuis la Terre : la partie claire couvre déjà la moitié de la Lune.',
      aventurier: 'Un fin croissant se voit quelques jours après la nouvelle lune du 16 mai. Le 23 mai, une semaine a passé. Le croissant est-il encore fin ?',
      pilote: 'Un mince croissant se voit quelques jours après la nouvelle lune du 16 mai. Le 23 mai, une semaine a passé. Quelle part de son tour la Lune a-t-elle déjà faite ?',
    },
  }),
  Object.freeze({
    id: 'predict-last-quarter',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'Dernier quartier',
      aventurier: 'Dernier quartier (la partie claire diminue)',
      pilote: 'Dernier quartier, moitié du disque éclairée et en train de diminuer',
    },
    feedback: {
      explorateur: 'La forme se ressemble, mais la Lune grandit encore après le 16 mai : c’est le premier quartier.',
      aventurier:
        'Attention au sens du tour : après la nouvelle lune du 16 mai, la partie claire grandit. C’est donc le premier quartier.',
      pilote:
        'Au dernier quartier, la partie claire diminue de jour en jour. Le 23 mai, la nouvelle lune du 16 mai vient de passer. La partie claire grandit-elle ou diminue-t-elle ?',
    },
  }),
]);

const COMPARE_CHOICES_ALL: readonly GuidedLabChoice[] = Object.freeze([
  Object.freeze({
    id: 'compare-lit-side-flipped',
    phaseKey: 'last-quarter',
    isCorrect: true,
    label: {
      explorateur:
        'La Lune a tourné autour de la Terre',
      aventurier:
        'La Lune a avancé autour de la Terre : l’autre moitié brille',
      pilote:
        'La Lune a continué son tour : c’est l’autre bord qui brille',
    },
    feedback: {
      explorateur:
        'Bravo ! La Lune est passée de l’autre côté de la Terre. Vu d’ici, c’est l’autre bord qui brille.',
      aventurier:
        'Bravo ! En 16 jours, la Lune est passée de l’autre côté de la Terre, et le bord clair a changé de côté. Environ 52 % du disque est éclairé, à Paris comme à León.',
      pilote:
        'Exact ! En 16 jours, la Lune est passée de l’autre côté de son orbite. Son bord clair regarde toujours le Soleil, donc il a changé de côté vu depuis la Terre.',
    },
  }),
  Object.freeze({
    id: 'compare-earth-shadow',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'C’est l’ombre de la Terre qui cache la Lune',
      aventurier: 'L’ombre de la Terre masque la moitié sombre de la Lune',
      pilote: 'L’ombre de la Terre produit la partie sombre du dernier quartier',
    },
    feedback: {
      explorateur:
        'Non : la moitié sombre, c’est simplement la nuit sur la Lune, comme sur une balle éclairée d’un seul côté !',
      aventurier:
        'Attention : la moitié sombre d’un quartier est simplement le côté nuit de la Lune. L’ombre de la Terre ne touche la Lune que pendant une éclipse.',
      pilote:
        'Sur un quartier, la moitié sombre est le côté nuit de la Lune, tourné à l’opposé du Soleil. L’ombre terrestre n’intervient que lors d’une éclipse.',
    },
  }),
  Object.freeze({
    id: 'compare-city-changes-phase',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'La phase est différente selon la ville',
      aventurier: 'Changer de ville entre Paris et León change le nom de la phase',
      pilote: 'Aller de Paris à León suffit à changer la phase de la Lune',
    },
    feedback: {
      explorateur:
        'Seize jours ont passé entre les deux images. Appuie sur « Comparer Paris et León au même instant ». La Lune change-t-elle de forme ?',
      aventurier:
        'Seize jours séparent ces deux images. Appuie sur « Comparer Paris et León au même instant ». Quand seule la ville change, le nom de la phase change-t-il ?',
      pilote:
        'Seize jours séparent ces deux images. Appuie sur « Comparer Paris et León au même instant ». Quand seule la ville change, le bord clair passe-t-il de l’autre côté ?',
    },
  }),
  Object.freeze({
    id: 'compare-same-side',
    phaseKey: 'first-quarter',
    isCorrect: false,
    label: {
      explorateur: 'Rien n’a changé',
      aventurier: 'C’est toujours le même côté qui est éclairé que le 23 mai',
      pilote: 'Le bord éclairé pointe dans la même direction que le 23 mai',
    },
    feedback: {
      explorateur: 'Regarde les deux Lunes côte à côte : la moitié brillante est passée de l’autre côté !',
      aventurier: 'Regarde le bord brillant le 23 mai, puis le 8 juin. Est-il du même côté du disque ?',
      pilote: 'Compare les dessins du 23 mai et du 8 juin. Le bord brillant pointe-t-il du même côté ?',
    },
  }),
  Object.freeze({
    id: 'compare-sidereal-equals-synodic',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'Le cycle dure 27 jours',
      aventurier: 'Le cycle des phases dure exactement 27,32 jours',
      pilote: 'Les phases recommencent dès que la Lune a bouclé un tour en 27,32 jours',
    },
    feedback: {
      explorateur: 'Il faut presque 30 jours (29,5 jours) pour retrouver la même forme de Lune !',
      aventurier:
        'Un tour devant les étoiles prend 27,32 jours. Mais comme la Terre avance autour du Soleil, il faut 29,53 jours pour retrouver la même phase.',
      pilote:
        'Un tour devant les étoiles dure 27,32 jours. Mais la Terre a avancé autour du Soleil. La Lune met donc environ 2 jours de plus, soit 29,53 jours, pour retrouver le même éclairage.',
    },
  }),
]);

export const LAB_1_LUNAR_PHASES: GuidedLabScenario = Object.freeze({
  schemaVersion: COSMOS_SCENARIO_SCHEMA_VERSION,
  id: 'lab-1-phases-lune',
  modelId: COSMOS_MODEL_ID,
  modelVersion: COSMOS_MODEL_VERSION,
  catalogId: COSMOS_CATALOG_ID,
  catalogVersion: COSMOS_CATALOG_VERSION,
  datasetId: 'lunation-2026-05-de441',
  datasetVersion: '2026.05.de441.v2',
  title: {
    explorateur: 'Les phases de la Lune',
    aventurier: 'Les phases de la Lune',
    pilote: 'Phases lunaires et géométrie Soleil–Terre–Lune',
  },
  summary: {
    explorateur:
      'Observe comment la lumière du Soleil dessine les croissants et la pleine lune au fil d’un mois.',
    aventurier:
      'Prédis la phase, fais tourner la Lune du 16 mai au 15 juin 2026 et compare le schéma orbital avec le ciel depuis Paris et León.',
    pilote:
      'Suis la Lune pendant un mois. Compare sa place sur le schéma et sa forme dans le ciel de Paris. Qu’est-ce qui change quand tu avances la date ou que tu regardes depuis une autre ville ?',
  },
  lunationWindow: Object.freeze({
    startUtcIso: LUNATION_2026_START_UTC,
    endUtcIso: LUNATION_2026_END_UTC,
    exactDurationFr: EXACT_LUNATION_DURATION_FR,
    synodicDays: Number(MEAN_SYNODIC_MONTH_DAYS.toFixed(2)),
    siderealDays: Number(MEAN_SIDEREAL_MONTH_DAYS.toFixed(2)),
  }),
  defaultSiteId: 'paris',
  comparisonSiteId: 'leon',
  allowedParameters: Object.freeze(['bodyMagnification']),
  steps: Object.freeze([
    Object.freeze({
      id: 'step-1-predict',
      kind: 'predict',
      title: {
        explorateur: '1. Devine la partie claire de la Lune',
        aventurier: 'À quoi ressemble la Lune ce soir-là ?',
        pilote: '1. Prédis la Lune du 23 mai 2026, à 21 h à Paris',
      },
      instruction: {
        explorateur:
          'Suis le trait bleu de la Terre vers la Lune sur le schéma. Quelle partie claire voit-on depuis Paris le 23 mai au soir ?',
        aventurier:
          'Pars de la Terre et suis le trait bleu. Le 23 mai au soir, quelle partie claire de la Lune vois-tu depuis Paris ?',
        pilote:
          'Repère la moitié éclairée de la Lune face au Soleil. Depuis Paris, quelle part de ce côté clair vois-tu le 23 mai à 21 h ?',
      },
      targetUtcIso: PREDICTION_EVENING_OBSERVATION.utcIso,
      siteId: PREDICTION_EVENING_OBSERVATION.siteId,
      choicesByAge: Object.freeze({
        explorateur: Object.freeze(PREDICT_CHOICES_ALL.slice(0, 3)),
        aventurier: Object.freeze(PREDICT_CHOICES_ALL.slice(0, 4)),
        pilote: Object.freeze(PREDICT_CHOICES_ALL.slice(0, 5)),
      }),
      explanationTakeaway: {
        explorateur: 'La Lune est comme une balle devant une lampe. Une moitié est éclairée, l’autre est dans la nuit. D’ici, on voit un peu des deux.',
        aventurier:
          'Le Soleil éclaire toujours une moitié de la Lune. Près du premier quartier, nous voyons cette moitié de côté : 53,7 % du disque brille.',
        pilote:
          'Le Soleil éclaire toujours la moitié de la Lune tournée vers lui. Vue de profil depuis la Terre, elle montre ici 53,7 % de disque clair.',
      },
    }),
    Object.freeze({
      id: 'step-2-manipulate',
      kind: 'manipulate',
      title: {
        explorateur: '2. Fais avancer la Lune',
        aventurier: 'La Lune change au fil des jours',
        pilote: '2. Suis la Lune jusqu’au retour de la même phase',
      },
      instruction: {
        explorateur:
          'Appuie sur « Pleine lune », puis sur « Dernier quartier ». Regarde comment change la partie claire du disque.',
        aventurier:
          'Fais glisser le curseur. Trouve le jour où tout le disque est éclairé.',
        pilote:
          'Fais glisser le curseur du 16 mai au 15 juin. Regarde la partie claire grandir, puis diminuer, jusqu’au retour de la même phase.',
      },
      targetUtcIso: '2026-05-31T22:00:00Z',
      siteId: 'paris',
      sliderRange: Object.freeze({
        startUtcIso: LUNATION_2026_START_UTC,
        endUtcIso: LUNATION_2026_END_UTC,
        stepHours: 6,
      }),
      explanationTakeaway: {
        explorateur:
          `La Lune tourne autour de la Terre. Selon sa place, on voit un croissant, une moitié ou tout son côté éclairé. Tout recommence au bout d’un mois environ.`,
        aventurier:
          `La Lune boucle un tour en 27,32 jours, mais la Terre avance aussi autour du Soleil. Il faut donc 29,53 jours en moyenne (${EXACT_LUNATION_DURATION_FR} ici) pour retrouver la même phase.`,
        pilote:
          `Un tour devant les étoiles dure 27,32 jours. Comme la Terre avance autour du Soleil, la Lune met environ deux jours de plus (${EXACT_LUNATION_DURATION_FR} ici) pour retrouver le même éclairage.`,
      },
    }),
    Object.freeze({
      id: 'step-3-compare',
      kind: 'compare',
      title: {
        explorateur: '3. Compare un autre jour et une autre ville',
        aventurier: 'Compare avec le 8 juin à León',
        pilote: '3. Retrouve la Lune à León le 8 juin',
      },
      instruction: {
        explorateur:
          'Regarde la Lune le 23 mai à gauche et le 8 juin à droite. Pourquoi sa moitié claire a-t-elle changé de côté ?',
        aventurier:
          'Compare le disque du 23 mai (Paris) et celui du 8 juin (León). Pourquoi le côté éclairé s’est-il inversé ?',
        pilote:
          'Compare la Lune du 23 mai à Paris et celle du 8 juin à León. Qu’est-ce qui explique l’inversion du bord éclairé ?',
      },
      targetUtcIso: '2026-06-08T06:00:00Z',
      siteId: 'leon',
      choicesByAge: Object.freeze({
        explorateur: Object.freeze(COMPARE_CHOICES_ALL.slice(0, 3)),
        aventurier: Object.freeze(COMPARE_CHOICES_ALL.slice(0, 4)),
        pilote: Object.freeze(COMPARE_CHOICES_ALL.slice(0, 5)),
      }),
      comparisonPrompt: {
        explorateur: 'Qu’as-tu remarqué sur le côté clair entre les deux dates ?',
        aventurier: 'Avec tes mots, pourquoi le côté éclairé a-t-il changé entre le 23 mai et le 8 juin ?',
        pilote: 'Explique pourquoi le bord clair s’est inversé en 16 jours alors que deux villes voient la même phase au même instant.',
      },
      explanationTakeaway: {
        explorateur:
          'Le côté brillant de la Lune regarde toujours vers le Soleil, où que l’on habite sur Terre.',
        aventurier:
          'Les phases viennent de la place de la Lune par rapport au Soleil et à la Terre, jamais de l’ombre de la Terre. Au même instant, Paris et León voient la même phase.',
        pilote:
          'Au même instant, deux villes voient la même phase. Seules la hauteur au-dessus de l’horizon et l’inclinaison apparente changent selon le lieu.',
      },
    }),
  ]),
});

const SAME_INSTANT_CHOICES_ALL: readonly GuidedLabChoice[] = Object.freeze([
  Object.freeze({
    id: 'same-instant-sky-position-and-tilt',
    phaseKey: 'last-quarter',
    isCorrect: true,
    label: {
      explorateur:
        'La Lune garde la même forme. Mais elle n’est pas à la même place dans le ciel.',
      aventurier:
        'La phase est la même, mais la hauteur et la pente changent.',
      pilote:
        'La phase est la même. La hauteur et l’orientation du disque changent un peu.',
    },
    feedback: {
      explorateur:
        'Bravo ! Au même instant, Paris et León voient la même phase de la Lune. Mais elle n’est pas au même endroit dans le ciel, et elle penche un peu autrement.',
      aventurier:
        'Exact ! Chaque ville a son propre horizon. La même Lune peut y être plus haute ou plus basse et paraître inclinée autrement.',
      pilote:
        'Exact ! Le haut du ciel n’a pas la même direction à Paris et à León. Chaque ville regarde aussi la Lune sous un angle un peu différent, ce qui change très légèrement la partie éclairée.',
    },
  }),
  Object.freeze({
    id: 'same-instant-lit-side-flipped',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'La partie éclairée a complètement changé de côté entre Paris et León.',
      aventurier: 'Le côté éclairé s’est inversé entre Paris et León au même instant.',
      pilote: 'À la même minute, le côté clair bascule sur le bord opposé quand on change de ville.',
    },
    feedback: {
      explorateur:
        'Cherche le bord clair sur les deux Lunes du 8 juin. Il peut sembler un peu penché. Passe-t-il vraiment de l’autre côté du disque ?',
      aventurier:
        'Le côté éclairé a changé en 16 jours, du 23 mai au 8 juin. Ici, les deux images montrent la même minute. Cherche le bord clair à Paris, puis à León. Est-il du même côté du disque ?',
      pilote:
        'Le grand changement de côté s’est produit en seize jours. Ici, les deux images sont prises à la même minute. Compare les bords clairs.',
    },
  }),
  Object.freeze({
    id: 'same-instant-different-phase',
    phaseKey: 'full-moon',
    isCorrect: false,
    label: {
      explorateur: 'Ce n’est pas du tout la même phase à Paris et à León.',
      aventurier: 'La phase de la Lune change quand on passe de Paris à León.',
      pilote: 'Au même instant, Paris et León donnent deux noms différents à la phase de la Lune.',
    },
    feedback: {
      explorateur:
        'Compare la taille de la partie claire dans les deux villes, puis la hauteur de la Lune au-dessus de chaque horizon. Qu’est-ce qui a changé ?',
      aventurier:
        'Compare la taille de la partie claire à Paris et à León. Une autre phase aurait une autre forme. Vois-tu deux formes différentes ?',
      pilote:
        'Le nom de la phase vient de la position de la Lune sur son tour autour de la Terre. À la même minute, la Lune peut-elle être à deux endroits de son tour ?',
    },
  }),
  Object.freeze({
    id: 'same-instant-nothing-changes',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'Rien ne change dans le ciel.',
      aventurier: 'Tout est pareil : même hauteur, même direction et même inclinaison.',
      pilote: 'La Lune est exactement à la même hauteur et dans la même direction par rapport aux deux horizons.',
    },
    feedback: {
      explorateur: 'Regarde bien les deux images : la Lune n’est pas à la même hauteur ni au même endroit !',
      aventurier:
        'Compare la hauteur de la Lune et la direction de son côté éclairé sur les deux dessins. Les mesures sous les dessins te permettent de vérifier ton observation.',
      pilote:
        'Repère chaque horizon. La hauteur se mesure au-dessus de cette ligne. La direction se repère comme sur une boussole. Compare ces deux mesures pour Paris et León.',
    },
  }),
  Object.freeze({
    id: 'same-instant-earth-shadow',
    phaseKey: 'last-quarter',
    isCorrect: false,
    label: {
      explorateur: 'C’est l’ombre de la Terre qui change la forme.',
      aventurier: 'L’ombre de la Terre crée l’écart entre 52,2 % et 52,1 %.',
      pilote: 'L’ombre de la Terre explique le petit écart entre 52,2 % et 52,1 % de disque éclairé.',
    },
    feedback: {
      explorateur: 'Non : il n’y a pas d’éclipse ici, c’est simplement l’angle de vue qui change un tout petit peu.',
      aventurier: 'Il n’y a pas d’éclipse de Lune le 8 juin. Chaque ville regarde la Lune sous un angle un peu différent. Cela explique le tout petit écart entre 52,2 % et 52,1 %. Ce décalage s’appelle la parallaxe.',
      pilote:
        'La Terre ne projette aucune ombre sur la Lune à cet instant. Depuis Paris ou León, on regarde la Lune sous un angle légèrement différent. Ce décalage s’appelle la parallaxe.',
    },
  }),
]);

/**
 * Question dédiée à la comparaison simultanée Paris vs León au même instant (8 juin 2026 à 06 h TU),
 * strictement distincte du quiz sur les deux dates (23 mai vs 8 juin).
 */
export const SAME_INSTANT_COMPARISON_QUESTION: SameInstantComparisonQuestion = Object.freeze({
  id: 'step-3-same-instant-city-effect',
  targetUtcIso: '2026-06-08T06:00:00Z',
  siteAId: 'paris',
  siteBId: 'leon',
  title: {
    explorateur: 'Au même instant : Paris et León',
    aventurier: 'Le 8 juin à 8 h, à Paris et à León',
    pilote: 'Le 8 juin 2026 à 8 h, à Paris et à León',
  },
  instruction: {
    explorateur:
      'Les deux villes regardent la Lune à la même minute. Compare sa partie claire, puis sa place au-dessus de l’horizon. Que remarques-tu ?',
    aventurier:
      'Le 8 juin à 8 heures du matin, Paris et León regardent la Lune au même instant. Qu’est-ce qui change d’une ville à l’autre ?',
    pilote:
      'Le 8 juin 2026 à 8 heures du matin, Paris et León observent la Lune au même instant. Qu’est-ce qui change vraiment d’une ville à l’autre ?',
  },
  caption: {
    explorateur:
      'Les deux villes regardent au même instant. La Lune a la même forme. Mais elle n’est pas à la même place dans le ciel, et elle penche un peu autrement.',
    aventurier:
      'Les deux villes voient la même phase. Compare les mesures depuis chaque horizon.',
    pilote:
      'Les deux villes voient la même phase. Regarde si le disque monte aussi haut au-dessus de chaque horizon.',
  },
  choicesByAge: Object.freeze({
    explorateur: Object.freeze(SAME_INSTANT_CHOICES_ALL.slice(0, 3)),
    aventurier: Object.freeze(SAME_INSTANT_CHOICES_ALL.slice(0, 4)),
    pilote: Object.freeze(SAME_INSTANT_CHOICES_ALL.slice(0, 5)),
  }),
  explanationTakeaway: {
    explorateur:
      'Changer de ville ne change pas la forme de la Lune. Cela change sa place dans le ciel.',
    aventurier:
      'Quand tu avances la date, la Lune avance autour de la Terre. Quand tu gardes le même instant et changes de ville, c’est ton point de vue qui change.',
    pilote:
      'En changeant la date, tu suis la Lune sur son orbite. En changeant seulement la ville, tu compares deux points de vue au même instant. Regarde le côté éclairé, puis sa hauteur au-dessus de chaque horizon.',
  },
});

export function getSameInstantChoicesForAge(
  ageBand: CosmosAgeBand,
): readonly GuidedLabChoice[] {
  const raw = SAME_INSTANT_COMPARISON_QUESTION.choicesByAge[ageBand] ?? [];
  const max = MAX_VISIBLE_CHOICES_BY_AGE[ageBand];
  return raw.slice(0, max);
}

// ---------------------------------------------------------------------------
// Jalon 2 : Catalogue de scènes & Atelier 2 — Éclipses solaires et lunaires
// ---------------------------------------------------------------------------

export interface CosmosSceneDefinition {
  readonly id: CosmosSceneId;
  readonly datasetId: CosmosDatasetId;
  readonly datasetPath: string;
  readonly packId: string | null;
  readonly defaultUtcIso: string;
  readonly defaultSiteId: string;
  readonly defaultSkyTarget: SkyTargetBody;
  readonly labelFr: string;
  readonly shortLabelFr: string;
  readonly windowStartUtcIso: string;
  readonly windowEndUtcIso: string;
}

export const LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA = '2025-03-14T03:45:00Z';
export const LUNAR_ECLIPSE_2025_AFTER_PENUMBRA = '2025-03-14T10:15:00Z';
export const SOLAR_ECLIPSE_2026_BEFORE_LEON = '2026-08-12T17:28:00Z';

export const COSMOS_SCENE_DEFINITIONS: readonly CosmosSceneDefinition[] = Object.freeze([
  Object.freeze({
    id: 'lunation-2026-05',
    datasetId: 'lunation-2026-05-de441',
    datasetPath: '/cosmos/ephemeris/lunation-2026-05-de441.v1.json',
    packId: null,
    defaultUtcIso: '2026-05-23T19:00:00Z',
    defaultSiteId: 'paris',
    defaultSkyTarget: 'moon',
    labelFr: 'Lunaison mai–juin 2026',
    shortLabelFr: 'Lunaison 2026',
    windowStartUtcIso: LUNATION_2026_START_UTC,
    windowEndUtcIso: LUNATION_2026_END_UTC,
  }),
  Object.freeze({
    id: 'eclipse-solaire-2026-08-12',
    datasetId: 'eclipse-solar-2026-08-12-de441',
    datasetPath: '/cosmos/ephemeris/eclipse-solar-2026-08-12-de441.v1.json',
    packId: 'eclipses-j2',
    // Free exploration opens just before the first contact in León. The guided comparison uses both local maxima.
    defaultUtcIso: SOLAR_ECLIPSE_2026_BEFORE_LEON,
    defaultSiteId: 'leon',
    defaultSkyTarget: 'sun',
    labelFr: 'Éclipse solaire du 12 août 2026',
    shortLabelFr: 'Éclipse solaire 2026',
    windowStartUtcIso: '2026-08-12T17:00:00Z',
    windowEndUtcIso: '2026-08-12T19:45:00Z',
  }),
  Object.freeze({
    id: 'eclipse-lunaire-2025-03-14',
    datasetId: 'eclipse-lunar-2025-03-14-de441',
    datasetPath: '/cosmos/ephemeris/eclipse-lunar-2025-03-14-de441.v1.json',
    packId: 'eclipses-j2',
    defaultUtcIso: LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA,
    defaultSiteId: 'montreal',
    defaultSkyTarget: 'moon',
    labelFr: 'Éclipse de Lune du 14 mars 2025',
    shortLabelFr: 'Éclipse de Lune 2025',
    windowStartUtcIso: LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA,
    windowEndUtcIso: LUNAR_ECLIPSE_2025_AFTER_PENUMBRA,
  }),
]);

export function getCosmosSceneById(sceneId: string): CosmosSceneDefinition | undefined {
  return COSMOS_SCENE_DEFINITIONS.find((s) => s.id === sceneId);
}

export function getCosmosSceneByDatasetId(datasetId: string): CosmosSceneDefinition | undefined {
  return COSMOS_SCENE_DEFINITIONS.find((s) => s.datasetId === datasetId);
}

export const SOLAR_ECLIPSE_2026_START_UTC = '2026-08-12T17:00:00Z';
export const SOLAR_ECLIPSE_2026_END_UTC = '2026-08-12T19:45:00Z';
export const SOLAR_ECLIPSE_2026_LEON_MAX_UTC = '2026-08-12T18:29:08Z';
export const SOLAR_ECLIPSE_2026_PARIS_MAX_UTC = '2026-08-12T18:17:15Z';
export const LUNAR_ECLIPSE_2025_MAX_UTC = '2025-03-14T06:58:43Z';

// La bonne réponse n’est ni la première, ni la seule à décrire deux villes différentes.
// L’ordre peut changer : les réponses sont enregistrées par identifiant.
const ECLIPSE_STEP_1_CHOICES_ALL: readonly GuidedLabChoice[] = Object.freeze([
  Object.freeze({
    id: 'eclipse-same-both-cities',
    isCorrect: false,
    label: {
      explorateur: 'Tout le Soleil disparaît à León et à Paris.',
      aventurier: 'Le Soleil disparaît entièrement dans les deux villes.',
      pilote: 'L’ombre centrale de la Lune couvre toute l’Europe de l’Ouest en même temps.',
    },
    feedback: {
      explorateur:
        'Cherche un croissant de Soleil encore brillant dans le ciel de Paris. Vois-tu aussi ce croissant dans le ciel de León ?',
      aventurier:
        'Cherche le croissant de lumière. Dans quelle ville le vois-tu encore ?',
      pilote:
        'L’ombre centrale dessine une bande étroite sur la Terre. Deux villes peuvent donc voir des parties différentes du Soleil au même moment.',
    },
  }),
  Object.freeze({
    id: 'eclipse-leon-umbra-paris-penumbra',
    isCorrect: true,
    label: {
      explorateur:
        'Tout le Soleil disparaît à León. Un croissant reste visible à Paris.',
      aventurier:
        'À León, le Soleil disparaît. À Paris, il reste un croissant.',
      pilote:
        'Le disque solaire disparaît à León. Il reste en partie visible à Paris.',
    },
    feedback: {
      explorateur:
        'La Lune cache le disque du Soleil à León. La lumière blanche autour, c’est la couronne du Soleil.',
      aventurier:
        'La Lune cache tout le disque à León. La lueur blanche autour du disque noir est la couronne du Soleil.',
      pilote:
        'León se trouve dans l’ombre centrale. À Paris, dans la pénombre, un croissant de lumière reste visible.',
    },
  }),
  Object.freeze({
    id: 'eclipse-paris-umbra-leon-penumbra',
    isCorrect: false,
    label: {
      explorateur:
        'Tout le Soleil disparaît à Paris. Un croissant reste visible à León.',
      aventurier:
        'À Paris, le Soleil disparaît. À León, il reste un croissant.',
      pilote:
        'Le disque solaire disparaît à Paris. Il reste en partie visible à León.',
    },
    feedback: {
      explorateur:
        'Regarde bien les deux ciels. Dans quelle ville reste-t-il un petit morceau de Soleil brillant ?',
      aventurier:
        'Les deux villes ne voient pas la même chose, c’est vrai. Compare les deux ciels : dans lequel reste-t-il un croissant de lumière ?',
      pilote:
        'Les deux villes voient bien deux ciels différents. Compare-les au plus fort de l’éclipse : laquelle se trouve dans l’ombre centrale ?',
    },
  }),
  Object.freeze({
    id: 'eclipse-none-in-europe',
    isCorrect: false,
    label: {
      explorateur: 'Aucune des deux villes ne voit le Soleil caché.',
      aventurier: 'On voit tout le Soleil dans les deux villes.',
      pilote: 'L’ombre passe seulement dans l’hémisphère Sud. En Europe, on voit tout le Soleil.',
    },
    feedback: {
      explorateur:
        'Le disque sombre devant le Soleil est la Lune. Cherche-le dans les deux ciels. Où reste-t-il un petit morceau de Soleil brillant ?',
      aventurier:
        'Observe le disque sombre. La Lune passe devant le Soleil dans les deux villes.',
      pilote:
        'Le centre de l’ombre passe sur le nord de l’Espagne. À Paris, la Lune cache aussi une partie du disque solaire.',
    },
  }),
  Object.freeze({
    id: 'eclipse-annular-at-leon',
    isCorrect: false,
    label: {
      explorateur: 'Un anneau de Soleil reste autour de la Lune à León.',
      aventurier: 'À León, la Lune est trop petite et laisse un anneau lumineux tout autour.',
      pilote: 'À León, la Lune paraît plus petite que le Soleil et laisse voir un anneau lumineux.',
    },
    feedback: {
      explorateur:
        'Pas ce jour-là ! Le 12 août 2026, la Lune est assez proche de la Terre pour couvrir tout le Soleil à León.',
      aventurier:
        'Non : le 12 août 2026, la Lune paraît un peu plus grande que le Soleil dans le ciel. L’éclipse est donc totale à León. Un anneau n’apparaît que si la Lune est plus loin et paraît plus petite que le Soleil.',
      pilote:
        'Dans le ciel de León ce jour-là, la Lune paraît assez grande pour cacher le Soleil en entier. À l’étape suivante, éloigne-la dans ton réglage pour voir apparaître un anneau.',
    },
  }),
]);

const ECLIPSE_STEP_3_CHOICES_ALL: readonly GuidedLabChoice[] = Object.freeze([
  Object.freeze({
    id: 'eclipse-nodes-inclination',
    isCorrect: true,
    label: {
      explorateur:
        'Elle passe souvent au-dessus ou au-dessous de l’ombre de la Terre.',
      aventurier:
        'Son chemin est penché : elle passe souvent au-dessus ou au-dessous de l’ombre.',
      pilote:
        'Son orbite est inclinée : l’éclipse n’arrive que près de deux points, les nœuds.',
    },
    feedback: {
      explorateur:
        'Bravo ! La route de la Lune est un peu penchée, comme un cerceau. Presque chaque mois, la Lune passe au-dessus ou en dessous de l’ombre de la Terre.',
      aventurier:
        'Exact ! Le plus souvent, la pleine lune passe au-dessus ou au-dessous de l’ombre. Aux nœuds, le chemin de la Lune croise le plan où la Terre tourne autour du Soleil.',
      pilote:
        'Exact ! L’orbite de la Lune est penchée d’environ 5°. Les nœuds sont les deux points où elle traverse le plan de l’orbite de la Terre. L’éclipse n’a lieu que si la nouvelle ou la pleine lune arrive tout près d’un nœud.',
    },
  }),
  Object.freeze({
    id: 'eclipse-every-month',
    isCorrect: false,
    label: {
      explorateur: 'Il y a une éclipse de Soleil et de Lune tous les mois.',
      aventurier: 'Les éclipses se produisent à chaque nouvelle lune et à chaque pleine lune.',
      pilote: 'Il y a forcément une éclipse à chaque nouvelle lune et à chaque pleine lune.',
    },
    feedback: {
      explorateur:
        'Repère la bande sombre derrière la Terre. Imagine que la Lune passe un peu plus haut, au-dessus de cette bande. Recevrait-elle encore la lumière du Soleil ?',
      aventurier:
        'À la nouvelle lune du 16 mai 2026, il n’y a pas eu d’éclipse : l’ombre de la Lune a manqué la Terre. Imagine le chemin de la Lune vu de côté. Par où a-t-elle pu passer ?',
      pilote:
        'Imagine le trajet de la Lune vu de côté. Même en passant dans la bonne direction, elle peut être trop haute ou trop basse pour qu’une ombre atteigne l’autre astre.',
    },
  }),
  Object.freeze({
    id: 'eclipse-moon-same-cause-phases',
    isCorrect: false,
    label: {
      explorateur: 'L’éclipse de Lune est la même chose que les phases normales de la Lune.',
      aventurier: 'Les phases de la Lune et les éclipses de Lune sont toutes deux causées par l’ombre de la Terre.',
      pilote: 'L’ombre de la Terre crée à la fois la partie sombre d’un quartier et l’éclipse totale de Lune du 14 mars 2025.',
    },
    feedback: {
      explorateur:
        'Un quartier montre la nuit sur une partie de la Lune. Ici, cherche la Terre sur le chemin des rayons jaunes. Que se passe-t-il si la Lune évite son ombre ?',
      aventurier:
        'Attention : la partie sombre d’un quartier, c’est la nuit sur la Lune. Le 14 mars 2025, c’était différent. À Montréal, de 2 h 26 à 3 h 31, la Lune était tout entière dans l’ombre de la Terre.',
      pilote:
        'Au premier quartier, la partie sombre correspond à la nuit sur la Lune. Le 14 mars, une pleine lune est entrée dans l’ombre de la Terre. Un peu de lumière rouge a traversé notre atmosphère et l’a encore éclairée.',
    },
  }),
  Object.freeze({
    id: 'eclipse-clouds-cause',
    isCorrect: false,
    label: {
      explorateur: 'Les nuages empêchent l’éclipse d’arriver.',
      aventurier: 'Ce sont les nuages terrestres qui décident si une éclipse de Lune a lieu.',
      pilote: 'Les nuages sur Terre décident du moment où la Lune entre dans l’ombre.',
    },
    feedback: {
      explorateur:
        'Les nuages peuvent nous cacher le ciel, mais ils ne font pas l’éclipse. Elle dépend seulement de la place du Soleil, de la Terre et de la Lune.',
      aventurier:
        'Les nuages peuvent te cacher la Lune. Mais l’éclipse dépend seulement de l’alignement du Soleil, de la Terre et de la Lune.',
      pilote:
        'Un nuage peut te cacher la Lune. Au-dessus du nuage, la Lune continue son chemin et traverse l’ombre terrestre au même moment.',
    },
  }),
  Object.freeze({
    id: 'eclipse-lunar-only-narrow-band',
    isCorrect: false,
    label: {
      explorateur: 'Une éclipse de Lune ne se voit que dans une seule ville.',
      aventurier: 'Comme pour le Soleil, l’éclipse de Lune n’est totale que dans une petite bande de 200 km.',
      pilote: 'Le début et la fin de l’éclipse totale de Lune dépendent de la ville où tu la regardes.',
    },
    feedback: {
      explorateur:
        'Non ! La Lune entre dans l’ombre de la Terre. Partout où il fait nuit, on peut la voir s’assombrir en même temps.',
      aventurier:
        'Pendant une éclipse de Lune, c’est la Lune elle-même qui s’assombrit dans l’ombre de la Terre. Partout où elle est levée, on la voit s’assombrir au même instant.',
      pilote:
        'C’est le disque de la Lune lui-même qui entre dans l’ombre. Montréal et toutes les villes où la Lune est levée peuvent voir les mêmes étapes au même instant.',
    },
  }),
]);

export const LAB_2_ECLIPSES: GuidedLabScenario = Object.freeze({
  schemaVersion: COSMOS_SCENARIO_SCHEMA_VERSION,
  id: 'lab-2-eclipses',
  modelId: COSMOS_MODEL_ID,
  modelVersion: COSMOS_MODEL_VERSION,
  catalogId: COSMOS_CATALOG_ID,
  catalogVersion: COSMOS_CATALOG_VERSION,
  datasetId: 'eclipse-solar-2026-08-12-de441',
  datasetVersion: '2026.08.de441.v1',
  title: {
    explorateur: 'Les ombres de la Lune et de la Terre',
    aventurier: 'Éclipses solaires et lunaires',
    pilote: 'Deux éclipses, deux jeux d’ombres',
  },
  summary: {
    explorateur:
      'Compare le ciel de deux villes le 12 août 2026, teste une copie modifiée de l’orbite lunaire et observe la Lune entrer dans l’ombre de la Terre.',
    aventurier:
      'Observe l’éclipse solaire du 12 août 2026 à León et à Paris, modifie l’inclinaison ou la distance de la Lune dans une copie, puis rejoue l’éclipse lunaire du 14 mars 2025.',
    pilote:
      'Compare le ciel de León et de Paris pendant une éclipse de Soleil. Tu pourras ensuite déplacer la Lune dans une copie, puis suivre une éclipse de Lune depuis Montréal.',
  },
  lunationWindow: Object.freeze({
    startUtcIso: SOLAR_ECLIPSE_2026_START_UTC,
    endUtcIso: SOLAR_ECLIPSE_2026_END_UTC,
    exactDurationFr: '2 h 45 min',
    synodicDays: Number(MEAN_SYNODIC_MONTH_DAYS.toFixed(2)),
    siderealDays: Number(MEAN_SIDEREAL_MONTH_DAYS.toFixed(2)),
  }),
  defaultSiteId: 'leon',
  comparisonSiteId: 'paris',
  allowedParameters: Object.freeze([
    'lunarOrbitalInclinationDeg',
    'earthMoonDistanceM',
    'bodyMagnification',
  ]),
  steps: Object.freeze([
    Object.freeze({
      id: 'eclipse-step-1-predict',
      kind: 'predict',
      datasetId: 'eclipse-solar-2026-08-12-de441',
      sceneId: 'eclipse-solaire-2026-08-12',
      title: {
        explorateur: '1. Devine ce que voient León et Paris',
        aventurier: 'Le même Soleil à León et à Paris ?',
        pilote: '1. Prédis l’éclipse du 12 août 2026 à León et à Paris',
      },
      instruction: {
        explorateur:
          'Le 12 août 2026, la Lune passe devant le Soleil. Que voit-on à León, en Espagne ? Et à Paris ?',
        aventurier:
          'Le 12 août 2026, la Lune projette une ombre très étroite sur la Terre. Que voit-on depuis chacune des deux villes ?',
        pilote:
          'Observe l’ombre étroite projetée par la Lune sur la Terre le 12 août 2026. Que voit-on au maximum à León et à Paris ?',
      },
      targetUtcIso: SOLAR_ECLIPSE_2026_LEON_MAX_UTC,
      siteId: 'leon',
      comparisonSiteId: 'paris',
      choicesByAge: Object.freeze({
        explorateur: Object.freeze(ECLIPSE_STEP_1_CHOICES_ALL.slice(0, 3)),
        aventurier: Object.freeze(ECLIPSE_STEP_1_CHOICES_ALL.slice(0, 4)),
        pilote: Object.freeze(ECLIPSE_STEP_1_CHOICES_ALL.slice(0, 5)),
      }),
      explanationTakeaway: {
        explorateur:
          'L’ombre centrale de la Lune est étroite, comme l’ombre d’un pouce devant une lampe. À León, tout le Soleil est caché. À Paris, un croissant brille encore.',
        aventurier:
          'L’ombre centrale ne couvre qu’une bande étroite. À León, le Soleil disparaît pendant près de 2 minutes. À Paris, un croissant reste visible.',
        pilote:
          'L’éclipse n’est totale que dans l’ombre centrale, une bande étroite qui passe sur León. Paris reste dans la pénombre : la Lune n’y cache qu’une partie du Soleil.',
      },
    }),
    Object.freeze({
      id: 'eclipse-step-2-experiment',
      kind: 'manipulate',
      datasetId: 'eclipse-solar-2026-08-12-de441',
      sceneId: 'eclipse-solaire-2026-08-12',
      title: {
        explorateur: '2. Modifie la route de la Lune dans ton réglage',
        aventurier: 'Change la pente et la distance de la Lune',
        pilote: '2. Change le trajet de la Lune dans ton réglage',
      },
      instruction: {
        explorateur:
          'Appuie sur « Créer mon réglage », puis sur « +5° ». L’ombre touche-t-elle encore la Terre ? Appuie ensuite sur « Revenir au vrai ciel ».',
        aventurier:
          'Appuie sur « Créer mon réglage ». Essaie « +5° » ou « 415 000 km (plus loin) ». Appuie ensuite sur « Revenir au vrai ciel ».',
        pilote:
          'Appuie sur « Créer mon réglage ». Essaie une pente de +5° ou une distance de 415 000 km, et compare avec le réglage de départ. Appuie ensuite sur « Revenir au vrai ciel ».',
      },
      targetUtcIso: SOLAR_ECLIPSE_2026_LEON_MAX_UTC,
      siteId: 'leon',
      experimentParameters: Object.freeze(['lunarOrbitalInclinationDeg', 'earthMoonDistanceM']),
      sliderRange: Object.freeze({
        startUtcIso: SOLAR_ECLIPSE_2026_START_UTC,
        endUtcIso: SOLAR_ECLIPSE_2026_END_UTC,
        stepHours: 0.05,
      }),
      explanationTakeaway: {
        explorateur:
          'Quand on penche la route de la Lune de 5°, son ombre passe à côté de la Terre ! Le bouton « Revenir au vrai ciel » te rend le ciel de León.',
        aventurier:
          'Si tu penches la route de la Lune, son ombre passe à côté de la Terre. Si tu l’éloignes à 415 000 km, elle paraît trop petite pour cacher tout le Soleil. Il reste un anneau.',
        pilote:
          'Le réglage de départ garde le vrai ciel. Dans ton réglage, change une chose à la fois. La pente décale l’ombre. La distance change la taille de la Lune dans le ciel.',
      },
    }),
    Object.freeze({
      id: 'eclipse-step-3-lunar-compare',
      kind: 'compare',
      datasetId: 'eclipse-lunar-2025-03-14-de441',
      sceneId: 'eclipse-lunaire-2025-03-14',
      title: {
        explorateur: '3. La Lune dans l’ombre de la Terre (14 mars 2025)',
        aventurier: 'Pourquoi la Lune passe-t-elle parfois dans l’ombre ?',
        pilote: '3. Comprends l’éclipse totale de Lune du 14 mars 2025',
      },
      instruction: {
        explorateur:
          'Fais glisser la Lune dans l’ombre de la Terre le 14 mars 2025. Pourquoi n’y entre-t-elle pas à chaque pleine lune ?',
        aventurier:
          'Fais défiler la nuit du 14 mars 2025 à Montréal. Pourquoi la Lune ne traverse-t-elle pas l’ombre de la Terre tous les mois ?',
        pilote:
          'Parcours l’éclipse de Lune du 14 mars 2025 depuis Montréal. Pourquoi la pleine lune ne traverse-t-elle pas l’ombre terrestre chaque mois ?',
      },
      targetUtcIso: LUNAR_ECLIPSE_2025_MAX_UTC,
      siteId: 'montreal',
      sliderRange: Object.freeze({
        startUtcIso: LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA,
        endUtcIso: LUNAR_ECLIPSE_2025_AFTER_PENUMBRA,
        stepHours: 0.1,
      }),
      choicesByAge: Object.freeze({
        explorateur: Object.freeze(ECLIPSE_STEP_3_CHOICES_ALL.slice(0, 3)),
        aventurier: Object.freeze(ECLIPSE_STEP_3_CHOICES_ALL.slice(0, 4)),
        pilote: Object.freeze(ECLIPSE_STEP_3_CHOICES_ALL.slice(0, 5)),
      }),
      comparisonPrompt: {
        explorateur: 'Où la Lune peut-elle passer pour éviter l’ombre de la Terre ?',
        aventurier: 'Explique la différence entre les phases normales de la Lune et une éclipse de Lune.',
        pilote: 'Repère les deux endroits où le chemin de la Lune traverse le plan du trajet de la Terre. Où devait se trouver la Lune pour chacune des deux éclipses ?',
      },
      explanationTakeaway: {
        explorateur:
          'La Lune tourne sur un chemin un peu penché. La plupart des mois, elle passe au-dessus ou au-dessous de l’ombre de la Terre. Cette nuit-là, elle passe dedans. Un peu de lumière rouge traverse l’air de la Terre et atteint encore la Lune.',
        aventurier:
          'Le trajet de la Lune est penché. Deux fois par tour, elle traverse le plan où la Terre tourne autour du Soleil. Ces croisements s’appellent les nœuds. Une éclipse peut se produire près d’un croisement quand les trois astres sont alignés.',
        pilote:
          'Le plus souvent, la pleine lune passe au-dessus ou au-dessous de l’ombre de la Terre. Près d’un croisement, elle peut traverser cette ombre. La lumière rouge déviée par l’air autour de la Terre lui donne alors une teinte cuivrée.',
      },
    }),
  ]),
});

export const GUIDED_LAB_SCENARIOS: readonly GuidedLabScenario[] = Object.freeze([
  LAB_1_LUNAR_PHASES,
  LAB_2_ECLIPSES,
]);

export function getGuidedLabById(id: string): GuidedLabScenario | undefined {
  return GUIDED_LAB_SCENARIOS.find((s) => s.id === id);
}

/** Sélectionne un texte adapté au palier d'âge actif. */
export function selectAgeText(text: AgeAdaptedText, ageBand: CosmosAgeBand): string {
  return text[ageBand];
}

/** Renvoie les choix visibles d'une étape en garantissant la borne 3 / 4 / 5 par palier d'âge. */
export function getStepChoicesForAge(
  step: GuidedLabStep,
  ageBand: CosmosAgeBand,
): readonly GuidedLabChoice[] {
  const raw = step.choicesByAge?.[ageBand] ?? [];
  const max = MAX_VISIBLE_CHOICES_BY_AGE[ageBand];
  return raw.slice(0, max);
}

/** Valide la version de schéma d'un scénario avant toute exécution (refus explicite si inconnue). */
export function validateGuidedScenario(
  raw: unknown,
): { readonly ok: true; readonly scenario: GuidedLabScenario } | { readonly ok: false; readonly errorFr: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errorFr: 'Scénario invalide : objet attendu.' };
  }
  const s = raw as Partial<GuidedLabScenario>;
  if (s.schemaVersion !== COSMOS_SCENARIO_SCHEMA_VERSION) {
    return {
      ok: false,
      errorFr: `Version de scénario inconnue : "${String(s.schemaVersion)}" (attendu : "${COSMOS_SCENARIO_SCHEMA_VERSION}").`,
    };
  }
  if (!s.id || !Array.isArray(s.steps) || s.steps.length === 0) {
    return { ok: false, errorFr: 'Scénario incomplet : identifiant ou étapes manquantes.' };
  }
  return { ok: true, scenario: s as GuidedLabScenario };
}
