export class PlaybackClock {
  totalDurationMs = 0;
  segmentStartedMs: number | null = null;

  startSegment(): void { this.segmentStartedMs = performance.now(); }
  positionMs(): number {
    return this.segmentStartedMs === null ? this.totalDurationMs : this.totalDurationMs + Math.floor(performance.now() - this.segmentStartedMs);
  }
  commit(): void { this.totalDurationMs = this.positionMs(); this.segmentStartedMs = null; }
  seekForward(ms: number): void { this.totalDurationMs += ms; }
  seekBackward(ms: number): void { this.totalDurationMs = Math.max(0, this.totalDurationMs - ms); }
  reset(): void { this.totalDurationMs = 0; this.segmentStartedMs = null; }
}

export function formatMsToSeconds(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const remainingMs = ms - seconds * 1000;
  return `${seconds}.${String(remainingMs).padStart(3, "0")}`;
}

export function formatMsToClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}
