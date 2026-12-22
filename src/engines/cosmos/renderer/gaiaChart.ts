import type { Vec3 } from '../types';
import { program } from './glProgram';
import { type GaiaNeighbours } from './gaiaNeighbours';

export function chartCamera(width: number, height: number, radius: number, yaw: number, pitch: number) {
  const right: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0];
  const up: Vec3 = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch)];
  const front: Vec3 = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const scale = (Math.min(width, height) * 0.44) / radius;
  return { right, up, front, width, height, radius, scale };
}
export type ChartCamera = ReturnType<typeof chartCamera>;
export function projectChart(x: number, y: number, z: number, v: ChartCamera) {
  const depth = (x * v.front[0] + y * v.front[1] + z * v.front[2]) / v.radius;
  const k = v.scale / (1 - depth * 0.16);
  return [
    v.width * 0.5 + k * (x * v.right[0] + y * v.right[1]),
    v.height * 0.5 - k * (x * v.up[0] + y * v.up[1] + z * v.up[2]),
    depth,
  ] as const;
}
export function chartPoints(data: GaiaNeighbours, day: number) {
  const points = new Float32Array(data.count * 5);
  for (let i = 0; i < data.count; i++) {
    const p = data.position(i, day),
      o = i * 5;
    points[o] = p[0];
    points[o + 1] = p[1];
    points[o + 2] = p[2];
    points[o + 3] = data.magnitude(i);
    points[o + 4] = data.colour(i) ?? 1.1;
  }
  return points;
}
export function pickChart(points: Float32Array, count: number, camera: ChartCamera, x: number, y: number) {
  let best = -1,
    score = 13 * 13;
  for (let i = 0; i < count; i++) {
    const o = i * 5,
      [px, py, z] = projectChart(points[o], points[o + 1], points[o + 2], camera);
    const d = (px - x) ** 2 + (py - y) ** 2 - 0.15 * z;
    if (d < score) {
      score = d;
      best = i;
    }
  }
  return best;
}
export function chartGpu(canvas: HTMLCanvasElement, points: Float32Array) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
  if (!gl || gl.isContextLost()) return null;
  const { p, u } = program(
    gl,
    `#version 300 es
  precision highp float;
  layout(location=0) in vec3 position;layout(location=1) in vec2 phot;
  uniform vec3 rightAxis,upAxis,frontAxis;uniform vec2 viewport;
  uniform float radius,scale,dpr,sparse;
  out vec3 tint;out float light;
  void main(){
    float depth=dot(position,frontAxis)/radius;
    vec2 pos=vec2(dot(position,rightAxis),dot(position,upAxis))*scale/(1.-.16*depth);
    gl_Position=vec4(pos*2./viewport,0.,1.);
    float luminosity=clamp((18.-phot.x)/14.,0.,1.);
    gl_PointSize=dpr*mix(1.25,2.8+luminosity*2.,sparse);
    tint=mix(vec3(.61,.79,1.),vec3(1.,.63,.38),smoothstep(.2,3.4,phot.y));
    light=(.55+.45*luminosity)*(.72+.28*depth)*mix(.65,1.,sparse);
  }`,
    `#version 300 es
  precision mediump float;in vec3 tint;in float light;out vec4 colour;
  void main(){vec2 p=2.*gl_PointCoord-1.;float alpha=light*exp(-2.6*dot(p,p));
    colour=vec4(tint*alpha,alpha);}`,
  );
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(v: ChartCamera, count: number, dpr: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p);
      gl.uniform3fv(u.rightAxis, v.right);
      gl.uniform3fv(u.upAxis, v.up);
      gl.uniform3fv(u.frontAxis, v.front);
      gl.uniform2f(u.viewport, v.width, v.height);
      gl.uniform1f(u.radius, v.radius);
      gl.uniform1f(u.scale, v.scale);
      gl.uniform1f(u.dpr, dpr);
      gl.uniform1f(u.sparse, Math.min(1, 500 / count));
      gl.drawArrays(gl.POINTS, 0, count);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteProgram(p);
    },
  };
}
export function chartSoftware(
  ctx: CanvasRenderingContext2D,
  points: Float32Array,
  count: number,
  v: ChartCamera,
) {
  const w = ctx.canvas.width,
    h = ctx.canvas.height,
    image = ctx.createImageData(w, h),
    pix = image.data;
  const sparse = Math.min(1, 500 / count),
    dpr = w / v.width;
  for (let i = 0; i < count; i++) {
    const o = i * 5,
      [x, y, depth] = projectChart(points[o], points[o + 1], points[o + 2], v);
    const cx = Math.round(x * dpr),
      cy = Math.round(y * dpr),
      warm = Math.min(1, Math.max(0, (points[o + 4] - 0.2) / 3.2));
    const gain = Math.min(1, Math.max(0.35, (22 - points[o + 3]) / 16)) * (0.8 + 0.2 * depth);
    const span = sparse > 0.2 ? Math.ceil(2 * dpr) : 0;
    for (let dy = -span; dy <= span; dy++)
      for (let dx = -span; dx <= span; dx++) {
        if (cx + dx < 0 || cy + dy < 0 || cx + dx >= w || cy + dy >= h) continue;
        const k = 4 * ((cy + dy) * w + cx + dx),
          a = gain * Math.exp(-(dx * dx + dy * dy) / (1.4 * dpr * dpr));
        pix[k] = Math.max(pix[k], 165 + 90 * warm);
        pix[k + 1] = Math.max(pix[k + 1], 210 - 47 * warm);
        pix[k + 2] = Math.max(pix[k + 2], 255 - 140 * warm);
        pix[k + 3] = Math.min(255, pix[k + 3] + 210 * a);
      }
  }
  ctx.putImageData(image, 0, 0);
}
