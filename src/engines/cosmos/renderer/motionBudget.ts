// Pixel budgets are per surface, independent of DPR. Only the motion pass
// uses them. Never feed an HD frame or time spent waiting in a queue back in.
export class MotionBudget {
  private pixels: number;
  private fast = 0;
  private slow = 0;
  private lastStart?: number;
  private regularFrames = 0;
  constructor(
    private readonly ceiling: number,
    initial: number,
    private readonly floor = 4096,
    private readonly slowMs = 25,
  ) {
    this.pixels = Math.min(ceiling, Math.max(floor, initial));
  }

  get limit() {
    return this.pixels;
  }

  // Quantised changes avoid resizing framebuffers on every pointer event.
  // Cut quickly on a stall, require sustained spare capacity to recover.
  observe(ms: number, rendered: number, frameStart?: number) {
    if (!(ms > 0 && rendered > 0) || !Number.isFinite(ms)) return;
    // On the main thread, allow a little more material detail only
    // while actual submissions keep pace with a 60 Hz display. Any
    // missed frame or pause immediately restores the baseline budget.
    if (frameStart !== undefined) {
      const dt = frameStart - (this.lastStart ?? frameStart);
      this.regularFrames = dt >= 14 && dt <= 20 ? Math.min(5, this.regularFrames + 1) : 0;
    } else this.regularFrames = 0;
    this.lastStart = frameStart;
    const target = this.regularFrames === 5 ? Math.min(this.slowMs + 2, this.slowMs * 1.25) : this.slowMs;
    this.fast = ms < target * 0.6 ? this.fast + 1 : 0;
    this.slow = ms > target ? this.slow + 1 : 0;
    if (ms > 50 || this.slow >= 2) {
      this.pixels = Math.max(
        this.floor,
        Math.round(Math.min(rendered, this.pixels) * (ms > 80 ? 0.25 : ms > 40 ? 0.5 : 0.75)),
      );
      this.fast = this.slow = 0;
    } else if (this.fast >= 8) {
      if (rendered >= 0.95 * this.pixels)
        this.pixels = Math.min(this.ceiling, Math.round(this.pixels * 1.35));
      this.fast = 0;
    }
  }

  scale(width: number, height: number) {
    return Math.min(1, Math.sqrt(this.pixels / Math.max(1, width * height)));
  }
}
