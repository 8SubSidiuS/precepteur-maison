import { useEffect, useLayoutEffect, useRef } from 'react';
import { loadFaintSky } from '@/engines/cosmos/renderer/flightPhotometry';
import { catalogueContext, catalogueSky } from '@/engines/cosmos/renderer/catalogueSky';
import { softwareCatalogueSky } from '@/engines/cosmos/renderer/catalogueSkySoftware';
import type { FlightCamera } from '@/engines/cosmos/renderer/planetFlight';

type View = [
  camera: FlightCamera,
  width: number,
  height: number,
  exposure: boolean | number,
  selectedRow?: number,
  dust?: import('@/engines/cosmos/renderer/localDust').DustMap,
  modelRow?:number,
];
export function CatalogueSky({ view, catalogue }: { view: View; catalogue?: ArrayBuffer }) {
  const gpu = useRef<HTMLCanvasElement>(null),
    software = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof catalogueSky> | null>(null);
  const latest = useRef(view);
  useLayoutEffect(() => {
    latest.current = view;
    painter.current?.draw(...view);
  }, [view]);
  useEffect(() => {
    const accelerated = gpu.current!,
      fallback = software.current!;
    const gl = catalogueContext(accelerated);
    let released = false,
      bytes: ArrayBuffer | undefined;
    function mount() {
      if (!bytes || released) return;
      painter.current?.dispose();
      painter.current = null;
      if (gl && !gl.isContextLost()) {
        try {
          painter.current = catalogueSky(accelerated, gl, bytes);
        } catch {
          /* Devices can reject a compiled shader after context restoration. */
        }
      }
      const useGpu = !!painter.current;
      accelerated.hidden = !useGpu;
      fallback.hidden = useGpu;
      if (!useGpu) painter.current = softwareCatalogueSky(fallback, bytes);
      painter.current?.draw(...latest.current);
    }
    const lost = (e: Event) => {
      e.preventDefault();
      mount();
    };
    accelerated.addEventListener('webglcontextlost', lost);
    accelerated.addEventListener('webglcontextrestored', mount);
    void (catalogue ? Promise.resolve(catalogue) : loadFaintSky())
      .then((data) => {
        bytes = data;
        mount();
      })
      .catch(() => {
        /* The bright catalogue is embedded. */
      });
    return () => {
      released = true;
      accelerated.removeEventListener('webglcontextlost', lost);
      accelerated.removeEventListener('webglcontextrestored', mount);
      painter.current?.dispose();
      painter.current = null;
    };
  }, [catalogue]);
  return (
    <>
      <canvas ref={gpu} className="flight-stars" aria-hidden="true" data-catalogue="webgl2" />
      <canvas hidden ref={software} className="flight-stars" aria-hidden="true" data-catalogue="software" />
    </>
  );
}
