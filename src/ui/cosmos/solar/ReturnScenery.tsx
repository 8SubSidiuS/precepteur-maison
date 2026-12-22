import { smoothStep } from '@/engines/cosmos/physics/stationFlight';
import { sceneArt } from '../SkyPainting';

// Illustrative close-ups only. The wide view uses the projected Earth and its actual limb.
export function ReturnScenery({ w, h, altitude, surfaceY, daylight = 1, opacity = 1 }: {
  w: number; h: number; altitude: number; surfaceY: number; daylight?: number; opacity?: number;
}) {
  const orbit = smoothStep((altitude - 85000) / 55000);
  const sea = smoothStep((25000 - altitude) / 16000);
  const horizon = Math.min(0.68 + 0.26 * smoothStep(altitude / 500), surfaceY / h - 0.13);
  function layer(name: string, alpha: number, anchor: number, target: number) {
    if (alpha <= 0) return null;
    // Keep the horizon in view in both portrait and landscape, even on a narrow phone.
    const height = Math.max(w * 412 / 1254, h * target / anchor, h * (1 - target) / (1 - anchor));
    const width = height * 1254 / 412;
    return <image href={sceneArt(name)} opacity={alpha} preserveAspectRatio="none"
      x={(w - width) / 2} y={h * target - anchor * height} width={width} height={height} />;
  }
  return <g opacity={opacity} aria-hidden="true">
    {layer('retour-air', orbit === 1 || sea === 1 ? 0 : 1, 0.69, 0.75)}
    {layer('retour-orbite', orbit, 0.53, 0.67)}
    {layer('retour-mer', sea, 0.68, horizon)}
    <rect width={w} height={h} fill="#071737" opacity={0.55 * (1 - daylight)} />
  </g>;
}

export function SeaContact({ x, y, radius }: { x: number; y: number; radius: number }) {
  return <g transform={`translate(${x} ${y}) scale(${radius})`} fill="none" stroke="#f4fcff">
    <ellipse rx="2.3" ry=".24" opacity=".7" strokeWidth=".055" />
    <ellipse rx="1.5" ry=".13" strokeWidth=".09" />
    <path d="M-1.6 0Q-1.8 -.28 -2.35 -.42 M1.55 0Q1.8 -.28 2.45 -.4" strokeWidth=".1" />
  </g>;
}
