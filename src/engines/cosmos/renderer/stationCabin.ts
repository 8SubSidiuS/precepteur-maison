import { basketball } from '../physics/ballDrop';
import { smoothStep, type StationState } from '../physics/stationFlight';
import { basketballMaterial } from './ballCourt';
import type { stationCamera } from './stationCamera';

type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
function rect(
  g: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: Paint,
  edge?: string,
  line = 0.012,
) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = line;
    g.stroke();
  }
}
function line(g: Ctx, x: number, y: number, X: number, Y: number, width: number, color: Paint) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(X, Y);
  g.lineWidth = width;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.stroke();
}
function ellipse(g: Ctx, x: number, y: number, rx: number, ry: number, fill: Paint) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  g.fill();
}
function gradient(g: Ctx, x: number, y: number, X: number, Y: number, stops: readonly string[]) {
  const p = g.createLinearGradient(x, y, X, Y);
  stops.forEach((s, i) => p.addColorStop(i / (stops.length - 1), s));
  return p;
}
function plate(g: Ctx, d: string, fill: Paint) {
  g.fillStyle = fill;
  g.fill(new Path2D(d));
}
function sprite(w: number, h: number, px: number, paint: (g: Ctx) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * px);
  canvas.height = Math.round(h * px);
  const g = canvas.getContext('2d')!;
  g.translate(canvas.width / 2, canvas.height / 2);
  g.scale(px, px);
  paint(g);
  return canvas;
}
function rail(g: Ctx, x: number, y: number, length: number) {
  rect(g, x - 0.03, y - 0.025, 0.08, 0.085, 0.014, '#3b5260');
  rect(g, x + length - 0.045, y - 0.025, 0.08, 0.085, 0.014, '#3b5260');
  line(g, x, y + 0.035, x + length, y + 0.035, 0.045, '#8a501d');
  line(g, x, y + 0.013, x + length, y + 0.013, 0.031, '#ffbf65');
}

// Pressure module in cutaway. Panels, sliding storage bags, lighting and
// the bevelled hatch are built in metres and stay attached as the camera moves.
function inside(g: Ctx) {
  const wall = gradient(g, 0, -1.65, 0, 1.65, ['#536671', '#d5dcda', '#e2e4db', '#a7b8bd', '#4d6574']);
  rect(g, -3.8, -1.64, 7.6, 3.28, 0.32, wall, '#344c5b', 0.035);
  g.save();
  g.clip();
  for (let i = -3; i <= 3; i++) {
    const x = i * 1.07;
    rect(g, x - 0.51, -1.31, 1.02, 0.4, 0.055, '#819497', '#536871');
    rect(
      g,
      x - 0.485,
      -1.27,
      0.97,
      0.32,
      0.035,
      gradient(g, x, -1.3, x, -0.92, ['#afbebf', '#edf0e8', '#b2c1c4']),
    );
    line(g, x - 0.32, -1.01, x + 0.31, -1.01, 0.028, '#92a3a6');
    const door = gradient(g, x - 0.5, -0.84, x + 0.18, 0.82, ['#e3e8df', '#cad4cf', '#adbdbd']);
    rect(g, x - 0.51, -0.84, 1.02, 1.68, 0.058, door, '#839697');
    line(g, x - 0.41, -0.805, x + 0.39, -0.805, 0.012, '#f4f4e8');
    rect(g, x - 0.39, 0.54, 0.19, 0.079, 0.009, '#f0ecda');
    for (let row = 0; row < 3; row++)
      line(g, x - 0.372, 0.56 + row * 0.014, x - 0.24 + row * 0.012, 0.56 + row * 0.014, 0.005, '#667a80');
    for (const dx of [-0.43, 0.43])
      for (const yy of [-0.75, 0.74]) ellipse(g, x + dx, yy, 0.016, 0.016, '#75878b');
    rect(
      g,
      x - 0.45,
      0.87,
      0.9,
      0.4,
      0.045,
      gradient(g, x, 0.87, x, 1.28, ['#a8b5b6', '#cbd4ce', '#acb9b7']),
      '#75898e',
    );
    line(g, x - 0.24, 1.08, x + 0.24, 1.08, 0.032, '#849596');
    line(g, x - 0.19, 1.1, x + 0.19, 1.1, 0.025, '#d8dfd8');
  }
  // Equipment racks and recessed ventilation louvers.
  for (const x of [-2.65, -1.75, 2.55]) {
    rect(g, x - 0.34, -0.59, 0.68, 1.18, 0.065, '#647982', '#4e6670', 0.019);
    rect(g, x - 0.305, -0.54, 0.61, 0.53, 0.045, '#273c4a');
    for (let i = 0; i < 7; i++)
      line(g, x - 0.23, -0.46 + i * 0.054, x + 0.22, -0.46 + i * 0.054, 0.016, '#637b87');
    rect(g, x - 0.29, 0.045, 0.58, 0.48, 0.035, '#c2cfce');
    for (let i = 0; i < 3; i++) {
      ellipse(g, x - 0.17 + i * 0.13, 0.18, 0.028, 0.028, i === 0 ? '#5ca49b' : '#586e78');
    }
    rail(g, x - 0.19, 0.37, 0.38);
  }
  // A pressure hatch with a thick seal, cam latches and a small dark window.
  const hx = 1.31,
    hy = -0.01;
  ellipse(g, hx + 0.028, hy + 0.05, 0.65, 0.75, '#80949c');
  ellipse(
    g,
    hx,
    hy,
    0.65,
    0.75,
    gradient(g, 0.69, -0.64, 1.85, 0.82, ['#faf5df', '#b4c5c6', '#576e7b', '#bacaca']),
  );
  ellipse(g, hx, hy, 0.556, 0.655, '#5b6c72');
  ellipse(g, hx, hy, 0.525, 0.624, gradient(g, 0.8, -0.6, 1.84, 0.62, ['#cbd7d3', '#e7e8d9', '#9bafb1']));
  ellipse(g, hx, hy - 0.13, 0.305, 0.328, '#70868b');
  ellipse(
    g,
    hx,
    hy - 0.14,
    0.275,
    0.3,
    gradient(g, 1.05, -0.4, 1.57, 0.16, ['#415f72', '#112338', '#101e2d']),
  );
  g.save();
  g.beginPath();
  g.ellipse(hx, hy - 0.14, 0.266, 0.285, 0, 0, Math.PI * 2);
  g.clip();
  plate(g, 'M.98 -.45 1.13 -.47 1.67 .09 1.57 .15Z', '#b1cede28');
  g.restore();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ellipse(g, hx + 0.593 * Math.cos(a), hy + 0.693 * Math.sin(a), 0.022, 0.022, '#667780');
  }
  rail(g, hx - 0.17, hy + 0.33, 0.34);
  for (const x of [-3.18, -1.35, 0.72, 2.13, 3.18]) rail(g, x - 0.14, -0.76, 0.28);
  for (const side of [-1, 1]) {
    const y = side * 1.43;
    line(g, -3.67, y, 3.67, y, 0.12, '#41586a');
    line(g, -3.62, y - 0.024, 3.62, y - 0.024, 0.046, '#9fb6bd');
  }
  for (const x of [-2.12, 0, 2.12]) {
    rect(g, x - 0.86, -1.54, 1.72, 0.071, 0.03, '#708389');
    rect(g, x - 0.8, -1.53, 1.6, 0.042, 0.017, '#fff3ce');
  }
  g.restore();
}

function arrayWing(g: Ctx, side: number) {
  g.save();
  g.scale(side, 1);
  // A rigid aluminium truss, two articulated pairs of photovoltaic wings.
  const metal = gradient(g, 0, -0.76, 0, 0.76, ['#d5dbd9', '#617c88', '#bbcccf']);
  for (const y of [-0.6, 0.6]) line(g, 3.3, y, 34.8, y, 0.16, metal);
  for (let i = 0; i < 15; i++) {
    const x = 3.5 + 2.06 * i;
    line(g, x, -0.6, x + 2.06, 0.6, 0.09, '#8196a1');
    line(g, x, 0.6, x + 2.06, -0.6, 0.08, '#adbdc0');
  }
  for (const x of [15.4, 27.2]) {
    line(g, x, -10.8, x, 10.8, 0.34, '#a1acb1');
    for (const sign of [-1, 1]) {
      g.save();
      g.scale(1, sign);
      rect(g, x - 4.9, 1.6, 9.8, 9.4, 0.17, '#a78a62', '#4e5154', 0.095);
      for (let col = 0; col < 4; col++)
        for (let row = 0; row < 5; row++) {
          const bx = x - 4.69 + col * 2.37,
            by = 1.84 + row * 1.81;
          const p = gradient(g, bx, by, bx + 2.22, by + 1.66, ['#293e63', '#3f6285', '#253b62']);
          g.fillStyle = p;
          g.fillRect(bx, by, 2.22, 1.67);
          for (let j = 1; j < 4; j++)
            line(g, bx, by + j * 0.416, bx + 2.22, by + j * 0.416, 0.025, '#748ba3');
        }
      g.restore();
    }
  }
  for (const x of [6.8, 9.9]) {
    rect(g, x - 1.26, -6.8, 2.52, 5.64, 0.1, '#cfdbd8', '#798d96', 0.1);
    for (let i = 1; i < 7; i++) line(g, x - 1.18, -6.8 + i * 0.8, x + 1.18, -6.8 + i * 0.8, 0.075, '#8f9f9f');
  }
  g.restore();
}
function hull(g: Ctx, x: number, y: number, w: number, h: number) {
  const skin = gradient(g, 0, y, 0, y + h, ['#667e8a', '#e5ebe4', '#bacaca', '#7d939f', '#344b5a']);
  rect(g, x, y, w, h, h * 0.4, skin, '#475f6e', 0.08);
  for (let i = 1; i < 5; i++) {
    const seam = x + (w * i) / 5;
    line(g, seam, y + 0.13, seam, y + h - 0.13, 0.09, '#788f98');
    line(g, seam + 0.1, y + 0.15, seam + 0.1, y + h - 0.18, 0.09, '#e5ebe2');
  }
}
function outside(g: Ctx) {
  arrayWing(g, -1);
  arrayWing(g, 1);
  g.save();
  g.rotate(Math.PI / 2);
  hull(g, -5.6, -1.28, 11.2, 2.56);
  g.restore();
  hull(g, -9, -1.08, 6.8, 2.16);
  hull(g, 2.1, -1.1, 6.7, 2.2);
  hull(g, -4.05, -1.73, 8.1, 3.46);
  for (const x of [-4.0, 3.85]) rect(g, x, -1.09, 0.26, 2.18, 0.06, '#9a7553');
  ellipse(g, 0, -4.86, 0.74, 0.45, '#728c99');
  line(g, 0, -5.3, 0, -6.9, 0.12, '#cdd7d7');
  ellipse(g, 0, -6.98, 1.13, 0.38, '#cad3d3');
}

// Side-on floating pose. The palm withdraws; all translation of the body and
// basketball is supplied by their independently propagated orbital states.
function crew(g: Ctx, x: number, y: number, t: number) {
  const open = smoothStep(Math.min(1, t / 1.25));
  g.save();
  g.translate(x, y);
  const cloth = gradient(g, -0.23, -0.43, 0.2, 0.28, ['#27495d', '#427b89', '#70a6a6']);
  line(g, -0.11, 0.11, -0.36, 0.47, 0.177, '#263e50');
  line(g, -0.36, 0.47, -0.66, 0.34, 0.129, '#314b5b');
  line(g, -0.66, 0.35, -0.73, 0.22, 0.1, '#c7cfc4');
  line(g, 0.025, 0.15, 0.19, 0.48, 0.18, '#3a5367');
  line(g, 0.19, 0.48, 0.012, 0.77, 0.135, '#30485d');
  line(g, 0.01, 0.76, -0.12, 0.77, 0.096, '#e1dfcf');
  // Kneepad, cloth folds and soft shoes give the bent legs volume.
  plate(g, 'M.112 .436 Q.164 .39 .211 .405 L.259 .461 Q.25 .5 .205 .53 L.145 .502Z', '#516d79');
  line(g, 0.123, 0.414, 0.2, 0.451, 0.012, '#829697');
  line(g, -0.314, 0.43, -0.376, 0.459, 0.014, '#547381');
  line(g, -0.596, 0.349, -0.632, 0.397, 0.014, '#607d88');
  plate(
    g,
    'M.047 .70 Q.063 .746 .043 .785 Q.007 .818 -.116 .824 Q-.172 .822 -.179 .801 Q-.187 .778 -.148 .757 L-.068 .732 -.047 .693Z',
    '#bfc6bb',
  );
  line(g, -0.159, 0.803, 0.028, 0.789, 0.017, '#677d82');
  line(g, -0.077, 0.747, -0.05, 0.769, 0.009, '#f8f2d7');
  line(g, -0.13, -0.33, -0.31, -0.045, 0.104, '#3b6874');
  line(g, -0.31, -0.045, -0.1, 0.045, 0.079, '#c18965');
  plate(
    g,
    'M-.18 -.36 Q-.14 -.45 .035 -.425 Q.18 -.414 .19 -.27 L.095 .17 Q-.03 .255 -.19 .155 L-.213 -.11 Z',
    cloth,
  );
  line(g, -0.17, 0.115, 0.1, 0.155, 0.045, '#253f4d');
  line(g, -0.048, -0.369, -0.092, 0.098, 0.012, '#c8d8cd');
  rect(g, -0.1, -0.284, 0.101, 0.064, 0.009, '#96b9b1');
  line(g, -0.09, -0.247, -0.01, -0.241, 0.013, '#4e7881');
  plate(g, 'M-.183 -.33 Q-.134 -.365 -.113 -.356 L-.14 -.112 Q-.163 -.036 -.182 -.014Z', '#55909a');
  plate(g, 'M.137 -.286 L.158 -.26 .101 .114 -.022 .12 Q.07 -.007 .137 -.286Z', '#29576c');
  line(g, -0.177, 0.032, -0.104, 0.042, 0.012, '#7eafac');
  line(g, 0.003, 0.06, 0.072, 0.003, 0.01, '#82b4b1');
  line(g, -0.009, -0.407, 0.017, -0.365, 0.016, '#7eaaa6');
  rect(g, -0.062, 0.114, 0.041, 0.045, 0.005, '#afbdab', '#486371', 0.006);
  const skin = gradient(g, -0.11, -0.61, 0.18, -0.37, ['#a46b51', '#dfaa80', '#f4c59a']);
  line(g, -0.004, -0.47, 0.004, -0.39, 0.097, '#c99470');
  plate(
    g,
    'M-.092 -.574 Q-.116 -.697 .019 -.705 Q.143 -.714 .152 -.571 L.181 -.514 .151 -.502 Q.138 -.423 .093 -.424 Q-.046 -.428 -.092 -.574Z',
    skin,
  );
  plate(
    g,
    'M-.086 -.474 Q-.134 -.493 -.151 -.555 Q-.208 -.604 -.185 -.661 Q-.151 -.639 -.123 -.651 Q-.151 -.724 -.077 -.748 Q-.034 -.795 .035 -.746 Q.144 -.771 .162 -.669 Q.172 -.638 .117 -.624 Q.038 -.681 -.013 -.595 L-.038 -.520Z',
    '#423b39',
  );
  plate(
    g,
    'M-.123 -.653 Q-.151 -.710 -.088 -.724 Q-.118 -.695 -.098 -.660 Q-.059 -.749 -.012 -.741 Q-.055 -.686 -.045 -.648Z',
    '#574942',
  );
  line(g, 0.108, -0.576, 0.14, -0.57, 0.009, '#725544');
  ellipse(g, -0.019, -0.525, 0.023, 0.035, '#d49c79');
  ellipse(g, 0.122, -0.552, 0.008, 0.0065, '#463830');
  line(g, 0.125, -0.471, 0.15, -0.478, 0.006, '#995f51');
  const wx = 0.535 - 0.255 * open,
    wy = 0.134 + 0.071 * open;
  const ex = 0.32 - 0.11 * open,
    ey = -0.095 + 0.037 * open;
  line(g, 0.105, -0.323, ex, ey, 0.112, cloth);
  const bx = 0.105 + (ex - 0.105) * 0.4,
    by = -0.323 + (ey + 0.323) * 0.4;
  ellipse(g, bx, by, 0.03, 0.04, '#233f56');
  ellipse(g, bx, by, 0.022, 0.029, '#88acaf');
  line(g, bx - 0.013, by + 0.008, bx + 0.012, by - 0.008, 0.008, '#f2ca7f');
  line(g, ex, ey, wx, wy, 0.074, skin);
  line(g, ex, ey, ex + 0.034, ey + 0.036, 0.096, '#375966');
  g.save();
  g.translate(wx, wy);
  g.rotate(open * 0.29);
  plate(
    g,
    'M-.024 -.023 Q.035 -.054 .066 -.037 Q.10 -.003 .146 -.016 L.174 -.029 Q.188 -.030 .176 -.013 Q.129 .025 .068 .031 Q.019 .031 -.019 .017Z',
    skin,
  );
  line(g, 0.039, -0.02, 0.065, -0.07 + 0.044 * open, 0.023, skin);
  g.restore();
  g.restore();
}

// Coordinates are fractions of the square character cel. The elbow is the seam
// between the sleeve and the painted forearm, the palm touches the ball at t=0.
function paintedCrew(g: Ctx, cel: HTMLImageElement, state: StationState) {
  const edge = cel.naturalWidth;
  g.save();
  g.translate(state.astronaut.along + 0.69, -state.astronaut.out + basketball.radiusM);
  g.scale(1.55, 1.55);
  g.translate(-0.918, -0.207);
  const elbow = 0.718, seam = 0.696;
  g.save();
  g.translate(elbow, 0.301);
  g.rotate(0.65 * smoothStep(Math.min(1, state.t / 1.25)));
  g.translate(-elbow, -0.301);
  g.drawImage(cel, edge * seam, 0, edge * (1 - seam), edge, seam, 0, 1 - seam, 1);
  g.restore();
  g.drawImage(cel, 0, 0, edge * elbow, edge, 0, 0, elbow, 1);
  g.restore();
}

export function createStationPainter() {
  let exterior: HTMLCanvasElement | undefined;
  const cabin = sprite(8, 3.55, 185, inside);
  const ball = basketballMaterial(0.78, false);
  return (
    canvas: HTMLCanvasElement,
    w: number,
    h: number,
    dpr: number,
    state: StationState,
    camera: ReturnType<typeof stationCamera>,
    zoom: number,
    wall: HTMLImageElement | null,
    astronaut: HTMLImageElement | null,
    hullImage: HTMLImageElement | null,
  ) => {
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width, height);
    if (72 / camera.mpp < 2) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.translate(camera.station.x, camera.station.y);
    g.rotate(camera.angle);
    g.scale(1 / camera.mpp, 1 / camera.mpp);
    // The detailed cabin and the hull occupy the same pressure vessel.
    // The full-size hull and the cutaway share the same centre and projection.
    if (zoom > 0.08 || w * camera.mpp > 7.6 || h * camera.mpp > 3.28) {
      const hull = hullImage?.complete && hullImage.naturalWidth
        ? hullImage
        : (exterior ??= sprite(72, 24, 23, outside));
      g.drawImage(hull, -36, -12, 72, 24);
    }
    const cutaway = 1 - smoothStep((zoom - 0.17) / 0.17);
    if (cutaway > 0) {
      g.globalAlpha = cutaway;
      if (wall?.complete && wall.naturalWidth) {
        g.save();
        g.beginPath();
        g.roundRect(-3.8, -1.64, 7.6, 3.28, 0.32);
        g.clip();
        g.drawImage(wall, -3.8, -1.64, 7.6, 3.28);
        g.restore();
      } else g.drawImage(cabin, -4, -1.775, 8, 3.55);
      if (astronaut?.complete && astronaut.naturalWidth) paintedCrew(g, astronaut, state);
      else crew(g, state.astronaut.along, -state.astronaut.out, state.t);
      const r = basketball.radiusM;
      g.drawImage(ball, state.ball.along - r, -state.ball.out - r, 2 * r, 2 * r);
      g.globalAlpha = 1;
    }
  };
}
