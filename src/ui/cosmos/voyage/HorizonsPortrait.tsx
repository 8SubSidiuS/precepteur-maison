import { useEffect, useRef } from 'react';
import type { PlutoBody } from '@/engines/cosmos/physics/plutoSystem';
import { paintFlightDisc } from '@/engines/cosmos/renderer/flightDisc';
import { normalize3 } from '@/engines/cosmos/physics/ephemeris';
export function HorizonsPortrait({ body }: { body: PlutoBody }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const sign = body === 'pluto' ? -1 : 1;
    const pixels = paintFlightDisc({
      id: body,
      size: 64,
      front: [sign, 0, 0],
      right: [0, sign, 0],
      up: [0, 0, 1],
      sunlight: normalize3([sign, -0.4, 0.3]),
      flattening: 1,
    });
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), 64, 64), 0, 0);
  }, [body]);
  return <canvas ref={ref} width={64} height={64} className="flight-mini" aria-hidden="true" />;
}
