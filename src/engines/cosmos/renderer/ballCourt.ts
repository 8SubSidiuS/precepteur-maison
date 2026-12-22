import { basketball, ballTrace, hasReachedBallMark, MAX_DROP_HEIGHT_M, type DropFlight } from '../physics/ballDrop';
import { DEG_TO_RAD } from '../physics/constants';
import { solarBearing, solarRadiusDeg } from '../physics/sunset';
import type { subsolarPoint } from '../physics/daylight';
import type { ObserverSite } from '../types';
import { createSunsetSky } from './sunsetSky';

export interface CourtLight {
  site: ObserverSite;
  utc: number;
  sun: ReturnType<typeof subsolarPoint>;
  altitude: number;
}
type Context = CanvasRenderingContext2D;
function layer(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
function ellipse(ctx: Context, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Ray/sphere intersection in orthographic view. Rotate the material on the
// sphere so the two great-circle seams and small-circle panels curve in depth.
export function basketballMaterial(elevation: number, backlit: boolean) {
  const size = 144;
  const canvas = layer(size, size),
    ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const lx = -Math.cos(elevation) * (backlit ? 0.34 : 0.82);
  const ly = Math.sin(elevation);
  const lz = (backlit ? -1 : 1) * Math.sqrt(Math.max(0, 1 - lx * lx - ly * ly));
  for (let v = 0; v < size; v++)
    for (let u = 0; u < size; u++) {
      const x = (2 * (u + 0.5)) / size - 1,
        y = 1 - (2 * (v + 0.5)) / size;
      const rr = x * x + y * y;
      if (rr >= 1) continue;
      const z = Math.sqrt(1 - rr),
        tx = x * 0.94 + y * 0.342,
        ty = y * 0.94 - x * 0.342;
      const longitude = 0.79 * tx + 0.613 * z;
      const seam = Math.min(
        Math.abs(ty),
        Math.abs(longitude),
        Math.abs(Math.abs(0.613 * tx - 0.79 * z) - 0.63),
      );
      const diffuse = Math.max(0, x * lx + y * ly + z * lz);
      const grain = Math.sin(u * 1.7 + v * 2.8) * Math.cos(u * 2.2 - v * 1.1);
      const skyLight = 0.13 * Math.max(0, 0.42 * y + 0.91 * z);
      const brightness =
        (0.48 + skyLight + diffuse * 0.67 + y * 0.12 + grain * 0.035) *
        (0.19 + 0.81 * Math.min(1, seam / 0.032));
      const shine = 45 * diffuse ** 9 + 10 * (1 - z) ** 3;
      const i = 4 * (v * size + u);
      image.data.set(
        [
          Math.min(255, 250 * brightness + shine),
          119 * brightness + shine,
          48 * brightness + shine,
          255 * Math.min(1, ((1 - rr) * size) / 2),
        ],
        i,
      );
    }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
// Orthographic strip of distant highlands. The same elevation field sets both
// silhouette and surface normal, so facets facing away from the Sun go dark.
function lunarHighlands(ctx: Context, w: number, h: number) {
  function relief(x: number, z: number) {
    const ridge =
      0.45 +
      0.24 * Math.sin(x * 6 + z * 1.8) +
      0.17 * Math.sin(x * 14 - z * 4) +
      0.09 * Math.sin(x * 29 + z * 13) +
      0.05 * Math.sin(x * 62 - z * 24);
    return (0.24 + 0.76 * (1 - z) ** 0.7) * ridge;
  }
  const dx = 2,
    dz = 1 / 74;
  for (let row = 0; row < 74; row++) {
    const z = row * dz;
    for (let px = 0; px < w; px += dx) {
      const x = px / h,
        next = (px + dx) / h;
      const v = relief(x, z),
        vx = relief(next, z),
        vz = relief(x, z + dz);
      const top = h * (0.65 + z * 0.055 - v * 0.18);
      const right = h * (0.65 + z * 0.055 - vx * 0.18);
      const slopeX = ((vx - v) * 0.18 * h) / dx,
        slopeZ = ((vz - v) * 0.45) / dz;
      const diffuse = Math.max(0, (0.5 + slopeX * 0.75 + slopeZ * 0.433) / Math.hypot(1, slopeX, slopeZ));
      const shade = Math.round(38 + diffuse * 104);
      ctx.fillStyle = 'rgb(' + shade + ',' + shade + ',' + (shade + 5) + ')';
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px + dx + 0.6, right);
      ctx.lineTo(px + dx + 0.6, h * 0.72);
      ctx.lineTo(px, h * 0.72);
      ctx.fill();
    }
  }
}
function terrain(ctx: Context, w: number, h: number, moon: boolean, daylight: number, painting?: HTMLImageElement | null) {
  if (painting) {
    // Blend only the upper sky with the computed sunlight, once per landscape.
    // Keep the hoop circular and the surface beneath the feet at every aspect ratio.
    const plate = layer(ctx.canvas.width, ctx.canvas.height);
    const field = plate.getContext('2d')!;
    const scale = plate.width / w;
    const imageH = Math.max(h * .83, w * painting.naturalHeight / painting.naturalWidth);
    const imageW = imageH * painting.naturalWidth / painting.naturalHeight;
    field.scale(scale, scale);
    field.filter = moon ? 'none' : `brightness(${0.22 + 0.78 * daylight})`;
    field.drawImage(painting, moon ? (w - imageW) / 2 : 0, h * .69 - imageH * .73, imageW, imageH);
    field.filter = 'none';
    const fade = field.createLinearGradient(0, 0, 0, h * .21);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(1, 'black');
    field.globalCompositeOperation = 'destination-in';
    field.fillStyle = fade;
    field.fillRect(0, 0, w, h);
    ctx.drawImage(plate, 0, 0, w, h);
    return;
  }
  const horizon = h * 0.625;
  let seed = 801;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  if (moon) lunarHighlands(ctx, w, h);
  else
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 3; x += 3) {
        const u = x / h;
        const ridge =
          Math.sin(5 * u + band * 2) * 0.016 +
          Math.sin(14 * u - band) * 0.009 +
          Math.sin(31 * u + band) * 0.002;
        ctx.lineTo(x, horizon + (band * 0.02 - ridge) * h);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = 'hsl(' + (212 - band * 13) + ' 23% ' + (12 + daylight * 20 - band * 2) + '%)';
      ctx.fill();
    }
  const floor = h * 0.685;
  if (!moon) {
    // Distant trees and their atmospheric silhouettes. Vary crown size and
    // branches with distance, leaving an opening behind the measuring stick.
    for (let i = 0; i < Math.ceil(w / 3); i++) {
      const x = random() * w,
        y = floor - h * (0.009 + random() * 0.014);
      const belt = Math.cos((x / w) * 12 + 0.4) * 0.5 + 0.5;
      const tree = h * (0.014 + random() * 0.041) * (0.25 + belt);
      ctx.fillStyle = 'hsl(174 18% ' + (10 + daylight * 12 + random() * 4) + '%)';
      ctx.beginPath();
      ctx.moveTo(x, y - tree);
      ctx.lineTo(x + tree * 0.32, y);
      ctx.lineTo(x - tree * 0.35, y);
      ctx.fill();
      ctx.fillRect(x - 0.6, y - 1, 1.2, floor - y + 1);
    }
  }
  const ground = ctx.createLinearGradient(0, floor, 0, h);
  ground.addColorStop(0, moon ? '#777786' : 'hsl(179 20% ' + (15 + daylight * 18) + '%)');
  ground.addColorStop(1, moon ? '#313241' : 'hsl(194 25% ' + (9 + daylight * 7) + '%)');
  ctx.fillStyle = ground;
  ctx.fillRect(0, floor, w, h - floor);
  // Deterministic grit, craters or painted court lines, fixed in the scene.
  for (let i = 0; i < w * 2; i++) {
    const depth = random(),
      x = random() * w,
      y = floor + depth * (h - floor);
    const r = (0.18 + depth * depth) * (0.4 + random());
    ctx.fillStyle = random() < 0.5 ? '#c0c2bc42' : '#171d294f';
    ctx.fillRect(x, y, r * 1.8, r);
  }
  if (moon) {
    for (let i = 0; i < 30; i++) {
      const depth = random(),
        x = random() * w,
        y = floor + depth * (h - floor);
      const r = (1 + depth ** 1.5 * 10) * (0.4 + random());
      const rim = ctx.createLinearGradient(x - r, y, x + r, y);
      rim.addColorStop(0, '#a1a1a6');
      rim.addColorStop(0.55, '#74747b');
      rim.addColorStop(1, '#434551');
      ellipse(ctx, x, y, r, 0.31 * r, rim);
      const bowl = ctx.createLinearGradient(x - r, y, x + r, y);
      bowl.addColorStop(0, '#34343c');
      bowl.addColorStop(0.5, '#63646c');
      bowl.addColorStop(1, '#b1b0b0');
      ellipse(ctx, x, y - 0.035 * r, r * 0.9, 0.24 * r, bowl);
    }
  } else {
    ctx.strokeStyle = '#d9e3cf68';
    ctx.lineWidth = Math.max(1.2, h * 0.004);
    ctx.beginPath();
    ctx.moveTo(w * 0.2, floor);
    ctx.lineTo(-w * 0.17, h);
    ctx.moveTo(w * 0.8, floor);
    ctx.lineTo(w * 1.21, h);
    ctx.moveTo(0, h * 0.92);
    ctx.lineTo(w, h * 0.92);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(w * 0.48, h * 0.91, w * 0.39, h * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Far basket on its own baseline. Transparent glass, rim and woven net.
    const bx = w * 0.22,
      by = h * 0.72,
      unit = h / 300;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(unit, unit);
    ctx.strokeStyle = '#465958';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-8, -27);
    ctx.lineTo(0, -32);
    ctx.stroke();
    ctx.fillStyle = '#dde5d040';
    ctx.strokeStyle = '#dae7dbac';
    ctx.lineWidth = 1.1;
    ctx.fillRect(-12, -42, 24, 14);
    ctx.strokeRect(-12, -42, 24, 14);
    ctx.strokeRect(-4, -35, 8, 6);
    ctx.strokeStyle = '#e0e5d6b8';
    ctx.lineWidth = 0.65;
    for (let j = -4; j <= 4; j += 2) {
      ctx.beginPath();
      ctx.moveTo(j, -28);
      ctx.lineTo(j * 0.57 + 1, -22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(j, -28);
      ctx.lineTo(j * 0.57 - 1, -22);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(0, -28, 5, 1.3, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#e88c58';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

/** Side view of the observer, in metres. The wrist follows the release and
 * the two arm segments meet at the elbow without stretching towards the ball. */
function observer(
  ctx: Context,
  x: number,
  floor: number,
  scale: number,
  height: number,
  seconds: number,
  moon: boolean,
  throwing: boolean,
  figure: HTMLImageElement | null | undefined,
  arm: HTMLImageElement | null | undefined,
  brightness: number,
) {
  ctx.save();
  ctx.translate(x, floor);
  ctx.scale(scale, scale);
  const shoulderY = -Math.min(1.48, 0.55 + 0.58 * height);
  const shoulderX = -0.54 + 0.18 * Math.max(0, (height - 1.5) / 0.5);
  const hipY = shoulderY + 0.56,
    hipX = shoulderX - 0.08;
  const crouch = Math.max(0, 1.38 + shoulderY);
  const fabric = moon ? '#c7b89a' : '#387969',
    dark = moon ? '#858b99' : '#264e53';
  const trousers = moon ? '#aaaeb7' : '#344458',
    skin = moon ? '#c4b699' : '#d49c6b';
  function stroke(ax: number, ay: number, bx: number, by: number, width: number, colour: string) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ellipse(ctx, hipX, -0.004, 0.27, 0.024, '#14202d78');
  if (figure) {
    // Shoulder and soles are landmarks on each cel. Anchor them to the same
    // metre coordinates as the moving arm and the court, even while zooming.
    const crouched = height <= 1;
    const shoulderU = crouched ? (moon ? 0.47 : 0.42) : (moon ? 0.52 : 0.40);
    const shoulderV = crouched ? (moon ? 0.37 : 0.39) : (moon ? 0.27 : 0.25);
    const drawnHeight = -shoulderY / (1 - shoulderV);
    const drawnWidth = drawnHeight * figure.naturalWidth / figure.naturalHeight;
    ctx.filter = `brightness(${brightness})`;
    ctx.drawImage(figure, shoulderX - shoulderU * drawnWidth, -drawnHeight, drawnWidth, drawnHeight);
  } else {
    for (const side of [-1, 1]) {
      const kneeX = hipX + side * 0.08 + 0.02 + crouch * 0.48;
      const kneeY = hipY * 0.49;
      const ankleX = hipX + side * 0.135;
      const leg = side < 0 ? (moon ? '#7e8392' : '#273546') : trousers;
      stroke(hipX, hipY - 0.035, kneeX, kneeY, 0.155, leg);
      stroke(kneeX, kneeY, ankleX, -0.064, 0.113, leg);
      stroke(ankleX - 0.025, -0.042, ankleX + 0.097, -0.035, 0.069, moon ? '#686e7f' : '#ded5bf');
      stroke(ankleX - 0.048, -0.013, ankleX + 0.12, -0.011, 0.018, '#596067');
    }
    if (moon) {
      ctx.fillStyle = '#7c8292';
      ctx.beginPath();
      ctx.roundRect(shoulderX - 0.255, shoulderY + 0.06, 0.17, 0.39, 0.045);
      ctx.fill();
    }
    const jacket = ctx.createLinearGradient(shoulderX - 0.16, 0, shoulderX + 0.11, 0);
    jacket.addColorStop(0, dark);
    jacket.addColorStop(0.58, fabric);
    jacket.addColorStop(1, moon ? '#eceadf' : '#85aea1');
    ctx.fillStyle = jacket;
    ctx.beginPath();
    ctx.moveTo(shoulderX - 0.1, shoulderY - 0.037);
    ctx.quadraticCurveTo(shoulderX + 0.08, shoulderY - 0.082, shoulderX + 0.106, shoulderY + 0.07);
    ctx.quadraticCurveTo(hipX + 0.13, hipY - 0.18, hipX + 0.125, hipY + 0.028);
    ctx.quadraticCurveTo(hipX - 0.02, hipY + 0.068, hipX - 0.14, hipY + 0.027);
    ctx.quadraticCurveTo(hipX - 0.15, shoulderY + 0.17, shoulderX - 0.1, shoulderY - 0.037);
    ctx.fill();
    const hx = shoulderX + 0.033,
      hy = shoulderY - 0.172;
    if (moon) {
      ellipse(ctx, hx, hy, 0.155, 0.16, '#d9d8d2');
      const visor = ctx.createLinearGradient(0, hy - 0.1, 0, hy + 0.09);
      visor.addColorStop(0, '#dcc799');
      visor.addColorStop(0.4, '#726146');
      visor.addColorStop(0.58, '#302f35');
      visor.addColorStop(1, '#aa916b');
      ellipse(ctx, hx + 0.046, hy, 0.116, 0.115, visor);
    } else {
      stroke(hx - 0.012, hy + 0.055, hx - 0.015, shoulderY - 0.012, 0.084, '#b98266');
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.moveTo(hx - 0.081, hy - 0.084);
      ctx.bezierCurveTo(hx - 0.012, hy - 0.161, hx + 0.092, hy - 0.104, hx + 0.092, hy - 0.029);
      ctx.lineTo(hx + 0.115, hy + 0.013);
      ctx.lineTo(hx + 0.091, hy + 0.022);
      ctx.quadraticCurveTo(hx + 0.089, hy + 0.11, hx + 0.036, hy + 0.101);
      ctx.quadraticCurveTo(hx - 0.096, hy + 0.086, hx - 0.081, hy - 0.084);
      ctx.fill();
      ctx.fillStyle = '#49352e';
      ctx.beginPath();
      ctx.moveTo(hx - 0.072, hy + 0.062);
      ctx.bezierCurveTo(hx - 0.166, hy - 0.042, hx - 0.067, hy - 0.193, hx + 0.052, hy - 0.123);
      ctx.quadraticCurveTo(hx + 0.112, hy - 0.101, hx + 0.1, hy - 0.073);
      ctx.quadraticCurveTo(hx - 0.01, hy - 0.1, hx - 0.028, hy + 0.003);
      ctx.closePath();
      ctx.fill();
      ellipse(ctx, hx - 0.026, hy + 0.018, 0.022, 0.028, skin);
      ellipse(ctx, hx + 0.075, hy - 0.025, 0.008, 0.006, '#473d37');
    }
  }
  // Initially cupped under the lower hemisphere; withdraw sideways before lowering.
  const t = Math.min(1, seconds / 0.34),
    opening = 1 - (1 - t) ** 3;
  const followThrough = throwing ? 0.075 * Math.sin(Math.PI * Math.min(1, seconds / 0.22)) : 0;
  const wristX = -0.13 + (shoulderX + 0.14) * opening + followThrough;
  const wristY = -height + 0.027 + (shoulderY + 0.48 + height - 0.027) * t * t;
  const dx = wristX - shoulderX,
    dy = wristY - shoulderY,
    d = Math.hypot(dx, dy);
  const along = Math.min(0.3, (0.3 ** 2 - 0.265 ** 2 + d * d) / (2 * d));
  const side = Math.sqrt(Math.max(0, 0.3 ** 2 - along * along));
  const ex = shoulderX + (dx * along - dy * side) / d,
    ey = shoulderY + (dy * along + dx * side) / d;
  const angle = opening * 1.24;
  if (arm) {
    // Each row of motion uses the same three painted pieces: sleeve, forearm,
    // palm. Joints overlap slightly, and the palm stays under the release point.
    const tile = arm.naturalWidth / 3;
    const segment = (index: number, ax: number, ay: number, bx: number, by: number, breadth: number) => {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(by - ay, bx - ax));
      ctx.drawImage(arm, index * tile, 0, tile, arm.naturalHeight,
        -0.025, -breadth * 0.55, Math.hypot(bx - ax, by - ay) + 0.045, breadth);
      ctx.restore();
    };
    segment(0, shoulderX, shoulderY, ex, ey, moon ? 0.165 : 0.138);
    segment(1, ex, ey, wristX, wristY, moon ? 0.119 : 0.087);
    ctx.translate(wristX, wristY);
    ctx.rotate(angle);
    ctx.drawImage(arm, tile * 2, 0, tile, arm.naturalHeight, -0.022, -0.063, 0.208, 0.089);
  } else {
    stroke(shoulderX, shoulderY + 0.018, ex, ey, moon ? 0.128 : 0.114, fabric);
    stroke(ex, ey, wristX, wristY, moon ? 0.095 : 0.073, moon ? '#c6c9ce' : skin);
    stroke(ex, ey, ex + (wristX - ex) * 0.2, ey + (wristY - ey) * 0.2, 0.098, dark);
    ctx.translate(wristX, wristY);
    ctx.rotate(angle);
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(-0.019, -0.022);
    ctx.quadraticCurveTo(0.028, -0.033, 0.078, -0.02);
    ctx.quadraticCurveTo(0.122, -0.018, 0.174, -0.044);
    ctx.quadraticCurveTo(0.194, -0.054, 0.186, -0.031);
    ctx.quadraticCurveTo(0.124, 0.015, 0.061, 0.018);
    ctx.lineTo(-0.012, 0.022);
    ctx.fill();
  }
  ctx.restore();
}

export interface CourtFlight extends Pick<DropFlight, 'heightM' | 'impactS' | 'world'> {
  /** Horizontal extent to keep in view when framing a sideways throw. */
  rangeM?: number;
  at: (seconds: number) => { clearanceM: number; sideM?: number };
}
export function courtCamera(width: number, height: number, rangeM = 0) {
  const floor = height * 0.86;
  const verticalScale = (floor - height * 0.15) / (MAX_DROP_HEIGHT_M + 2 * basketball.radiusM);
  const metres = rangeM ? Math.min(verticalScale, (width * 0.57) / rangeM) : verticalScale;
  const x = width * (rangeM ? 0.23 : width < 200 ? 0.39 : 0.53);
  return { floor, metres, x };
}

export function courtTrace(flight: CourtFlight, camera: ReturnType<typeof courtCamera>) {
  // The ruler follows the underside in a vertical drop; the throw follows the centre on its trajectory.
  const offsetM = flight.rangeM === undefined ? 0 : basketball.radiusM;
  return ballTrace(flight).map(({ seconds, clearanceM, sideM }) => ({
    t: seconds, x: camera.x + camera.metres * sideM, y: camera.floor - camera.metres * (clearanceM + offsetM),
  }));
}

/** Expensive sky integration, terrain and sphere shading are baked only when
 * the site, light, height or viewport changes. The moving pass samples physics. */
export function createBallCourt(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  dpr: number,
  flight: CourtFlight,
  light: CourtLight,
  painting?: HTMLImageElement | null,
  figure?: HTMLImageElement | null,
  arm?: HTMLImageElement | null,
  showPullAndSupport = false,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const back = layer(canvas.width, canvas.height),
    bg = back.getContext('2d')!;
  bg.scale(dpr, dpr);
  const moon = flight.world === 'moon',
    ambient = Math.min(1, Math.max(0, (light.altitude + 9) / 23));
  let clearSky: HTMLCanvasElement | undefined;
  if (moon) {
    const ink = bg.createLinearGradient(0, 0, 0, height);
    ink.addColorStop(0, '#060811');
    ink.addColorStop(1, '#151b29');
    bg.fillStyle = ink;
    bg.fillRect(0, 0, width, height);
  } else {
    // Painted terrain has translucent pixels. An opaque backing replaces the
    // previous frame completely when the ball moves or the child scrubs back.
    bg.fillStyle = '#172634';
    bg.fillRect(0, 0, width, height);
    const sw = Math.min(600, Math.max(260, Math.round(width)));
    const sky = layer(sw, Math.max(80, Math.round((sw * height * 0.63) / width)));
    const skyCtx = sky.getContext('2d')!,
      image = skyCtx.createImageData(sky.width, sky.height);
    const azimuth = solarBearing(light.site, light.sun);
    createSunsetSky(image)(
      light.altitude,
      azimuth,
      azimuth + 9,
      solarRadiusDeg(light.sun.distanceAu),
      light.sun.distanceAu,
      light.site,
      light.utc,
    );
    skyCtx.putImageData(image, 0, 0);
    bg.drawImage(sky, 0, 0, width, height * 0.67);
    if (flight.rangeM) clearSky = sky;
  }
  const landscape = flight.rangeM ? layer(canvas.width, canvas.height) : undefined;
  if (landscape) {
    const field = landscape.getContext('2d')!;
    field.scale(dpr, dpr);
    terrain(field, width, height, moon, ambient, painting);
    bg.drawImage(landscape, 0, 0, width, height);
  } else terrain(bg, width, height, moon, ambient, painting);
  const court = courtCamera(width, height, flight.rangeM);
  const { floor, metres, x: origin } = court;
  const radius = metres * basketball.radiusM;
  const rulerX = Math.min(width * 0.83, width - 44);
  const graduations = landscape ? layer(canvas.width, canvas.height) : undefined;
  const ruler = graduations?.getContext('2d') ?? bg;
  if (graduations) ruler.scale(dpr, dpr);
  ruler.save();
  ruler.fillStyle = 'rgba(7, 20, 35, .76)';
  ruler.beginPath();
  ruler.roundRect(rulerX - 6, floor - metres * MAX_DROP_HEIGHT_M - 12, 49, metres * MAX_DROP_HEIGHT_M + 24, 7);
  ruler.fill();
  ruler.font = '600 12px system-ui';
  ruler.textBaseline = 'middle';
  ruler.strokeStyle = '#edf4f5';
  ruler.fillStyle = '#fff';
  ruler.shadowColor = '#101c2d';
  ruler.shadowBlur = 4;
  ruler.beginPath();
  ruler.moveTo(rulerX, floor);
  ruler.lineTo(rulerX, floor - metres * MAX_DROP_HEIGHT_M);
  for (let i = 0; i <= MAX_DROP_HEIGHT_M * 4; i++) {
    const y = floor - (metres * i) / 4,
      major = i % 2 === 0;
    ruler.moveTo(rulerX, y);
    ruler.lineTo(rulerX + (major ? 8 : 4), y);
    if (major) ruler.fillText((i / 4).toLocaleString('fr-FR') + ' m', rulerX + 12, y);
  }
  ruler.stroke();
  ruler.restore();
  if (graduations) bg.drawImage(graduations, 0, 0, width, height);
  const lamp = !moon && light.altitude < 4;
  const elevation = (moon ? 30 : lamp ? 38 : light.altitude) * DEG_TO_RAD;
  const sprite = basketballMaterial(elevation, !moon && !lamp);
  const marks = courtTrace(flight, court);
  function draw(seconds: number, camera?: { x: number; floor: number; scale: number }) {
    if (!ctx) return;
    seconds = Math.min(seconds, flight.impactS);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (camera && camera.scale < 0.99999 && landscape && clearSky && graduations) {
      // The distant sky fills the field of view as the court recedes. Keep the
      // observer, ball, scale and surface at the very same projected origin.
      const k = camera.scale,
        ox = camera.x - origin * k,
        oy = camera.floor - floor * k;
      const dw = width * k,
        dh = height * k;
      ctx.fillStyle = 'hsl(194 25% ' + (9 + ambient * 7) + '%)';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(clearSky, 0, 0, width, Math.max(1, oy + height * 0.67 * k));
      for (let tile = Math.floor(-ox / dw); ox + tile * dw < width; tile++) {
        ctx.drawImage(landscape, ox + tile * dw, oy, dw + 0.5, dh);
      }
      ctx.translate(ox, oy);
      ctx.scale(k, k);
      ctx.drawImage(graduations, 0, 0, width, height);
    } else ctx.drawImage(back, 0, 0, width, height);
    const { clearanceM, sideM = 0 } = flight.at(seconds),
      x = origin + metres * sideM,
      y = floor - metres * clearanceM - radius;
    const sx =
      x + (((clearanceM + basketball.radiusM) * metres) / Math.tan(elevation)) * (lamp || moon ? 0.82 : 0.16);
    const sy = floor + (lamp || moon ? -0.045 : 0.24) * (sx - x);
    const spread = 1 + 0.17 * clearanceM;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(radius * 1.65 * spread, radius * 0.32 * spread);
    const shade = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    shade.addColorStop(0, 'rgba(4,9,18,' + 0.47 / spread + ')');
    shade.addColorStop(1, 'transparent');
    ellipse(ctx, 0, 0, 1, 1, shade);
    ctx.restore();
    const proximity = Math.exp(-clearanceM / basketball.radiusM);
    if (proximity > 0.01) {
      ctx.save();
      ctx.translate(x, floor);
      ctx.scale(radius * 0.79, radius * 0.15);
      const contact = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      contact.addColorStop(0, 'rgba(5,9,14,' + 0.65 * proximity + ')');
      contact.addColorStop(1, 'transparent');
      ellipse(ctx, 0, 0, 1, 1, contact);
      ctx.restore();
    }
    observer(ctx, origin, floor, metres, flight.heightM, seconds, moon, !!flight.rangeM, figure, arm, moon ? 0.91 : 0.72 + 0.28 * ambient);
    for (const m of marks) {
      if (!hasReachedBallMark(seconds, m.t)) break;
      ellipse(ctx, m.x, m.y, 3.3, 3.3, '#132431ae');
      ellipse(ctx, m.x, m.y, 2, 2, '#fff1b8');
    }
    if (!flight.rangeM) {
      // The ruler measures clearance from the underside of the ball.
      const base = y + radius;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(rulerX, base);
      ctx.strokeStyle = '#172638';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#ffe3a2';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      ellipse(ctx, rulerX, base, 3.5, 3.5, '#ffe3a2');
      ctx.restore();
    }
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    if (showPullAndSupport && seconds < flight.impactS) {
      // Direction cues beside the ball. Lengths do not represent force magnitudes.
      const ax = x + radius + 10;
      const length = Math.max(15, radius * 1.55);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const sign of seconds === 0 ? [-1, 1] : [1]) {
        const tip = y + sign * (4 + length);
        ctx.beginPath();
        ctx.moveTo(ax, y + sign * 4);
        ctx.lineTo(ax, tip);
        ctx.moveTo(ax - 4, tip - sign * 5);
        ctx.lineTo(ax, tip);
        ctx.lineTo(ax + 4, tip - sign * 5);
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#152535';
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = sign < 0 ? '#a4f2e0' : '#ffe3a2';
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  return draw;
}
