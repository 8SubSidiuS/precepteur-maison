'use client';
import { memo, useLayoutEffect, useRef } from 'react';
import { hipparcosStars, stellarPoint } from '@/engines/cosmos/galaxies/atlas-stars';
import { equatorialToFlight } from '@/engines/cosmos/renderer/planetFlight';
import { paintFlightDisc, type DiscRequest } from '@/engines/cosmos/renderer/flightDisc';
import { solarDiscPixels } from '@/engines/cosmos/renderer/solarDetail';
import type { UranianSky } from '@/engines/cosmos/renderer/uranianSky';
import { Raster, type DiscCache } from './FlightRasterCanvas';

const stars = hipparcosStars.map((star) => ({
  ray: equatorialToFlight(star.direction),
  fill: 'rgb(' + star.color.map((c) => Math.round(230 * c)).join(',') + ')',
  ...stellarPoint(star.flux),
}));

// Seen from the other moons these discs are only a few pixels wide. Keep
// their illuminated phases without allocating five full geological fields.
const SmallDisc = memo(
  function SmallDisc({ disc }: { disc: DiscRequest }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useLayoutEffect(() => {
      const ctx = ref.current?.getContext('2d');
      if (ctx) ctx.putImageData(new ImageData(paintFlightDisc({ ...disc, size: 32 }), 32, 32), 0, 0);
    }, [disc]);
    return <canvas ref={ref} width={32} height={32} data-painted="true" />;
  },
  (a, b) =>
    a.disc.id === b.disc.id &&
    a.disc.epochDay === b.disc.epochDay &&
    a.disc.front.every((v, i) => Math.abs(v - b.disc.front[i]) < 0.002),
);

type Props = {
  sky: UranianSky;
  moon: string;
  minute: number;
  density: number;
  moving: boolean;
  immersive: boolean;
};
export function UranianBackdrop({ sky, moon, minute, density, moving, immersive }: Props) {
  const cache = useRef<DiscCache>({});
  const field = useRef<HTMLCanvasElement>(null);
  const { camera, sun, sunHeight } = sky;
  const w = camera.cx * 2,
    h = camera.cy * 2;
  const scale = Math.min(density, moving ? 1 : 2, Math.sqrt((moving ? 900000 : 4000000) / (w * h)));
  useLayoutEffect(() => {
    const ctx = field.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ctx.canvas.width / w, 0, 0, ctx.canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const exposure = 0.68 - 0.44 * Math.min(1, Math.max(0, (sunHeight + 6) / 20));
    for (const star of stars) {
      const p = camera.project(star.ray);
      if (!p || p.x < -2 || p.x > w + 2 || p.y < -2 || p.y > h + 2) continue;
      ctx.globalAlpha = star.opacity * exposure;
      ctx.fillStyle = star.fill;
      ctx.beginPath();
      ctx.arc(p.x, p.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const p = camera.project(sun);
    if (!p || p.x < -80 || p.x > w + 80 || p.y < -80 || p.y > h + 80) return;
    // At Uranus, the angular solar radius is usually subpixel. The halo
    // represents the optics of the virtual camera.
    const radius = Math.max(0.65, camera.focal * sky.solarRadius);
    const halo = ctx.createRadialGradient(p.x, p.y, radius, p.x, p.y, radius + 64);
    halo.addColorStop(0, '#fffdf2');
    halo.addColorStop(0.045, '#ffecb7ac');
    halo.addColorStop(0.21, '#ffdaa72c');
    halo.addColorStop(1, '#ffdea000');
    ctx.fillStyle = halo;
    ctx.fillRect(p.x - 70, p.y - 70, 140, 140);
  }, [camera, sun, sunHeight, sky.solarRadius, w, h, scale]);
  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}
    >
      <canvas
        ref={field}
        width={Math.ceil(w * scale)}
        height={Math.ceil(h * scale)}
        style={{ width: '100%', height: '100%' }}
      />
      {sky.bodies
        .filter((b) => b.visible)
        .map((b) => {
          const size = moving ? 384 : solarDiscPixels(b.diameter, density, false, immersive);
          // During a traverse the change of phase due to a few kilometres of
          // parallax is subpixel. Reproject every frame, resample on settling.
          const signature = [
            b.id,
            'satellite',
            moon,
            minute,
            moving ? 'motion' : 'still',
            size,
            ...(moving ? [] : [b.disc.distanceRadii, ...b.disc.front]),
          ].join('/');
          return (
            <div
              key={b.id}
              className={'flight-world world-' + b.id}
              data-sky-body={b.id}
              style={{
                width: b.diameter,
                height: b.diameter,
                left: 0,
                top: 0,
                transformOrigin: '0 0',
                transform: 'matrix3d(' + b.transform.join(',') + ')',
              }}
            >
              {b.id === 'uranus' ? (
                <Raster signature={signature} discCache={cache} request={{ ...b.disc, size, moving }} />
              ) : (
                <SmallDisc disc={b.disc} />
              )}
            </div>
          );
        })}
    </div>
  );
}
