// The ray marcher only needs one outstanding continuation. Hand control
// back to the browser between slices without nesting clamped timers.
// A new pose can invalidate even a continuation already in the task queue.
export class RasterContinuation {
  private serial = 0;
  private channel?: MessageChannel;
  private pending?: () => void;

  private resume = (id: number) => {
    if (this.serial !== id) return;
    const run = this.pending;
    this.pending = undefined;
    run?.();
  };

  schedule(run: () => void) {
    const id = ++this.serial;
    this.pending = run;
    // On both threads boosted scheduler.yield continuations can starve
    // normal tasks, including a new camera pose. Post a single normal
    // message per slice so input can replace the pending refinement.
    if (!this.channel) {
      this.channel = new MessageChannel();
      this.channel.port1.onmessage = (e: MessageEvent<number>) => this.resume(e.data);
    }
    this.channel.port2.postMessage(id);
  }

  cancel() {
    this.serial++;
    this.pending = undefined;
  }

  close() {
    this.cancel();
    this.channel?.port1.close();
    this.channel?.port2.close();
    this.channel = undefined;
  }
}
