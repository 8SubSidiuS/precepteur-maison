import { EARTH_MEAN_RADIUS_M } from '../physics/constants';
import {
  smoothStep,
  stationExteriorZoom,
  stationComparisonZoom,
  stationTangentDrop,
  cabinSeconds,
  stationAltitudeM,
  type StationState,
} from '../physics/stationFlight';
import type { Vec3 } from '../types';

/** A metre in the cabin and a metre in orbit use the same projection. The
 * camera first follows the local vertical, then backs into an inertial view. */
export function stationCamera(w: number, h: number, zoom: number, state: StationState) {
  return orbitalTrackingCamera(
    w,
    h,
    zoom,
    state.centre.position,
    Math.max(2.9 / w, 1.95 / h),
    Math.max(84 / w, 31 / h),
    stationTangentDrop(cabinSeconds) / (Math.min(w, h) * 0.24),
  );
}
export function orbitalTrackingCamera(
  w: number,
  h: number,
  zoom: number,
  position: Vec3,
  close: number,
  exterior: number,
  comparison?: number,
) {
  const angle = Math.atan2(position[0], position[1]);
  const global = ((EARTH_MEAN_RADIUS_M + stationAltitudeM) * 2.9) / Math.min(w, h);
  const scaleBetween = (from: number, to: number, lo: number, hi: number) =>
    from * (to / from) ** ((zoom - lo) / (hi - lo));
  let mpp: number;
  if (zoom <= stationExteriorZoom) mpp = scaleBetween(close, exterior, 0, stationExteriorZoom);
  else if (comparison === undefined) mpp = scaleBetween(exterior, global, stationExteriorZoom, 1);
  else if (zoom <= stationComparisonZoom) mpp = scaleBetween(exterior, comparison, stationExteriorZoom, stationComparisonZoom);
  else mpp = scaleBetween(comparison, global, stationComparisonZoom, 1);
  // Keep the subject in frame while the centre of attention moves to Earth.
  const wide = Math.min(
      smoothStep((zoom - 0.79) / 0.21),
      (0.35 * Math.min(w, h) * mpp) / Math.hypot(...position),
    ),
    follow = 1 - wide;
  const roll = angle * follow,
    c = Math.cos(roll),
    s = Math.sin(roll);
  const [x, y] = position;
  function project(point: Vec3) {
    const dx = point[0] - follow * x,
      dy = point[1] - follow * y;
    return { x: w / 2 + (dx * c - dy * s) / mpp, y: h / 2 - (dx * s + dy * c) / mpp };
  }
  return {
    mpp,
    roll,
    project,
    station: project(position),
    earth: project([0, 0, 0]),
    angle: angle - roll,
  };
}
