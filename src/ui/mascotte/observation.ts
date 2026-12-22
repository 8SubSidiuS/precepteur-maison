import type { MascotStage } from './contract';
import type { Gesture } from './gestures';

export type ObservationGesture = 'suivre' | 'comparer' | 'examiner';
export interface ObservationRequest { gesture: ObservationGesture }

// Cap sits below the instrument. The eyes find it first, then the head and paw follow.
export function observationPose(gesture: ObservationGesture, stage: MascotStage) {
  const compare = gesture === 'comparer';
  const inspect = gesture === 'examiner';
  return {
    gazeX: compare ? 3.3 : 2.4, gazeY: inspect ? -3.8 : -2.7,
    headRot: compare ? 7 : inspect ? -7 : 4, headY: inspect ? -2.3 : -1,
    browY: inspect ? 1.1 : -1.35,
    earR: -10,
    lean: stage === 'hublot' ? -3.5 : stage === 'moussaillon' ? 7 : 4.6,
    rootY: stage === 'hublot' ? -2.7 : 0,
    ...(stage === 'hublot' ? {} : { armR: inspect ? -24 : -47, elbowR: inspect ? -19 : -28, armL: -8, tail: inspect ? 11 : 7 }),
  };
}

export function observationGesture(gesture: ObservationGesture, stage: MascotStage): Gesture {
  const pose = observationPose(gesture, stage);
  const compare = gesture === 'comparer';
  return { duration: 1.05, tracks: {
    gazeX: { v: [0, compare ? -3.3 : .7, pose.gazeX, pose.gazeX, 0], times: [0, .15, .47, .8, 1] },
    gazeY: { v: [0, pose.gazeY, pose.gazeY, 0], times: [0, .17, .79, 1] },
    headRot: { v: [0, compare ? -6 : 0, pose.headRot, pose.headRot, 0], times: [0, .23, .52, .75, 1] },
    headY: { v: [0, pose.headY, pose.headY, 0], times: [0, .32, .73, 1] },
    lean: { v: [0, -1.5, pose.lean, pose.lean, -.8, 0], times: [0,.14,.49,.72,.91,1] },
    ...(stage === 'hublot' ? { rootY: { v: [0, .7, pose.rootY, -.5, 0], times: [0,.18,.5,.84,1] } } : {
      elbowR: { v: [0, 6, pose.elbowR!, pose.elbowR!, 3, 0], times: [0,.18,.50,.70,.88,1] },
      tail: { v: [0, 0, pose.tail!, pose.tail! * .76, -1.8, 0], times: [0,.19,.52,.76,.93,1] },
      armL: { v: [0, 2, pose.armL!, pose.armL!, 0], times: [0,.16,.38,.72,1] },
    }),
    browY: { v: [0, pose.browY, pose.browY, 0], times: [0,.2,.71,1] },
    earR: { v: [0, pose.earR, 0], times: [0, .38, 1] },
    ...(pose.armR === undefined ? {} : { armR: { v: [0, 0, pose.armR, pose.armR, 0], times: [0, .14, .43, .74, 1] } }),
  } };
}
