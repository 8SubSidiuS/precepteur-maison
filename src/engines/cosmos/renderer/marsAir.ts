import {plutoAir,plutoHazeProfile} from './plutoHaze';
// A representative clear, dusty sky. The scale height and radii are physical.
// Aerosol depth, colour and phase asymmetry describe this scene's atmosphere.
export const marsAir = [11.1, 3396.19, 0.26, 0.89, 0.48, 0.27] as const;
// Representative visible haze above the decks of the outer planets.
export const jupiterAir = [27, 71492, .07, .7, .77, .89] as const;
export const uranusAir = [27.7, 25559, .1, .49, .76, .82] as const;
// Representative visible haze over Saturn's 1-bar level.
export const saturnAir = [59.5, 60268, .08, .87, .78, .58] as const;
export const neptuneAir = [19.7, 24764, .09, .47, .68, .84] as const;
export const marsDustAsymmetry = 0.42;
// Representative haze above the 70 km cloud tops. Scale height in km,
// cloud radius in km, optical depth, then display colour in linear light.
export const venusAir = [5.2, 6121.8, .16, 1, .97, .89] as const;
export const venusHazeAsymmetry = .67;
export const venusForwardFraction = .38;
export function atmosphereColumn(
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  polar: number,
  eyeT: number,
  groundT: number,
  sx: number,
  sy: number,
  sz: number,
  sunRadius: number,
  out: Float64Array,
  air: typeof plutoAir | typeof marsAir | typeof venusAir | typeof saturnAir | typeof neptuneAir | typeof jupiterAir | typeof uranusAir = marsAir,
  extinction?: (x:number,y:number,z:number) => number,
  sunlight?: (x:number,y:number,z:number) => number,
  // If set, also return transmission and scattering between the camera and this layer.
  layerT?: number,
) {
  const height = air[0] / air[1],
    outer = 1 + (air===plutoAir ? 10 : 6) * height,
    polarSq = polar * polar;
  const length = Math.hypot(qx, qy, qz),
    a = qx * qx + qy * qy + (qz * qz) / polarSq;
  const b = x * qx + y * qy + (z * qz) / polarSq,
    c = x * x + y * y + (z * z) / polarSq;
  const shell = b * b - a * (c - outer * outer);
  out[0] = 1;
  out[1] = 0;
  if(layerT!==undefined){out[2]=1;out[3]=0;}
  if (shell <= 0) return;
  const root = Math.sqrt(shell),
    entry = Math.min(eyeT, (root - b) / a);
  const samples=air===plutoAir ? 16 : 8;
  const step = (entry - Math.max(groundT, (-root - b) / a)) / samples;
  if (step <= 0) return;
  const cosine = -(sx * qx + sy * qy + sz * qz) / length,
    g = air === venusAir ? venusHazeAsymmetry : marsDustAsymmetry;
  const forward = air === venusAir ? venusForwardFraction : .75;
  const phase = air!==marsAir && air!==venusAir ? .75*(1+cosine*cosine) :
    (1-forward) * 0.75 * (1 + cosine * cosine) +
    (forward * (1 - g * g)) / (1 + g * g - 2 * g * cosine) ** 1.5;
  const pluto = air===plutoAir ? plutoHazeProfile(-cosine) : null;
  for (let i = 0; i < samples; i++) {
    const t = entry - (i + 0.5) * step,
      px = x + t * qx,
      py = y + t * qy,
      pz = z + t * qz;
    const r = Math.sqrt(px * px + py * py + (pz * pz) / polarSq);
    const optical = air[2] * Math.exp(-Math.max(0, r - 1) / height) * (extinction ? extinction(px,py,pz) : 1);
    const tau = optical * length * step / height;
    const opacity = -Math.expm1(-tau);
    const elevation =
      (px * sx + py * sy + (pz * sz) / polarSq) /
      Math.hypot(px, py, pz / polarSq);
    const horizon = -Math.sqrt(Math.max(0, 1 - 1 / (r * r)));
    const u = Math.max(
      0,
      Math.min(
        1,
        (elevation - horizon + sunRadius) / (2 * Math.max(sunRadius, 1e-7)),
      ),
    );
    const light =
      u *
      u *
      (3 - 2 * u) *
      Math.exp(-optical / Math.max(0.025, elevation + Math.sqrt(2 * height)));
    const scattered=pluto ? step*length*pluto.source*Math.exp(-Math.max(0,r-1)*pluto.invScale) : opacity*phase;
    const incident=light*(sunlight && light>0 ? sunlight(px,py,pz) : 1);
    if(layerT!==undefined){
      const fraction=Math.min(1,(entry-i*step-layerT)/step);
      if(fraction>0){
        const frontOpacity=fraction>=1 ? opacity : -Math.expm1(-fraction*tau);
        out[3]+=out[2]*frontOpacity*phase*incident;
        out[2]*=1-frontOpacity;
      }
    }
    out[1] += out[0] * scattered * incident;
    out[0] *= 1 - opacity;
  }
}

export const marsAirColumn = atmosphereColumn;
