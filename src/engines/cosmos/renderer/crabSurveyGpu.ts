import { program } from './glProgram';
import { crabBands, crabExposure, type CrabBand, type CrabSurvey, type CrabLens } from './crabSurvey';

// Each measured cell contributes optically thin radiance to the existing HDR buffer.
export function crabSurveyGpu(gl: WebGL2RenderingContext) {
  const { p, u } = program(
    gl,
    `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec2 measured;
  uniform vec3 eye,east,up,front;
  uniform vec2 size,principal;
  uniform float focal,sigma,gain;
  uniform int band;
  out vec2 offset;
  out vec3 rgb;
  void main(){
    vec3 d=position-eye; float z=-dot(d,front),velocity=measured.x;
    if(z<=sigma*.15 || (band==2 && velocity>=0.) || (band==3 && velocity<0.)){
      gl_Position=vec4(3,3,0,1);offset=vec2(0);rgb=vec3(0);return;
    }
    float k=focal/z, s2=sigma*sigma*k*k, variance=s2+.25;
    offset=3.*(2.*vec2(gl_VertexID&1,gl_VertexID>>1)-1.);
    vec2 pixel=principal+k*vec2(dot(d,east),-dot(d,up))+offset*sqrt(variance);
    gl_Position=vec4(pixel*vec2(2.,-2.)/size+vec2(-1.,1.),0.,1.);
    float t=tanh(velocity/480.),a=abs(t);
    vec3 palette=band==0 ? vec3(1.,.28,.099) : t<0. ? vec3(.82-.72*a,.74-.21*a,.68+.32*a) : vec3(.82+.18*a,.74-.52*a,.68-.60*a);
    rgb=palette*(measured.y*gain*s2/variance);
  }`,
    `#version 300 es
  precision highp float;
  in vec2 offset;
  in vec3 rgb;
  out vec4 result;
  void main(){float d=dot(offset,offset);if(d>9.)discard;result=vec4(rgb*exp(-.5*d),0.);}`,
  );
  const buffer = gl.createBuffer();
  let last: CrabSurvey | undefined;
  return (lens: CrabLens, survey: CrabSurvey, gain: number, band: CrabBand) => {
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (last !== survey) {
      gl.bufferData(gl.ARRAY_BUFFER, survey.cells, gl.STATIC_DRAW);
      last = survey;
    }
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.vertexAttribDivisor(0, 1);
    gl.vertexAttribDivisor(1, 1);
    gl.uniform3fv(u.eye, lens.eye);
    gl.uniform3fv(u.east, lens.right);
    gl.uniform3fv(u.up, lens.up);
    gl.uniform3fv(u.front, lens.front);
    gl.uniform2f(u.size, lens.width, lens.height);
    gl.uniform2f(u.principal, lens.cx, lens.cy);
    gl.uniform1f(u.focal, lens.focal);
    gl.uniform1f(u.sigma, survey.sigma);
    gl.uniform1f(u.gain, gain * crabExposure);
    gl.uniform1i(u.band, crabBands.indexOf(band));
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, survey.cells.length / 5);
    gl.vertexAttribDivisor(0, 0);
    gl.vertexAttribDivisor(1, 0);
    gl.disableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
  };
}
