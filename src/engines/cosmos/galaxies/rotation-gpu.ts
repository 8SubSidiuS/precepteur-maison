/// <reference types="@webgpu/types" />

import { G0_M3_PER_KG_S2, PARSEC_METERS } from '../physics/constants';
import type { Vec3 } from '../types';
import {
  KPC_METERS, NFW_SERIES_LIMIT, ROTATION_REFERENCE_RADIUS_M, ROTATION_REFERENCE_SPEED_MPS,
  SPIRAL_MODEL, type SpiralModel, spiralAcceleration, spiralAccelerationComponents,
} from './rotation';

const L0 = ROTATION_REFERENCE_RADIUS_M;
const T0 = L0 / ROTATION_REFERENCE_SPEED_MPS;
const ACCELERATION_UNIT = L0 / T0 ** 2;
export const ROTATION_GPU_TOLERANCE = 0.001;

export const ROTATION_COMPUTE_WGSL = `
struct Field {
  bulgeMu: f32,
  bulgeScale: f32,
  diskMu: f32,
  diskRadial: f32,
  diskVertical: f32,
  haloScale: f32,
  haloAccel: f32,
};

@group(0) @binding(0) var<storage, read> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read> parameters: Field;
@group(0) @binding(2) var<storage, read_write> accelerations: array<vec4f>;

fn haloKernel(u: f32) -> f32 {
  if (u <= ${NFW_SERIES_LIMIT}) {
    return 0.5 + u * (-2.0 / 3.0 + u * (0.75 + u * (-0.8 + u * (5.0 / 6.0))));
  }
  return (log(1.0 + u) - u / (1.0 + u)) / (u * u);
}

@compute @workgroup_size(32)
fn main(@builtin(global_invocation_id) index: vec3u) {
  if (index.x >= arrayLength(&positions)) { return; }
  let encoded = positions[index.x];
  let point = encoded.xyz;
  let r = length(point);
  let u = r / parameters.haloScale;
  let radial = point / r;
  let bulgeRadius = r + parameters.bulgeScale;
  let bulge = -parameters.bulgeMu / (bulgeRadius * bulgeRadius) * radial;
  let vertical = length(vec2f(point.z, parameters.diskVertical));
  let height = parameters.diskRadial + vertical;
  let diskRadius = length(vec3f(point.xy, height));
  let disk = -parameters.diskMu / (diskRadius * diskRadius * diskRadius)
    * vec3f(point.xy, point.z * height / vertical);
  let kernel = haloKernel(u);
  let unitHalo = -parameters.haloAccel * kernel * radial;
  // Input w stores the halo factor, or -1 for a test that isolates the unit halo.
  let acceleration = select(bulge + disk + encoded.w * unitHalo, unitHalo, encoded.w < 0.0);
  accelerations[index.x] = vec4f(acceleration, kernel);
}
`;

export interface RotationGpuComparison {
  label: string;
  cpuMps2: Vec3;
  gpuMps2: Vec3;
  kernel: number;
  relativeError: number;
}

export async function compareRotationGpu(model: SpiralModel = SPIRAL_MODEL): Promise<RotationGpuComparison[]> {
  const boundaryM = NFW_SERIES_LIMIT * model.haloScaleM;
  const samples: readonly { label: string; positionM: Vec3; halo: -1 | 0 | 1 | 2 }[] = [
    { label: '4 kpc', positionM: [4 * KPC_METERS, 0, 0], halo: 1 },
    { label: '8 kpc', positionM: [8 * KPC_METERS, 0, 0], halo: 1 },
    { label: '16 kpc', positionM: [16 * KPC_METERS, 0, 0], halo: 1 },
    { label: '8 kpc, sans halo', positionM: [8 * KPC_METERS, 0, 0], halo: 0 },
    { label: '8 kpc, halo doublé', positionM: [8 * KPC_METERS, 0, 0], halo: 2 },
    { label: 'Hors du plan', positionM: [4 * KPC_METERS, 4 * KPC_METERS, KPC_METERS], halo: 1 },
    { label: 'Halo seul à 1 pc', positionM: [PARSEC_METERS, 0, 0], halo: -1 },
    { label: 'Halo seul, avant le raccord', positionM: [boundaryM * 0.9999, 0, 0], halo: -1 },
    { label: 'Halo seul, après le raccord', positionM: [boundaryM * 1.0001, 0, 0], halo: -1 },
  ];
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('Adaptateur WebGPU indisponible');
  const device = await adapter.requestDevice();
  const positions = new Float32Array(samples.flatMap(({ positionM, halo }) => [
    ...positionM.map(component => component / L0), halo,
  ]));
  // Lengths are L0, gravitational parameters L0³/T0², and acceleration L0/T0².
  // Halo factor and the kernel stored alongside each output are dimensionless.
  const muUnit = L0 ** 3 / T0 ** 2;
  const field = new Float32Array([
    G0_M3_PER_KG_S2 * model.bulgeMassKg / muUnit, model.bulgeScaleM / L0,
    G0_M3_PER_KG_S2 * model.diskMassKg / muUnit, model.diskRadialScaleM / L0,
    model.diskVerticalScaleM / L0, model.haloScaleM / L0,
    4 * Math.PI * G0_M3_PER_KG_S2 * model.haloDensityKgM3 * model.haloScaleM / ACCELERATION_UNIT,
  ]);

  try {
    const shader = device.createShaderModule({ label: 'Champ gravitationnel galactique', code: ROTATION_COMPUTE_WGSL });
    const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: shader, entryPoint: 'main' } });
    const input = device.createBuffer({ size: positions.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const parameters = device.createBuffer({ size: field.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const output = device.createBuffer({ size: positions.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const staging = device.createBuffer({ size: positions.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(input, 0, positions);
    device.queue.writeBuffer(parameters, 0, field);
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [input, parameters, output].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const commands = device.createCommandEncoder();
    const pass = commands.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(samples.length / 32));
    pass.end();
    commands.copyBufferToBuffer(output, 0, staging, 0, positions.byteLength);
    device.queue.submit([commands.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const result = new Float32Array(staging.getMappedRange()).slice();
    staging.unmap();
    return samples.map(({ label, positionM, halo }, index) => {
      const cpuMps2 = halo === -1
        ? spiralAccelerationComponents(positionM, { halo: 1, model }).halo
        : spiralAcceleration(positionM, { halo, model });
      const start = index * 4;
      const gpuMps2: Vec3 = [
        result[start] * ACCELERATION_UNIT,
        result[start + 1] * ACCELERATION_UNIT,
        result[start + 2] * ACCELERATION_UNIT,
      ];
      if (gpuMps2.some(component => !Number.isFinite(component))) throw new Error('Accélération WebGPU invalide');
      const relativeError = Math.hypot(...gpuMps2.map((component, axis) => component - cpuMps2[axis]))
        / Math.hypot(...cpuMps2);
      return { label, cpuMps2, gpuMps2, relativeError, kernel: result[start + 3] };
    });
  } finally {
    device.destroy();
  }
}
