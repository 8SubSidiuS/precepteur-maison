'use client';

import { useLayoutEffect, useRef } from 'react';
import { dot3, norm3, normalize3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import {
  hostId,
  reflectedLightRatio,
  solution,
  trappistHost,
  type TrappistId,
} from '@/engines/cosmos/physics/trappist';
import { atlasApparentFlux, stellarPoint } from '@/engines/cosmos/galaxies/atlas-stars';
import { discExtent, type DiscRequest } from '@/engines/cosmos/renderer/flightDisc';
import { tangentAxes, tangentProjection, visibleSphere } from '@/engines/cosmos/renderer/discProjection';
import {
  hostDistance,
  trappistFrame,
  trappistTracks,
  type TrappistBody,
} from '@/engines/cosmos/renderer/trappistSystem';
import type { FlightCamera } from '@/engines/cosmos/renderer/planetFlight';
import type { Vec3 } from '@/engines/cosmos/types';
import { AU_METERS, PARSEC_METERS } from '@/engines/cosmos/physics/constants';
import {
  proximaDistancePc,
  proximaHost,
  proximaPlanets,
  type ProximaId,
} from '@/engines/cosmos/physics/proxima';
import {
  proximaFrame,
  proximaReflectedLight,
  proximaTracks,
  type ProximaBody,
} from '@/engines/cosmos/renderer/proximaSystem';
import { Raster } from './FlightRasterCanvas';

export interface TrappistLayer {
  bodies: TrappistBody[];
  tracks: boolean;
  visit: (id: TrappistId) => void;
}
function OrbitTracks({
  camera,
  width,
  height,
  paths,
}: {
  camera: FlightCamera;
  width: number;
  height: number;
  paths: Vec3[][];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(211,165,125,.42)';
    ctx.lineWidth = 0.85;
    for (const path of paths) {
      ctx.beginPath();
      let pen = false;
      for (const point of path) {
        const p = camera.body(point);
        if (!p) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
        pen = true;
      }
      ctx.stroke();
    }
  }, [camera, width, height, paths]);
  return <canvas className="flight-stars" ref={canvas} width={width} height={height} aria-hidden="true" />;
}
type SkyView = {
  camera: FlightCamera;
  width: number;
  height: number;
  moving: boolean;
  longExposure: boolean;
};
export interface ProximaLayer {
  bodies: ProximaBody[];
  day: number;
  tracks: boolean;
  visit: (id: ProximaId) => void;
}
interface BodyLight {
  id: TrappistId | ProximaId;
  name: string;
  position: Vec3;
  radius: number;
  axis: number;
  reflect: (phase: number) => number;
  frame: (v: Vec3) => Vec3;
  visit: () => void;
}
export function TrappistSky({ bodies, tracks, visit, ...view }: TrappistLayer & SkyView) {
  const lights = bodies.map((body) => {
    const id = body.id;
    return {
      ...body,
      axis: id === hostId ? 0 : solution(id).axis,
      reflect: (phase: number) => (id === hostId ? 1 : reflectedLightRatio(id, phase)),
      frame: (v: Vec3) => trappistFrame(body, v),
      visit: () => visit(id),
    };
  });
  return (
    <PlanetarySky
      {...view}
      bodies={lights}
      paths={tracks ? trappistTracks : undefined}
      magnitude={trappistHost.sy_vmag}
      reference={hostDistance}
    />
  );
}
export function ProximaSky({ bodies, day, tracks, visit, ...view }: ProximaLayer & SkyView) {
  const star = bodies[0].position;
  const lights = bodies.map((body) => {
    const id = body.id;
    return {
      ...body,
      axis: id === proximaHost ? 0 : proximaPlanets[id].axis,
      reflect: (phase: number) => (id === proximaHost ? 1 : proximaReflectedLight(id, phase)),
      frame: (v: Vec3) => proximaFrame(body, star, day, v),
      visit: () => visit(id),
    };
  });
  return (
    <PlanetarySky
      {...view}
      bodies={lights}
      paths={tracks ? proximaTracks(star) : undefined}
      magnitude={11.13}
      reference={(proximaDistancePc * PARSEC_METERS) / AU_METERS}
    />
  );
}
function PlanetarySky({
  bodies,
  paths,
  magnitude: apparent,
  reference,
  camera,
  width,
  height,
  moving,
  longExposure,
}: SkyView & { bodies: BodyLight[]; paths?: Vec3[][]; magnitude: number; reference: number }) {
  const host = bodies[0],
    hostPosition = host.position;
  const starRange = norm3(sub3(camera.eye, hostPosition));
  const near = starRange < 2;
  // A camera adjusts to the local reflected light by its distance from the
  // source. Use one common exposure for every rocky body in a given frame.
  const meteredDistance = Math.max(bodies[1].axis, Math.min(bodies[bodies.length - 1].axis, starRange));
  const resolved = bodies
    .flatMap((body) => {
      const toEye = sub3(camera.eye, body.position),
        distance = norm3(toEye);
      if (distance <= body.radius) return [];
      const r = (camera.focal * body.radius) / Math.sqrt((distance - body.radius) * (distance + body.radius));
      const p = camera.body(body.position);
      if (
        (!p && r < 2) ||
        !visibleSphere(camera, scale3(toEye, -1), body.radius * discExtent(body.id), width, height)
      )
        return [];
      return [{ body, toEye, distance, r, p }];
    })
    .sort((a, b) => b.distance - a.distance);
  return (
    <>
      {paths && near && <OrbitTracks paths={paths} camera={camera} width={width} height={height} />}
      {resolved.map(({ body, toEye, distance, r, p }) => {
        const { id } = body,
          star = body === host;
        const axes = tangentAxes(toEye, camera);
        const light = star ? axes.front : normalize3(sub3(hostPosition, body.position));
        const phase = Math.acos(Math.max(-1, Math.min(1, dot3(axes.front, light))));
        if (r < (star ? 2 : 1.2) && p) {
          const magnitude = apparent + 5 * Math.log10(distance / reference);
          const flux = atlasApparentFlux(magnitude) * body.reflect(phase);
          if (flux < atlasApparentFlux(longExposure ? 11.5 : 7)) return null;
          const point = stellarPoint(flux),
            diameter = 2 * Math.max(r, point.radius);
          return (
            <span
              key={id}
              data-exo-point={id}
              className="flight-speck"
              style={{
                left: p.x,
                top: p.y,
                width: diameter,
                height: diameter,
                background: star ? '#ffc391' : '#d8b69c',
                opacity: point.opacity,
              }}
            />
          );
        }
        const extent = discExtent(id),
          diameter = 2 * r * extent;
        const throughLens = !star && distance < 2.5 * body.radius;
        const lensAxes = throughLens ? camera : axes;
        const size = Math.max(
          48,
          Math.min(
            moving ? 512 : 1008,
            32 *
              Math.ceil(
                ((throughLens ? Math.max(width, height) : diameter) * (window.devicePixelRatio || 1)) / 32,
              ),
          ),
        );
        const req: DiscRequest = {
          id,
          size,
          moving,
          distanceRadii: distance / body.radius,
          lens: throughLens
            ? {
                eye: body.frame(scale3(toEye, 1 / body.radius)),
                halfWidth: width / (2 * camera.focal),
                halfHeight: height / (2 * camera.focal),
              }
            : undefined,
          extent,
          flattening: 1,
          right: body.frame(lensAxes.right),
          up: body.frame(lensAxes.up),
          front: body.frame(lensAxes.front),
          sunlight: body.frame(light),
          incidentGain: star ? 1 : (meteredDistance / body.axis) ** 2,
          sunAngularRadius: star ? 0 : Math.asin(host.radius / norm3(sub3(hostPosition, body.position))),
        };
        const signature = [
          id,
          size,
          moving,
          ...(req.lens ? [...req.lens.eye, req.lens.halfWidth, req.lens.halfHeight] : []),
          ...req.front,
          ...req.up,
          ...req.sunlight,
          req.incidentGain ?? 1,
          body.radius / distance,
        ]
          .map((v) => (typeof v === 'number' ? Math.round(v * 2500) : v))
          .join('/');
        return (
          <div
            key={id}
            className="flight-world"
            data-world={id}
            data-projection={throughLens ? 'viewport' : 'disc'}
            style={
              throughLens
                ? { left: 0, top: 0, width, height, transform: 'none' }
                : {
                    left: 0,
                    top: 0,
                    width: diameter,
                    height: diameter,
                    transformOrigin: '0 0',
                    transform: 'matrix3d(' + tangentProjection(camera, toEye, diameter).join(',') + ')',
                  }
            }
          >
            <Raster request={req} signature={signature} />
          </div>
        );
      })}
      {paths &&
        near &&
        resolved.map(
          ({ body, p }) =>
            p &&
            body !== host &&
            p.x > 12 &&
            p.x < width - 18 &&
            p.y > 20 &&
            p.y < height - 38 && (
              <button
                key={body.id}
                className="flight-target exo-label"
                style={{ left: p.x + 2, top: p.y + 4 }}
                aria-label={'Visiter ' + body.name}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={body.visit}
              >
                {body.id.slice(-1)}
              </button>
            ),
        )}
    </>
  );
}
