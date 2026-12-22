import {crabSurveyGpu} from './crabSurveyGpu';
import { drawSouthFibres } from './dr21South';
import { fibreDetailWeight, skinLevels, skinSize, fibreLevels, fibreSize, fibreMaxLod } from './dustFibres';
import type { DustSegment } from './molecularGlobules';
import { globuleLamp, globuleFrame, globuleSize, globuleVolume } from './molecularGlobules';
import { galaxyStops, galacticBodies } from './planetFlight';
import { galacticLayers, type GalaxyView } from './galaxySky';
import { galacticGrid, galacticStrata, galaxyGridExtent } from './galaxyDisk';
import { wallSize, cloudWallMap } from './cloudWall';
import { dustPyramid } from './galacticDust';
import { cloudFilaments, cloudVolume, ridgeResolution, ridgeVariant, cloudLamp } from './ionizedGas';
import { addGalacticLights, type DiskView } from './galaxyLights';
import type { AtlasGalaxyId } from '../galaxies/atlas';
import {dustEye,galacticVector,type DustMap} from './localDust';
import {dustTextures} from './localDustGpu';
import {
  rectangleVertex,
  diskFragment,
  pointVertex,
  pointFragment,
  filamentVertex,
  filamentFragment,
  cloudVertex,
  cloudFragment,
  displayFragment,
} from './galaxyShaders';

import { program } from './glProgram';
/** Worker-local floating-point radiance buffer. Disk fields, stellar populations,
 * molecular volumes and filament mip levels are shared with the software path. */
function renderer() {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    alpha: false,
    preserveDrawingBuffer: false,
  });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  const disk = program(gl, rectangleVertex, diskFragment),
    stars = program(gl, pointVertex, pointFragment),
    filaments = program(gl, filamentVertex, filamentFragment),
    gas = program(gl, cloudVertex, cloudFragment),
    display = program(gl, rectangleVertex, displayFragment);
  const buffer = gl.createBuffer(),
    fbo = gl.createFramebuffer(),
    scene = gl.createTexture()!;
  const profiles = new Map<AtlasGalaxyId, WebGLTexture>();
  const plates = new Map<AtlasGalaxyId, WebGLTexture>();
  function texture(unit: number, target: number, tex: WebGLTexture) {
    gl!.activeTexture(gl!.TEXTURE0 + unit);
    gl!.bindTexture(target, tex);
  }
  function configure(target: number, filter: number, wrap: number) {
    gl!.texParameteri(target, gl!.TEXTURE_MIN_FILTER, filter);
    gl!.texParameteri(target, gl!.TEXTURE_MAG_FILTER, filter === gl!.NEAREST ? filter : gl!.LINEAR);
    gl!.texParameteri(target, gl!.TEXTURE_WRAP_S, wrap);
    gl!.texParameteri(target, gl!.TEXTURE_WRAP_T, wrap);
  }
  const field = gl.createTexture()!;
  texture(1, gl.TEXTURE_2D, field);
  configure(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  for (const [level, values] of dustPyramid().entries()) {
    const length = Math.sqrt(values.length);
    gl.texImage2D(gl.TEXTURE_2D, level, gl.R16F, length, length, 0, gl.RED, gl.FLOAT, values);
  }
  let volumes: WebGLTexture | null = null;
  let ridgeUploaded = false,
    coresUploaded = false;
  const ridgeMap = gl.createTexture()!;
  texture(8, gl.TEXTURE_3D, ridgeMap);
  configure(gl.TEXTURE_3D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, 1, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
  const coreMap = gl.createTexture()!;
  texture(5, gl.TEXTURE_3D, coreMap);
  configure(gl.TEXTURE_3D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, 1, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
  const fibres = gl.createTexture()!;
  texture(6, gl.TEXTURE_3D, fibres);
  configure(gl.TEXTURE_3D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, 1, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
  const skin = gl.createTexture()!;
  texture(7, gl.TEXTURE_2D, skin);
  configure(gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  let fibresUploaded = false;
  const coreAxes = new Float32Array(globuleFrame(0).axes.flat());
  function bindVolumes() {
    if (volumes) return;
    const wall = gl!.createTexture()!;
    texture(4, gl!.TEXTURE_2D, wall);
    configure(gl!.TEXTURE_2D, gl!.LINEAR, gl!.CLAMP_TO_EDGE);
    gl!.texImage2D(
      gl!.TEXTURE_2D,
      0,
      gl!.RGBA8,
      wallSize,
      wallSize,
      0,
      gl!.RGBA,
      gl!.UNSIGNED_BYTE,
      cloudWallMap(),
    );
    volumes = gl!.createTexture()!;
    texture(2, gl!.TEXTURE_3D, volumes);
    configure(gl!.TEXTURE_3D, gl!.LINEAR, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_3D, gl!.TEXTURE_WRAP_R, gl!.CLAMP_TO_EDGE);
    gl!.texStorage3D(gl!.TEXTURE_3D, 1, gl!.RGB8, 128, 128, 128);
    for (let i = 0; i < 6; i++)
      gl!.texSubImage3D(
        gl!.TEXTURE_3D,
        0,
        (i & 1) * 64,
        ((i >> 1) & 1) * 64,
        (i >> 2) * 64,
        64,
        64,
        64,
        gl!.RGB,
        gl!.UNSIGNED_BYTE,
        i === 5 ? cloudFilaments() : cloudVolume(i),
      );
  }
  function stream(values: number[], stride: number, sizes: number[], instanced: boolean) {
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(values), gl!.STREAM_DRAW);
    let offset = 0;
    sizes.forEach((n, index) => {
      gl!.enableVertexAttribArray(index);
      gl!.vertexAttribPointer(index, n, gl!.FLOAT, false, stride * 4, offset * 4);
      gl!.vertexAttribDivisor(index, instanced ? 1 : 0);
      offset += n;
    });
  }
  function stopStream(n: number) {
    for (let i = 0; i < n; i++) {
      gl!.disableVertexAttribArray(i);
      gl!.vertexAttribDivisor(i, 0);
    }
  }
  function use(p: ReturnType<typeof program>, v: GalaxyView | DiskView) {
    gl!.useProgram(p.p);
    gl!.uniform2f(p.u.size, v.width, v.height);
    if (p.u.focal) {
      gl!.uniform2f(p.u.principal, v.cx, v.cy);
      gl!.uniform1f(p.u.focal, v.focal);
      gl!.uniform3f(p.u.east, ...v.right);
      gl!.uniform3f(p.u.up, ...v.up);
      gl!.uniform3f(p.u.front, ...v.front);
    }
  }
  function points(values: number[], v: DiskView) {
    if (!values.length) return;
    use(stars, v);
    gl!.uniform1f(stars.u.pixelRatio, v.pixelRatio);
    gl!.blendFunc(gl!.ONE, gl!.ONE);
    gl!.uniform1i(stars.u.globules, 5);
    gl!.uniform1i(stars.u.fibres, 6);
    gl!.uniform1i(stars.u.skin, 7);
    stream(values, 14, [3, 3, 3, 3, 2], false);
    gl!.drawArrays(gl!.POINTS, 0, values.length / 14);
    stopStream(5);
  }
  function gasPass(values: number[], v: GalaxyView | DiskView) {
    if (!values.length) return;
    use(filaments, v);
    gl!.blendFunc(gl!.ONE, gl!.ONE);
    gl!.uniform1i(filaments.u.globules, 5);
    gl!.uniform1i(filaments.u.fibres, 6);
    gl!.uniform1i(filaments.u.skin, 7);
    gl!.uniform2f(filaments.u.principal, v.cx, v.cy);
    gl!.uniform1f(filaments.u.lens, v.focal);
    stream(values, 21, [4, 3, 3, 3, 3, 3, 2], true);
    gl!.drawArraysInstanced(gl!.TRIANGLE_STRIP, 0, 4, values.length / 21);
    stopStream(7);
  }
  let drawSurvey:ReturnType<typeof crabSurveyGpu>|undefined;
  const lamps = new Float32Array([0, 1, 2, 3, 4, ridgeVariant].flatMap((i) => [...cloudLamp(i)]));
  const dustMatrix=galacticBodies['milky-way'].basis.flatMap(axis=>galacticVector(axis));
  let survey: {map:DustMap;volumes:ReturnType<typeof dustTextures>} | undefined;
  let useBitmap = typeof canvas.transferToImageBitmap === 'function';
  let w = 0,
    h = 0;
  return (view: GalaxyView) => {
    if (gl.isContextLost()) throw new Error('Lost galaxy rendering context');
    if (w !== view.width || h !== view.height) {
      w = canvas.width = view.width;
      h = canvas.height = view.height;
      texture(0, gl.TEXTURE_2D, scene);
      configure(gl.TEXTURE_2D, gl.NEAREST, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Missing floating-point framebuffer');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (view.southFibre) {
      const instances: number[] = [];
      drawSouthFibres(new Float32Array(0), { ...view, painter: {
        gas(l, t, r, b, mx, my, mz, ux, uy, uz, color) {
          instances.push(l, t, r, b, mx, my, mz, ux, uy, uz, ...color, 0, 0, 0, 0, 0, 0, 0, 0);
        },
      } }, view.southFibre, view.isolatedSouth);
      gasPass(instances, view);
    }
    for (const { id, g, v, x0, y0, x1, y1, thickness, gain, dust, stars: starWeight } of view.southFibre ? [] : galacticLayers(view)) {
      use(disk, v);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      let plate = plates.get(id);
      if (!plate) {
        plate = gl.createTexture()!;
        texture(0, gl.TEXTURE_2D, plate);
        configure(gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
        const data = galacticGrid(id),
          side = Math.sqrt(data.length / 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, side, side, 0, gl.RGBA, gl.FLOAT, data);
        plates.set(id, plate);
      } else texture(0, gl.TEXTURE_2D, plate);
      const layers = galacticStrata(id);
      if (layers && !profiles.has(id)) {
        const tex = gl.createTexture()!;
        texture(3, gl.TEXTURE_2D, tex);
        configure(gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
        const side = Math.sqrt(layers.length / 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, side, side, 0, gl.RGBA, gl.FLOAT, layers);
        profiles.set(id, tex);
      }
      texture(3, gl.TEXTURE_2D, profiles.get(id) ?? plate);
      gl.uniform1i(disk.u.coarseDust,9);
      gl.uniform1i(disk.u.fineDust,10);
      gl.uniform1i(disk.u.surveyDust,11);
      gl.uniform1i(disk.u.extendedDust,0);
      const map=id==='milky-way'?view.medium:undefined;
      gl.uniform1i(disk.u.measuredDust,Number(!!map));
      if(map){
        if(survey?.map!==map){survey?.volumes.dispose();survey={map,volumes:dustTextures(gl,map,9)};}
        survey.volumes.bind(disk.u,dustEye(view.eye));
        gl.uniformMatrix3fv(disk.u.diskToDust,false,dustMatrix);
      }
      gl.uniform1i(disk.u.strata, 3);
      gl.uniform1i(disk.u.disk, 0);
      gl.uniform1i(disk.u.filaments, 1);
      gl.uniform4f(disk.u.bounds, x0, y0, x1, y1);
      gl.uniform3f(disk.u.eye, ...v.eye);
      gl.uniform1f(disk.u.extent, galaxyGridExtent);
      gl.uniform1f(disk.u.thickness, thickness);
      gl.uniform1i(disk.u.spiral, id === 'milky-way' ? 1 : id === 'm31' ? 2 : id === 'm33' ? 3 : 0);
      gl.uniform1f(disk.u.seed, galaxyStops.indexOf(id) * 0.677);
      gl.uniform1f(disk.u.gain, gain);
      gl.uniform1f(disk.u.detail, dust);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (starWeight <= 0.001) continue;
      const distant: number[] = [],
        nearby: number[] = [];
      // Retain depth order between each molecular volume and its emitting rim.
      const passes: { kind: 'cloud' | 'rim'; values: number[] }[] = [];
      function batch(kind: 'cloud' | 'rim') {
        const current = passes.at(-1);
        if (current?.kind === kind) return current.values;
        const values: number[] = [];
        passes.push({ kind, values });
        return values;
      }
      let starsOut = distant,
        hasRidge = false,
        hasCores = false,
        hasFibres = false;
      function appendShadow(values: number[], shadow?: DustSegment | null) {
        if (!shadow) {
          values.push(0, 0, 0, 0, 0, 0, 0, 0);
          return;
        }
        hasCores = true;
        if (shadow.fibreWeight > 0) hasFibres = true;
        values.push(...shadow.start, ...shadow.delta, shadow.weight, shadow.fibreWeight);
      }
      let surveyPass:(()=>void)|undefined;
      v.painter = {
        crab:(lens,survey,gain,band)=>{surveyPass=()=>{drawSurvey??=crabSurveyGpu(gl);drawSurvey(lens,survey,gain,band)};},
        star: (x, y, power, color, shadow) => {
          starsOut.push(x, y, power, ...color);
          appendShadow(starsOut, shadow);
        },
        cloud: (l, t, r, b, x, y, z, variant, gain, rad, visibility) => {
          if (fibreDetailWeight((rad * globuleFrame(variant).radius) / v.pixelRatio) > 0) hasFibres = true;
          if (rad / v.pixelRatio > 9) hasCores = true;
          if (variant === ridgeVariant) hasRidge = true;
          batch('cloud').push(l, t, r, b, x, y, z, variant, gain, rad, visibility);
        },
        gas: (l, t, r, b, mx, my, mz, ux, uy, uz, color, shadow) => {
          const knots = batch('rim');
          knots.push(l, t, r, b, mx, my, mz, ux, uy, uz, ...color);
          appendShadow(knots, shadow);
        },
        foreground: () => {
          starsOut = nearby;
        },
      };
      addGalacticLights(new Float32Array(0), v, g.galaxy, starWeight);
      if (hasCores && !coresUploaded) {
        texture(5, gl.TEXTURE_3D, coreMap);
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          gl.RGB8,
          globuleSize,
          globuleSize,
          globuleSize,
          0,
          gl.RGB,
          gl.UNSIGNED_BYTE,
          globuleVolume(),
        );
        coresUploaded = true;
      }
      if (hasFibres && !fibresUploaded) {
        texture(6, gl.TEXTURE_3D, fibres);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAX_LEVEL, fibreMaxLod);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        for (const [level, field] of fibreLevels(globuleLamp).entries())
          gl.texImage3D(
            gl.TEXTURE_3D,
            level,
            gl.RGB8,
            fibreSize[0] >> level,
            fibreSize[1] >> level,
            fibreSize[2] >> level,
            0,
            gl.RGB,
            gl.UNSIGNED_BYTE,
            field,
          );
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        texture(7, gl.TEXTURE_2D, skin);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, fibreMaxLod + 2);
        for (const [level, map] of skinLevels(globuleLamp).entries())
          gl.texImage2D(
            gl.TEXTURE_2D,
            level,
            gl.RGBA8,
            skinSize >> level,
            skinSize >> level,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            map,
          );
        fibresUploaded = true;
      }
      points(distant, v);
      for (const { kind, values } of passes) {
        if (kind === 'cloud') {
          bindVolumes();
          if (hasRidge && !ridgeUploaded) {
            texture(8, gl.TEXTURE_3D, ridgeMap);
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, ridgeResolution, ridgeResolution, ridgeResolution,
              0, gl.RGB, gl.UNSIGNED_BYTE, cloudVolume(6));
            ridgeUploaded = true;
          }
          use(gas, v);
          gl.uniform1i(gas.u.fibres, 6);
          gl.uniform1i(gas.u.skin, 7);
          gl.uniform1i(gas.u.globules, 5);
          gl.uniform3fv(gas.u['globuleAxes[0]'], coreAxes);
          gl.uniform1i(gas.u.clouds, 2);
          gl.uniform1i(gas.u.ridgeMap, 8);
          gl.uniform1i(gas.u.wallMap, 4);
          gl.uniform1f(gas.u.pixelRatio, v.pixelRatio);
          gl.uniform3fv(gas.u['lamps[0]'], lamps);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          stream(values, 11, [4, 3, 4], true);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, values.length / 11);
          stopStream(3);
        } else {
          gasPass(values, v);
        }
      }
      surveyPass?.();
      points(nearby, v);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    texture(0, gl.TEXTURE_2D, scene);
    use(display, view);
    gl.uniform4f(display.u.bounds, 0, 0, w, h);
    gl.uniform1i(display.u.scene, 0);
    gl.uniform1f(display.u.exposure,view.skyExposure ?? 1);
    gl.uniform1i(display.u.bitmapOutput, Number(useBitmap));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw new Error('Could not render the galaxy framebuffer');
    if (useBitmap) {
      try {
        return canvas.transferToImageBitmap();
      } catch {
        useBitmap = false;
        gl.uniform1i(display.u.bitmapOutput, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw new Error('Could not read the galaxy framebuffer');
    return pixels.buffer;
  };
}
let draw: ReturnType<typeof renderer> | undefined;
export function acceleratedGalaxy(view: GalaxyView) {
  try {
    if (draw === undefined) draw = renderer();
    return draw?.(view) ?? null;
  } catch (error) {
    console.warn('Galaxy rendering switched to the software path.', error);
    draw = null;
    return null;
  }
}
