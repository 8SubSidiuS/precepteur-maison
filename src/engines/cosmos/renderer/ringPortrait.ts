import {saturnRingLight,saturnSurfaceLight,saturnShine} from '../physics/saturnRings';
import { opticalDepthAt, planetShadowsRing, ringLightAtSurface, RING_PROFILES, cumulativeRingOpacity, type RingPlanet } from '../physics/rings';

import { WORKSHOP_SOLAR_CATALOG } from '../labs/solarCatalog';
import { KM_TO_M } from '../physics/constants';
import cassini from './cassini-ring-colours.json';

function ringView(planet: RingPlanet, width: number) {
  const profile = RING_PROFILES[planet];
  const R = profile.equatorialRadiusKm;
  const polarRadius = (WORKSHOP_SOLAR_CATALOG.bodies[planet].polarRadiusM ?? R * KM_TO_M) / KM_TO_M;
  const extent = profile.bands[profile.bands.length - 1].outerKm * 1.08;
  const view = 24 * Math.PI / 180;
  return { profile, R, polarRadius, extent, unitsPerPixel: 2 * extent / width, sv: Math.sin(view), cv: Math.cos(view) };
}

/** Orthographic view; the limb, surface normal, planet shadow and markers use the same spheroid. */
export function renderRingSurface(context: CanvasRenderingContext2D, planet: RingPlanet, sunElevationDeg: number): ImageData {
  const { width, height } = context.canvas;
  const { profile, R, polarRadius, extent, unitsPerPixel, sv, cv } = ringView(planet, width);
  const flattenZ = (R / polarRadius) ** 2;
  const elev = sunElevationDeg * Math.PI / 180;
  const sx = -Math.cos(elev) * 0.8, sy = -Math.cos(elev) * 0.6, sz = Math.sin(elev);
  const rayLengthSq = cv * cv + flattenZ * sv * sv;
  const area = cumulativeRingOpacity(profile.bands, sv);
  const saturn = planet === 'saturn';
  const sunHeight = Math.abs(sz);
  const base = saturn ? [232, 209, 169] : [166, 218, 217];
  const ice = saturn ? [220, 211, 194] : [138, 144, 148];
  const space = [4, 7, 11];
  const image = context.createImageData(width, height);
  for (let row = 0; row < height; row++) {
    const up = (height / 2 - row - 0.5) * unitsPerPixel;
    const ringY = up / sv, ringDepth = -up * cv / sv;
    const rayOffset = up * sv * cv * (flattenZ - 1);
    const rowTerm = up * up * (sv * sv + flattenZ * cv * cv) - R * R;
    for (let col = 0; col < width; col++) {
      const x = (col + 0.5 - width / 2) * unitsPerPixel;
      const discriminant = rayOffset * rayOffset - rayLengthSq * (rowTerm + x * x);
      const front = discriminant >= 0 ? (Math.sqrt(discriminant) - rayOffset) / rayLengthSq : -Infinity;
      let brightness = 0, warmth = 0, haze = 0;
      if (discriminant >= 0) {
        const y = up * sv - front * cv, z = up * cv + front * sv;
        const nz = flattenZ * z;
        const length = Math.sqrt(x * x + y * y + nz * nz);
        const incidence = Math.max(0, (x * sx + y * sy + nz * sz) / length);
        const emission = Math.max(0, (-y * cv + nz * sv) / length);
        const light = saturn ? saturnSurfaceLight(x/R,y/R,z/R,sx,sy,sz,.00049,unitsPerPixel) : ringLightAtSurface(profile.bands, x, y, z, sx, sy, sz);
        // Zonal cloud colour is illustrative. Keep it separate from direct light and ring opacity.
        const lat = Math.asin(Math.min(1, Math.max(-1, nz / length)));
        const longitude = Math.atan2(y, x);
        const jetLat = lat + 0.014 * Math.sin(5 * longitude + 12 * lat) * Math.cos(lat);
        const belt = Math.sin(23 * jetLat + 0.45 * Math.sin(6 * lat));
        const filaments = Math.sin(67 * jetLat + 1.3 * Math.sin(13 * lat));
        warmth = (0.65 * belt + 0.35 * filaments) * (saturn ? 1 : 0.13);
        brightness = (0.055 + 0.96 * Math.sqrt(incidence * light)) * (0.97 + 0.052 * warmth);
        haze = (1 - emission) ** 3 * Math.sqrt(incidence * light);
      }
      let alpha = 0, litRing = 0;
      let ringSample = 0, nextSample = 0, blend = 0;
      let hasRingColor = false;
      if (ringDepth > front) {
        const radius = Math.hypot(x, ringY);
        if (radius > profile.bands[0].innerKm - unitsPerPixel / sv && radius < extent) {
          const footprint = unitsPerPixel * Math.hypot(x, ringY / sv) / radius;
          const slab=saturn?saturnRingLight(radius,footprint,sv,sz):null;
          alpha = slab?.opacity ?? (area(radius + footprint / 2) - area(radius - footprint / 2)) / footprint;
          if (alpha > 0) {
            const shadow = planetShadowsRing(x, ringY, R, sx, sy, polarRadius);
            const tau = opticalDepthAt(profile.bands, radius);
            const backlight = sz < 0 ? Math.exp(-0.5 * tau / Math.max(sunHeight, 0.01)) : 1;
            litRing = slab ? (.0006+saturnShine(radius/R,(x*sx+ringY*sy)/radius)+(shadow?0:1.5*slab.light/alpha))**(1/2.2) : shadow ? 0.085 : 0.07 + 1.05 * Math.sqrt(sunHeight) * backlight;
            if (saturn && radius >= cassini.innerKm && radius <= cassini.outerKm) {
              const position = Math.max(0, Math.min(cassini.rgb.length - 1,
                (radius - cassini.innerKm) / (cassini.outerKm - cassini.innerKm) * cassini.rgb.length - 0.5));
              const first = Math.floor(position);
              ringSample = cassini.rgb[first];
              nextSample = cassini.rgb[Math.min(first + 1, cassini.rgb.length - 1)];
              blend = position - first;
              hasRingColor = true;
            }
          }
        }
      }
      const index = 4 * (row * width + col);
      for (let c = 0; c < 3; c++) {
        const tint = c === 2 ? -13 * warmth : c === 0 ? 6 * warmth : 0;
        const surface = discriminant >= 0 ? (base[c] + tint) * brightness + haze * (9 + 4 * c) : space[c];
        const shift = (2 - c) * 8;
        const a = (ringSample >>> shift) & 255, b = (nextSample >>> shift) & 255;
        const reflectance = hasRingColor ? (a + (b - a) * blend) / 128 : 1;
        image.data[index + c] = surface * (1 - alpha) + ice[c] * reflectance * litRing * alpha;
      }
      image.data[index + 3] = 255;
    }
  }
  return image;
}

export function drawRingPortrait(context: CanvasRenderingContext2D, planet: RingPlanet, image: ImageData,
  marker: { radiusKm: number; showBand: boolean; grainPhaseRad: number | null }) {
  const { width, height } = context.canvas;
  const { R, polarRadius, unitsPerPixel, sv, cv } = ringView(planet, width);
  context.putImageData(image, 0, 0);
  if (marker.showBand) {
    context.save();
    context.strokeStyle = '#6fe0ec';
    context.lineWidth = 2.5;
    context.setLineDash([6, 6]);
    context.beginPath();
    let connected = false;
    for (let i = 0; i <= 360; i++) {
      const angle = i * Math.PI / 180;
      const x = marker.radiusKm * Math.cos(angle), y = marker.radiusKm * Math.sin(angle);
      if (planetShadowsRing(x, y, R, 0, -cv, polarRadius)) { connected = false; continue; }
      const px = width / 2 + x / unitsPerPixel, py = height / 2 - y * sv / unitsPerPixel;
      if (connected) context.lineTo(px, py);
      else context.moveTo(px, py);
      connected = true;
    }
    context.stroke();
    context.restore();
  }
  if (marker.grainPhaseRad !== null) {
    const x = marker.radiusKm * Math.cos(marker.grainPhaseRad);
    const y = marker.radiusKm * Math.sin(marker.grainPhaseRad);
    if (!planetShadowsRing(x, y, R, 0, -cv, polarRadius)) {
      const px = width / 2 + x / unitsPerPixel;
      const py = height / 2 - y * sv / unitsPerPixel;
      context.save();
      context.strokeStyle = '#241b19';
      context.lineWidth = 3;
      context.fillStyle = '#ffc672';
      context.beginPath();
      context.arc(px, py, 6, 0, 2 * Math.PI);
      context.fill();
      context.stroke();
      context.strokeStyle = '#ffdfa5';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(px, py, 10, 0, 2 * Math.PI);
      context.stroke();
      context.restore();
    }
  }
}
