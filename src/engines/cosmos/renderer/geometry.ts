/// <reference types="@webgpu/types" />

/**
 * Procedural Mesh Generators for Précepteur's Observatoire cosmique.
 *
 * - High-density subdivided icosphere (zero polar pinching, uniform triangle area,
 *   seam-duplicated equirectangular UVs, orthonormal tangents)
 * - Orbital line / horizon ring geometry
 * - Fullscreen clip-space triangle for skybox & post-processing passes
 */

/**
 * Interleaved vertex stride for sphere meshes:
 *   position (3f) + normal (3f) + uv (2f) + tangent (4f) = 12 floats = 48 bytes
 */
export const SPHERE_VERTEX_FLOATS = 12;
export const SPHERE_VERTEX_STRIDE = SPHERE_VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export const SPHERE_VERTEX_BUFFER_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: SPHERE_VERTEX_STRIDE,
  stepMode: 'vertex',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
    { shaderLocation: 1, offset: 12, format: 'float32x3' }, // normal
    { shaderLocation: 2, offset: 24, format: 'float32x2' }, // uv
    { shaderLocation: 3, offset: 32, format: 'float32x4' }, // tangent (xyz + handedness)
  ],
};

/**
 * Interleaved vertex stride for line / ring overlays:
 *   position (3f) + color (4f) = 7 floats = 28 bytes
 */
export const LINE_VERTEX_FLOATS = 7;
export const LINE_VERTEX_STRIDE = LINE_VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export const LINE_VERTEX_BUFFER_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: LINE_VERTEX_STRIDE,
  stepMode: 'vertex',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
    { shaderLocation: 1, offset: 12, format: 'float32x4' }, // color rgba
  ],
};

/**
 * Interleaved vertex stride for 3D translucent shadow cone frustum meshes:
 *   position (3f) + normal (3f) + color (4f) = 10 floats = 40 bytes
 */
export const CONE_VERTEX_FLOATS = 10;
export const CONE_VERTEX_STRIDE = CONE_VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT;

export const CONE_VERTEX_BUFFER_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: CONE_VERTEX_STRIDE,
  stepMode: 'vertex',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
    { shaderLocation: 1, offset: 12, format: 'float32x3' }, // normal
    { shaderLocation: 2, offset: 24, format: 'float32x4' }, // color rgba
  ],
};

export interface SphereMeshData {
  vertices: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  indexCount: number;
  triangleCount: number;
}

export interface LineMeshData {
  vertices: Float32Array;
  vertexCount: number;
}

export interface ShadowConeMeshData {
  vertices: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  indexCount: number;
  triangleCount: number;
}

export interface ShadowConeMeshOptions {
  /** Unit axis pointing from Sun through the occultor (ICRF). */
  axisUnit: readonly [number, number, number];
  /** Occultor physical radius at distance 0 along `axisUnit` (meters). */
  occultorRadiusM: number;
  /** Umbra cone length to apex (meters). */
  umbraLengthM: number;
  /** Length to draw the umbra frustum/cone (meters). */
  drawUmbraLengthM: number;
  /** Radius of the umbra at `drawUmbraLengthM` (>= 0, meters). */
  umbraEndRadiusM: number;
  /** Length to draw the penumbra frustum (meters). */
  drawPenumbraLengthM: number;
  /** Radius of the penumbra at `drawPenumbraLengthM` (meters). */
  penumbraEndRadiusM: number;
  /** Scale divisor converting meters to local GPU units (e.g. 1e6 = Mm). */
  scaleDivisor?: number;
  /** Radial segments around the cone circumference (default 48). */
  segments?: number;
  /** Linear RGBA color for the inner umbra cone. */
  umbraColor?: readonly [number, number, number, number];
  /** Linear RGBA color for the outer penumbra cone. */
  penumbraColor?: readonly [number, number, number, number];
}

export interface FullscreenTriangleData {
  /** 3 vertices, each: [clipX, clipY, u, v] */
  vertices: Float32Array;
  vertexCount: 3;
}

/**
 * Creates a unit-radius subdivided icosphere with uniform vertex distribution
 * (no polar pinching) and clean equirectangular UVs with seam duplication so
 * longitude wraparound at u=0/1 never stretches across a triangle.
 *
 * Subdivision levels:
 *  - 0:    20 triangles
 *  - 3: 1,280 triangles
 *  - 4: 5,120 triangles (default)
 *  - 5: 20,480 triangles (high-density close flyby)
 */
export function createIcosphereMesh(subdivisions = 4): SphereMeshData {
  const clampedSub = Math.max(0, Math.min(6, Math.floor(subdivisions)));

  const phi = (1 + Math.sqrt(5)) * 0.5;
  const rawPositions: [number, number, number][] = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map(([x, y, z]) => normalize3(x, y, z));

  let triangles: [number, number, number][] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];

  for (let s = 0; s < clampedSub; s++) {
    const midpointCache = new Map<string, number>();
    const nextTriangles: [number, number, number][] = [];

    const getMidpoint = (i0: number, i1: number): number => {
      const a = Math.min(i0, i1);
      const b = Math.max(i0, i1);
      const key = `${a}_${b}`;
      const existing = midpointCache.get(key);
      if (existing !== undefined) return existing;

      const p0 = rawPositions[a];
      const p1 = rawPositions[b];
      const mid = normalize3(
        (p0[0] + p1[0]) * 0.5,
        (p0[1] + p1[1]) * 0.5,
        (p0[2] + p1[2]) * 0.5,
      );
      const idx = rawPositions.length;
      rawPositions.push(mid);
      midpointCache.set(key, idx);
      return idx;
    };

    for (const [i0, i1, i2] of triangles) {
      const a = getMidpoint(i0, i1);
      const b = getMidpoint(i1, i2);
      const c = getMidpoint(i2, i0);
      nextTriangles.push([i0, a, c], [i1, b, a], [i2, c, b], [a, b, c]);
    }
    triangles = nextTriangles;
  }

  // Ensure outward CCW winding relative to origin
  for (let t = 0; t < triangles.length; t++) {
    const [i0, i1, i2] = triangles[t];
    const p0 = rawPositions[i0];
    const p1 = rawPositions[i1];
    const p2 = rawPositions[i2];
    const e1x = p1[0] - p0[0];
    const e1y = p1[1] - p0[1];
    const e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0];
    const e2y = p2[1] - p0[1];
    const e2z = p2[2] - p0[2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const cx = p0[0] + p1[0] + p2[0];
    const cy = p0[1] + p1[1] + p2[1];
    const cz = p0[2] + p1[2] + p2[2];
    if (nx * cx + ny * cy + nz * cz < 0) {
      triangles[t] = [i0, i2, i1];
    }
  }

  // Duplicate vertices across the UV longitude seam (u=0 / u=1 on far side -X)
  // Selenographic / body-fixed Z-up convention:
  //   +X = prime meridian (0°N, 0°E -> u = 0.5, v = 0.5)
  //   +Y = +90°E (u = 0.75, v = 0.5)
  //   +Z = North pole (+90°N -> v = 0)
  interface VertexRecord {
    pos: [number, number, number];
    u: number;
    v: number;
  }

  const finalVertices: VertexRecord[] = rawPositions.map((pos) => {
    const u = 0.5 + Math.atan2(pos[1], pos[0]) / (2 * Math.PI);
    const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, pos[2]))) / Math.PI;
    return { pos, u, v };
  });

  const seamCloneCache = new Map<number, number>();
  const getSeamClone = (origIdx: number): number => {
    const cached = seamCloneCache.get(origIdx);
    if (cached !== undefined) return cached;
    const orig = finalVertices[origIdx];
    const newIdx = finalVertices.length;
    finalVertices.push({ pos: orig.pos, u: orig.u + 1.0, v: orig.v });
    seamCloneCache.set(origIdx, newIdx);
    return newIdx;
  };

  const indices = new Uint32Array(triangles.length * 3);
  for (let t = 0; t < triangles.length; t++) {
    let [i0, i1, i2] = triangles[t];

    // If a vertex sits directly on a Z-pole (|z| ~ 1), its longitude is degenerate:
    // clone it with the midpoint u of the other two vertices so there is zero UV pinch.
    const fixPoleAndSeam = () => {
      const verts = [i0, i1, i2];
      const poleIdx = verts.findIndex((vi) => Math.abs(finalVertices[vi].pos[2]) > 0.99999);
      if (poleIdx !== -1) {
        const a = verts[(poleIdx + 1) % 3];
        const b = verts[(poleIdx + 2) % 3];
        let ua = finalVertices[a].u;
        let ub = finalVertices[b].u;
        if (Math.abs(ua - ub) > 0.5) {
          if (ua < 0.5) {
            verts[(poleIdx + 1) % 3] = getSeamClone(a);
            ua += 1.0;
          } else {
            verts[(poleIdx + 2) % 3] = getSeamClone(b);
            ub += 1.0;
          }
        }
        const origPole = finalVertices[verts[poleIdx]];
        const newPoleIdx = finalVertices.length;
        finalVertices.push({ pos: origPole.pos, u: (ua + ub) * 0.5, v: origPole.v });
        verts[poleIdx] = newPoleIdx;
        [i0, i1, i2] = [verts[0], verts[1], verts[2]];
        return;
      }

      const u0 = finalVertices[i0].u;
      const u1 = finalVertices[i1].u;
      const u2 = finalVertices[i2].u;

      // Detect triangles crossing the longitude seam (max(u) - min(u) > 0.5)
      if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > 0.5) {
        if (u0 < 0.5) i0 = getSeamClone(i0);
        if (u1 < 0.5) i1 = getSeamClone(i1);
        if (u2 < 0.5) i2 = getSeamClone(i2);
      }
    };

    fixPoleAndSeam();

    indices[t * 3] = i0;
    indices[t * 3 + 1] = i1;
    indices[t * 3 + 2] = i2;
  }

  const vertexCount = finalVertices.length;
  const vertices = new Float32Array(vertexCount * SPHERE_VERTEX_FLOATS);

  for (let i = 0; i < vertexCount; i++) {
    const { pos, u, v } = finalVertices[i];
    const [nx, ny, nz] = pos;

    // Orthonormal tangent along increasing longitude (+u eastward around +Z pole)
    const horizLen = Math.hypot(nx, ny);
    let tx: number;
    let ty: number;
    let tz: number;
    if (horizLen > 1e-6) {
      tx = -ny / horizLen;
      ty = nx / horizLen;
      tz = 0;
    } else {
      tx = 0;
      ty = 1;
      tz = 0;
    }

    const base = i * SPHERE_VERTEX_FLOATS;
    vertices[base] = nx;
    vertices[base + 1] = ny;
    vertices[base + 2] = nz;
    vertices[base + 3] = nx;
    vertices[base + 4] = ny;
    vertices[base + 5] = nz;
    vertices[base + 6] = u;
    vertices[base + 7] = v;
    vertices[base + 8] = tx;
    vertices[base + 9] = ty;
    vertices[base + 10] = tz;
    vertices[base + 11] = -1.0; // bitangent = cross(N, T) * -1 points South (+v)
  }

  return {
    vertices,
    indices,
    vertexCount,
    indexCount: indices.length,
    triangleCount: triangles.length,
  };
}

/**
 * Generates a closed circular line-list (pairs of vertices for `line-list` topology)
 * in the XZ plane for orbital paths or horizon rings.
 */
export function createCircleLineGeometry(
  segments = 128,
  radius = 1,
  color: readonly [number, number, number, number] = [0.65, 0.78, 0.98, 0.55],
): LineMeshData {
  const segs = Math.max(8, Math.floor(segments));
  const vertexCount = segs * 2;
  const vertices = new Float32Array(vertexCount * LINE_VERTEX_FLOATS);

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;

    const base0 = i * 2 * LINE_VERTEX_FLOATS;
    vertices[base0] = Math.cos(a0) * radius;
    vertices[base0 + 1] = 0;
    vertices[base0 + 2] = Math.sin(a0) * radius;
    vertices[base0 + 3] = color[0];
    vertices[base0 + 4] = color[1];
    vertices[base0 + 5] = color[2];
    vertices[base0 + 6] = color[3];

    const base1 = (i * 2 + 1) * LINE_VERTEX_FLOATS;
    vertices[base1] = Math.cos(a1) * radius;
    vertices[base1 + 1] = 0;
    vertices[base1 + 2] = Math.sin(a1) * radius;
    vertices[base1 + 3] = color[0];
    vertices[base1 + 4] = color[1];
    vertices[base1 + 5] = color[2];
    vertices[base1 + 6] = color[3];
  }

  return { vertices, vertexCount };
}

/**
 * Builds a 3D `line-list` vertex buffer from an ordered sequence of 3D ephemeris points
 * (e.g., Earth-relative ICRF lunar positions scaled by `1 / scaleDivisor`).
 */
export function createOrbitPolylineGeometry(
  points: readonly (readonly [number, number, number])[],
  options: {
    scaleDivisor?: number;
    color?: readonly [number, number, number, number];
    closed?: boolean;
  } = {},
): LineMeshData {
  const scaleDiv = options.scaleDivisor && options.scaleDivisor > 0 ? options.scaleDivisor : 1;
  const color = options.color ?? [0.65, 0.80, 1.0, 0.72];
  const closed = options.closed ?? false;

  if (points.length < 2) {
    return { vertices: new Float32Array(0), vertexCount: 0 };
  }

  const segmentCount = closed ? points.length : points.length - 1;
  const vertexCount = segmentCount * 2;
  const vertices = new Float32Array(vertexCount * LINE_VERTEX_FLOATS);
  const invScale = 1 / scaleDiv;

  for (let i = 0; i < segmentCount; i++) {
    const p0 = points[i];
    const p1 = points[(i + 1) % points.length];

    const base0 = i * 2 * LINE_VERTEX_FLOATS;
    vertices[base0] = p0[0] * invScale;
    vertices[base0 + 1] = p0[1] * invScale;
    vertices[base0 + 2] = p0[2] * invScale;
    vertices[base0 + 3] = color[0];
    vertices[base0 + 4] = color[1];
    vertices[base0 + 5] = color[2];
    vertices[base0 + 6] = color[3];

    const base1 = (i * 2 + 1) * LINE_VERTEX_FLOATS;
    vertices[base1] = p1[0] * invScale;
    vertices[base1 + 1] = p1[1] * invScale;
    vertices[base1 + 2] = p1[2] * invScale;
    vertices[base1 + 3] = color[0];
    vertices[base1 + 4] = color[1];
    vertices[base1 + 5] = color[2];
    vertices[base1 + 6] = color[3];
  }

  return { vertices, vertexCount };
}

/**
 * Computes the exact minimum Euclidean distance in 3D from `point` to a polyline
 * formed by consecutive line segments `(polyline[i] -> polyline[i+1])`.
 */
export function distancePointToPolyline3D(
  point: readonly [number, number, number],
  polyline: readonly (readonly [number, number, number])[],
  closed = false,
): number {
  if (polyline.length === 0) return Infinity;
  if (polyline.length === 1) {
    return Math.hypot(
      point[0] - polyline[0][0],
      point[1] - polyline[0][1],
      point[2] - polyline[0][2],
    );
  }

  const segCount = closed ? polyline.length : polyline.length - 1;
  let minDist = Infinity;

  for (let i = 0; i < segCount; i++) {
    const a = polyline[i];
    const b = polyline[(i + 1) % polyline.length];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const abLenSq = abx * abx + aby * aby + abz * abz;

    let t = 0;
    if (abLenSq > 1e-30) {
      t =
        ((point[0] - a[0]) * abx +
          (point[1] - a[1]) * aby +
          (point[2] - a[2]) * abz) /
        abLenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const cx = a[0] + abx * t;
    const cy = a[1] + aby * t;
    const cz = a[2] + abz * t;
    const d = Math.hypot(point[0] - cx, point[1] - cy, point[2] - cz);
    if (d < minDist) minDist = d;
  }

  return minDist;
}

/**
 * Oversized clip-space fullscreen triangle covering [-1, 1] x [-1, 1] with
 * zero internal diagonal seam.
 */
export function createFullscreenTriangle(): FullscreenTriangleData {
  const vertices = new Float32Array([
    // clipX, clipY, u, v
    -1.0, -1.0, 0.0, 1.0,
     3.0, -1.0, 2.0, 1.0,
    -1.0,  3.0, 0.0, -1.0,
  ]);
  return { vertices, vertexCount: 3 };
}

export interface AnalyticalShadowConeMetrics {
  readonly axisUnit: readonly [number, number, number];
  readonly distSunToOccultorM: number;
  readonly umbraHalfAngleRad: number;
  readonly penumbraHalfAngleRad: number;
  readonly umbraApexLengthM: number;
  readonly targetDistanceAlongAxisM: number;
  readonly umbraRadiusAtTargetM: number;
  readonly penumbraRadiusAtTargetM: number;
}

/**
 * Computes exact physical shadow-cone geometry (umbra & penumbra) cast by a spherical
 * occultor illuminated by a spherical source, strictly using physical SI radii.
 */
export function computeAnalyticalShadowConeMetrics(
  sunPosM: readonly [number, number, number],
  sunRadiusM: number,
  occultorPosM: readonly [number, number, number],
  occultorRadiusM: number,
  targetPosM: readonly [number, number, number],
): AnalyticalShadowConeMetrics {
  const dx = occultorPosM[0] - sunPosM[0];
  const dy = occultorPosM[1] - sunPosM[1];
  const dz = occultorPosM[2] - sunPosM[2];
  const distSunToOccultorM = Math.max(Math.hypot(dx, dy, dz), 1);
  const axisUnit = normalize3(dx, dy, dz);

  const sinUmbra = Math.max(0, Math.min(1, (sunRadiusM - occultorRadiusM) / distSunToOccultorM));
  const sinPenumbra = Math.max(0, Math.min(1, (sunRadiusM + occultorRadiusM) / distSunToOccultorM));
  const umbraHalfAngleRad = Math.asin(sinUmbra);
  const penumbraHalfAngleRad = Math.asin(sinPenumbra);
  const umbraApexLengthM =
    sunRadiusM > occultorRadiusM
      ? (occultorRadiusM * distSunToOccultorM) / (sunRadiusM - occultorRadiusM)
      : distSunToOccultorM * 10;

  const tx = targetPosM[0] - occultorPosM[0];
  const ty = targetPosM[1] - occultorPosM[1];
  const tz = targetPosM[2] - occultorPosM[2];
  const targetDistanceAlongAxisM = Math.max(
    0,
    tx * axisUnit[0] + ty * axisUnit[1] + tz * axisUnit[2],
  );

  const tanUmbra = Math.tan(umbraHalfAngleRad);
  const tanPenumbra = Math.tan(penumbraHalfAngleRad);
  const umbraRadiusAtTargetM = occultorRadiusM - targetDistanceAlongAxisM * tanUmbra;
  const penumbraRadiusAtTargetM = occultorRadiusM + targetDistanceAlongAxisM * tanPenumbra;

  return {
    axisUnit,
    distSunToOccultorM,
    umbraHalfAngleRad,
    penumbraHalfAngleRad,
    umbraApexLengthM,
    targetDistanceAlongAxisM,
    umbraRadiusAtTargetM,
    penumbraRadiusAtTargetM,
  };
}

/**
 * Generates a double translucent 3D frustum mesh (inner umbra cone + outer penumbra cone)
 * anchored at the occultor center `[0, 0, 0]` and extending along `axisUnit` in local GPU units.
 */
export function createShadowConeMesh(options: ShadowConeMeshOptions): ShadowConeMeshData {
  const segs = Math.max(12, Math.min(96, Math.floor(options.segments ?? 48)));
  const invScale = 1 / (options.scaleDivisor && options.scaleDivisor > 0 ? options.scaleDivisor : 1);
  const axis = normalize3(options.axisUnit[0], options.axisUnit[1], options.axisUnit[2]);

  // Build orthonormal basis (u, v, axis)
  const hint: [number, number, number] = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = normalize3(
    axis[1] * hint[2] - axis[2] * hint[1],
    axis[2] * hint[0] - axis[0] * hint[2],
    axis[0] * hint[1] - axis[1] * hint[0],
  );
  const v: [number, number, number] = [
    axis[1] * u[2] - axis[2] * u[1],
    axis[2] * u[0] - axis[0] * u[2],
    axis[0] * u[1] - axis[1] * u[0],
  ];

  const umbraCol = options.umbraColor ?? [0.65, 0.16, 0.18, 0.42];
  const penumbraCol = options.penumbraColor ?? [0.42, 0.56, 0.88, 0.18];

  // Two open frustums: each has (segs + 1) * 2 vertices and segs * 6 indices
  const vertsPerCone = (segs + 1) * 2;
  const idxPerCone = segs * 6;
  const vertices = new Float32Array(vertsPerCone * 2 * CONE_VERTEX_FLOATS);
  const indices = new Uint32Array(idxPerCone * 2);

  const writeFrustum = (
    coneIdx: number,
    r0M: number,
    r1M: number,
    lenM: number,
    col: readonly [number, number, number, number],
  ) => {
    const r0 = Math.max(0, r0M) * invScale;
    const r1 = Math.max(0, r1M) * invScale;
    const len = Math.max(1e-4, lenM) * invScale;
    const slope = (r0 - r1) / len;
    const vOffset = coneIdx * vertsPerCone;
    const iOffset = coneIdx * idxPerCone;

    for (let i = 0; i <= segs; i++) {
      const theta = (i / segs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Radial unit direction in plane orthogonal to axis
      const rx = u[0] * cosT + v[0] * sinT;
      const ry = u[1] * cosT + v[1] * sinT;
      const rz = u[2] * cosT + v[2] * sinT;

      // Outward cone surface normal perpendicular to slant edge
      const n = normalize3(rx + axis[0] * slope, ry + axis[1] * slope, rz + axis[2] * slope);

      // Ring 0 (at occultor, distance 0)
      const b0 = (vOffset + i * 2) * CONE_VERTEX_FLOATS;
      vertices[b0] = rx * r0;
      vertices[b0 + 1] = ry * r0;
      vertices[b0 + 2] = rz * r0;
      vertices[b0 + 3] = n[0];
      vertices[b0 + 4] = n[1];
      vertices[b0 + 5] = n[2];
      vertices[b0 + 6] = col[0];
      vertices[b0 + 7] = col[1];
      vertices[b0 + 8] = col[2];
      vertices[b0 + 9] = col[3];

      // Ring 1 (at distance len along axis, faded gently at far end)
      const b1 = (vOffset + i * 2 + 1) * CONE_VERTEX_FLOATS;
      vertices[b1] = axis[0] * len + rx * r1;
      vertices[b1 + 1] = axis[1] * len + ry * r1;
      vertices[b1 + 2] = axis[2] * len + rz * r1;
      vertices[b1 + 3] = n[0];
      vertices[b1 + 4] = n[1];
      vertices[b1 + 5] = n[2];
      vertices[b1 + 6] = col[0];
      vertices[b1 + 7] = col[1];
      vertices[b1 + 8] = col[2];
      vertices[b1 + 9] = col[3] * 0.45;
    }

    for (let i = 0; i < segs; i++) {
      const a = vOffset + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      const base = iOffset + i * 6;
      indices[base] = a;
      indices[base + 1] = b;
      indices[base + 2] = c;
      indices[base + 3] = c;
      indices[base + 4] = b;
      indices[base + 5] = d;
    }
  };

  writeFrustum(0, options.occultorRadiusM, options.umbraEndRadiusM, options.drawUmbraLengthM, umbraCol);
  writeFrustum(1, options.occultorRadiusM, options.penumbraEndRadiusM, options.drawPenumbraLengthM, penumbraCol);

  return {
    vertices,
    indices,
    vertexCount: vertsPerCone * 2,
    indexCount: idxPerCone * 2,
    triangleCount: (idxPerCone * 2) / 3,
  };
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}
