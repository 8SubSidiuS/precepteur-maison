import { paintSolarRegions } from '@/engines/cosmos/renderer/solarDisc';
import type { Vec3 } from '@/engines/cosmos/types';
import { useEffect, useId, useRef } from 'react';
import { solarContinuum } from '@/engines/cosmos/physics/solarPhotosphere';
import { SUN_NOMINAL_RADIUS_M, AU_METERS, DEG_TO_RAD } from '@/engines/cosmos/physics/constants';

// Disk-centre white balance and fixed exposure. Interpolate measured intensities
// in linear RGB. Clustering stops near the limb preserves the redder edge.
const stops = Array.from({ length: 49 }, (_, i) => {
  const mu = 1 - i / 48;
  const display = (channel: 0 | 1 | 2) =>
    Math.round(255 * (1.055 * (0.87 * solarContinuum(mu, channel)) ** (1 / 2.4) - 0.055));
  return { r: Math.sqrt(1 - mu * mu), rgb: 'rgb(' + [display(0), display(1), display(2)].join(' ') + ')' };
});
export function SolarDiscGradient({ id }: { id: string }) {
  return (
    <radialGradient id={id} colorInterpolation="linearRGB">
      {stops.map(({ r, rgb }) => (
        <stop key={r} offset={r} stopColor={rgb} />
      ))}
    </radialGradient>
  );
}

export function SolarWindow({
  angularDiameter,
  position,
  seconds,
}: {
  angularDiameter: number;
  position: Vec3;
  seconds: number;
}) {
  const refCanvas = useRef<HTMLCanvasElement>(null);
  const buffer = useRef<ImageData | null>(null);
  useEffect(() => {
    if (!('CanvasRenderingContext2D' in window)) return;
    const ctx = refCanvas.current?.getContext('2d');
    if (!ctx) return;
    const frame = (buffer.current ??= ctx.createImageData(256, 256));
    paintSolarRegions(frame, position, seconds);
    ctx.putImageData(frame, 0, 0);
  }, [position, seconds]);
  const id = useId();
  const field = 1.75 * DEG_TO_RAD;
  const radius = (angle: number) => (100 * Math.tan(angle / 2)) / Math.tan(field / 2);
  const ref = radius(2 * Math.asin(SUN_NOMINAL_RADIUS_M / AU_METERS));
  return (
    <svg
      viewBox="-100 -100 200 200"
      className="orbit-solar-window"
      role="img"
      aria-label="Le Soleil vu depuis la planète. Le grossissement reste toujours le même."
    >
      <defs>
        <SolarDiscGradient id={id} />
      </defs>
      <circle r="97" stroke="#3b4c59" fill="#050b13" />
      <circle r={radius(angularDiameter)} fill={`url(#${id})`} />
      <foreignObject
        x={-radius(angularDiameter)}
        y={-radius(angularDiameter)}
        width={2 * radius(angularDiameter)}
        height={2 * radius(angularDiameter)}
        aria-hidden="true"
      >
        <canvas
          ref={refCanvas}
          width="256"
          height="256"
          style={{ display: 'block', width: '100%', height: '100%' }}
        />
      </foreignObject>
      <circle r={ref} stroke="#90bfd0" fill="none" strokeWidth="1.2" strokeDasharray="2.5 4" />
      {[0, 90, 180, 270].map((r) => (
        <path key={r} transform={`rotate(${r})`} d="M87 0h9" stroke="#78909d" />
      ))}
    </svg>
  );
}
