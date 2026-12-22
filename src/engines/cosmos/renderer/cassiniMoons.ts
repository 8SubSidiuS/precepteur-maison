import type { Vec3 } from '../types';
import { cross3, dot3, normalize3, scale3 } from '../physics/ephemeris';
import { verifiedTerrainAsset } from './terrainAsset';
import {
  probeVertexStride,
  rasterShadow,
  shadowSize,
  type ProbeMesh,
  type ProbeShadow,
} from './voyagerMesh';
import type { ProbeLens } from './voyagerView';

export const cassiniNames = {
  hyperion: 'Hypérion',
  pan: 'Pan',
  atlas: 'Atlas',
  daphnis: 'Daphnis',
  janus: 'Janus',
  epimetheus: 'Épiméthée',
  prometheus: 'Prométhée',
  pandora: 'Pandore',
  helene: 'Hélène',
  telesto: 'Télesto',
  calypso: 'Calypso',
};
export type CassiniMoon = keyof typeof cassiniNames;
export const moonIds = Object.keys(cassiniNames) as CassiniMoon[];
export interface CassiniShape {
  full: ProbeMesh;
  coarse: ProbeMesh;
  radiusKm: number;
  spanKm: number[];
}
export function decodeCassini(bytes: ArrayBuffer, id: CassiniMoon): CassiniShape {
  const view = new DataView(bytes);
  if (bytes.byteLength < 24 || view.getUint32(0) !== 0x53415431) throw Error('Format Cassini inconnu');
  const count = view.getUint32(4, true),
    faces = view.getUint32(8, true);
  const low = view.getUint32(12, true),
    preview = view.getUint32(16, true);
  const radiusKm = view.getFloat32(20, true),
    offset = 24 + 10 * count;
  if (
    count > 65535 ||
    low < 4 ||
    low > count ||
    faces !== 2 * count - 4 ||
    preview !== 2 * low - 4 ||
    !(radiusKm > 0 && radiusKm < 300) ||
    offset + 6 * (faces + preview) !== bytes.byteLength
  )
    throw Error('Maillage Cassini incomplet');
  const vertices = new Float32Array(count * probeVertexStride);
  const tint = id === 'hyperion' ? [0.61, 0.456, 0.34] : [0.73, 0.72, 0.69];
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    const k = 24 + 10 * i,
      j = i * probeVertexStride;
    const gain = (view.getUint8(k + 9) / 255) ** (id === 'hyperion' ? 2.35 : 1.75);
    for (let c = 0; c < 3; c++) {
      const axis = view.getInt16(k + 2 * c, true) / 32760;
      min[c] = Math.min(min[c], axis);
      max[c] = Math.max(max[c], axis);
      vertices[j + c] = 10 * axis;
      vertices[j + c + 3] = view.getInt8(k + c + 6) / 127;
      vertices[j + c + 6] = tint[c] * gain;
    }
    vertices[j + 10] = 0.94;
  }
  function mesh(n: number, start: number, triangles: number): ProbeMesh {
    const indices = new Uint16Array(bytes, start, 3 * triangles);
    for (const i of indices) if (i >= n) throw Error('Sommet Cassini absent');
    return {
      vertices: vertices.subarray(0, n * probeVertexStride),
      indices,
      kind: 'ice',
      porous: id === 'hyperion',
    };
  }
  return {
    full: mesh(count, offset, faces),
    coarse: mesh(low, offset + 6 * faces, preview),
    radiusKm,
    spanKm: max.map((x, i) => (x - min[i]) * radiusKm),
  };
}

export async function loadCassini(id: CassiniMoon) {
  return decodeCassini(await verifiedTerrainAsset('/cosmos/models/' + id + '-mesh-v1.bin'), id);
}

// Table 1 of hyperion_document.pdf. Angles in west longitude in this table,
// converted to east longitude at the point of projection.
export const encounters = [
  { frame: 'N1506390399_1', lat: 10.86, west: 202.72, sunLat: 11.11, sunWest: 254.37, km: 22564.3 },
  { frame: 'N1497116847_1', lat: 22.75, west: 91.91, sunLat: 10.53, sunWest: 90.44, km: 205649.6 },
  { frame: 'N1506383441_1', lat: 11.3, west: 196, sunLat: 11.11, sunWest: 248.57, km: 61848.1 },
];
export type CassiniPose = Omit<(typeof encounters)[number], 'frame'> & { zoom: number };
export function moonStart(id: CassiniMoon): CassiniPose {
  return id === 'hyperion'
    ? { ...encounters[0], zoom: 1 }
    : { lat: 17, west: 65, sunLat: 21, sunWest: 121, km: 0, zoom: 1 };
}
const rad = Math.PI / 180;
function direction(lat: number, west: number): Vec3 {
  return [
    Math.cos(lat * rad) * Math.cos(west * rad),
    -Math.cos(lat * rad) * Math.sin(west * rad),
    Math.sin(lat * rad),
  ];
}

export function moonLens(pose: CassiniPose, radiusKm: number, width: number, height: number): ProbeLens {
  const { lat, west, sunLat, sunWest, zoom, km } = pose;
  const front = direction(lat, west),
    right = direction(0, west - 90);
  const distance = km ? (10 * km) / radiusKm : 46;
  // Fit a sphere enclosing every vertex, then adjust the focal length.
  const focal = 0.87 * zoom * Math.sqrt((distance / 10) ** 2 - 1);
  return {
    front,
    right,
    up: cross3(front, right),
    eye: scale3(front, distance),
    sun: direction(sunLat, sunWest),
    width,
    height,
    fx: focal * Math.min(1, height / width),
    fy: focal * Math.min(1, width / height),
    cx: 0,
    cy: 0,
    inspectionLight: false,
  };
}

export function moonPhase(lens: ProbeLens) {
  return Math.acos(Math.max(-1, Math.min(1, dot3(lens.front, lens.sun)))) / rad;
}

// Shadow depth depends on the sun alone. The ordering of the first vertices
// lets the motion mesh reuse a high quality map without copying any data.
export function moonShadow(mesh: ProbeMesh, sun: Vec3): ProbeShadow {
  const right = normalize3(cross3([0, 0, 1], sun)),
    up = cross3(sun, right);
  const v = mesh.vertices,
    projected = new Float32Array((3 * v.length) / probeVertexStride);
  for (let j = 0, k = 0; j < v.length; j += probeVertexStride, k += 3) {
    const x = v[j],
      y = v[j + 1],
      z = v[j + 2];
    projected[k] = shadowSize * (0.5 + (x * right[0] + y * right[1] + z * right[2]) / 21);
    projected[k + 1] = shadowSize * (0.5 + (x * up[0] + y * up[1] + z * up[2]) / 21);
    projected[k + 2] = 0.11 * (x * sun[0] + y * sun[1] + z * sun[2]);
  }
  return { projected, depths: rasterShadow(mesh.indices, projected, shadowSize) };
}
