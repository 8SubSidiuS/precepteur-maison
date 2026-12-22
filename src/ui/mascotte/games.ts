import type { MascotStage } from './contract';
import type { Gesture } from './gestures';
import { REST, type CapChannel } from './motionValues';

export const CAP_GAMES = [
  { id: 'luciole', label: 'Suivre la luciole', caption: 'Une luciole passe !' },
  { id: 'vague', label: 'Garder l’équilibre', caption: 'Une vague arrive !' },
  { id: 'vigie', label: 'Faire le guet', caption: 'Un phare à l’horizon !' },
] as const;
export type CapGame = typeof CAP_GAMES[number]['id'];
/** A fresh request also replays the same game. It stays local to the selected Cap. */
export interface GameRequest { kind: CapGame }

export const GAME_STILL = { luciole: .68, vague: .34, vigie: .7 } as const;
export type GamePose = Partial<Record<CapChannel, number>>;

export function stillGamePose(kind: CapGame, stage: MascotStage): GamePose {
  const pose: GamePose = {};
  const { tracks } = gameGesture(kind, stage);
  const moment = GAME_STILL[kind];
  for (const channel of Object.keys(tracks) as CapChannel[]) {
    const track = tracks[channel]!;
    const times = track.times ?? track.v.map((_, i) => i / (track.v.length - 1));
    const next = times.findIndex(time => time >= moment);
    const t = (moment - times[next - 1]) / (times[next] - times[next - 1]);
    const value = track.v[next - 1] + (track.v[next] - track.v[next - 1]) * t;
    pose[channel] = track.abs ? value : REST[channel] + value;
  }
  return pose;
}

export function gameGesture(kind: CapGame, stage: MascotStage): Gesture {
  const ring = stage === 'hublot';
  const young = stage === 'moussaillon';
  const progress = { v: [0, 1], abs: true, ease: 'linear' as const };
  switch (kind) {
    case 'luciole':
      return { duration: 1.5, tracks: {
        gameProgress: progress,
        lean: { v: [0, -1.5, -4, young ? 8 : 5, 4, -.8, 0], times: [0, .17, .42, .68, .82, .94, 1] },
        ...(ring ? { rootY: { v: [0, 1, -2.2, -1, 0] } } : {
          elbowR: { v: [0, 0, 9, -25, -13, 0], times: [0,.35,.51,.69,.83,1] },
          tail: { v: [0, -3, -3, 11, 6, 0], times: [0,.26,.42,.73,.85,1] },
          armL: { v: [0, 3, -6, -6, 0], times: [0,.4,.65,.83,1] },
        }),
        browY: { v: [0, -1.5, -.9, -1.3, 0], times: [0,.17,.4,.68,1] },
        gazeX: { v: [0, -3.1, -1.2, 2.6, 3.8, 0], times: [0, .13, .38, .62, .83, 1] },
        gazeY: { v: [0, -.4, -3.3, -2.4, -.8, 0], times: [0, .13, .38, .62, .83, 1] },
        headRot: { v: [0, -7, -8, 5, 8, 0], times: [0, .18, .38, .65, .85, 1] },
        earR: { v: [0, 0, -13, 4, 0], times: [0, .48, .66, .84, 1] },
        ...(ring ? { pulse: { v: [0, .045, 0] } } : { armR: { v: [0, 0, young ? -53 : -31, -26, 0], times: [0, .46, .65, .81, 1] } }),
      } };
    case 'vague':
      return { duration: 1.5, tracks: {
        gameProgress: progress,
        lean: { v: [0, 3, 6, -6, 1.5, 0], times: [0,.18,.37,.63,.88,1] },
        gazeX: { v: [0, -3, -2, 2, 0], times: [0,.13,.32,.62,1] },
        rootRot: { v: [0, -4, young ? -14 : -10, 9, -2, 0], times: [0, .19, .34, .61, .83, 1] },
        rootY: { v: [0, -1, -5, -1, 1, 0], times: [0, .18, .34, .6, .8, 1] },
        headRot: { v: [0, 1, 7, -6, 1, 0], times: [0, .2, .39, .66, .87, 1] },
        ...(ring ? { earL: { v: [0, -16, 8, 0] }, earR: { v: [0, 8, -16, 0] } } : {
          elbowL: { v: [0, -7, 17, -13, 3, 0] },
          elbowR: { v: [0, 7, -14, 19, -3, 0] },
          armL: { v: [0, 10, 57, 27, 10, 0], times: [0, .14, .35, .57, .8, 1] },
          armR: { v: [0, -9, -27, -55, -11, 0], times: [0, .16, .34, .59, .81, 1] },
          tail: { v: [0, 2, 15, -11, 3, 0], times: [0, .18, .40, .66, .86, 1] },
        }),
      } };
    case 'vigie':
      return { duration: 1.45, tracks: {
        gameProgress: progress,
        lean: { v: [0, -2.8, -2, young ? 7 : 4.8, 4, -.7, 0], times: [0,.22,.37,.65,.82,.94,1] },
        ...(ring ? { rootY: { v: [0, 1.2, -2.8, -2.8, 0], times: [0,.12,.31,.8,1] } }
          : { armL: { v: [0, 4, -8, -8, 0], times: [0,.14,.32,.8,1] } }),
        headY: { v: [0, -2.7, -2.7, 0], times: [0, .24, .8, 1] },
        browY: { v: [0, .9, .9, -.8, -.8, 0], times: [0,.23,.41,.61,.82,1] },
        gazeX: { v: [0, -2.9, -2.9, 3.7, 3.7, 0], times: [0, .14, .32, .54, .82, 1] },
        headRot: { v: [0, -6, -6, 8, 8, 0], times: [0, .2, .35, .62, .84, 1] },
        ...(ring ? { pulse: { v: [0, .10, .10, 0], times: [0, .28, .8, 1] } } : {
          elbowR: { v: [0, 12, -29, -29, -10, 0], times: [0,.17,.34,.77,.9,1] },
          armR: { v: [0, 7, -132, -132, -128, 0], times: [0, .08, .3, .79, .85, 1] },
          tail: { v: [0, 5, 5, -3, 0], times: [0, .28, .63, .84, 1] },
        }),
      } };
  }
}
