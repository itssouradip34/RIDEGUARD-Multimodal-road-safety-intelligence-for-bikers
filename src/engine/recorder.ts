import type { SensorFrame } from './sources/sourceTypes';

/** About two hours at 5 frames per second. Recording stops by itself at this size. */
export const MAX_RECORDED_FRAMES = 36000;

export interface RecordedLabel {
  time: number;
  label: string;
}

/** Keeps frames in memory and writes them out as one JSON frame per line. */
export class RideRecorder {
  recording = false;
  readonly labels: RecordedLabel[] = [];
  private lines: string[] = [];
  private pending: string[] = [];
  private firstTime: number | null = null;
  private lastTime = 0;

  start(): void {
    this.recording = true;
  }

  stop(): void {
    this.recording = false;
  }

  clear(): void {
    this.lines = [];
    this.pending = [];
    this.labels.length = 0;
    this.firstTime = null;
    this.lastTime = 0;
  }

  /** The label is attached to the next frame that arrives. */
  mark(label: string): void {
    if (this.recording) this.pending.push(label);
  }

  /** Returns true when the frame was stored. */
  add(frame: SensorFrame): boolean {
    if (!this.recording) return false;
    if (this.lines.length >= MAX_RECORDED_FRAMES) {
      this.recording = false;
      return false;
    }
    let out = frame;
    if (this.pending.length) {
      const label = this.pending.join('+');
      this.pending = [];
      out = { ...frame, label };
      this.labels.push({ time: frame.time, label });
    }
    if (this.firstTime === null) this.firstTime = frame.time;
    this.lastTime = frame.time;
    this.lines.push(JSON.stringify(out, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
    return true;
  }

  get count(): number {
    return this.lines.length;
  }

  get durationS(): number {
    return this.firstTime === null ? 0 : Math.max(this.lastTime - this.firstTime, 0);
  }

  get approxBytes(): number {
    return this.lines.reduce((n, l) => n + l.length + 1, 0);
  }

  toJsonl(): string {
    return this.lines.length ? this.lines.join('\n') + '\n' : '';
  }
}
