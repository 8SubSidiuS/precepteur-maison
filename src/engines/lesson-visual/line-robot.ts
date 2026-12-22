export type Bend = 'gauche' | 'droite';
export type Point = { x: number; y: number };
export type Pose = Point & { heading: number };

export const robotStart: Pose = { x: 180, y: 193, heading: 0 };
const radius = 86;
const axle = 32;
const lookAhead = 32;
export const sensorSpacing = 8;
export const steps = 72;
const dt = 2.6 / steps;
export const cruise = 40;

export const wheelPresets = [
  { value: 0, label: 'Arrêt' },
  { value: 33, label: 'Ralenti' },
  { value: 40, label: 'Normal' },
  { value: 48, label: 'Rapide' },
] as const;

export function wheelSpeedLabel(speed: number): string {
  const rounded = Math.round(speed);
  if (rounded === 0) return 'À l’arrêt';
  if (rounded < 28) return 'Lent';
  if (rounded < 37) return 'Ralenti';
  if (rounded <= 43) return 'Normal';
  if (rounded <= 52) return 'Rapide (pousse fort)';
  return 'Très rapide (pousse très fort)';
}

// All distances are in board units. The robot faces up at heading zero.
export function track(bend: Bend): Point[] {
  const side = bend === 'gauche' ? -1 : 1;
  const arc = Array.from({ length: 73 }, (_, i) => {
    const a = (1.65 * i) / 72;
    return { x: robotStart.x + side * radius * (1 - Math.cos(a)), y: robotStart.y - radius * Math.sin(a) };
  });
  const end = arc[arc.length - 1];
  return [{ x: robotStart.x, y: 252 }, ...arc, { x: end.x + side * 105 * Math.sin(1.65), y: end.y - 105 * Math.cos(1.65) }];
}

export function distanceToLine(point: Point, path: Point[]) {
  let distance = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
    distance = Math.min(distance, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return distance;
}
export function sensorPosition(pose: Pose, offset: number): Point {
  return {
    x: pose.x + Math.cos(pose.heading) * offset + Math.sin(pose.heading) * lookAhead,
    y: pose.y + Math.sin(pose.heading) * offset - Math.cos(pose.heading) * lookAhead,
  };
}
export function light(pose: Pose, offset: number, path: Point[]) {
  const distance = distanceToLine(sensorPosition(pose, offset), path);
  return Math.round(12 + 74 * Math.max(0, Math.min(1, (distance - 3) / 6)));
}

export function guidedWheels(p: Pose, path: Point[]) {
  const difference = light(p, sensorSpacing, path) - light(p, -sensorSpacing, path);
  return { left: cruise - difference * 0.145, right: cruise + difference * 0.145 };
}

export function drive(path: Point[], left: number, right: number, automatic: boolean) {
  const poses = [robotStart];
  for (let i = 0; i < steps; i++) {
    const p = poses[i];
    // The darker side slows down. The two front sensors read the actual painted track.
    const { left: l, right: r } = automatic ? guidedWheels(p, path) : { left, right };
    const turn = ((l - r) * dt) / axle;
    const heading = p.heading + turn;
    const travel = ((l + r) * dt) / 2;
    poses.push({
      x: p.x + Math.sin(p.heading + turn / 2) * travel,
      y: p.y - Math.cos(p.heading + turn / 2) * travel,
      heading,
    });
  }
  return poses;
}

export function rideResult(poses: Pose[], path: Point[]) {
  const travelled = poses.reduce((d, p, i) => (i ? d + Math.hypot(p.x - poses[i - 1].x, p.y - poses[i - 1].y) : d), 0);
  if (travelled < 1) return 'Le robot est resté au départ : ses deux roues sont à l’arrêt.';
  return poses.every((p) => distanceToLine(p, path) <= 6)
    ? 'Le robot est resté sur la ligne pendant cet essai.'
    : 'La trace bleue quitte la ligne noire. Change la vitesse d’une roue, puis réessaie.';
}
