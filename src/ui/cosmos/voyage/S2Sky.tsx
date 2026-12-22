'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { s2At, s2RadiusAu, s2Temperature, s2Trace } from '@/engines/cosmos/physics/s2';
import { add3, dot3, norm3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import { horizonAu, shadowAngle } from '@/engines/cosmos/physics/schwarzschild';
import { sgrWaypoint } from '@/engines/cosmos/renderer/sgrFlight';
import { s2Offset, s2VisualIrradiance, s2SurfaceAxes } from '@/engines/cosmos/renderer/s2Flight';
import { stellarExtent, stellarColour } from '@/engines/cosmos/renderer/stellarDisc';
import { visibleSphere, tangentAxes, tangentProjection } from '@/engines/cosmos/renderer/discProjection';
import type { FlightCamera } from '@/engines/cosmos/renderer/planetFlight';
import { Raster } from './FlightRasterCanvas';

// Moffat point-spread profile. Integrate the emitted colour with a compressive
// detector response so the brightest part tends to white and the wings keep their hue.
function S2Point({ x, y, distance, opacity }: { x: number; y: number; distance: number; opacity: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const size = 56,
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(size * dpr);
    const image = ctx.createImageData(canvas.width, canvas.height);
    const colour = stellarColour(s2Temperature).map((c) => c ** 2.2);
    const exposure = 64 * Math.log1p((50000 * s2VisualIrradiance(distance)) / 64);
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++) {
        const r2 = ((x + 0.5) / dpr - size / 2) ** 2 + ((y + 0.5) / dpr - size / 2) ** 2;
        const signal = exposure / (1 + r2 / 2.2) ** 2.15;
        const alpha = 1 - Math.exp(-signal),
          offset = 4 * (y * canvas.width + x);
        for (let i = 0; i < 3; i++)
          image.data[offset + i] = 255 * ((1 - Math.exp(-signal * colour[i])) / alpha) ** (1 / 2.2);
        image.data[offset + 3] = 255 * alpha;
      }
    ctx.putImageData(image, 0, 0);
  }, [distance]);
  return <canvas className="s2-point" aria-label="S2" ref={ref} style={{ left: x, top: y, opacity }} />;
}

export function S2Sky({
  camera,
  width,
  height,
  days,
  track,
  moving,
}: {
  camera: FlightCamera;
  width: number;
  height: number;
  days: number;
  track: boolean;
  moving: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const origin = sub3(sgrWaypoint.position, camera.eye);
  const delta = add3(origin, s2Offset(s2At(days))),
    distance = norm3(delta),
    range = distance / s2RadiusAu;
  const pos = camera.project(delta),
    centre = camera.project(origin);
  const starBelowMarker =
    pos && centre && Math.hypot(pos.x - centre.x, pos.y - centre.y) < 90 && pos.y >= centre.y;
  const trace = useMemo(() => (track ? s2Trace(days).map(s2Offset) : []), [track, days]);
  useLayoutEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (track) {
      ctx.beginPath();
      // Clip each segment in eye space. A close fly-by can put adjacent
      // samples on opposite sides of the observer in the same frame.
      const near = Math.min(1, Math.max(1e-5, distance * 0.005));
      let a = add3(origin, trace[0]),
        za = -dot3(a, camera.front);
      for (let k = 1; k < trace.length; k++) {
        const b = add3(origin, trace[k]),
          zb = -dot3(b, camera.front);
        if (za >= near || zb >= near) {
          const cut = za < near || zb < near ? add3(a, scale3(sub3(b, a), (near - za) / (zb - za))) : null;
          const start = camera.project(za < near ? cut! : a),
            end = camera.project(zb < near ? cut! : b);
          if (start && end) {
            ctx.moveTo(start.x, start.y);
            ctx.lineTo(end.x, end.y);
          }
        }
        a = b;
        za = zb;
      }
      ctx.strokeStyle = 'rgba(137,208,222,.67)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      if (
        range > 50 &&
        centre &&
        centre.x > 8 &&
        centre.x < width - 8 &&
        centre.y > 8 &&
        centre.y < height - 8
      ) {
        ctx.beginPath();
        ctx.arc(centre.x, centre.y, 5, 0, Math.PI * 2);
        ctx.strokeStyle = '#d5a664';
        ctx.stroke();
        ctx.fillStyle = '#e6cdac';
        ctx.font = '12px system-ui';
        ctx.fillText(
          'Sagittarius A*',
          Math.max(3, Math.min(width - 85, width < 520 ? centre.x - 84 : centre.x + 8)),
          Math.max(12, Math.min(height - 4, centre.y + (starBelowMarker ? -8 : 16))),
        );
      }
    }
  }, [camera, width, height, trace, track]);
  const radius = camera.focal / Math.sqrt(Math.max(1e-12, range * range - 1));
  const blackDistance = norm3(origin);
  const behind =
    distance > blackDistance &&
    dot3(origin, delta) / (blackDistance * distance) >
      Math.cos(shadowAngle(Math.max(1.0001, blackDistance / horizonAu)));
  const visible =
    !behind && range > 1 && visibleSphere(camera, delta, s2RadiusAu * stellarExtent, width, height);
  const inFrame = pos
    ? Math.max(
        0,
        Math.min(1, 0.5 + Math.min(pos.x, width - pos.x, pos.y, height - pos.y) / (2 * Math.max(1, radius))),
      )
    : 0;
  // Keep a bright nearby photosphere exposed. The unobscured sky gradually
  // regains its deep-sky exposure when the star leaves the field of view.
  const skyGain = !behind && inFrame ? (1 + 1.3 * s2VisualIrradiance(distance) * inFrame) ** -0.29 : 1;
  const axes = s2SurfaceAxes(tangentAxes(scale3(delta, -1), camera), days),
    diam = 2 * radius * stellarExtent;
  return (
    <>
      {skyGain < 0.999 && <div aria-hidden="true" className="s2-exposure" style={{ opacity: 1 - skyGain }} />}
      {track && (
        <canvas className="s2-path" aria-label="Trajet de l’étoile S2 autour du trou noir" ref={ref} />
      )}
      {visible && radius > 1 && (
        <div
          className="flight-world world-s2"
          data-world="s2"
          style={{
            width: diam,
            height: diam,
            opacity: Math.min(1, (radius - 1) / 3),
            left: 0,
            top: 0,
            transformOrigin: '0 0',
            transform: 'matrix3d(' + tangentProjection(camera, scale3(delta, -1), diam).join(',') + ')',
          }}
        >
          <Raster
            request={{
              id: 's2',
              size: Math.max(96, Math.min(moving ? 640 : 1152, Math.ceil(diam))),
              moving,
              distanceRadii: range,
              ...axes,
              sunlight: [0, 0, 0],
              flattening: 1,
            }}
            signature={['s2', diam, range, ...axes.front, ...axes.right, moving].join('/')}
          />
        </div>
      )}
      {pos && visible && radius < 4 && (
        <S2Point x={pos.x} y={pos.y} distance={distance} opacity={Math.min(1, (4 - radius) / 3)} />
      )}
      {pos &&
        visible &&
        track &&
        range > 50 &&
        pos.x > 4 &&
        pos.x < width - 26 &&
        pos.y > 18 &&
        pos.y < height - 4 && (
          <span
            className="s2-label"
            style={{
              left: pos.x + 9,
              top: Math.max(0, Math.min(height - 18, pos.y + (starBelowMarker ? 3 : -18))),
            }}
          >
            S2
          </span>
        )}
    </>
  );
}
