import type { CapsuleState } from '../physics/capsuleReturn';

type Context = CanvasRenderingContext2D;
type Point = [number, number];
const tau = 2 * Math.PI;
// Axisymmetric educational crew vehicle in metres. Turn the shield toward
// the viewer slightly so its rim and depth remain visible in profile.
const profile = [
  [-1.61, 0.57],
  [-1.48, 0.72],
  [-1.29, 0.76],
  [-0.96, 1.09],
  [-0.34, 1.47],
  [0.46, 1.82],
  [0.67, 1.86],
  [0.79, 1.82],
  [1.01, 1.42],
  [1.16, 0.86],
  [1.22, 0.02],
];
const cos = 0.952,
  sin = 0.306;
function point(x: number, r: number, a: number): Point {
  return [cos * x - sin * r * Math.cos(a), r * Math.sin(a)];
}
export function shieldEdge(y: number) {
  let front = -Infinity;
  for (let i = 6; i < profile.length - 1; i++) {
    const [x, r] = profile[i],
      [end, rEnd] = profile[i + 1];
    for (let j = 0; j <= 8; j++) {
      const f = j / 8,
        ring = r + (rEnd - r) * f;
      if (ring >= Math.abs(y))
        front = Math.max(front, cos * (x + (end - x) * f) + sin * Math.sqrt(ring * ring - y * y));
    }
  }
  return front;
}
function polygon(g: Context, points: Point[], fill: string | CanvasGradient) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const p of points.slice(1)) g.lineTo(...p);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
function line(g: Context, a: Point, b: Point, width: number, color: string) {
  g.beginPath();
  g.moveTo(...a);
  g.lineTo(...b);
  g.lineWidth = width;
  g.strokeStyle = color;
  g.stroke();
}
function ellipse(g: Context, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, tau);
  g.fill();
}
function curve(g: Context, d: string, fill: string | CanvasGradient) {
  g.fillStyle = fill;
  g.fill(new Path2D(d));
}
function craft(detail: number, painted?: HTMLImageElement | null) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = Math.ceil(4.13 * detail);
  const g = sprite.getContext('2d')!;
  g.translate(sprite.width / 2, sprite.height / 2);
  g.scale(detail, detail);
  const faces: { depth: number; p: Point[]; fill: string }[] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [x, r] = profile[i],
      [X, R] = profile[i + 1];
    const normalX = (r - R) / Math.hypot(X - x, R - r),
      normalR = (X - x) / Math.hypot(X - x, R - r);
    for (let j = 0; j < 72; j++) {
      const a = (j * tau) / 72,
        b = ((j + 1) * tau) / 72,
        mid = (a + b) / 2;
      const light = Math.max(0, 0.19 * normalX + normalR * (0.51 * Math.cos(mid) - 0.82 * Math.sin(mid)));
      const reflection = Math.max(0, Math.cos(mid + 0.66)) ** 14;
      const tile = j % 6 === 0 && i >= 2 && i <= 4 ? -0.038 : 0;
      const shade = 0.38 + 0.59 * light + 0.1 * reflection + tile;
      const base =
        i < 2 ? [100, 119, 130] : i === 5 ? [183, 137, 88] : i >= 6 ? [61, 71, 80] : [222, 230, 223];
      const fill = 'rgb(' + base.map((n) => Math.min(255, Math.round(n * shade))).join(',') + ')';
      faces.push({
        depth: ((x + X) * sin) / 2 + (cos * (r + R) * Math.cos(mid)) / 2,
        p: [point(x, r, a), point(X, R, a), point(X, R, b), point(x, r, b)],
        fill,
      });
    }
  }
  faces.sort((a, b) => a.depth - b.depth);
  for (const f of faces) {
    polygon(g, f.p, f.fill);
    g.strokeStyle = f.fill;
    g.lineWidth = 0.009;
    g.stroke();
  }
  // Two inset observation windows, with seals and reflections in laminated glass.
  for (const [x, y, scale] of [
    [-0.71, -0.36, 0.84],
    [-0.38, 0.37, 0.68],
  ]) {
    g.save();
    g.translate(x, y);
    g.rotate(-0.12);
    g.scale(scale, scale);
    curve(
      g,
      'M-.24 -.28 Q-.28 -.32 -.17 -.37 L.19 -.42 Q.34 -.44 .34 -.28 L.29 .19 Q.28 .31 .15 .32 L-.16 .29 Q-.25 .28 -.25 .17Z',
      '#758891',
    );
    curve(
      g,
      'M-.20 -.23 Q-.20 -.29 -.12 -.30 L.17 -.34 Q.25 -.35 .25 -.24 L.21 .15 Q.20 .22 .12 .22 L-.12 .20 Q-.19 .20 -.19 .13Z',
      '#142632',
    );
    const glass = g.createLinearGradient(-0.12, -0.27, 0.16, 0.2);
    glass.addColorStop(0, '#a9d9df');
    glass.addColorStop(0.39, '#45758a');
    glass.addColorStop(0.46, '#274252');
    glass.addColorStop(1, '#102334');
    curve(g, 'M-.15 -.23 L.20 -.29 .16 .14 -.14 .12Z', glass);
    line(g, [-0.125, -0.14], [0.17, -0.22], 0.018, '#d8f6f9a6');
    g.restore();
  }
  curve(g, 'M-.27 -.9 L.16 -1.09 .29 -1.0 -.13 -.82Z', '#cb8046');
  for (const y of [-0.81, 0.86]) {
    ellipse(g, 0.3, y, 0.13, 0.15, '#87969c');
    ellipse(g, 0.33, y, 0.092, 0.112, '#293b46');
    ellipse(g, 0.35, y, 0.053, 0.067, '#121f29');
  }
  for (let j = 0; j < 10; j++) {
    const a = -1.35 + j * 0.3;
    const [x, y] = point(0.65, 1.84, a);
    ellipse(g, x - 0.025, y, 0.014, 0.018, '#d6c4a1');
  }
  if (painted) {
    // Register the painted cel to the projected hull. Source-atop preserves the
    // exact shield boundary used for airflow, wall measurements and plasma.
    g.globalCompositeOperation = 'source-atop';
    g.drawImage(painted, -1.71, -1.86, 3.12, 3.72);
  }
  return sprite;
}
function parachutes(g: Context, amount: number, pixelsPerMetre: number, silk?: HTMLImageElement | null) {
  if (amount <= 0) return;
  const spread = Math.sqrt(amount); // Projected canopy area grows with the opening used for drag.
  const lineLength = 1.45 + (21 - 1.45) * spread;
  for (const [i, contraction] of [
    [-1, 0.85],
    [1, 0.85],
    [0, 1],
  ]) {
    const y = i * 13 * spread,
      x = -lineLength * contraction,
      breadth = 8 * spread;
    const width = Math.max(0.055, 0.85 / pixelsPerMetre);
    for (const frac of [-0.98, -0.65, -0.3, 0.3, 0.65, 0.98]) {
      const anchor: Point = [-1.45, 0.4 * frac];
      const hem: Point = [x + (silk ? -0.8 : 0.7) * spread, y + breadth * frac];
      line(g, anchor, hem, width * 2.4, '#13243966');
      line(g, anchor, hem, width, '#fff5dbd9');
    }
    g.save();
    g.translate(x, y);
    g.scale(spread, spread);
    if (silk) {
      g.rotate(-Math.PI / 2);
      g.drawImage(silk, -8, -6.3, 16, 7.3);
    } else for (let j = 0; j < 12; j++) {
      const a = -Math.PI / 2 + (j * Math.PI) / 12,
        b = a + Math.PI / 12;
      const Y = 8 * Math.sin(a),
        Z = 8 * Math.sin(b);
      const dark = j % 3 === 0;
      const fabric = g.createLinearGradient(-6, 0, 1.15, 0);
      fabric.addColorStop(0, dark ? '#ca553a' : '#fff0d4');
      fabric.addColorStop(0.65, dark ? '#e87750' : '#f5dcb7');
      fabric.addColorStop(1, dark ? '#963e36' : '#bca895');
      g.fillStyle = fabric;
      g.beginPath();
      g.moveTo(0.7, Y);
      g.lineTo(-6 * Math.cos(a), Y);
      g.lineTo(-6 * Math.cos(b), Z);
      g.lineTo(0.7, Z);
      g.quadraticCurveTo(1.4, (Y + Z) / 2, 0.7, Y);
      g.fill();
      line(g, [-6 * Math.cos(a), Y], [0.7, Y], 0.045, '#79605662');
    }
    g.restore();
  }
}
export function createCapsulePainter(detail = 124, painted?: HTMLImageElement | null, silk?: HTMLImageElement | null) {
  const hull = craft(detail, painted);
  const extent = hull.width / detail;
  return (
    g: Context,
    state: Pick<CapsuleState, 'heat' | 'firing' | 'canopy' | 't'>,
    pixelsPerMetre: number,
  ) => {
    g.save();
    g.scale(pixelsPerMetre, pixelsPerMetre);
    if (state.firing) {
      for (const y of [-0.81, 0.86]) {
        const flicker = 0.95 + 0.09 * Math.sin(9 * state.t + y);
        const jet = g.createLinearGradient(0.32, 0, 3.05, 0);
        jet.addColorStop(0, '#e6fdff');
        jet.addColorStop(0.17, '#8dd7fe');
        jet.addColorStop(0.44, '#4f93f2a8');
        jet.addColorStop(1, '#638df200');
        g.save();
        g.translate(0.02, y);
        g.scale(flicker, 1);
        curve(g, 'M.29 -.075 Q1.25 -.13 3.18 -.31 Q3.46 0 3.18 .31 Q1.3 .13 .29 .075Z', jet);
        const core = g.createLinearGradient(0.5, 0, 2.1, 0);
        core.addColorStop(0, '#e4fbff');
        core.addColorStop(0.5, '#b6efffe6');
        core.addColorStop(1, '#6ab9ff00');
        curve(g, 'M.4 -.045 Q1.02 -.09 2.1 0 Q1 .1 .4 .045Z', core);
        g.restore();
      }
    }
    if (state.heat > 0.015) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const glow = g.createLinearGradient(-4, 0, 1.62, 0);
      glow.addColorStop(0, '#d64c2800');
      glow.addColorStop(0.45, '#de5836');
      glow.addColorStop(0.77, '#ff844a');
      glow.addColorStop(0.95, '#ffc179');
      glow.addColorStop(1, '#fff2c4');
      g.strokeStyle = glow;
      g.lineCap = 'round';
      // The luminous layer wraps the blunt shield and fades into the wake.
      for (let layer = 0; layer < 12; layer++) {
        const lift = layer / 11,
          shoulder = 1.66 + 0.21 * lift;
        const bow = 1.57 + 0.17 * lift;
        const tail = 1.81 + 0.69 * lift + 0.044 * Math.sin(state.t * 0.7 + layer * 0.2);
        g.globalAlpha = state.heat * (0.14 + 0.57 * (1 - lift) ** 2);
        g.lineWidth = 0.055 + 0.11 * lift;
        g.beginPath();
        g.moveTo(-4, -tail);
        g.bezierCurveTo(-1.5, -tail, 0.5, -shoulder, 0.89, -1.41);
        g.bezierCurveTo(bow, -0.76, bow, 0.76, 0.89, 1.41);
        g.bezierCurveTo(0.5, shoulder, -1.8, tail, -4, tail);
        g.stroke();
      }
      g.restore();
    }
    parachutes(g, state.canopy, pixelsPerMetre, silk);
    g.drawImage(hull, -extent / 2, -extent / 2, extent, extent);
    g.restore();
  };
}
