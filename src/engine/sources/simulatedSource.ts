import { HAZARDS } from '../hazards';
import type { Hazard } from '../hazards';
import { simulateFrame } from '../simulation';
import type { SensorSource, SourceHandlers } from './sourceTypes';

/** The scripted 120-second demo, delivered as a stream of frames. */
export class SimulatedSource implements SensorSource {
  readonly mode = 'sim' as const;
  private clock: number;
  private timer: number | null = null;
  private handlers: SourceHandlers | null = null;

  constructor(
    private readonly getHazards: () => Hazard[] = () => HAZARDS,
    startAt = 6,
  ) {
    this.clock = startAt;
  }

  start(handlers: SourceHandlers): void {
    this.handlers = handlers;
    this.stop();
    handlers.onStatus('connected', 'Scripted demo');
    this.emitNow();
    let last = performance.now();
    this.timer = window.setInterval(() => {
      const now = performance.now();
      this.clock += (now - last) / 1000;
      last = now;
      this.emitNow();
    }, 200);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** Re-emits the current frame. Used when the hazard list changes while paused. */
  emitNow(): void {
    this.handlers?.onFrame(simulateFrame(this.clock, this.getHazards()));
  }
}
