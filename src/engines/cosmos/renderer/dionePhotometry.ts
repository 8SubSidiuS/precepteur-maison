// Filacchione et al. (2018), eqs. 1–5 and Table 1. Visible VIMS bands,
// ordered red (0.70 μm), green (0.55 μm), blue (0.44 μm).
const phaseFits=[
  [.58411,-.0013168,-.000021872],
  [.61977,-.0020784,-.000016930],
  [.61407,-.0027793,-.000012833],
] as const;
// Filacchione et al. (2022), Appendix Table 6. 702, 549 and 453 nm.
const rheaFits = [
  [.611581,-.00341137,-.00000190779],
  [.596226,-.00310465,-.00000449371],
  [.598151,-.00413351,.00000285153],
] as const;
const pi=Math.PI;

export function iceMoonScattering(body:'rhea'|'dione',incidence:number,emission:number,cosPhase:number,phaseBands:Float32Array) {
  const fits=body==='rhea'?rheaFits:phaseFits;
  const g=Math.acos(Math.max(-1,Math.min(1,cosPhase)));
  const degrees=g*180/pi, angle=Math.min(degrees,90);
  for(let i=0;i<3;i++){
    const [a,b,c]=fits[i];
    const fit=a+angle*(b+angle*c);
    // Beyond the fitted selection, continue the last measured slope with a
    // positive tail. The unbounded quadratic would produce negative radiance.
    phaseBands[i]=fit/a*Math.exp((degrees-angle)*(b+2*c*angle)/fit);
  }
  if(incidence<=0)return 0;
  let disk=1;
  if(g>.0001){
    const mu=Math.max(.00001,emission),gamma=Math.atan2(incidence-mu*cosPhase,mu*Math.sin(g));
    const cg=Math.max(.00001,Math.cos(gamma)), cosBeta=Math.min(1,mu/cg);
    const exponent=pi/Math.max(.001,pi-g);
    disk=Math.cos(g/2)*Math.max(0,Math.cos(exponent*(gamma-g/2)))*cosBeta**(exponent-1)/cg;
  }
  // Resolve extreme grazing views and thin crescents outside the fit using
  // a continuous transition to diffuse scattering.
  const u=Math.max(0,Math.min(1,Math.min(incidence,emission)/.174));
  const w=u*u*(3-2*u)*Math.min(1,Math.max(0,(120-degrees)/30));
  return incidence+w*(disk-incidence);
}
export function dioneScattering(incidence:number,emission:number,cosPhase:number,phaseBands:Float32Array) {
  return iceMoonScattering('dione',incidence,emission,cosPhase,phaseBands);
}
const coeff=(index:number,rhea=false)=>'vec3('+(rhea?rheaFits:phaseFits).map(c=>c[index].toFixed(9)).join(',')+')';
export const dionePhotometryGLSL=`
float iceMoonScattering(float incidence,float mu,float cosPhase,bool rhea,out vec3 phaseBands){
  float g=acos(clamp(cosPhase,-1.,1.)),deg=degrees(g),angle=min(deg,90.);
  vec3 a=rhea?${coeff(0,true)}:${coeff(0)},b=rhea?${coeff(1,true)}:${coeff(1)},c=rhea?${coeff(2,true)}:${coeff(2)},fit=a+angle*(b+angle*c);
  phaseBands=fit/a*exp((deg-angle)*(b+2.*c*angle)/fit);
  if(incidence<=0.)return 0.;
  float disk=1.;
  if(g>.0001){
    mu=max(.00001,mu);
    float gamma=atan(incidence-mu*cosPhase,mu*sin(g)),cg=max(.00001,cos(gamma));
    float exponent=pi/max(.001,pi-g);
    disk=cos(g*.5)*max(0.,cos(exponent*(gamma-.5*g)))*pow(clamp(mu/cg,0.,1.),exponent-1.)/cg;
  }
  float weight=smoothstep(0.,.174,min(incidence,mu))*clamp((120.-deg)/30.,0.,1.);
  return mix(incidence,disk,weight);
}`;
