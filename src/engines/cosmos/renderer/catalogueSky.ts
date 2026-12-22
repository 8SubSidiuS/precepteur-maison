import { belowCatalogueThreshold } from './catalogueVisibility';
import { dustEye, galacticVector, type DustMap } from './localDust';
import { dustGLSL, dustTextures } from './localDustGpu';
import { catalogueMagnitude, angularSkyWeight, faintSkyHorizonLy } from './flightPhotometry';
import { program } from './glProgram';
import { auPerLightYear, type FlightCamera } from './planetFlight';
import { norm3, scale3 } from '../physics/ephemeris';

// The faint catalogue lives in one static vertex buffer. Each draw projects
// physical sightlines from the current eye and applies inverse-square dimming.
const vertex = `#version 300 es
precision highp float;
${dustGLSL}
uniform bool useDust;
uniform mat3 toGalactic;
layout(location=2) in float solarTau;
layout(location=0) in vec4 astrometry;
layout(location=1) in vec2 photometry;
uniform vec3 eye, rightAxis, upAxis, frontAxis;
uniform vec2 size, principal;
uniform float focal, dpr, limitingMag, fade;
uniform int selectedRow,modelRow;
out vec3 tint;
out float brightness;
void main(){
  vec3 sight = astrometry.xyz - eye * astrometry.w;
  float depth = -dot(sight, frontAxis);
  float mag = photometry.x * 0.01 + 2.5 * log2(max(dot(sight,sight), 1e-12)) / log2(10.);
  float deltaTau=0.;
  if(useDust && astrometry.w>0. && depth>0. && mag <= limitingMag+1.5+.001086*extinctionRGB.g*solarTau){
    vec2 px=principal + focal*vec2(dot(sight,rightAxis),-dot(sight,upAxis))/depth;
    if(all(greaterThanEqual(px,vec2(-5.))) && all(lessThanEqual(px,size+5.))){
      vec3 ray=toGalactic*sight;
      float distancePc=length(ray)/(3.261563777*astrometry.w);
      float tau=dustTrace(dustEyePc,normalize(ray),distancePc,false).a;
      deltaTau=tau-.001*solarTau;mag+=1.085736*extinctionRGB.g*deltaTau;
    }
  }
  if(gl_VertexID == selectedRow || gl_VertexID == modelRow || depth <= 0. || mag > limitingMag + 1.5){
    gl_Position=vec4(2.,2.,0.,1.); gl_PointSize=1.; brightness=0.; tint=vec3(0.); return;
  }
  vec2 p = principal + focal * vec2(dot(sight,rightAxis), -dot(sight,upAxis)) / depth;
  gl_Position = vec4((p/size*2.-1.)*vec2(1.,-1.),0.,1.);
  float flux = exp2(-1.32877*(mag-limitingMag));
  brightness = (astrometry.w>0. ? 1. : fade) * min(1.,0.18*sqrt(flux)) * (1.-smoothstep(limitingMag,limitingMag+1.5,mag));
  gl_PointSize = dpr * clamp(1.5 + 0.32*sqrt(flux),1.5,9.);
  float bv = photometry.y*0.001;
  float blue = 1.-smoothstep(-0.35,0.55,bv), red = smoothstep(0.55,2.,bv);
  tint = bv < -10. ? vec3(1.) : vec3(1.-0.3*blue,1.-0.10*blue-0.26*red,1.-0.54*red);
  tint*=exp(-.5*deltaTau*(extinctionRGB-extinctionRGB.g));
}`;
const fragment = `#version 300 es
precision mediump float;
in vec3 tint;
in float brightness;
out vec4 outColour;
void main(){
  vec2 p=2.*gl_PointCoord-1.;
  float r=dot(p,p);
  float light=brightness*exp(-3.5*r)*(1.-smoothstep(.7,1.,r));
  outColour=vec4(tint*light,light);
}`;

export function catalogueContext(canvas: HTMLCanvasElement) {
  return canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
  });
}

export function catalogueSky(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, bytes: ArrayBuffer) {
  const header = new DataView(bytes);
  if (bytes.byteLength < 8 || header.getUint32(0) !== 0x48495031) throw new Error('Catalogue inconnu');
  const count = header.getUint32(4, true);
  if (!count || bytes.byteLength !== 8 + count * 20) throw new Error('Catalogue incomplet');
  const { p, u } = program(gl, vertex, fragment);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bytes, 8), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.SHORT, false, 20, 16);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let previousDust: DustMap | undefined;
  let volumes: ReturnType<typeof dustTextures> | undefined;
  const columns = gl.createBuffer();
  const matrix = [...galacticVector([1, 0, 0]), ...galacticVector([0, 1, 0]), ...galacticVector([0, 0, 1])];
  return {
    draw(
      camera: FlightCamera,
      w: number,
      h: number,
      exposure: boolean | number,
      selectedRow = -1,
      dust?: DustMap,
      modelRow=-1,
    ) {
      if (gl.isContextLost()) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2300000 / (w * h)));
      const width = Math.max(1, Math.round(w * dpr)),
        height = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const eye = scale3(camera.eye, 1 / auPerLightYear);
      const range = norm3(eye),
        fade = angularSkyWeight(range);
      if (range > faintSkyHorizonLy * Math.max(1, 10 ** (0.2 * (catalogueMagnitude(exposure)-10)))) return;
      gl.useProgram(p);
      const observer = dustEye(camera.eye),
        useDust = !!dust && dust.solarTau.length === count && Math.hypot(...observer) > 0.025;
      canvas.dataset.extinction = useDust ? 'active' : 'inactive';
      canvas.dataset.stars = String(count);
      if (belowCatalogueThreshold(bytes,range,catalogueMagnitude(exposure),useDust)) return;
      if (useDust && dust) {
        if (!volumes || previousDust!==dust) {
          volumes?.dispose();
          previousDust=dust;
          volumes = dustTextures(gl, dust);
          gl.bindBuffer(gl.ARRAY_BUFFER, columns);
          gl.bufferData(gl.ARRAY_BUFFER, dust.solarTau, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 1, gl.UNSIGNED_SHORT, false, 0, 0);
        }
        volumes.bind(u, observer);
        gl.uniformMatrix3fv(u.toGalactic, false, matrix);
      }
      gl.uniform1i(u.useDust, Number(useDust));
      gl.uniform3fv(u.eye, eye);
      gl.uniform3fv(u.rightAxis, camera.right);
      gl.uniform3fv(u.upAxis, camera.up);
      gl.uniform3fv(u.frontAxis, camera.front);
      gl.uniform2f(u.size, w, h);
      gl.uniform2f(u.principal, camera.cx, camera.cy);
      gl.uniform1f(u.focal, camera.focal);
      gl.uniform1f(u.dpr, dpr);
      gl.uniform1f(u.limitingMag, catalogueMagnitude(exposure));
      gl.uniform1i(u.selectedRow, selectedRow);
      gl.uniform1i(u.modelRow, modelRow);
      gl.uniform1f(u.fade, fade);
      gl.drawArrays(gl.POINTS, 0, count);
    },
    dispose() {
      volumes?.dispose();
      gl.deleteBuffer(columns);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(p);
    },
  };
}
