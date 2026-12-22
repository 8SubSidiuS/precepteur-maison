import { earthOpticsTable, OPTICS_HEIGHT, OPTICS_WIDTH } from '../physics/earthOptics';

let pending: Promise<Uint8Array<ArrayBuffer>> | undefined;

/** Share the numerical atlas between all canvases in this document.
 * Construct it off the UI thread when workers are available. */
export function loadEarthOptics() {
  return (pending ??= new Promise<Uint8Array<ArrayBuffer>>((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./earthOptics.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(earthOpticsTable());
      return;
    }
    const recover = () => {
      worker.terminate();
      resolve(earthOpticsTable());
    };
    worker.onerror = recover;
    worker.onmessageerror = recover;
    worker.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      if (data.byteLength !== OPTICS_WIDTH * OPTICS_HEIGHT * 4) {
        recover();
        return;
      }
      worker.terminate();
      resolve(new Uint8Array(data));
    };
  }));
}
