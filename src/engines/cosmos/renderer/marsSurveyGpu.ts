import { program } from './glProgram';
import { surveyMesh, surveyGrid, surveyTiles, type SurveyCamera, type SurveyPose } from './marsSurvey';
import type { TerrainPatch } from './surveyTerrain';
import type { SolarSlopes } from './solarTerrain';
import heightField from './mars-mola-height.json';

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in float height;
uniform vec3 eye,forward,east,vertical;
uniform vec2 lens;
out vec3 groundPos, groundNormal;
out float heightKm;
void main(){
  vec3 local=position-eye;
  float z=dot(local,forward);
  gl_Position=vec4(dot(local,east)*lens.x,dot(local,vertical)*lens.y,z*1.0001-.24,z);
  groundPos=position; groundNormal=normal; heightKm=height;
}`;
const skyVertex = `#version 300 es
out vec2 screen;
void main(){ screen=vec2(gl_VertexID & 1,gl_VertexID >> 1)*2.-1.; gl_Position=vec4(screen,0.,1.); }`;
const air = `
vec3 sky(vec3 ray){
  float elevation=dot(ray,up), daylight=smoothstep(-.15,.16,dot(sun,up));
  float dust=exp(-max(0.,elevation)*4.5)*exp(-altitude/32.);
  vec3 night=vec3(.011,.018,.037);
  vec3 light=mix(vec3(.14,.15,.19)*exp(-altitude/48.),vec3(.79,.56,.41),dust);
  float angle=clamp(dot(ray,sun),-1.,1.);
  light+=vec3(.22,.30,.39)*exp(-65.*(1.-angle));
  light=mix(light,vec3(1.,.97,.90),smoothstep(.99998,.999996,angle));
  return mix(night,light,daylight);
}`;
const skyFragment =
  `#version 300 es
precision highp float;
in vec2 screen;
uniform vec2 lens;
uniform vec3 forward,east,vertical,up,sun;
uniform float altitude;
out vec4 colour;
` +
  air +
  `
void main(){colour=vec4(sky(normalize(forward+east*screen.x/lens.x+vertical*screen.y/lens.y)),1.);}
`;
const fragment =
  `#version 300 es
precision highp float;
in vec3 groundPos,groundNormal;
in float heightKm;
uniform vec3 eye,sun,up;
uniform float altitude;
uniform sampler2D heights, localHeights, surfaceColour;
uniform bool measuredColour;
uniform vec3 region;
uniform bool drawingDetail;
out vec4 colour;
` +
  air +
  `
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
}
float groundRadius(vec3 unit){
  float ellipsoid=inversesqrt((1.-unit.z*unit.z)/(3396.2*3396.2)+unit.z*unit.z/(3376.2*3376.2));
  vec2 uv=vec2(.5+atan(unit.y,unit.x)/6.2831853,.5-asin(clamp(unit.z,-1.,1.))/3.14159265);
  vec2 local=(vec2((uv.x-.5)*360.,(.5-uv.y)*180.)-region.xy)/max(1.,region.z);
  float edge=min(min(local.x,1.-local.x),min(local.y,1.-local.y))*region.z;
  float base=(textureLod(heights,uv,0.).r*255.*128.-8192.)/1000.;
  if(edge>0.){
    vec2 sampleHeight=textureLod(localHeights,vec2(local.x,1.-local.y),0.).rg;
    float detail=(dot(sampleHeight,vec2(65280.,255.))-32768.)*.001;
    base=mix(base,detail,smoothstep(0.,.5,edge));
  }
  return ellipsoid+base;
}
void main(){
  vec3 p=groundPos, normal=normalize(groundNormal), unit=normalize(p);
  vec2 ll=degrees(vec2(atan(unit.y,unit.x),asin(unit.z)));
  vec2 relative=ll-region.xy;
  if(!drawingDetail && region.z>0. && min(relative.x,relative.y)>.002 && max(relative.x,relative.y)<region.z-.002)discard;
  float sunUp=dot(unit,sun), visibility=1.;
  if(sunUp>-.04 && sunUp<.45){
    // The shadow ray samples the same MOLA field used for the triangulated surface.
    for(int i=1;i<=12;i++){
      float t=float(i*i)*1.4+4.;
      vec3 samplePos=p+t*sun;
      float clearance=length(samplePos)-groundRadius(normalize(samplePos));
      visibility=min(visibility,smoothstep(-.16,.22,clearance+.22));
    }
  }
  float broad=noise(p*.019),fine=noise(p*.092),dust=noise(p*.005);
  vec3 base=mix(vec3(.40,.24,.155),vec3(.81,.52,.34),clamp(.27+.50*broad+.20*dust+heightKm*.01,0.,1.));
  float slope=length(cross(normal,unit));
  base=mix(base,vec3(.37,.245,.195),clamp(slope*2.7,0.,.72))*(.90+.19*fine);
  // Procedural regolith, wind streaks and exposed strata below the DEM resolution.
  float relief=noise(p*.58)*.50+noise(p*1.35)*.28+noise(p*3.6)*.15+noise(p*8.)*.07;
  float layers=.5+.5*sin(heightKm*9.+3.*noise(p*.32)+11.*fine+8.*dust);
  base*=.75+.49*relief+.12*fine;
  base=mix(base,vec3(.57,.39,.27)*(.86+.14*layers),smoothstep(.06,.45,slope)*.48);
  if(measuredColour){
    vec2 uv=vec2(.5+ll.x/360.,.5-ll.y/180.);
    vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=round(dx.x);dy.x-=round(dy.x);
    base=textureGrad(surfaceColour,uv,dx,dy).rgb;
    base*=1.+.12*(relief-.5)+smoothstep(.06,.45,slope)*.07*(layers-.5);
  }
  float daylight=smoothstep(-.13,.12,sunUp);
  vec3 terrain=base*sqrt(vec3(.012)+daylight*vec3(.21,.18,.15)+max(0.,dot(normal,sun))*visibility*1.85);
  vec3 delta=p-eye, ray=normalize(delta);
  // Mean density along a straight ray through an exponential dust profile.
  float dh=(altitude-heightKm)/11.1;
  float density=abs(dh)<.001 ? exp(-heightKm/11.1) : (exp(-heightKm/11.1)-exp(-altitude/11.1))/dh;
  float haze=1.-exp(-.0027*length(delta)*density);
  colour=vec4(mix(terrain,sky(ray),min(.90,haze)),1.);
}`;
export function surveyGpu(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) return null;
  const terrain = program(gl, vertex, fragment),
    background = program(gl, skyVertex, skyFragment);
  const field = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, field);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R8,
    heightField.width,
    heightField.height,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    Uint8Array.from(atob(heightField.bytes), (c) => c.charCodeAt(0)),
  );
  const localField = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, localField);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(2));
  const colourField = gl.createTexture();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, colourField);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
  const maxWidth = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  let currentColour: SolarSlopes['colour'];
  function tileMesh({ vertices, indices }: ReturnType<typeof surveyMesh>) {
    const vao = gl!.createVertexArray(),
      vertexBuffer = gl!.createBuffer(),
      indexBuffer = gl!.createBuffer();
    gl!.bindVertexArray(vao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, vertexBuffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, vertices, gl!.STATIC_DRAW);
    [3, 3, 1].forEach((size, i) => {
      gl!.enableVertexAttribArray(i);
      gl!.vertexAttribPointer(i, size, gl!.FLOAT, false, 28, i * 12);
    });
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, indices, gl!.STATIC_DRAW);
    return { vao, vertexBuffer, indexBuffer, count: indices.length };
  }
  const meshes = new Map<number, ReturnType<typeof tileMesh>>();
  function remove(tile: number) {
    const mesh = meshes.get(tile)!;
    gl!.deleteVertexArray(mesh.vao);
    gl!.deleteBuffer(mesh.vertexBuffer);
    gl!.deleteBuffer(mesh.indexBuffer);
    meshes.delete(tile);
  }
  let active: TerrainPatch | null = null;
  return {
    draw(pose: SurveyPose, camera: SurveyCamera, detail: TerrainPatch | null = null, colour?: SolarSlopes['colour']) {
      if(colour && currentColour !== colour){
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, colourField);
        const {width,height,rgb} = colour;
        let data = new Uint8Array(rgb.buffer,rgb.byteOffset,rgb.byteLength);
        const step = width > maxWidth ? 2 : 1;
        if(step === 2){
          const half = new Uint8Array(width*height*3/4);
          for(let y=0;y<height/2;y++)for(let x=0;x<width/2;x++)for(let k=0;k<3;k++){
            const i=(2*y*width+2*x)*3+k;
            half[(y*width/2+x)*3+k]=Math.round((data[i]+data[i+3]+data[i+width*3]+data[i+width*3+3])/4);
          }
          data=half;
        }
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB8,width/step,height/step,0,gl.RGB,gl.UNSIGNED_BYTE,data);
        gl.generateMipmap(gl.TEXTURE_2D);
        currentColour=colour;
      }
      if (active !== detail) {
        for (const key of meshes.keys()) if (key < 0) remove(key);
        if (detail) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, localField);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RG8,
            detail.size,
            detail.size,
            0,
            gl.RG,
            gl.UNSIGNED_BYTE,
            detail.bytes,
          );
        }
        active = detail;
      }
      const h = canvas.height,
        w = canvas.width;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      for (const pass of [background, terrain]) {
        gl.useProgram(pass.p);
        const { u } = pass;
        gl.uniform3fv(u.forward, camera.forward);
        gl.uniform3fv(u.east, camera.right);
        gl.uniform3fv(u.vertical, camera.vertical);
        gl.uniform3fv(u.up, camera.up);
        gl.uniform3fv(u.sun, camera.sun);
        gl.uniform2f(u.lens, (1.58 * h) / w, 1.58);
        gl.uniform1f(u.altitude, camera.altitudeDatum);
        if (pass === background) {
          gl.bindVertexArray(null);
          gl.disable(gl.DEPTH_TEST);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        } else {
          gl.enable(gl.DEPTH_TEST);
          gl.uniform3fv(u.eye, camera.eye);
          gl.uniform1i(u.heights, 0);
          gl.uniform3f(u.region, detail?.west ?? 0, detail?.south ?? 0, detail?.span ?? 0);
          gl.uniform1i(u.localHeights, 1);
          gl.uniform1i(u.surfaceColour, 2);
          gl.uniform1i(u.measuredColour, colour ? 1 : 0);
          gl.uniform1i(u.drawingDetail, 0);
          const tiles = surveyTiles(pose);
          for (const tile of meshes.keys()) if (tile >= 0 && !tiles.includes(tile)) remove(tile);
          for (const tile of tiles) {
            let mesh = meshes.get(tile);
            if (!mesh) {
              mesh = tileMesh(surveyMesh(tile, 0.5));
              meshes.set(tile, mesh);
            }
            gl.bindVertexArray(mesh.vao);
            gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
          }
          if (detail && Math.abs(pose.lat - detail.south - 6) < 45 && Math.abs(pose.lon - detail.west - 6) < 60) {
            gl.uniform1i(u.drawingDetail, 1);
            for (let block = 0; block < 4; block++) {
              const key = -1 - block;
              let mesh = meshes.get(key);
              if (!mesh) {
                mesh = tileMesh(
                  surveyGrid(
                    detail.west + 6 * (block % 2),
                    detail.south + 6 * Math.floor(block / 2),
                    6,
                    1 / 32,
                    detail,
                  ),
                );
                meshes.set(key, mesh);
              }
              gl.bindVertexArray(mesh.vao);
              gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
            }
          }
        }
      }
    },
    dispose() {
      for (const tile of meshes.keys()) remove(tile);
      gl.deleteTexture(field);
      gl.deleteTexture(localField);
      gl.deleteTexture(colourField);
      gl.deleteProgram(terrain.p);
      gl.deleteProgram(background.p);
    },
  };
}
