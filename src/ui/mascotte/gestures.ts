/**
 * Les gestes de Cap, décrits comme des données : pour chaque canal animé, une suite d'écarts par rapport au
 * repos (qui reviennent toujours à zéro : la pose finale est portée par le dessin, pas par l'animation).
 *
 * - le geste d'arrivée d'une humeur, joué une seule fois quand l'humeur devient active (Tome 11 §3) ;
 * - la réaction à un signal du bus (Tome 11 §5) ;
 * - les petits gestes spontanés des scènes `ambient` et `moment` (oreille, queue, regard de côté).
 *
 * Aucun geste ne dépasse 1,5 s (`MASCOT_DURATIONS.celebration`), le plafond absolu étant 5 s. Tout part d'une
 * amplitude pleine (1) que le moteur multiplie par `policy.reaction`. Jamais de tête basse ni de mouvement
 * « triste » : les écarts de tête vont vers le haut, vers l'avant ou sur le côté.
 */

import type { MascotMood, MascotSignalKind, MascotStage } from './contract';
import type { CapChannel } from './motionValues';

export interface Track {
  /** Écarts par rapport au repos (rotation en degrés, décalage en unités du dessin, échelle en différence à 1). */
  v: number[];
  /** Positions des valeurs dans le temps, de 0 à 1 (régulier par défaut). */
  times?: number[];
  /** Durée propre à ce canal (sinon celle du geste). */
  duration?: number;
  delay?: number;
  ease?: 'linear';
  /** Valeurs absolues (opacités, retournement) : ni écart, ni amplitude. */
  abs?: boolean;
}

export interface Gesture {
  /** Durée du geste (secondes). */
  duration: number;
  tracks: Partial<Record<CapChannel, Track>>;
}

/** Canaux dont la valeur de repos est 1 (les écarts s'ajoutent à 1). */
export const SCALE_CHANNELS: readonly CapChannel[] = ['rootSx', 'rootSy', 'breathSx', 'breathSy', 'blink', 'pulse'];

const nod = (deg: number): Track => ({ v: [0, -deg * 0.18, deg, -deg * 0.15, 0], times: [0, 0.15, 0.46, 0.78, 1] });

/* -------------------------------------------------------------------------- */
/* Arrivée d'une humeur                                                       */
/* -------------------------------------------------------------------------- */

export function moodGesture(mood: MascotMood, stage: MascotStage): Gesture {
  switch (mood) {
    case 'joie':
      if (stage === 'hublot') {
        return { duration: 0.7, tracks: { pulse: { v: [0, 0.07, -0.01, 0.03, 0] }, rootY: { v: [0, -4, 0, -1.6, 0] } } };
      }
      return {
        duration: 0.9,
        tracks: {
          // L'appui précède l'envol, la queue finit son trajet après la réception.
          rootY: { v: [0, 1.1, -8.5, -8, 0.8, -0.8, 0], times: [0, 0.15, 0.39, 0.46, 0.68, 0.82, 1], duration: 0.78 },
          rootSy: { v: [0, -0.055, 0.065, 0.01, -0.045, 0], times: [0, 0.15, 0.27, 0.46, 0.68, 1], duration: 0.78 },
          rootSx: { v: [0, 0.035, -0.03, 0.027, 0], times: [0, 0.15, 0.3, 0.68, 1], duration: 0.78 },
          tail: { v: [0, 5, -8, 3, 0], times: [0, 0.24, 0.52, 0.8, 1], delay: 0.04, duration: 0.85 },
          armR: { v: [0, -13, 8, -6, 0], times: [0, 0.35, 0.54, 0.72, 1], duration: 0.86 },
        },
      };
    case 'curieux':
      return {
        duration: 0.6,
        tracks: {
          headRot: { v: [-7, -7, 1.2, 0], times: [0, 0.14, 0.7, 1] },
          headY: { v: [-1.4, 0.6, 0], times: [0, 0.65, 1] },
          rootRot: { v: [-1.6, 0.4, 0], times: [0, 0.65, 1] },
          gazeX: { v: [-2, 0.45, 0], times: [0, 0.45, 1], duration: 0.25 },
        },
      };
    case 'fier':
      if (stage === 'hublot') {
        return { duration: 0.8, tracks: { pulse: { v: [0, 0.07, 0.01, 0], times: [0, 0.35, 0.7, 1] }, rootY: { v: [0, -3, 0] } } };
      }
      return {
        duration: 0.95,
        tracks: {
          rootSy: { v: [-0.02, 0.05, 0.02, 0], times: [0, 0.32, 0.65, 1] },
          rootSx: { v: [-0.01, 0.03, 0.012, 0], times: [0, 0.32, 0.65, 1] },
          headY: { v: [1, -2.4, -1, 0], times: [0, 0.32, 0.65, 1] },
          ...(stage === 'moussaillon' ? { armL: { v: [46, -6, 0], times: [0, 0.55, 1], duration: 0.7 } } : {}),
          armR: stage === 'moussaillon' ? { v: [-46, 6, 0], times: [0, 0.55, 1], duration: 0.7 } : { v: [16, -3, 0], times: [0, 0.55, 1], duration: 0.7 },
        },
      };
    case 'ecoute':
      return {
        duration: 0.6,
        tracks: {
          lean: { v: [-2.8, 1, 0], times: [0,.58,1] },
          earL: { v: [14, -3, 0], times: [0, 0.54, 1], duration: 0.48 },
          earR: { v: [-12, 2.4, 0], times: [0, 0.64, 1], duration: 0.49, delay: 0.06 },
          headRot: { v: [6, -1, 0], times: [0, 0.6, 1] },
          gazeY: { v: [1.8, 0], times: [0, 1] },
        },
      };
    case 'soutien':
      return {
        duration: 1.1,
        tracks: {
          lean: { v: [0, 3, 2.4, .6, 0], times: [0,.26,.57,.8,1] },
          headRot: { v: [0, 5, 0, 3.6, 0], times: [0, 0.28, 0.55, 0.8, 1] },
          headY: { v: [0, 0.5, 0, 0.3, 0], times: [0, 0.28, 0.55, 0.8, 1] },
          armR: { v: [stage === 'hublot' ? 0 : 20, -3, 0], times: [0, 0.6, 1], duration: 0.6 },
        },
      };
    case 'endormi':
      return {
        duration: 0.9,
        tracks: {
          rootY: { v: [-5, 1, 0], times: [0, 0.6, 1] },
          headRot: { v: [-5, 0], times: [0, 1] },
        },
      };
    default:
      return {
        duration: 0.5,
        tracks: {
          rootSy: { v: [-0.03, 0.008, 0], times: [0, 0.6, 1] },
          rootSx: { v: [0.016, -0.004, 0], times: [0, 0.6, 1] },
        },
      };
  }
}

/* -------------------------------------------------------------------------- */
/* Réactions aux signaux du bus                                               */
/* -------------------------------------------------------------------------- */

export function signalGesture(kind: MascotSignalKind, stage: MascotStage, rand: number = Math.random()): Gesture {
  switch (kind) {
    case 'reussite': {
      // hochement + pouce (Moussaillon : petit bond), environ 300 ms
      const base: Gesture['tracks'] = { headRot: nod(5), headY: { v: [0, -1, 0] } };
      if (stage === 'moussaillon') {
        return {
          duration: 0.4,
          tracks: { ...base, rootY: { v: [0, -5.5, 0] }, rootSy: { v: [0, 0.03, -0.03, 0], times: [0, 0.3, 0.6, 1] } },
        };
      }
      if (stage === 'navigateur') {
        return { duration: 0.8, tracks: { ...base, thumbOp: { v: [0, 1, 1, 0], times: [0, 0.18, 0.7, 1], abs: true } } };
      }
      return { duration: 0.4, tracks: { ...base, pulse: { v: [0, 0.05, 0] } } };
    }
    case 'essai':
      // regard curieux + hochement doux, jamais triste : la tête reste haute
      return {
        duration: 1,
        tracks: {
          headRot: { v: [0, 6, 5.6, 2.4, 0], times: [0, 0.25, 0.45, 0.72, 1] },
          headY: { v: [0, -0.8, -0.8, 0, 0], times: [0, 0.25, 0.45, 0.72, 1] },
          gazeX: { v: [0, 2.2, 2.2, 0], times: [0, 0.25, 0.7, 1] },
        },
      };
    case 'indice':
      // se penche vers la consigne, en 300 ms, puis revient
      return {
        duration: 0.9,
        tracks: {
          rootRot: { v: [0, 4, 4, 0], times: [0, 0.34, 0.7, 1] },
          headRot: { v: [0, 3.4, 3.4, 0], times: [0, 0.34, 0.7, 1] },
          headX: { v: [0, 1.4, 1.4, 0], times: [0, 0.34, 0.7, 1] },
          gazeX: { v: [0, 2.4, 2.4, 0], times: [0, 0.34, 0.7, 1] },
        },
      };
    case 'relance':
      // un seul coup d'œil vers l'exercice
      return {
        duration: 1.1,
        tracks: {
          gazeX: { v: [0, 2.6, 2.6, 0], times: [0, 0.22, 0.7, 1] },
          gazeY: { v: [0, -0.6, -0.6, 0], times: [0, 0.22, 0.7, 1] },
          headRot: { v: [0, 3.2, 3.2, 0], times: [0, 0.22, 0.7, 1] },
        },
      };
    case 'fete':
      if (stage === 'hublot') {
        return {
          duration: 1.2,
          tracks: { pulse: { v: [0, 0.08, 0, 0.06, 0] }, rootY: { v: [0, -4, 0, -3, 0] } },
        };
      }
      return {
        duration: 1.3,
        tracks: {
          rootY: { v: [0, -11, 0, -8, 0], times: [0, 0.25, 0.5, 0.74, 1], duration: 1.1 },
          rootSy: { v: [0, 0.05, -0.06, 0.04, -0.03, 0], times: [0, 0.22, 0.5, 0.7, 0.88, 1], duration: 1.1 },
          armL: { v: [0, 112, 112, 0], times: [0, 0.2, 0.8, 1], duration: 1.3 },
          armR: { v: [0, -112, -112, 0], times: [0, 0.2, 0.8, 1], duration: 1.3 },
          headRot: { v: [0, -4, 4, -3, 0], duration: 1.1 },
        },
      };
    case 'coucou':
      if (stage === 'hublot') {
        return {
          duration: 0.9,
          tracks: { pulse: { v: [0, 0.07, 0] }, earL: { v: [0, -16, 6, 0] }, earR: { v: [0, 16, -6, 0] }, rootY: { v: [0, -3, 0] } },
        };
      }
      if (rand < 0.4) {
        // salut de la patte
        return {
          duration: 1.4,
          tracks: {
            lean: { v: [0, 3, -5, -4, -5, .9, 0], times: [0,.1,.27,.53,.78,.93,1] },
            tail: { v: [0, -1, -9, -7, 2, 0], times: [0,.12,.32,.79,.94,1] },
            gazeY: { v: [0, -2, -2, 0], times: [0,.13,.8,1] },
            elbowR: { v: [0, 12, -24, 4, -24, 4, -18, 0], times: [0,.12,.26,.39,.51,.66,.79,1] },
            armR: { v: [0, -106, -104, -108, -104, -108, 0], times: [0, 0.2, 0.36, 0.52, 0.68, 0.8, 1] },
            headRot: { v: [0, -4, -4, -4, 0], times: [0, 0.2, 0.6, 0.8, 1] },
          },
        };
      }
      if (rand < 0.75) {
        // jonglage du galet entre les deux pattes
        return {
          duration: 1.3,
          tracks: {
            lean: { v: [0, -4, 3, -3, 2, 0], times: [0,.21,.43,.64,.83,1] },
            gazeY: { v: [0, -3, 0, -3, 0, 0], times: [0,.18,.39,.58,.78,1] },
            tail: { v: [0, -5, 5, -4, 2, 0] },
            pebbleOp: { v: [0, 1, 1, 1, 1, 0], times: [0, 0.04, 0.5, 0.8, 0.96, 1], abs: true },
            pebbleX: { v: [-6, 0, 6, 0, -6, 0], times: [0, 0.2, 0.4, 0.6, 0.8, 1] },
            pebbleY: { v: [0, -13, 0, -13, 0, 0], times: [0, 0.2, 0.4, 0.6, 0.8, 1] },
            pebbleRot: { v: [0, 120, 240, 360, 480, 480], times: [0, 0.2, 0.4, 0.6, 0.8, 1] },
            armL: { v: [0, 10, 0, 10, 0], times: [0, 0.25, 0.5, 0.75, 1] },
            armR: { v: [0, -10, 0, -10, 0], times: [0, 0.25, 0.5, 0.75, 1] },
            headRot: { v: [0, 2.4, -2.4, 2.4, 0], times: [0, 0.25, 0.5, 0.75, 1] },
          },
        };
      }
      // pirouette : un demi-tour complet, avec un petit saut
      return {
        duration: 1,
        tracks: {
          rootSx: { v: [1, 0.05, -1, 0.05, 1], times: [0, 0.25, 0.5, 0.75, 1], abs: true },
          rootY: { v: [0, -7, -7, -2, 0], times: [0, 0.25, 0.5, 0.78, 1] },
        },
      };
  }
}

/* -------------------------------------------------------------------------- */
/* Petits gestes spontanés (scènes `ambient` et `moment`)                      */
/* -------------------------------------------------------------------------- */

export type Fidget = 'oreilleG' | 'oreilleD' | 'queue' | 'regard' | 'galet' | 'etirement' | 'brise' | 'auxEcoutes';

export function fidgetGesture(kind: Fidget, side: 1 | -1 = 1): Gesture {
  switch (kind) {
    case 'oreilleG':
      return { duration: 0.55, tracks: { earL: { v: [0, -15, 6, -3, 0], times: [0, 0.25, 0.5, 0.75, 1] } } };
    case 'oreilleD':
      return { duration: 0.55, tracks: { earR: { v: [0, 15, -6, 3, 0], times: [0, 0.25, 0.5, 0.75, 1] } } };
    case 'queue':
      return { duration: 0.8, tracks: { tail: { v: [0, 11, -7, 5, 0], times: [0, 0.3, 0.55, 0.78, 1] } } };
    case 'regard':
      return {
        duration: 1.4,
        tracks: {
          gazeX: { v: [0, 2.4 * side, 2.4 * side, 0], times: [0, 0.2, 0.75, 1] },
          headRot: { v: [0, 2 * side, 2 * side, 0], times: [0, 0.2, 0.75, 1] },
        },
      };
    case 'brise':
      return { duration: 1.2, tracks: {
        headY: { v: [0, -2.1, -.7, -2.6, 0], times: [0, .21, .38, .58, 1] },
        headRot: { v: [0, -3 * side, -3 * side, 0], times: [0, .24, .67, 1] },
        gazeY: { v: [0, -1.6, -1.6, 0], times: [0, .17, .61, 1] },
      } };
    case 'auxEcoutes':
      return { duration: 1.1, tracks: {
        [side === 1 ? 'earR' : 'earL']: { v: [0, -18 * side, -14 * side, 0], times: [0, .14, .64, 1] },
        gazeX: { v: [0, 2.2 * side, 2.2 * side, 0], times: [0, .25, .71, 1] },
        headRot: { v: [0, 0, 6 * side, 6 * side, 0], times: [0, .12, .37, .65, 1] },
      } };
    case 'galet':
      // Comme une vraie loutre : elle lance son galet porte-bonheur, le suit des yeux et le rattrape.
      return {
        duration: 1.1,
        tracks: {
          pebbleOp: { v: [0, 1, 1, 0], times: [0, 0.06, 0.92, 1], abs: true },
          pebbleY: { v: [0, -16, 0, 0], times: [0, 0.42, 0.84, 1] },
          pebbleRot: { v: [0, 180, 360, 360], times: [0, 0.42, 0.84, 1] },
          gazeY: { v: [0, -2, 0, 0], times: [0, 0.42, 0.84, 1] },
          armL: { v: [0, 8, 0, 3, 0], times: [0, 0.12, 0.5, 0.86, 1] },
          armR: { v: [0, -8, 0, -3, 0], times: [0, 0.12, 0.5, 0.86, 1] },
        },
      };
    case 'etirement':
      // Un petit étirement (la pause est normale), bras qui s'ouvrent, puis retour au calme.
      return {
        duration: 1.3,
        tracks: {
          rootSy: { v: [0, 0.035, 0.035, 0], times: [0, 0.35, 0.65, 1] },
          rootSx: { v: [0, -0.012, -0.012, 0], times: [0, 0.35, 0.65, 1] },
          armL: { v: [0, 34, 34, 0], times: [0, 0.35, 0.65, 1] },
          armR: { v: [0, -34, -34, 0], times: [0, 0.35, 0.65, 1] },
          headRot: { v: [0, -3, 3, 0], times: [0, 0.35, 0.65, 1] },
        },
      };
  }
}

/** Gestes spontanés possibles selon l'allure (le Hublot n'a ni queue, ni bras, ni galet). */
export function fidgetsFor(stage: MascotStage, mood: MascotMood): Fidget[] {
  if (stage === 'hublot') return mood === 'endormi' ? ['oreilleG', 'oreilleD'] : ['oreilleG', 'oreilleD', 'regard', 'auxEcoutes'];
  // l'oreille et la queue de la loutre qui dort bougent, mais elle ne regarde pas de côté
  if (mood === 'endormi') return ['oreilleG', 'oreilleD', 'queue'];
  // galet et étirement restent plus rares que les petits gestes (une chance sur cinq environ) ; en soutien, le galet
  // est déjà tendu dans la patte : pas de second galet en l'air
  const rare: Fidget[] = mood === 'soutien' ? ['etirement'] : ['galet', 'etirement'];
  return ['oreilleG', 'oreilleD', 'queue', 'regard', 'brise', 'auxEcoutes', 'oreilleG', 'queue', 'regard', ...rare];
}

/** Humeurs dont les yeux sont déjà fermés : inutile (et disgracieux) de les faire cligner. */
export function eyesClosed(mood: MascotMood): boolean {
  return mood === 'joie' || mood === 'fier' || mood === 'endormi';
}
