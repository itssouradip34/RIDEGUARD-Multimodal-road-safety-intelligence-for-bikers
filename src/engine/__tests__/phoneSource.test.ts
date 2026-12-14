import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhoneSource } from '../sources/phoneSource';
import type { SensorFrame, SourceStatus } from '../sources/sourceTypes';

type Listener = (e: unknown) => void;

describe('PhoneSource with faked browser sensors', () => {
  let listeners: Record<string, Listener[]>;
  let onFix: ((pos: unknown) => void) | null;
  let cleared: number[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'] });
    listeners = {};
    onFix = null;
    cleared = [];
    vi.stubGlobal('window', {
      addEventListener: (name: string, fn: Listener) => (listeners[name] ??= []).push(fn),
      removeEventListener: (name: string, fn: Listener) => {
        listeners[name] = (listeners[name] ?? []).filter((f) => f !== fn);
      },
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
    });
    vi.stubGlobal('navigator', {
      geolocation: {
        watchPosition: (ok: (p: unknown) => void) => {
          onFix = ok;
          return 7;
        },
        clearWatch: (id: number) => cleared.push(id),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const motion = (z: number) => ({
    accelerationIncludingGravity: { x: 0, y: 0, z },
    rotationRate: { alpha: 1, beta: 2, gamma: 3 },
    timeStamp: performance.now(),
  });

  it('turns motion and GPS events into frames, then reports a stale feed', () => {
    const frames: SensorFrame[] = [];
    const statuses: SourceStatus[] = [];
    const source = new PhoneSource();
    source.start({ onFrame: (f) => frames.push(f), onStatus: (s) => statuses.push(s) });

    for (const fn of listeners.devicemotion) fn(motion(9.81));
    onFix?.({
      coords: { latitude: 22.5726, longitude: 88.3639, accuracy: 5, speed: 8.3333, heading: null },
      timestamp: Date.now(),
    });
    vi.advanceTimersByTime(200);

    const first = frames[frames.length - 1];
    expect(first.imu).toHaveLength(1);
    expect(first.imu?.[0]).toMatchObject({ gx: 2, gy: 3, gz: 1 });
    expect(first.gps?.speedKmh).toBeCloseTo(30, 0);
    expect(first.environment.riderSpeed).toBeCloseTo(30, 0);
    expect(first.position).toEqual([22.5726, 88.3639]);
    expect(first.detections).toEqual([]);
    expect(statuses).toContain('connected');

    vi.advanceTimersByTime(6000);
    expect(statuses[statuses.length - 1]).toBe('stale');

    source.stop();
    expect(cleared).toEqual([7]);
    expect(listeners.devicemotion).toEqual([]);
  });

  it('derives speed from two fixes when the chip gives none', () => {
    const frames: SensorFrame[] = [];
    const source = new PhoneSource();
    source.start({ onFrame: (f) => frames.push(f), onStatus: () => undefined });
    const t = Date.now();
    onFix?.({ coords: { latitude: 22.5, longitude: 88.3, accuracy: 5, speed: null, heading: null }, timestamp: t });
    onFix?.({
      coords: { latitude: 22.5 + 10 / 111195, longitude: 88.3, accuracy: 5, speed: null, heading: null },
      timestamp: t + 1000,
    });
    vi.advanceTimersByTime(200);
    expect(frames[frames.length - 1].gps?.speedKmh).toBeCloseTo(36, 0);
    source.stop();
  });
});
