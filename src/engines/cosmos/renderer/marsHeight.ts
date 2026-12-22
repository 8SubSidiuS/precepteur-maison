import grid from './mars-mola-height.json';

let meters: Int16Array | undefined;
/** MOLA heights above the Martian areoid, in metres. Texture coordinates go east and south. */
export function marsElevation(u: number, v: number) {
  if (!meters) {
    meters = Int16Array.from(atob(grid.bytes), (c) => grid.offsetM + grid.stepM * c.charCodeAt(0));
  }
  const x = (u - Math.floor(u)) * grid.width - 0.5,
    y = Math.max(0, Math.min(grid.height - 1, v * grid.height - 0.5));
  const west = Math.floor(x),
    north = Math.floor(y),
    fx = x - west,
    fy = y - north;
  const i = (west + grid.width) % grid.width,
    j = (i + 1) % grid.width,
    a = north * grid.width,
    b = Math.min(north + 1, grid.height - 1) * grid.width;
  return (
    (meters[a + i] * (1 - fx) + meters[a + j] * fx) * (1 - fy) +
    (meters[b + i] * (1 - fx) + meters[b + j] * fx) * fy
  );
}
