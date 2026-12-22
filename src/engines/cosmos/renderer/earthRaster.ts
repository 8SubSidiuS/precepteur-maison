import {
  earthDiscGeometry,
  paintEarthDisc,
  type EarthWindow,
  type EarthView,
  type GlobePoint,
} from './earthDisc';
import type { EarthMap } from './earthSurface';

export interface EarthDraw {
  view: EarthView;
  sun: GlobePoint;
  roll: number;
  resolution: number;
  framing?: EarthWindow;
  moving?: boolean;
}
export interface EarthInputs {
  region?:import('./earthRegion').EarthRegion;
  topography?: import('./earthTopography').EarthTopography;
  relief?: import('./earthRelief').EarthRelief;
  ground: EarthMap;
  material: EarthMap;
  optics: Uint8Array<ArrayBuffer>;
}
export type EarthMessage = { inputs: Partial<EarthInputs> } | { draw: EarthDraw };
const near = (a: number | undefined, b: number | undefined) =>
  a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 1e-10);

// Worker messages clone the camera. Compare optical parameters and directions
// so a change of sunlight or cloud cover can reuse the intersections.
function sameLens(a: EarthWindow['flight'], b: EarthWindow['flight']) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      near(a.focal, b.focal) &&
      near(a.cx, b.cx) &&
      near(a.cy, b.cy) &&
      a.back.every((v, i) => near(v, b.back[i])) &&
      a.up.every((v, i) => near(v, b.up[i])) &&
      a.right.every((v, i) => near(v, b.right[i])))
  );
}
export function earthRaster() {
  let relief: { map: NonNullable<EarthInputs['relief']>; longitude: number; hits: Float32Array } | undefined;
  let previousTerrain:EarthInputs['topography'], previousRegion:EarthInputs['region'], terrain:EarthInputs['topography'];
  let rays: Float32Array | undefined, previous: EarthDraw | undefined;
  return (frame: ImageData, draw: EarthDraw, inputs: EarthInputs) => {
    const old = previous?.framing,
      next = draw.framing;
    if (
      !rays ||
      relief?.map !== inputs.relief ||
      previousTerrain!==inputs.topography || previousRegion!==inputs.region ||
      (inputs.topography && !near(previous?.view.longitude,draw.view.longitude)) ||
      (relief && !near(previous?.view.longitude, draw.view.longitude)) ||
      previous?.resolution !== draw.resolution ||
      !near(previous.roll, draw.roll) ||
      !near(previous.view.latitude, draw.view.latitude) ||
      !near(previous.view.distanceRadii, draw.view.distanceRadii) ||
      old?.aspect !== next?.aspect ||
      old?.centerX !== next?.centerX ||
      old?.centerY !== next?.centerY ||
      !near(old?.span, next?.span) ||
      !sameLens(old?.flight, next?.flight)
    ) {
      relief = inputs.relief
        ? {
            map: inputs.relief,
            longitude: draw.view.longitude,
            hits: new Float32Array(frame.width * frame.height * 5),
          }
        : undefined;
      terrain=inputs.topography && {...inputs.topography,region:inputs.region};
      previousRegion=inputs.region;
      rays = earthDiscGeometry(
        draw.resolution,
        draw.view.latitude,
        draw.roll,
        draw.framing,
        draw.view.distanceRadii,
        relief,
        terrain?{map:terrain,longitude:draw.view.longitude}:undefined,
      );
      previousTerrain=inputs.topography;
    }
    previous = draw;
    paintEarthDisc(
      frame,
      rays,
      draw.view,
      draw.sun,
      inputs.ground,
      inputs.material,
      draw.framing,
      inputs.optics,
      relief,
      terrain,
    );
  };
}
