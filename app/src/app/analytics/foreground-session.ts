const CHECKPOINT_MS = 60_000;
const CLOCK_TOLERANCE_MS = 5_000;

/** Tracks a single foreground run. A delayed wake-up starts a new run. */
export class ForegroundSession {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private startedAt = 0;
  private checkpointAt = 0;
  private wallAt = 0;

  constructor(
    private readonly report: (seconds: number, completedMinutes: number) => void,
    private readonly monotonic = () => performance.now(),
    private readonly wall = () => Date.now(),
  ) {}

  start(): void {
    if (this.timer !== undefined) return;
    this.startedAt = this.checkpointAt = this.monotonic();
    this.wallAt = this.wall();
    this.schedule(CHECKPOINT_MS);
  }

  stop(reportTail: boolean): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (reportTail) this.checkpoint();
  }

  private schedule(delay: number): void {
    this.timer = setTimeout(() => {
      this.checkpoint();
      this.schedule(CHECKPOINT_MS);
    }, delay);
  }

  private checkpoint(): void {
    const now = this.monotonic();
    const wallNow = this.wall();
    const elapsed = now - this.checkpointAt;
    const wallElapsed = wallNow - this.wallAt;
    this.checkpointAt = now;
    this.wallAt = wallNow;
    if (elapsed > CHECKPOINT_MS + CLOCK_TOLERANCE_MS || Math.abs(wallElapsed - elapsed) > CLOCK_TOLERANCE_MS) {
      this.startedAt = now;
      return;
    }
    const seconds = Math.floor(elapsed) / 1000;
    if (seconds > 0) this.report(seconds, Math.floor((now - this.startedAt) / CHECKPOINT_MS));
  }
}
