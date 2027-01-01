const CHECKPOINT_MS = 30_000;
const ACTIVITY_THRESHOLD_SEC = 10;
const MIN_SESSION_SEC = 3;
const CLOCK_TOLERANCE_MS = 5_000;

/**
 * Tracks a single foreground run without emitting per-minute GA4 spam.
 * - Fires `onActivityThreshold` once per run once active foreground crosses 10s (used for first-party daily activity).
 * - Fires `onSessionEnd` once on stop with the accumulated active duration (if >= 3s).
 * A suspended/delayed clock gap resets the current run instead of inflating duration.
 */
export class ForegroundSession {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private checkpointAt = 0;
  private wallAt = 0;
  private totalSeconds = 0;
  private activityReported = false;

  constructor(
    private readonly onSessionEnd: (totalSeconds: number) => void,
    private readonly onActivityThreshold?: (seconds: number) => void,
    private readonly monotonic = () => performance.now(),
    private readonly wall = () => Date.now(),
  ) {}

  start(): void {
    if (this.timer !== undefined) return;
    this.checkpointAt = this.monotonic();
    this.wallAt = this.wall();
    this.totalSeconds = 0;
    this.activityReported = false;
    this.schedule();
  }

  stop(reportTail: boolean): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (reportTail) {
      this.accumulate();
      if (this.totalSeconds >= MIN_SESSION_SEC) {
        this.onSessionEnd(Math.round(this.totalSeconds));
      }
    }
    this.totalSeconds = 0;
    this.activityReported = false;
  }

  private schedule(): void {
    this.timer = setTimeout(() => {
      this.accumulate();
      this.schedule();
    }, CHECKPOINT_MS);
  }

  private accumulate(): void {
    const now = this.monotonic();
    const wallNow = this.wall();
    const elapsed = now - this.checkpointAt;
    const wallElapsed = wallNow - this.wallAt;
    this.checkpointAt = now;
    this.wallAt = wallNow;
    if (elapsed > CHECKPOINT_MS + CLOCK_TOLERANCE_MS || Math.abs(wallElapsed - elapsed) > CLOCK_TOLERANCE_MS) {
      this.totalSeconds = 0;
      return;
    }
    const seconds = Math.max(0, elapsed / 1000);
    this.totalSeconds += seconds;
    if (!this.activityReported && this.totalSeconds >= ACTIVITY_THRESHOLD_SEC) {
      this.activityReported = true;
      this.onActivityThreshold?.(Math.floor(this.totalSeconds));
    }
  }
}
