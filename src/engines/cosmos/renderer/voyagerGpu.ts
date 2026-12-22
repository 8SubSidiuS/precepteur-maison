import { grainVolume } from './regolith';
import { program } from './glProgram';
import { probeVertexStride, shadowSize, type ProbeMesh, type ProbeShadow } from './voyagerMesh';
import type { ProbeLens } from './voyagerView';

export function voyagerGpu(canvas: HTMLCanvasElement, mesh: ProbeMesh) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    depth: true,
    antialias: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const { p, u } = program(
    gl,
    `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec3 colour;
  layout(location=3) in vec2 material;
  layout(location=4) in vec3 lightSpace;
  layout(location=5) in vec2 lampVisibility;
  out vec2 lamps;
  uniform vec3 eye, rightAxis, upAxis, front;
  uniform vec4 lens;
  uniform float nearPlane;
  out vec3 local,n,base,shadowCoord;
  out vec2 surface;
  void main(){
    vec3 delta=position-eye;
    float z=-dot(delta,front);
    gl_Position=vec4(dot(rightAxis,delta)*lens.x+lens.z*z,dot(upAxis,delta)*lens.y+lens.w*z,z-2.*nearPlane,z);
    lamps=lampVisibility; local=position; n=normal; base=colour; surface=material; shadowCoord=lightSpace;
  }`,
    `#version 300 es
  precision highp float;
  in vec3 local,n,base,shadowCoord;
  in vec2 surface,lamps;
  uniform vec3 sun,eye;
  uniform int webb, inspectionLight, ice, pits;
  uniform highp sampler3D grain;
  uniform highp sampler2D shadowMap;
  out vec4 result;
  float visible(ivec2 at,float h){
    ivec2 size=textureSize(shadowMap,0);
    if(any(lessThan(at,ivec2(0))) || any(greaterThanEqual(at,size)))return 1.;
    return step(texelFetch(shadowMap,at,0).r,h);
  }
  // Local material only. Seeded cells intersect the radial direction on a
  // sphere, giving zoom-stable, seam-free bowls without altering the mesh.
  vec4 porousIce(vec3 p,float weather){
    vec3 tile=floor(p);
    vec4 delta=vec4(0.);
    for(int j=0;j<8;j++){
      ivec3 cell=ivec3(tile)+ivec3(j&1,(j>>1)&1,j>>2);
      vec4 seed=texelFetch(grain,cell & ivec3(31),0);
      vec3 d=p-vec3(cell)-.84*(fract(seed.gba*vec3(12.37,7.77,17.35))-.5);
      float r=.15+.32*seed.r;
      float rho=dot(d,d)/(r*r);
      if(rho<1.6){
        float u=sqrt(rho)+weather;
        float wall=smoothstep(.04,.8,u)*(1.-smoothstep(.76,1.,u));
        float rim=smoothstep(.84,1.,u)*(1.-smoothstep(1.,1.24,u));
        delta.xyz+=(rim*.44-wall)*d/r;
        delta.w+=.17*rim-.72*(1.-smoothstep(.18,.95,u));
      }
    }
    return delta;
  }
  void main(){
    vec3 view=normalize(eye-local),N=normalize(n);
    // Foil tension and the approximately six-foot rip-stop grid described by Goddard.
    // The geometric macro folds and five separated sheets remain in the flight mesh.
    if(webb==1 && surface.x>.84 && surface.x<.91){
      vec2 q=local.xz, footprint=fwidth(q);
      vec2 phase=q/1.83;
      vec2 seam=(fract(phase+.5)-.5)*1.83;
      vec2 sharp=1.-smoothstep(vec2(.003),vec2(.025)+footprint,abs(seam));
      float band=1.-smoothstep(.025,.15,max(footprint.x,footprint.y));
      vec2 folds=vec2(sin(27.*q.x+7.*q.y+2.*sin(1.3*q.y)),sin(33.*q.y-8.*q.x+1.7*sin(q.x)));
      vec2 slope=band*(.07*folds+.10*sharp*sign(seam))*N.y;
      N=normalize(N+vec3(slope.x,0.,slope.y));
    }
    if(dot(N,view)<0.)N=-N;
    vec3 colour=base;
    if(webb==1 && surface.x>.88 && surface.x<.90 && N.y>0.)colour*=vec3(.68,.32,.46);
    if(ice==1) {
      // Object-fixed, mip-filtered ice. The PDS silhouette never changes.
      vec4 coarse=texture(grain,local*.17)-.5;
      vec4 medium=texture(grain,local.yzx*.72)-.5;
      vec4 fine=texture(grain,local.zxy*3.1)-.5;
      vec4 frost=texture(grain,local*12.7)-.5;
      if(pits>0){
        vec3 sphere=normalize(local);
        float footprint=max(length(dFdx(sphere)),length(dFdy(sphere)));
        vec4 bowls=porousIce(sphere*13.7+.13*coarse.gba,.22*medium.r+.075*fine.r);
        if(pits==2){
          bowls+=.76*(1.-smoothstep(.006,.017,footprint))*porousIce(sphere*36.2+.22*medium.gba,.18*fine.r+.09*frost.r);
          bowls+=.50*(1.-smoothstep(.002,.006,footprint))*porousIce(sphere*100.+.18*fine.gba,.16*frost.r);
        }
        N=normalize(N+1.38*(bowls.xyz-dot(bowls.xyz,sphere)*sphere));
        colour*=max(.08,1.+bowls.w);
      }
      N=normalize(N-.23*coarse.gba-.26*medium.agb-.24*fine.bag-.19*frost.gba);
      colour*=1.+dot(vec4(.22,.24,.21,.17),vec4(coarse.r,medium.r,fine.r,frost.r));
    }
    vec3 halfVector=normalize(view+sun);
    float nl=max(0.,dot(N,sun)),nv=max(.001,dot(N,view)),nh=max(0.,dot(N,halfVector));
    float lh=max(0.,dot(sun,halfVector)),a2=pow(surface.y,4.);
    float D=a2/(3.141593*pow(nh*nh*(a2-1.)+1.,2.));
    float V=.5/max(.0001,nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl));
    vec3 f0=mix(vec3(.04),colour,surface.x), F=f0+(1.-f0)*pow(1.-lh,5.);
    vec3 reflected=colour*(1.-surface.x)*(1.-F)+3.141593*D*V*F;
    vec2 uv=shadowCoord.xy-.5, f=fract(uv);
    ivec2 i=ivec2(floor(uv)); float h=shadowCoord.z+.019;
    float lit=mix(mix(visible(i,h),visible(i+ivec2(1,0),h),f.x),mix(visible(i+ivec2(0,1),h),visible(i+ivec2(1),h),f.x),f.y);
    float fill=webb==1?.001:.025;
    if(inspectionLight==1){
      vec3 R=reflect(-view,N);
      float t=(12.-local.x)/max(.001,R.x);
      vec2 uv=(local.zy+t*R.zy+vec2(3.8,.8))/vec2(3.5,1.85);
      float panel=R.x>0. && t>0. ? 1./(1.+pow(dot(uv,uv),2.)) : 0.;
      float t2=(-12.-local.y)/min(-.001,R.y);
      vec2 uv2=(local.xz+t2*R.xz-vec2(2.,1.5))/vec2(6.,9.);
      float top=R.y<0. && t2>0. ? 1./(1.+pow(dot(uv2,uv2),2.)) : 0.;
      float diffuse=.10+.48*lamps.x*max(0.,dot(N,vec3(.89,-.33,-.31)))+.33*lamps.y*max(0.,dot(N,vec3(.16,-.96,.23)));
      fill+=diffuse*(1.-surface.x)+surface.x*(.056+(.8+.2*surface.y)*(2.1*panel*lamps.x+1.6*top*lamps.y)+.10*abs(R.z));
    }
    vec3 radiance=colour*fill+reflected*nl*lit;
    if(ice==1) radiance=colour*(.002+lit*nl*(.62+.76/(nl+nv)));
    result=vec4(pow(max(vec3(0),1.-exp(-1.65*radiance)),vec3(1./2.2)),1.);
  }`,
  );
  gl.useProgram(p);
  gl.uniform1i(u.webb, Number(mesh.kind === 'webb'));
  const buffer = gl.createBuffer(),
    lightSpace = gl.createBuffer(),
    indices = gl.createBuffer(),
    shadowMap = gl.createTexture();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  for (const [location, size, offset] of [
    [0, 3, 0],
    [1, 3, 12],
    [2, 3, 24],
    [3, 2, 36],
    [5, 2, 44],
  ]) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, probeVertexStride * 4, offset);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, lightSpace);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.uniform1i(u.shadowMap, 0);
  gl.uniform1i(u.ice, Number(mesh.kind === 'ice'));
  gl.uniform1i(u.grain, 1);
  const frost = mesh.kind === 'ice' ? gl.createTexture() : null;
  if (frost) {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, frost);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 32, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, grainVolume());
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }
  gl.enable(gl.DEPTH_TEST);
  let lastMap: ProbeShadow | undefined;
  return {
    draw(view: ProbeLens, shadow: ProbeShadow, moving = false, porous = false) {
      gl.uniform1i(u.pits, mesh.porous && porous ? (moving ? 1 : 2) : 0);
      if (lastMap !== shadow) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.R32F,
          shadowSize,
          shadowSize,
          0,
          gl.RED,
          gl.FLOAT,
          shadow.depths,
        );
        gl.bindBuffer(gl.ARRAY_BUFFER, lightSpace);
        gl.bufferData(gl.ARRAY_BUFFER, shadow.projected, gl.DYNAMIC_DRAW);
        lastMap = shadow;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(u.inspectionLight, Number(view.inspectionLight));
      gl.uniform3fv(u.eye, view.eye);
      gl.uniform3fv(u.sun, view.sun);
      gl.uniform3fv(u.front, view.front);
      gl.uniform3fv(u.rightAxis, view.right);
      gl.uniform3fv(u.upAxis, view.up);
      gl.uniform4f(u.lens, view.fx, view.fy, view.cx, view.cy);
      gl.uniform1f(
        u.nearPlane,
        Math.max(0.025, Math.hypot(...view.eye) - (mesh.kind === 'webb' ? 12.2 : 15)),
      );
      gl.drawElements(
        gl.TRIANGLES,
        mesh.indices.length,
        mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
        0,
      );
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(lightSpace);
      gl.deleteBuffer(indices);
      gl.deleteTexture(frost);
      gl.deleteTexture(shadowMap);
      gl.deleteProgram(p);
    },
  };
}
