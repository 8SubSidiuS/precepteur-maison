'use client';
import { EarthDisc } from '../EarthDisc';
import { EARTH_DISC_RADIUS, projectOnGlobe } from '@/engines/cosmos/renderer/earthDisc';
import { buildIlluminatedDiscPath } from '../LunarDiagram2D';
import { EARTH_MEAN_RADIUS_M } from '@/engines/cosmos/physics/constants';
import { memo, useMemo } from 'react';
import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { hipparcosStars } from '@/engines/cosmos/galaxies/atlas-stars';
import { dot3 } from '@/engines/cosmos/physics/ephemeris';
import { observerSkyAxes } from '@/engines/cosmos/renderer/sunsetSky';
import { EARTH_ROTATION_RATE_RAD_PER_S } from '@/engines/cosmos/physics/constants';

export function orbitalEarthCamera(light: CourtLight, seconds: number) {
  const south = light.site.latitudeDeg < 0;
  const spin = Math.round(((seconds * EARTH_ROTATION_RATE_RAD_PER_S * 180) / Math.PI) * 2) / 2;
  const bearing = light.site.longitudeDeg + (south ? 180 : 0);
  const view = { latitude: Math.abs(light.site.latitudeDeg) - 90, longitude: bearing - spin };
  return { south, bearing, view, sun: { ...light.sun, longitude: light.sun.longitude - spin } };
}
export const OrbitalStars = memo(function OrbitalStars({
  w,
  h,
  light,
  roll = 0,
}: {
  w: number;
  h: number;
  light: CourtLight;
  roll?: number;
}) {
  const { east, north, zenith } = observerSkyAxes(light.site, light.utc);
  const c = Math.cos(roll),
    s = Math.sin(roll);
  return (
    <g aria-hidden="true">
      {hipparcosStars.map(({ direction, flux, color }, i) => {
        const depth = dot3(direction, north);
        if (depth <= 0) return null;
        const lateral = dot3(direction, east),
          vertical = dot3(direction, zenith);
        const x = w / 2 + (h * (c * lateral - s * vertical)) / depth,
          y = h / 2 - (h * (s * lateral + c * vertical)) / depth;
        if (x < 0 || x > w || y < 0 || y > h) return null;
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={Math.min(1.45, 0.48 + 0.65 * Math.sqrt(flux))}
            opacity={Math.min(0.92, 0.24 + 0.85 * Math.sqrt(flux))}
            fill={`rgb(${color.map((c) => Math.round(255 * Math.sqrt(c))).join(',')})`}
          />
        );
      })}
    </g>
  );
});

export function OrbitalEarth({
  w,
  h,
  camera,
  light,
  seconds,
  playing,
}: {
  w: number;
  h: number;
  camera: { earth: { x: number; y: number }; mpp: number; roll: number };
  light: CourtLight;
  seconds: number;
  playing: boolean;
}) {
  const { x: cx, y: cy } = camera.earth,
    r = EARTH_MEAN_RADIUS_M / camera.mpp;
  const distance = Math.hypot(Math.max(0, -cx, cx - w), Math.max(0, -cy, cy - h));
  const visible = distance <= r * 1.016,
    cropped = r > Math.min(w, h) * 0.68;
  const { south, view, sun } = orbitalEarthCamera(light, seconds);
  const roll = (south ? 180 : 0) + (camera.roll * 180) / Math.PI;
  const framing = useMemo(
    () =>
      cropped
        ? {
            span: w / r,
            aspect: w / h,
            centerX: (w / 2 - cx) / r,
            centerY: (cy - h / 2) / r,
            exposure: 2.15,
          }
        : undefined,
    [cropped, w, h, cx, cy, r],
  );
  if (!visible) return null;
  const sunlight = projectOnGlobe(sun, view);
  return (
    <g className="orbital-earth">
      {!cropped && <g className="orbital-earth-preview" transform={`translate(${cx} ${cy})`}>
        <circle r={r} fill="#13253d" stroke="#617e97" strokeWidth="0.8" />
        <path d={buildIlluminatedDiscPath((1 + sunlight.z) / 2, r)}
          transform={`rotate(${-roll - Math.atan2(sunlight.y, sunlight.x) * 180 / Math.PI})`} fill="#54849a" />
      </g>}
      <foreignObject
        x={cropped ? 0 : cx - r / EARTH_DISC_RADIUS}
        y={cropped ? 0 : cy - r / EARTH_DISC_RADIUS}
        width={cropped ? w : (2 * r) / EARTH_DISC_RADIUS}
        height={cropped ? h : (2 * r) / EARTH_DISC_RADIUS}
      >
        <EarthDisc
          resolution={cropped ? Math.max(512, Math.min(960, Math.round(w))) : 440}
          view={view}
          sun={sun}
          framing={framing}
          roll={roll}
          moving={playing}
        />
      </foreignObject>
    </g>
  );
}
