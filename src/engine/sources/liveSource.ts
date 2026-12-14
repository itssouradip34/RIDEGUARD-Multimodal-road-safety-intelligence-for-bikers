import { parseFrame } from './sourceTypes';
import type { SensorSource, SourceHandlers, SourceStatus } from './sourceTypes';

/** No frame for this long and the feed is marked stale. */
export const STALE_AFTER_MS = 1500;
const RECONNECT_MS = 2000;

/**
 * Receives one JSON SensorFrame per WebSocket message. Reconnects by itself.
 * A frame that fails validation is dropped and reported, never shown.
 */
export class LiveSource implements SensorSource {
  readonly mode = 'live' as const;
  private socket: WebSocket | null = null;
  private watchdog: number | null = null;
  private retry: number | null = null;
  private lastFrameAt = 0;
  private status: SourceStatus = 'idle';
  private message: string | undefined;
  private wanted = false;
  private lastBadAt = 0;

  constructor(private readonly url: string) {}

  start(handlers: SourceHandlers): void {
    this.stop();
    this.wanted = true;
    this.connect(handlers);
    this.watchdog = window.setInterval(() => {
      if (this.status === 'connected' && this.lastFrameAt > 0 && Date.now() - this.lastFrameAt > STALE_AFTER_MS) {
        this.setStatus(handlers, 'stale', 'No sensor frame for more than 1.5 s');
      }
    }, 500);
  }

  stop(): void {
    this.wanted = false;
    if (this.watchdog !== null) window.clearInterval(this.watchdog);
    if (this.retry !== null) window.clearTimeout(this.retry);
    this.watchdog = null;
    this.retry = null;
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
    }
    this.socket = null;
    this.status = 'idle';
    this.message = undefined;
    this.lastFrameAt = 0;
  }

  private setStatus(h: SourceHandlers, status: SourceStatus, message?: string) {
    if (status === this.status && message === this.message) return;
    this.status = status;
    this.message = message;
    h.onStatus(status, message);
  }

  private connect(h: SourceHandlers) {
    this.setStatus(h, 'connecting', this.url);
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.setStatus(h, 'error', 'Not a valid WebSocket address');
      return;
    }
    this.socket = socket;
    socket.onopen = () => this.setStatus(h, 'connected', 'Connected, waiting for the first frame');
    socket.onmessage = (event) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        this.reportBad(h, 'message is not valid JSON');
        return;
      }
      const result = parseFrame(parsed);
      if (!result.ok) {
        this.reportBad(h, result.error);
        return;
      }
      this.lastFrameAt = Date.now();
      this.setStatus(h, 'connected', 'Receiving frames');
      h.onFrame(result.frame);
    };
    socket.onerror = () => {
      /* onclose follows and handles the retry */
    };
    socket.onclose = () => {
      if (!this.wanted) return;
      this.setStatus(h, 'error', `Disconnected from ${this.url}, retrying`);
      this.retry = window.setTimeout(() => this.wanted && this.connect(h), RECONNECT_MS);
    };
  }

  private reportBad(h: SourceHandlers, message: string) {
    const now = Date.now();
    if (now - this.lastBadAt < 2000) return;
    this.lastBadAt = now;
    this.message = message;
    h.onStatus('error', `Dropped a bad frame: ${message}`);
  }
}
