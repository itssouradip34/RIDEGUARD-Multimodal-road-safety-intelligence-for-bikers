import { parseFrame } from './sourceTypes';
import type { SensorFrame, SensorSource, SourceHandlers } from './sourceTypes';

export interface ParsedLog {
  frames: SensorFrame[];
  errors: string[];
}

/** One JSON frame per line. Blank lines are skipped. Bad lines are reported, not fatal. */
export function parseJsonl(text: string): ParsedLog {
  const frames: SensorFrame[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const result = parseFrame(JSON.parse(line));
      if (result.ok) frames.push(result.frame);
      else errors.push(`line ${i + 1}: ${result.error}`);
    } catch {
      errors.push(`line ${i + 1}: not valid JSON`);
    }
  });
  frames.sort((a, b) => a.time - b.time);
  return { frames, errors };
}

/** Plays a recorded log at real time and loops at the end. */
export class ReplaySource implements SensorSource {
  readonly mode = 'replay' as const;
  private timer: number | null = null;
  private playhead: number;
  private lastIndex = -1;

  constructor(private readonly frames: SensorFrame[]) {
    this.playhead = frames.length ? frames[0].time : 0;
  }

  start(handlers: SourceHandlers): void {
    this.stop();
    if (this.frames.length === 0) {
      handlers.onStatus('error', 'The log has no valid frames');
      return;
    }
    handlers.onStatus('connected', `Replaying ${this.frames.length} frames`);
    const first = this.frames[0].time;
    const last = this.frames[this.frames.length - 1].time;
    let prev = performance.now();
    const tick = () => {
      const now = performance.now();
      this.playhead += (now - prev) / 1000;
      prev = now;
      if (this.playhead > last) {
        this.playhead = first;
        this.lastIndex = -1;
      }
      let index = this.lastIndex;
      while (index + 1 < this.frames.length && this.frames[index + 1].time <= this.playhead) index += 1;
      if (index >= 0 && index !== this.lastIndex) {
        this.lastIndex = index;
        handlers.onFrame(this.frames[index]);
      }
    };
    tick();
    this.timer = window.setInterval(tick, 100);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }
}
