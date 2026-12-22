import { surveyMesh, surveyGrid, surveyTiles, type SurveyCamera, type SurveyPose } from './marsSurvey';
import type { TerrainPatch } from './surveyTerrain';
import { sampleMaterial } from './planetMaterial';
import type { SolarSlopes } from './solarTerrain';
import { dot3 } from '../physics/ephemeris';

// Compact painter for devices without WebGL. It projects the same measured
// heights and camera as the GPU, using coarser triangles and diffuse lighting.
export function surveySoftware(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const meshes = new Map<number, ReturnType<typeof surveyMesh>>();
  let active: TerrainPatch | null = null;
  return {
    draw(pose: SurveyPose, cam: SurveyCamera, detail: TerrainPatch | null = null, colour?: SolarSlopes['colour']) {
      const base = new Float32Array([185,116,78]);
      if (active !== detail) {
        meshes.delete(-1);
        active = detail;
      }
      const w = canvas.width,
        h = canvas.height,
        f = 0.79 * h;
      const day = Math.max(0.04, Math.min(1, (dot3(cam.up, cam.sun) + 0.13) / 0.22));
      const rgb = (r: number, g: number, b: number) =>
        'rgb(' + [r, g, b].map((c) => Math.round(c * day)).join(',') + ')';
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.85);
      sky.addColorStop(0, rgb(52, 56, 65));
      sky.addColorStop(1, rgb(174, 124, 91));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      const tris: { z: number; points: number[]; fill: string }[] = [];
      const tiles = surveyTiles(pose);
      if (detail && Math.abs(detail.west + 6 - pose.lon) < 60 && Math.abs(detail.south + 6 - pose.lat) < 45)
        tiles.push(-1);
      for (const id of meshes.keys()) if (!tiles.includes(id)) meshes.delete(id);
      for (const tile of tiles) {
        let mesh = meshes.get(tile);
        if (!mesh) {
          mesh =
            tile < 0 && detail
              ? surveyGrid(detail.west, detail.south, detail.span, 0.125, detail)
              : surveyMesh(tile, 1);
          meshes.set(tile, mesh);
        }
        const { vertices, indices } = mesh;
        const projected = new Float32Array((vertices.length / 7) * 4);
        for (let i = 0; i < vertices.length / 7; i++) {
          const j = i * 7,
            k = i * 4;
          const delta: [number, number, number] = [
            vertices[j] - cam.eye[0],
            vertices[j + 1] - cam.eye[1],
            vertices[j + 2] - cam.eye[2],
          ];
          const z = dot3(delta, cam.forward);
          projected[k] = w / 2 + (f * dot3(delta, cam.right)) / z;
          projected[k + 1] = h / 2 - (f * dot3(delta, cam.vertical)) / z;
          projected[k + 2] = z;
          projected[k + 3] = Math.max(
            0,
            vertices[j + 3] * cam.sun[0] + vertices[j + 4] * cam.sun[1] + vertices[j + 5] * cam.sun[2],
          );
        }
        for (let i = 0; i < indices.length; i += 3) {
          if (tile >= 0 && detail) {
            const cell = indices[i],
              lon = -180 + (tile % 12) * 30 + (cell % 31),
              lat = -90 + Math.floor(tile / 12) * 30 + Math.floor(cell / 31);
            if (lon > detail.west && lon < detail.west + 12 && lat > detail.south && lat < detail.south + 12)
              continue;
          }
          const a = 4 * indices[i],
            b = 4 * indices[i + 1],
            c = 4 * indices[i + 2];
          if (Math.min(projected[a + 2], projected[b + 2], projected[c + 2]) < 0.12) continue;
          const x = [projected[a], projected[b], projected[c]],
            y = [projected[a + 1], projected[b + 1], projected[c + 1]];
          if (Math.max(...x) < 0 || Math.min(...x) > w || Math.max(...y) < 0 || Math.min(...y) > h) continue;
          const z = (projected[a + 2] + projected[b + 2] + projected[c + 2]) / 3;
          const shade = Math.sqrt(0.13 + 0.48 * (projected[a + 3] + projected[b + 3] + projected[c + 3]));
          const mist = Math.min(0.77, 1 - Math.exp(-z / 680));
          if(colour){
            const i0=7*indices[i], i1=7*indices[i+1], i2=7*indices[i+2];
            const x=vertices[i0]+vertices[i1]+vertices[i2], y=vertices[i0+1]+vertices[i1+1]+vertices[i2+1];
            const z=vertices[i0+2]+vertices[i1+2]+vertices[i2+2];
            sampleMaterial(colour,x,y,z/Math.hypot(x,y,z),base);
          }
          const fill = rgb(
            base[0] * shade * (1 - mist) + 159 * mist,
            base[1] * shade * (1 - mist) + 117 * mist,
            base[2] * shade * (1 - mist) + 90 * mist,
          );
          tris.push({ z, points: [x[0], y[0], x[1], y[1], x[2], y[2]], fill });
        }
      }
      tris.sort((a, b) => b.z - a.z);
      for (const { points: p, fill } of tris) {
        ctx.fillStyle = ctx.strokeStyle = fill;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(p[2], p[3]);
        ctx.lineTo(p[4], p[5]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    },
    dispose() {
      meshes.clear();
    },
  };
}
