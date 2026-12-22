import { earthRaster, type EarthDraw, type EarthInputs, type EarthMessage } from './earthRaster';

/** Keep heavy software rays away from the controls. Share the photographic maps
 * once per worker and coalesce seeks so old instants cannot flash after a pause. */
export function createEarthPainter(canvas: HTMLCanvasElement, large: boolean) {
  const ctx = canvas.getContext('2d');
  const local = earthRaster();
  type Job = { draw: EarthDraw; inputs: EarthInputs };
  let worker: Worker | null = null,
    active: Job | null = null,
    pending: Job | null = null;
  let sent: Partial<EarthInputs> = {},
    motionSize = 192,
    start = 0;
  function display(frame: ImageData, job: Job) {
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
    }
    ctx?.putImageData(frame, 0, 0);
    canvas.dataset.earthSurface =
      job.inputs.ground.width > 64 && job.inputs.material.width > 64 ? 'satellite' : 'preview';
    if(job.inputs.region)canvas.dataset.earthRegion=job.inputs.region.id;else delete canvas.dataset.earthRegion;
    if(job.inputs.topography)canvas.dataset.earthTopography=String(job.inputs.topography.width);
    else delete canvas.dataset.earthTopography;
    if(job.inputs.relief)canvas.dataset.earthRelief='himalaya';else delete canvas.dataset.earthRelief;
    canvas.setAttribute('aria-busy', 'false');
  }
  function render(draw: EarthDraw, inputs: EarthInputs) {
    if (!ctx) return;
    canvas.setAttribute('aria-busy', 'true');
    if (active) {
      pending = { draw, inputs };
      return;
    }
    const resolution = draw.moving ? Math.min(draw.resolution, motionSize) : draw.resolution;
    const job = { draw: { ...draw, resolution }, inputs };
    if (!worker) {
      const began=performance.now();
      const frame = ctx.createImageData(resolution, Math.round(resolution / (draw.framing?.aspect ?? 1)));
      local(frame, job.draw, inputs);
      display(frame, job);
      if(draw.moving && draw.framing?.flight) motionSize=Math.max(80,Math.min(224,Math.round(resolution*Math.sqrt(55/Math.max(1,performance.now()-began)))));
      return;
    }
    const changed: Partial<EarthInputs> = {};
    if(inputs.relief!==sent.relief)changed.relief=inputs.relief;
    if (inputs.optics !== sent.optics) changed.optics = inputs.optics;
    if(inputs.region!==sent.region)changed.region=inputs.region;
    if(inputs.topography!==sent.topography)changed.topography=inputs.topography;
    if (inputs.ground !== sent.ground) changed.ground = inputs.ground;
    if (inputs.material !== sent.material) changed.material = inputs.material;
    if (Object.keys(changed).length) worker.postMessage({ inputs: changed } satisfies EarthMessage);
    sent = inputs;
    active = job;
    start = performance.now();
    worker.postMessage({ draw: job.draw } satisfies EarthMessage);
  }
  if (large && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./earthDisc.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<ImageData>) => {
        if (!active) return;
        const { draw } = active;
        if (
          !pending ||
          (draw.moving && pending.draw.moving && draw.framing?.aspect === pending.draw.framing?.aspect)
        ) {
          display(data, active);
        }
        if (draw.moving)
          motionSize = Math.max(
            96,
            Math.min(
              264,
              Math.round(draw.resolution * Math.sqrt(120 / Math.max(1, performance.now() - start))),
            ),
          );
        const next = pending;
        active = null;
        pending = null;
        if (next) render(next.draw, next.inputs);
      };
      const recover = () => {
        worker?.terminate();
        worker = null;
        const job = pending ?? active;
        active = null;
        pending = null;
        if (job) render(job.draw, job.inputs);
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
      active = null;
      pending = null;
    },
  };
}
