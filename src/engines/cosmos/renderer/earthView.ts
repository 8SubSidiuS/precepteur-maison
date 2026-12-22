import { AU_METERS } from '../physics/constants';
import type { Vec3, WorldSnapshot } from '../types';
import { cross3, dot3, norm3, normalize3, rotateVecByQuat, rotateVecByQuatConj, sub3 } from '../physics/ephemeris';
import { EARTH_OBLIQUITY_DEG } from '../physics/seasons';

/** Convert a diagram's ICRF camera basis to terrestrial longitude, latitude and roll. */
export function earthView(snapshot: WorldSnapshot, right: Vec3, up: Vec3, front: Vec3) {
  const orientation = snapshot.earthOrientationItrsToGcrs;
  const pole = rotateVecByQuat(orientation, [0, 0, 1]);
  const toPoint = (v: Vec3) => {
    const [x, y, z] = rotateVecByQuatConj(orientation, v);
    return { longitude: Math.atan2(y, x) * 180 / Math.PI, latitude: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI };
  };
  const toSun = sub3(snapshot.bodies.sun.positionM, snapshot.bodies.earth.positionM);
  return {
    view: toPoint(front),
    sun: { ...toPoint(toSun), distanceAu: norm3(toSun) / AU_METERS },
    roll: Math.atan2(-dot3(pole, right), dot3(pole, up)) * 180 / Math.PI,
  };
}

/** The north ecliptic pole is in front of the orbital diagram and the Sun is on its left. */
export function lunarDiagramEarthView(snapshot: WorldSnapshot) {
  const tilt = EARTH_OBLIQUITY_DEG * Math.PI / 180;
  const front: Vec3 = [0, -Math.sin(tilt), Math.cos(tilt)];
  const fromSun = sub3(snapshot.bodies.earth.positionM, snapshot.bodies.sun.positionM);
  const up = normalize3(cross3(front, fromSun));
  return earthView(snapshot, cross3(up, front), up, front);
}
