// Additively integrate optically thin, screen-projected grain volumes in a single draw.
// Coordinates are CSS pixels. Both render paths consume the same visible samples.
export function plumeField() {
  const surface=document.createElement('canvas');
  const gl=surface.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true});
  if(!gl)return null;
  const program=gl.createProgram()!;
  const shaders=[
    [gl.VERTEX_SHADER,`#version 300 es
      in vec4 disc;
      uniform vec2 viewport;
      out vec2 offset;
      out float strength;
      void main(){
        offset=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
        vec2 pixel=disc.xy+offset*disc.z;
        gl_Position=vec4((2.*pixel/viewport-1.)*vec2(1.,-1.),0.,1.);
        strength=disc.w;
      }`],
    [gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      in vec2 offset;
      in float strength;
      out vec4 colour;
      void main(){
        float q=dot(offset,offset);
        if(q>=1.)discard;
        float a=strength*(exp(-4.5*q)-.011109)/.988891;
        colour=vec4(vec3(.79,.855,.90)*a,a);
      }`],
  ] as const;
  const release=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
  for(const [type,source] of shaders){
    const shader=gl.createShader(type)!;
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){release();return null;}
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  const location=gl.getAttribLocation(program,'disc');
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location,4,gl.FLOAT,false,0,0);
  gl.vertexAttribDivisor(location,1);
  const viewport=gl.getUniformLocation(program,'viewport');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE);
  return {release,draw(ctx:CanvasRenderingContext2D,rows:number[],w:number,h:number){
    if(gl.isContextLost())return false;
    if(surface.width!==ctx.canvas.width)surface.width=ctx.canvas.width;
    if(surface.height!==ctx.canvas.height)surface.height=ctx.canvas.height;
    gl.viewport(0,0,surface.width,surface.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(viewport,w,h);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(rows),gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,rows.length/4);
    ctx.drawImage(surface,0,0,w,h);
    return true;
  }};
}
