import { type ShieldAir } from '../physics/shockAir';
import { createCapsulePainter, shieldEdge } from './capsule';
import { smoothStep } from '../physics/stationFlight';

const tau = Math.PI * 2;
const nose = shieldEdge(0);
const edge = Array.from({ length: 187 }, (_, i) => shieldEdge(i * 0.01));
function wall(y: number) {
  const u = Math.abs(y) * 100;
  if (u >= 186) return -Infinity;
  const i = Math.floor(u);
  return edge[i] + (edge[i + 1] - edge[i]) * (u - i);
}
export function shockGap(air: ShieldAir) {
  // Schematic stand-off for a detached front; correct ordering of surface,
  // compressed layer and undisturbed gas, not a CFD solution of the bow shape.
  return 0.51 + 0.44 / air.compression;
}
function bow(y: number, gap: number) {
  return nose + gap - 0.17 * y * y - 0.038 * y ** 4;
}
export function shockCamera(w: number, h: number, zoom: number) {
  const wide = Math.min(w / 8.4, h / 5.45),
    close = Math.min(w / 1.75, h / 1.22);
  const scale = wide * (close / wide) ** zoom;
  const focusX = 0.47 + (nose + 0.30 - 0.47) * zoom;
  const cx = w * 0.5 - scale * focusX,
    cy = h * 0.53;
  const project = (x: number, y: number) => ({ x: cx + scale * x, y: cy + scale * y });
  return { scale, cx, cy, project };
}
// False colour represents the temperature rise, including very weak shocks.
export function parcelColor(temperature: number, incoming: number) {
  const rise = Math.max(0, temperature - incoming);
  const mix = rise / (rise + 750);
  return `rgb(${Math.round(145 + 110 * mix)}, ${Math.round(224 - 57 * mix)}, ${Math.round(231 - 125 * mix)})`;
}
interface Knot {
  x: number;
  y: number;
  t: number;
}
interface Lane {
  points: Knot[];
  period: number;
  hit: number;
  seed: number;
}
function lane(inlet: number, air: ShieldAir, gap: number, seed: number): Lane {
  const abs = Math.abs(inlet),
    sign = Math.sign(inlet),
    front = bow(inlet, gap);
  const points: Knot[] = [{ x: 14, y: inlet, t: 0 }];
  function add(x: number, y: number, velocity: number) {
    const p = points[points.length - 1];
    points.push({ x, y, t: p.t + Math.hypot(x - p.x, y - p.y) / velocity });
  }
  if (!air.shock) {
    // Schematic smooth streamlines around the hull, with no discontinuity upstream.
    for (let i = 1; i <= 96; i++) {
      const x = 14 - 27 * i / 96;
      const clearance = 2.15 * Math.exp(-0.5 * ((x - 0.2) / 1.9) ** 2);
      add(x, sign * Math.hypot(abs, clearance), 1);
    }
    return { points, hit: Infinity, period: points[points.length - 1].t, seed };
  }
  add(front, inlet, 1);
  const hit = points[1].t;
  const slope = 0.34 * abs + 0.152 * abs ** 3;
  const normalSpeed = Math.hypot(1 / air.compression, slope) / Math.hypot(1, slope);
  for (let i = 1; i <= 64; i++) {
    const along = ((3.28 + 0.28 * abs - abs) * i) / 64,
      y = abs + along;
    // Streamlines entering nearer the axis turn deeper inside the layer.
    // Preserve their ordering as they flow past the shoulder of the shield.
    const shoulder = Math.min(y, 1.82);
    const thickness = bow(shoulder, gap) - wall(shoulder) - 0.046 + (y - shoulder) * 0.8;
    const depth = thickness * (0.92 - 0.75 * abs / 3.28) * (1 - Math.exp(-along / 0.17));
    add(
      Math.max(wall(y) + 0.046, bow(y, gap) - depth),
      sign * y,
      normalSpeed + (1 - normalSpeed) * smoothStep(along / 1.8),
    );
  }
  add(-13, sign * (3.55 + 0.38 * abs), 1);
  return { points, hit, period: points[points.length - 1].t, seed };
}
function at(lane: Lane, t: number) {
  const points = lane.points;
  let lo = 0,
    hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t > t) hi = mid;
    else lo = mid;
  }
  const a = points[lo],
    b = points[hi],
    f = (t - a.t) / (b.t - a.t);
  return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) };
}
function noise(n: number) {
  const f = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return f - Math.floor(f);
}
type Ctx = CanvasRenderingContext2D;
function shockLine(g: Ctx, gap: number) {
  g.beginPath();
  for (let i = 0; i <= 96; i++) {
    const y = (i - 48) * 0.063,
      x = bow(y, gap);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
}
// Sample one continuous colour ramp through the gas, from the hull to the front.
// Its cross-section is warped to the bow at each output row so it holds up at full zoom.
function layerTint() {
  const strip = document.createElement('canvas');
  strip.width = 128;
  strip.height = 1;
  const ctx = strip.getContext('2d');
  if (ctx) {
    const tint = ctx.createLinearGradient(0, 0, strip.width, 0);
    tint.addColorStop(0, 'rgba(229,93,57,0.10)');
    tint.addColorStop(0.24, 'rgba(245,113,60,0.25)');
    tint.addColorStop(0.56, 'rgba(245,151,75,0.30)');
    tint.addColorStop(0.9, 'rgba(255,185,95,0.15)');
    tint.addColorStop(1, 'rgba(255,207,145,0.25)');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, strip.width, 1);
  }
  return strip;
}
export function createShockPainter(painted?: HTMLImageElement | null) {
  const hull = createCapsulePainter(275, painted),
    tint = layerTint();
  let previous: ShieldAir | undefined,
    lanes: Lane[] = [];
  return (
    canvas: HTMLCanvasElement,
    w: number,
    h: number,
    dpr: number,
    zoom: number,
    air: ShieldAir,
    distance: number,
    thermalTime: number,
  ) => {
    const g = canvas.getContext('2d');
    if (!g) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const gap = shockGap(air);
    if (air.speed > 0 && previous !== air) {
      lanes = Array.from({ length: 56 }, (_, i) =>
        lane((i - 27.5 + 0.3 * (noise(i) - 0.5)) * 0.096, air, gap, noise(i + 47)),
      );
      previous = air;
    }
    const { scale, cx, cy } = shockCamera(w, h, zoom);
    g.translate(cx, cy);
    g.scale(scale, scale);
    const hot = Math.min(1, Math.sqrt(air.heat) * 1.35);
    const compressed = air.shock;
    const warmColor = parcelColor(air.temperature, air.before.temperature);
    if (compressed) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = hot;
      const pixelScale = dpr * scale;
      const from = Math.max(0, Math.ceil(dpr * cy - 3.024 * pixelScale));
      const to = Math.min(canvas.height, Math.floor(dpr * cy + 3.024 * pixelScale));
      for (let row = from; row < to; row++) {
        const y = (row + 0.5 - dpr * cy) / pixelScale;
        const x = dpr * cx + (bow(y, gap) - gap) * pixelScale;
        g.drawImage(tint, x, row, gap * pixelScale, 1);
      }
      g.restore();
      for (const width of [0.105, 0.052, 0.016]) {
        shockLine(g, gap);
        g.lineWidth = width;
        g.strokeStyle = `rgba(255,197,123,${(0.12 + hot * 0.65) * (0.016 / width)})`;
        g.stroke();
      }
      g.restore();
    }
    // Equal upstream packet spacing. Slower travel through the compressed
    // layer increases the number of packets per unit length automatically.
    const dot = Math.max(1.15 / scale, 0.015 / (1 + zoom));
    if (!air.speed) {
      for (let row = -36; row <= 36; row++)
        for (let col = -28; col <= 28; col++) {
          const seed = (row + 36) * 61 + col + 28;
          const x = (col + noise(seed)) * 0.43 + 0.008 * Math.sin(thermalTime * 2 + seed),
            y = (row + noise(seed + 0.6)) * 0.13 + 0.008 * Math.cos(thermalTime * 2.7 + seed);
          g.fillStyle = '#98dce4aa';
          g.beginPath();
          g.arc(x, y, dot, 0, tau);
          g.fill();
        }
    }
    if (air.speed > 0)
      for (const l of lanes) {
        const spacing = 0.46 + 0.12 * l.seed;
        const count = Math.max(1, Math.round(l.period / spacing)),
          step = l.period / count;
        for (let i = 0; i < count; i++) {
          const t = (((distance + (i + l.seed) * step) % l.period) + l.period) % l.period;
          const p = at(l, t);
          if (
            Math.abs(cx + scale * p.x - w / 2) > w / 2 + 6 ||
            Math.abs(cy + scale * p.y - h / 2) > h / 2 + 6
          )
            continue;
          const downstream = t > l.hit && compressed;
          const seed = l.seed * 217 + i * 5.3;
          const agitation = Math.min(
            0.041,
            0.0075 *
              Math.sqrt((downstream ? air.temperature : air.before.temperature) / air.before.temperature),
          );
          const x = p.x + agitation * Math.sin(thermalTime * 2.4 + seed),
            y = p.y + agitation * Math.sin(thermalTime * 3.8 + seed * 1.9);
          g.fillStyle = downstream ? warmColor : '#91e0e7';
          g.globalAlpha = 0.48 + 0.38 * l.seed;
          if (t < l.hit && air.speed > 0) {
            g.beginPath();
            g.moveTo(x + 0.065 * Math.min(1, air.mach / 3), y);
            g.lineTo(x, y);
            g.lineWidth = dot * 0.85;
            g.strokeStyle = g.fillStyle;
            g.stroke();
          }
          g.beginPath();
          g.arc(x, y, dot * (0.8 + 0.38 * l.seed), 0, tau);
          g.fill();
        }
      }
    g.globalAlpha = 1;
    if (air.speed > 0) {
      const tracked = lanes[25],
        period = 9.5,
        age = ((distance % period) + period) % period;
      const t = (compressed ? tracked.hit - 1.8 : 10) + age;
      const lead = at(tracked, t),
        color = compressed && t > tracked.hit ? warmColor : '#b5f7f2';
      const radius = Math.max(9 / scale, 0.038),
        fade = Math.min(1, (period - age) * 3);
      g.save();
      g.globalAlpha = fade;
      g.lineWidth = 1.8 / scale;
      const tailStart = t - Math.min(0.65, age);
      const trail = (from: number, to: number, ink: string) => {
        if (to <= from) return;
        g.beginPath();
        for (let j = 0; j <= 12; j++) {
          const p = at(tracked, from + (to - from) * j / 12);
          if (j === 0) g.moveTo(p.x, p.y);
          else g.lineTo(p.x, p.y);
        }
        g.strokeStyle = ink;
        g.stroke();
      };
      trail(tailStart, Math.min(tracked.hit, t), '#b5f7f2');
      trail(Math.max(tracked.hit, tailStart), t, warmColor);
      g.beginPath();
      g.arc(lead.x, lead.y, radius, 0, tau);
      g.fillStyle = '#061729cc';
      g.fill();
      g.strokeStyle = '#172631';
      g.lineWidth = 4 / scale;
      g.stroke();
      g.strokeStyle = color;
      g.lineWidth = 2 / scale;
      g.stroke();
      g.fillStyle = color;
      g.beginPath();
      g.arc(lead.x, lead.y, radius * 0.5, 0, tau);
      g.fill();
      g.restore();
    }
    hull(g, { t: thermalTime, heat: 0, firing: false, canopy: 0 }, 1);
    if (hot > 0.015) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const [width, alpha] of [
        [0.065, 0.25],
        [0.027, 0.53],
        [0.008, 0.85],
      ]) {
        g.beginPath();
        for (let i = -64; i <= 64; i++) {
          const y = i * 0.028,
            x = wall(y);
          if (i === -64) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.lineWidth = width;
        g.strokeStyle = `rgba(255,162,92,${alpha * hot})`;
        g.stroke();
      }
      g.restore();
    }
  };
}
