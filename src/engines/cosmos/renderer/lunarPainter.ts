import { paintLunarDisc, type LunarDraw, type LunarMaps } from './lunarDisc';

interface Request {
  draw: LunarDraw;
  maps: LunarMaps;
}
/** At most one image in flight and one pending camera setting. A texture is sent
 * once to the worker, even if the child scrubs the whole month. */
export function createLunarPainter(canvas: HTMLCanvasElement, large: boolean, instantPreviewResolution?: number) {
  let worker: Worker | null = null,
    active: Request | null = null,
    pending: Request | null = null;
  let displayed: LunarDraw | undefined;
  let uploaded: Partial<LunarMaps> = {},
    workingSize = 0,
    started = 0,
    motionSize = 272;
  const ctx = canvas.getContext('2d');
  function display(frame: ImageData, request: Request) {
    if (canvas.width !== frame.width) {
      canvas.width = frame.width;
      canvas.height = frame.height;
    }
    ctx?.putImageData(frame, 0, 0);
    displayed = request.draw;
    canvas.style.visibility = 'visible';
    canvas.dataset.painted = 'true';
    canvas.dataset.lunarDetail =
      request.maps.color.width > 96 && request.maps.terrain.width > 96 ? 'full' : 'preview';
    canvas.dataset.lunarBackend = worker ? 'worker' : 'canvas';
    canvas.dataset.lunarView = request.draw.close ? 'crater' : 'disc';
    canvas.dataset.lunarTerrain = request.draw.close && request.maps.terrain.local ? 'regional' : 'global';
    canvas.dataset.lunarExposure = request.draw.longExposure ? 'long' : 'normal';
  }
  function render(request: Request) {
    if (!ctx) return;
    const { draw, maps } = request;
    const newView = !displayed || displayed.view !== draw.view || displayed.close !== draw.close
      || displayed.longExposure !== draw.longExposure;
    if (worker && newView && (!draw.moving || !displayed)) {
      if (instantPreviewResolution) {
        // Eclipse stops compare the shadow on the same maria. Paint those landmarks
        // at the new orientation immediately while the worker refines their relief.
        const preview = ctx.createImageData(instantPreviewResolution, instantPreviewResolution);
        paintLunarDisc(preview, draw.view, maps, draw.close, draw.longExposure);
        display(preview, request);
      } else if (displayed) {
        // A jump across a lunation can require a completely different geometric phase.
        canvas.style.visibility = 'hidden';
        delete canvas.dataset.painted;
      }
    }
    if (active) {
      pending = request;
      return;
    }
    const size = draw.moving ? Math.min(draw.resolution, motionSize) : Math.min(worker ? 1536 : 768,draw.resolution);
    if (!worker) {
      const frame = ctx.createImageData(size, size);
      paintLunarDisc(frame, draw.view, maps, draw.close, draw.longExposure);
      display(frame, request);
      return;
    }
    active = request;
    workingSize = size;
    started = performance.now();
    const changed: Partial<LunarMaps> = {};
    if (maps.color !== uploaded.color) changed.color = maps.color;
    if (maps.terrain !== uploaded.terrain) changed.terrain = maps.terrain;
    if (changed.color || changed.terrain) {
      worker.postMessage({ maps: changed });
      uploaded = maps;
    }
    worker.postMessage({ draw: { ...draw, resolution: size } });
  }
  if (large && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./lunarDisc.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        if (!active) return;
        const job = active;
        active = null;
        const next = pending;
        pending = null;
        // Never flash a previous magnification, exposure, or manual date.
        if (!next || (job.draw.moving && next.draw.moving && next.draw.close === job.draw.close)) {
          display(new ImageData(new Uint8ClampedArray(data), workingSize, workingSize), job);
        }
        if (job.draw.moving) {
          const elapsed = Math.max(1, performance.now() - started);
          motionSize = Math.max(144, Math.min(272, Math.round(workingSize * Math.sqrt(95 / elapsed))));
        }
        if (next) render(next);
      };
      const recover = () => {
        const next = pending ?? active;
        worker?.terminate();
        worker = null;
        active = null;
        pending = null;
        if (next) render(next);
      };
      worker.onerror = recover;
      worker.onmessageerror = recover;
    } catch {
      worker = null;
    }
  }
  return {
    render,
    dispose: () => {
      worker?.terminate();
      worker = null;
      pending = null;
      active = null;
    },
  };
}
