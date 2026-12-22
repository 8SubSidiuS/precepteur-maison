import { isPlutoBody } from '../physics/plutoSystem';
import { isUranianMoon } from './uranianSites';
import { isMartianMoon } from './martianSites';
import { isSaturnMoon } from './saturnSites';
import { isPlanetId } from '../labs/planets';
import { isMoon } from '../physics/galilean';
import { paintReflection } from './pleiadesDust';
import { paintHalleyFallback } from './halleyOptics';
import { paintBlackHole } from './blackHole';
import {
  discDimensions,
  refineTerrain,
  paintFlightDisc,
  shadeTerrainGrid,
  type DiscRequest,
} from './flightDisc';
import { SaturnTurn } from './saturnTurn';
import { TerrainMesh } from './terrainMesh';
import { isIcySurface } from './iceFacets';
import { renderSolarSlopes } from './solarTerrain';
import { galacticSkyPass, paintGalacticSky, type GalaxyView } from './galaxySky';
import { nearSolarSky } from './solarRadiance';

import { fibrePath, type FibrePath } from './dustFibres';
import { globuleLamp } from './molecularGlobules';
import type { FlightBody } from './planetFlight';

export type FlightRaster =
  | DiscRequest
  | (GalaxyView & { observing: FlightBody | null; requestFibrePath?: boolean });
export type TerrainCache = { mesh?: TerrainMesh; lastMotion?: DiscRequest; saturn?: SaturnTurn };

// Mesh.covers already checks illumination, survey identity and material.
// At release only the camera must match. Pixel budgets differ between
// the moving frame and the still. Never substitute either for the HD pass.
function sameCamera(a: DiscRequest, b: DiscRequest) {
  const view = (r: DiscRequest) => JSON.stringify([r.id, r.lens, r.front, r.up, r.right]);
  return view(a) === view(b);
}
export type FlightFrame = {
  preview?: boolean;
  detailStride?: number;
  terrainReady?: boolean;
  cloudTurn?: boolean;
  terrainDrawn?: boolean;
  width: number;
  height: number;
  backend?: 'webgl2' | 'software';
  path?: FibrePath;
} & ({ bitmap: ImageBitmap } | { buffer: ArrayBuffer });
type FlightSky = Extract<FlightRaster, { eye: unknown }>;

function softwareSkyView(request: FlightSky, compact: boolean) {
  // Keep software navigation responsive. Once the camera settles, render
  // the detail pass at the larger budget, including on a phone without workers.
  const maxWidth = compact ? (request.observing ? 560 : 216) : request.observing ? request.width : 460;
  const scale = Math.min(1, maxWidth / request.width);
  const width = Math.max(1, Math.round(request.width * scale)),
    height = Math.max(1, Math.round(request.height * scale));
  return {
    ...request,
    width,
    height,
    cx: request.cx * scale,
    cy: request.cy * scale,
    focal: request.focal * scale,
    pixelRatio: (request.pixelRatio ?? 1) * scale,
  };
}

// Instrument views have their own integration paths. Only the ordinary
// background gets interrupted between rows when the pilot moves again.
export function canRefineSky(request: FlightRaster): request is FlightSky {
  return 'eye' in request && request.observing !== null && !request.requestFibrePath && nearSolarSky(request);
}

export function* stillSkyPass(request: FlightSky, compact: boolean) {
  const view = softwareSkyView(request, compact);
  const pixels = yield* galacticSkyPass(view, compact ? 5 : 12);
  return { width: view.width, height: view.height, buffer: pixels.buffer, backend: 'software' as const };
}

export function drawFlightRaster(request: FlightRaster, compact = false, cache?: TerrainCache) {
  if ('eye' in request) {
    if (request.reflection !== undefined) return paintReflection(request, !!request.observing);
    if (request.halley) return paintHalleyFallback(request.halley, !!request.observing);
    const resized = softwareSkyView(request, compact);
    const { width, height } = resized;
    const pixels = request.nucleus ? paintBlackHole(resized, request.nucleus) : paintGalacticSky(resized, request.observing === null);
    return {
      width,
      height,
      buffer: pixels.buffer,
      path: request.requestFibrePath ? fibrePath(globuleLamp) : undefined,
    };
  }
  if (cache) cache.lastMotion = undefined;
  if (compact && cache?.saturn?.accepts(request)) {
    return cache.saturn.draw(softwareDisc(request, true, 160000));
  }
  if (request.moving && cache?.mesh) {
    const shape = renderSolarSlopes(request.id, request.wundaModel)?.shape;
    if (cache.mesh.covers(request, shape)) {
      const { width, height } = discDimensions(softwareDisc(request, compact, compact ? 300000 : 520000));
      const buffer = cache.mesh.draw(request, width, height).buffer;
      if (compact && isIcySurface(request.id)) cache.lastMotion = request;
      return {
        width,
        height,
        buffer,
        terrainReady: true,
        terrainDrawn: true,
      };
    }
    // A changed Sun or camera outside the patch invalidates the cached
    // lighting/geometry. Bound the very first uncached ray pass as well.
    request = softwareDisc(request, compact, 12000);
  }
  const resized = softwareDisc(request, compact);
  return { ...discDimensions(resized), buffer: paintFlightDisc(resized).buffer };
}

export function* stillDiscPass(request: DiscRequest, compact: boolean, cache?: TerrainCache) {
  const resized = softwareDisc(request, compact);
  if (cache) {
    const shape = renderSolarSlopes(request.id, request.wundaModel)?.shape;
    const reusable = cache.mesh?.covers(request, shape);
    const onScreen = compact && reusable && cache.lastMotion && sameCamera(cache.lastMotion, request);
    cache.lastMotion = undefined;
    if (!reusable) {
      const mesh = TerrainMesh.create(request, shape);
      if (mesh) {
        const slice = compact ? 6 : 14;
        yield;
        yield* mesh.build(slice);
        mesh.colours.set(yield* shadeTerrainGrid(request, mesh, slice));
      }
      cache.mesh = mesh;
    }
    // A cold close-up can take seconds on a low-end CPU. Present the
    // complete mesh immediately, and leave the exact ray pass cancellable.
    if (onScreen) {
      // The software canvas still holds this exact pose. Leave it visible
      // and yield to the input loop before tracing the first set of rays.
      yield;
    } else if (cache.mesh && resized.size >= 256) {
      // With no worker use the interactive mesh for the interim image.
      // A dense, fully shaded preview here can block the next gesture.
      const lightPreview = compact && isIcySurface(request.id);
      const preview = { ...resized, moving: true };
      const { width, height } = discDimensions(softwareDisc(preview, compact, lightPreview ? 46000 : 108000));
      yield {
        width,
        height,
        buffer: cache.mesh.draw(lightPreview ? preview : request, width, height).buffer,
        terrainReady: true,
        terrainDrawn: true,
        preview: true,
      };
    }
  }
  const pixels = yield* refineTerrain(resized, compact ? 7 : 14, !!cache?.mesh);
  if (cache && compact) {
    cache.saturn = SaturnTurn.supports(resized) ? new SaturnTurn(resized, pixels) : undefined;
  }
  return { ...discDimensions(resized), buffer: pixels.buffer, terrainReady: !!cache?.mesh };
}

function softwareDisc(request: DiscRequest, compact: boolean, motionLimit = 108000) {
  const aspect = request.lens ? request.lens.halfWidth / request.lens.halfHeight : 1;
  const pixels = request.moving ? (request.radarLayer ? 36000 : motionLimit) : compact ? 300000 : 1300000;
  const budget =
    isPlutoBody(request.id) ||
    isUranianMoon(request.id) ||
    request.id === 'moon' ||
    request.id === 'triton' ||
    isPlanetId(request.id) ||
    isMartianMoon(request.id) ||
    isMoon(request.id) ||
    isSaturnMoon(request.id)
      ? Math.min(Math.round(Math.sqrt(pixels * Math.max(aspect, 1 / aspect))), compact ? 960 : 1920)
      : request.moving
        ? 320
        : compact
          ? 360
          : 800;
  const size = Math.min(request.size, budget);
  return { ...request, size };
}
