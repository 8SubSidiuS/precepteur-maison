import {
  angularSteps,
  atlasHeight,
  atlasWidth,
  ringAtlasRow,
  ringInnerEdge,
  ringLevels,
  ringRadiusKm,
  ringStep,
} from '../physics/saturnRings';

export function uploadRingAtlas(gl: WebGL2RenderingContext) {
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    gl.RG16F,
    atlasWidth,
    atlasHeight,
    angularSteps + 1,
    0,
    gl.RG,
    gl.FLOAT,
    null,
  );
  for (let i = 0; i <= angularSteps; i++)
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      i,
      atlasWidth,
      atlasHeight,
      1,
      gl.RG,
      gl.FLOAT,
      ringAtlasRow(i),
    );
}
export const saturnRingGLSL = `
uniform highp sampler2DArray ringSurvey;
const float equatorKm=${ringRadiusKm}.;
const int levelStart[${ringLevels.length}]=int[](${ringLevels.map((l) => l.start).join(',')});
const int levelCount[${ringLevels.length}]=int[](${ringLevels.map((l) => l.count).join(',')});
float ringCell(int level,int i,int angle,int channel){
  if(i<0 || i>=levelCount[level])return 0.;
  int at=levelStart[level]+i;
  return texelFetch(ringSurvey,ivec3(at%${atlasWidth},at/${atlasWidth},angle),0)[channel];
}
float ringLevel(int l,float coord,int angle,int ch){
  float x=coord*exp2(-float(l))-.5;int i=int(floor(x));
  return mix(ringCell(l,i,angle,ch),ringCell(l,i+1,angle,ch),fract(x));
}
float moment(float km,float width,float mu,int channel){
  float coord=(km-${ringInnerEdge})/${ringStep}.;
  if(coord<0. || coord>=float(levelCount[0]))return 0.;
  float lod=clamp(log2(max(1.,width/${ringStep}.)),0.,${ringLevels.length - 1}.);
  int lo=int(lod),hi=min(lo+1,${ringLevels.length - 1});
  float angle=sqrt(clamp(abs(mu),0.,1.))*${angularSteps}.;int a=int(angle),b=min(a+1,${angularSteps});
  return mix(mix(ringLevel(lo,coord,a,channel),ringLevel(hi,coord,a,channel),fract(lod)),
             mix(ringLevel(lo,coord,b,channel),ringLevel(hi,coord,b,channel),fract(lod)),fract(angle));
}
vec2 saturnSlab(float km,float width,float viewZ,float sunZ){
  float mu=max(.0001,abs(viewZ)),mu0=max(.0001,abs(sunZ)), opacity=moment(km,width,mu,0);
  float light=0.;
  if(opacity>0. && abs(sunZ)>0.){
    if(sunZ*viewZ>=0.)light=mu0/(mu0+mu)*moment(km,width,mu0*mu/(mu0+mu),0);
    else if(abs(mu0-mu)<.08*max(mu0,mu))light=2.*mu0/(mu0+mu)*moment(km,width,.5*(mu0+mu),1);
    else light=mu0/(mu0-mu)*(opacity-moment(km,width,mu0,0));
  }
  return vec2(opacity,clamp(light,0.,opacity));
}
`;
