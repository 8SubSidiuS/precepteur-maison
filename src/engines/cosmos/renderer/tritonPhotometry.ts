// McEwen (1990), LPSC XXI, 755–756. Voyager colour and clear-filter fits.
// The engine's colour provinces provide relative normal reflectance; divide
// out the normal-incidence reference so their noon brightness is preserved.
const g = -.28;
const root = Math.sqrt(1 - .96);
const h = (mu: number) => (1 + 2*mu)/(1 + 2*root*mu);
const phase = (cosine: number) => (1-g*g)/(1+g*g+2*g*cosine)**1.5;
const normal = .5*(phase(1) + h(1)**2 - 1);

export function tritonReflectance(irradiance: number, incidence: number, emission: number, phaseCos: number, lampRadius = 0) {
  if (irradiance <= 0) return 0;
  let fraction = 1;
  if (lampRadius > 0 && incidence < lampRadius) {
    const x = Math.max(-1, incidence/lampRadius);
    fraction = (Math.acos(-x) + x*Math.sqrt(Math.max(0,1-x*x)))/Math.PI;
  }
  // At a rising source the directional factor uses the visible portion of
  // its disk. Terrain shadows and the total incident flux are applied separately.
  const mu0 = Math.min(1,irradiance/Math.max(1e-9,fraction));
  const mu = Math.max(0,Math.min(1,emission));
  const scatter = phase(Math.max(-1,Math.min(1,phaseCos))) + h(mu0)*h(mu) - 1;
  return irradiance*scatter/(normal*Math.max(1e-8,mu0+mu));
}

export const tritonPhotometryGLSL = `
float tritonH(float mu){
  return (1.+2.*mu)/(1.+${(2*root).toFixed(9)}*mu);
}
float tritonReflectance(float irradiance,float incidence,float emission,float phaseCos,float lampRadius){
  if(irradiance<=0.)return 0.;
  float fraction=1.;
  if(lampRadius>0. && incidence<lampRadius){
    float x=max(-1.,incidence/lampRadius);
    fraction=(acos(-x)+x*sqrt(max(0.,1.-x*x)))/3.14159265;
  }
  float mu0=min(1.,irradiance/max(1.e-9,fraction)),mu=clamp(emission,0.,1.);
  float p=${(1-g*g).toFixed(8)}/pow(${(1+g*g).toFixed(8)}+${(2*g).toFixed(8)}*clamp(phaseCos,-1.,1.),1.5);
  return irradiance*(p+tritonH(mu0)*tritonH(mu)-1.)/(${normal.toFixed(9)}*max(1.e-8,mu0+mu));
}`;
