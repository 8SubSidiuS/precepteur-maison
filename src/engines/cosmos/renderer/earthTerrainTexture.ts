import type { EarthTopography } from './earthTopography';
import type { GpuContext } from './gpu-context';

// Use the WebGPU flag values in headless environments that implement the
// device interface without exposing the browser's global enum.
const sampledUpload =
  typeof GPUTextureUsage === 'undefined'
    ? 0x04 | 0x02
    : GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;

export function uploadTopography(ctx: GpuContext, map?: EarthTopography) {
  const levels = map?.levels ?? [new Uint16Array([0])];
  const width = map?.width ?? 1;
  const texture = ctx.createTrackedTexture({
    label: 'ETOPO · altitude et eau',
    size: [width, Math.max(1, width / 2)],
    format: 'r16uint',
    mipLevelCount: levels.length,
    usage: sampledUpload,
  });
  levels.forEach((data, i) => {
    const w = width >> i,
      h = Math.max(1, w / 2);
    ctx.device.queue.writeTexture({ texture: texture.texture, mipLevel: i }, data, { bytesPerRow: w * 2 }, [
      w,
      h,
    ]);
  });
  return texture.texture.createView();
}

export function uploadRegion(ctx: GpuContext, region?: import('./earthRegion').EarthRegion) {
  const size = region?.size ?? 1,
    levels = region?.levels.length ?? 1;
  const handle = ctx.createTrackedTexture(
    {
      label: 'Relief et réflectance de la région',
      size: [size, size],
      format: 'rgba16uint',
      mipLevelCount: levels,
      usage: sampledUpload,
    },
    'textures',
    'earth-regional-survey',
  );
  for (let l = 0; l < levels; l++) {
    const n = size >> l,
      packed = new Uint16Array(n * n * 4),
      src = region?.levels[l];
    if (src)
      for (let i = 0; i < n * n; i++) {
        packed[4 * i] = src.rgb[i * 3];
        packed[4 * i + 1] = src.rgb[i * 3 + 1];
        packed[4 * i + 2] = src.rgb[i * 3 + 2];
        packed[4 * i + 3] = src.height[i];
      }
    ctx.device.queue.writeTexture({ texture: handle.texture, mipLevel: l }, packed, { bytesPerRow: 8 * n }, [
      n,
      n,
    ]);
  }
  return handle.texture.createView();
}
