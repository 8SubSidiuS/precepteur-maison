import { useId } from 'react';
import { sceneArt } from './layers';
export { sceneArt };

const surface = {
  earth: 'terre-peinte', moon: 'lune-peinte', sun: 'soleil',
  planet: 'terre-peinte', satellite: 'lune-peinte',
};
type Body = keyof typeof surface;
const baseColor: Record<Body, string> = {
  earth: '#38758c', moon: '#dfd8c6', sun: '#ffcf75', planet: '#377c8d', satellite: '#baae94',
};

/** Textures are cropped at the limb. The physical radius stays authoritative. */
export function PaintedBody({ body, x = 0, y = 0, r }: { body: Body; x?: number; y?: number; r: number }) {
  const clip = useId();
  return <g aria-hidden="true" pointerEvents="none">
    <defs><clipPath id={clip}><circle cx={x} cy={y} r={r} /></clipPath></defs>
    <circle cx={x} cy={y} r={r} fill={baseColor[body]} />
    <image href={sceneArt(surface[body])} x={x-r} y={y-r} width={2*r} height={2*r}
      preserveAspectRatio="none" clipPath={`url(#${clip})`} />
  </g>;
}

/** Soft light around the star in diagrams. Never used for occultations. */
export function DiagramSun({ x, y, r }: { x: number; y: number; r: number }) {
  const halo = useId();
  return <g aria-hidden="true">
    <defs>
      <radialGradient id={halo}>
        <stop stopColor="#fff0ba" />
        <stop offset=".23" stopColor="#ffba59" stopOpacity=".9" />
        <stop offset=".36" stopColor="#ff8737" stopOpacity=".38" />
        <stop offset=".62" stopColor="#ec702b" stopOpacity=".12" />
        <stop offset="1" stopColor="#ec702b" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx={x} cy={y} r={r*4.2} fill={`url(#${halo})`} />
    <PaintedBody body="sun" x={x} y={y} r={r} />
    <circle cx={x} cy={y} r={r} fill="none" stroke="#fff4c9" strokeWidth=".65" />
  </g>;
}

/** Rotate the light boundary only. The markings on the Moon stay upright. */
export function MoonLight({ d, rotation, r }: { d: string; rotation: number; r: number }) {
  const id = useId();
  return <g className="moon-painted-phase" aria-hidden="true" pointerEvents="none">
    <defs><clipPath id={id}><path d={d} transform={`rotate(${rotation})`} /></clipPath></defs>
    <g clipPath={`url(#${id})`}><PaintedBody body="moon" r={r} /></g>
  </g>;
}

export function SpaceWash({ width, height }: { width: number; height: number }) {
  const id = useId();
  return <g aria-hidden="true" pointerEvents="none">
    <defs>
      <radialGradient id={id} cy="43%" r="65%">
        <stop stopColor="#162d49" />
        <stop offset="1" stopColor="#071423" />
      </radialGradient>
      <pattern id={id+'-stars'} width="113" height="81" patternUnits="userSpaceOnUse">
        <path d="M7 4h.1M16 45h.1M52 13h.1M91 46h.1M85 35h.1M42 64h.1M70 55h.1M22 76h.1M78 11h.1"
          stroke="#c6defa" opacity=".45" strokeWidth=".55" strokeLinecap="round" />
      </pattern>
    </defs>
    <rect width={width} height={height} fill={`url(#${id})`} />
    <rect width={width} height={height} opacity=".35" fill={`url(#${id}-stars)`} />
    <image href={sceneArt('nuit-fine')} width={width} height={height} opacity=".78" preserveAspectRatio="xMidYMid slice" />
  </g>;
}

/** Sample the sky above the painted shore. No fixed disc or second horizon. */
export function SkyWash({ width, height, daylight }: { width: number; height: number; daylight: number }) {
  return <svg aria-hidden="true" pointerEvents="none" width={width} height={height} viewBox="150 0 730 198" preserveAspectRatio="none">
    <rect width="944" height="405" fill="#081529"/>
    <image href="/illustrations/observatoire-v1/ciel-fond-maree.webp" width="944" height="405" opacity={daylight} />
  </svg>;
}
