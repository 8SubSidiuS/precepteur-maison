type Size = { width: number; height: number };
type Origin = [number, number, number];
type Layout = Size & { depth: number; origins: Origin[] };

// A padded layer per crater costs 13 times the area of Buto on Ganymede.
// Try descending-height shelves at a few widths. The draw order remains the
// survey order and texSubImage3D can use the original buffers directly.
export function impactAtlas(regions: readonly Size[], limit: number, pack: boolean): Layout {
  const maxWidth = Math.max(...regions.map((r) => r.width));
  const maxHeight = Math.max(...regions.map((r) => r.height));
  let best: Layout = {
    width: maxWidth,
    height: maxHeight,
    depth: regions.length,
    origins: regions.map((_, i) => [0, 0, i]),
  };
  if (!pack || regions.length < 2) return best;
  const ordered = regions.map((r, index) => ({ ...r, index })).sort((a, b) => b.height - a.height);
  const gap = 16;
  for (let width = maxWidth; width <= Math.min(limit, 4096); width += 32) {
    let height = 0,
      used = 0;
    const shelves: { y: number; right: number }[] = [];
    const origins: Origin[] = [];
    for (const box of ordered) {
      let shelf = shelves.find((s) => s.right + box.width <= width);
      if (!shelf) {
        shelf = { y: height, right: 0 };
        shelves.push(shelf);
        height += box.height + gap;
      }
      origins[box.index] = [shelf.right, shelf.y, 0];
      used = Math.max(used, shelf.right + box.width);
      shelf.right += box.width + gap;
    }
    height -= gap;
    if (height <= limit && used * height < best.width * best.height * best.depth)
      best = { width: used, height, depth: 1, origins };
  }
  return best;
}
