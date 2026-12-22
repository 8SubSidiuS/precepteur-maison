import { atlasKernel, type AtlasLight } from './atlas-populations';

const exposure = 1.48;
export const atlasPixel = (linear: number) => (1 - Math.exp(-exposure * linear)) ** (1 / 2.2);
export function packAtlasLights(lights: readonly AtlasLight[], width: number, height: number) {
  const data = new Float32Array(lights.length * 8);
  for (let i = 0; i < lights.length; i++) {
    const { x, y, radius, radiance, reverseDepth } = lights[i];
    data.set([x / width * 2 - 1, 1 - y / height * 2, 2 * radius / width, 2 * radius / height, ...radiance, reverseDepth], 8 * i);
  }
  return data;
}

/** Same linear RGB accumulation and tone curve as WebGPU, before conversion into 8-bit display pixels. */
export function accumulateAtlasLights(lights: readonly AtlasLight[], width: number, height: number) {
  const rgb = new Float32Array(width * height * 3);
  for (const { x, y, radius, radiance } of lights) {
    const invRadiusSquared = 1 / (radius * radius);
    const xmax = Math.min(width - 1, Math.ceil(x + radius));
    const ymax = Math.min(height - 1, Math.ceil(y + radius));
    for (let j = Math.max(0, Math.floor(y - radius)); j <= ymax; j++) {
      const yy = (j + 0.5 - y) ** 2;
      for (let i = Math.max(0, Math.floor(x - radius)); i <= xmax; i++) {
        const k = atlasKernel(((i + 0.5 - x) ** 2 + yy) * invRadiusSquared);
        if (k === 0) continue;
        const p = (j * width + i) * 3;
        rgb[p] += k * radiance[0];
        rgb[p + 1] += k * radiance[1];
        rgb[p + 2] += k * radiance[2];
      }
    }
  }
  return rgb;
}

export function paintAtlasLights2D(context: CanvasRenderingContext2D, lights: readonly AtlasLight[], width: number, height: number) {
  const rgb = accumulateAtlasLights(lights, width, height);
  const image = context.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    const q = i * 3;
    image.data[p] = 255 * atlasPixel(rgb[q] + 0.0009);
    image.data[p + 1] = 255 * atlasPixel(rgb[q + 1] + 0.00135);
    image.data[p + 2] = 255 * atlasPixel(rgb[q + 2] + 0.0026);
    image.data[p + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

const traceWGSL = `
struct Trace { rectangle: vec4f, light: vec4f }
@group(0) @binding(0) var<storage, read> traces: array<Trace>;
struct Output {
  @builtin(position) clip: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) rgb: vec3f,
}
@vertex fn vertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Output {
  let corner = vec2f(f32(i % 2u), f32(i / 2u)) * 2.0 - 1.0;
  let t = traces[n];
  return Output(vec4f(t.rectangle.xy + t.rectangle.zw * corner, t.light.w, 1.0), corner, t.light.xyz);
}
@fragment fn fragment(input: Output) -> @location(0) vec4f {
  let r2 = dot(input.local, input.local);
  let weight = max(0.0, exp(-5.0 * r2) - exp(-5.0));
  return vec4f(weight * input.rgb, 0.0);
}
`;

const displayWGSL = `
@group(0) @binding(0) var scene: texture_2d<f32>;
@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let points = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(points[i], 0.0, 1.0);
}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let intensity = textureLoad(scene, vec2i(position.xy), 0).rgb;
  return vec4f(pow(vec3f(1.0) - exp(-${exposure} * intensity), vec3f(1.0 / 2.2)), 1.0);
}
`;

const traceCapacity = 25_000;
export async function createAtlasGpuSurface(device: GPUDevice, context: GPUCanvasContext, format: GPUTextureFormat) {
  const traceModule = device.createShaderModule({ label: 'Populations galactiques', code: traceWGSL });
  const displayModule = device.createShaderModule({ label: 'Exposition de l’atlas', code: displayWGSL });
  const additive: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const [tracePass, displayPass] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module: traceModule }, primitive: { topology: 'triangle-strip' },
      fragment: { module: traceModule, targets: [{ format: 'rgba16float', blend: { color: additive, alpha: additive } }] },
    }),
    device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module: displayModule }, fragment: { module: displayModule, targets: [{ format }] },
    }),
  ]);
  const buffer = device.createBuffer({ label: 'Traceurs RTE', size: traceCapacity * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const traces = device.createBindGroup({ layout: tracePass.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] });
  let storage: { texture: GPUTexture; view: GPUTextureView; input: GPUBindGroup; width: number; height: number } | undefined;

  function paint(lights: readonly AtlasLight[], width: number, height: number) {
    if (lights.length > traceCapacity) throw new Error('Capacité des traceurs dépassée');
    if (!storage || storage.width !== width || storage.height !== height) {
      storage?.texture.destroy();
      const texture = device.createTexture({ size: [width, height], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
      const view = texture.createView();
      storage = { texture, view, width, height, input: device.createBindGroup({
        layout: displayPass.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }],
      }) };
    }
    if (lights.length > 0) device.queue.writeBuffer(buffer, 0, packAtlasLights(lights, width, height));
    const commands = device.createCommandEncoder();
    const hdr = commands.beginRenderPass({
      colorAttachments: [{ view: storage.view, loadOp: 'clear', storeOp: 'store', clearValue: [0.0009, 0.00135, 0.0026, 1] }],
    });
    hdr.setPipeline(tracePass);
    hdr.setBindGroup(0, traces);
    hdr.draw(4, lights.length);
    hdr.end();

    const display = commands.beginRenderPass({
      colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
    });
    display.setPipeline(displayPass);
    display.setBindGroup(0, storage.input);
    display.draw(3);
    display.end();
    device.queue.submit([commands.finish()]);
  }

  return {
    paint,
    destroy() {
      storage?.texture.destroy();
      buffer.destroy();
    },
  };
}
