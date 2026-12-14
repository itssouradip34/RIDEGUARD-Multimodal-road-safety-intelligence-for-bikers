import { describe, expect, it } from 'vitest';
import { GravityTracker, speedFromFixes } from '../imu';
import { MAX_RECORDED_FRAMES, RideRecorder } from '../recorder';
import { simulateFrame } from '../simulation';
import { parseJsonl } from '../sources/replaySource';
import { emptyFrame, parseFrame } from '../sources/sourceTypes';
import type { ImuSample, SensorFrame } from '../sources/sourceTypes';

function settled(sign: 1 | -1) {
  const g = new GravityTracker();
  for (let i = 0; i < 300; i++) g.push(0, 0, 9.81 * sign);
  return g;
}

describe('GravityTracker', () => {
  it('reads about zero when the phone is still', () => {
    const g = settled(1);
    expect(Math.abs(g.push(0, 0, 9.81))).toBeLessThan(0.05);
  });

  it('reports a bump along the gravity axis as positive load', () => {
    expect(settled(1).push(0, 0, 19.81)).toBeGreaterThan(9);
  });

  it('gives the same sign when the sensor axes are inverted (iPhone style)', () => {
    expect(settled(-1).push(0, 0, -19.81)).toBeGreaterThan(9);
  });

  it('works whichever way the phone is mounted', () => {
    const g = new GravityTracker();
    for (let i = 0; i < 300; i++) g.push(9.81, 0, 0);
    expect(g.push(19.81, 0, 0)).toBeGreaterThan(9);
  });

  it('ignores a slow tilt', () => {
    const g = new GravityTracker();
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      const a = (i / 600) * 0.3; // tilt by 0.3 rad over 10 s at 60 Hz
      worst = Math.max(worst, Math.abs(g.push(9.81 * Math.sin(a), 0, 9.81 * Math.cos(a))));
    }
    expect(worst).toBeLessThan(0.5);
  });
});

describe('speedFromFixes', () => {
  it('computes about 36 km/h for 10 m in one second', () => {
    const prev = { lat: 22.5, lng: 88.3, at: 0 };
    const cur = { lat: 22.5 + 10 / 111195, lng: 88.3, at: 1000 };
    expect(speedFromFixes(prev, cur)).toBeCloseTo(36, 0);
  });

  it('returns null when the fixes are too close in time', () => {
    expect(speedFromFixes({ lat: 0, lng: 0, at: 0 }, { lat: 0, lng: 0.001, at: 200 })).toBeNull();
  });
});

const imu: ImuSample = { t: 0.01, ax: 0.1, ay: 0.2, az: 9.8, gx: 1, gy: 2, gz: 3, v: 0.05 };
const phoneFrame = (time: number): SensorFrame => ({
  ...emptyFrame(),
  time,
  imu: [imu],
  gps: { lat: 22.572646, lng: 88.363895, speedKmh: 31.5, accuracyM: 6, headingDeg: null },
  position: [22.572646, 88.363895],
  epochMs: 1_800_000_000_000,
});

describe('RideRecorder', () => {
  it('stores nothing until recording starts', () => {
    const r = new RideRecorder();
    expect(r.add(phoneFrame(0))).toBe(false);
    expect(r.count).toBe(0);
  });

  it('attaches a label to the next frame only', () => {
    const r = new RideRecorder();
    r.start();
    r.add(phoneFrame(0));
    r.mark('pothole');
    r.add(phoneFrame(0.2));
    r.add(phoneFrame(0.4));
    const { frames } = parseJsonl(r.toJsonl());
    expect(frames.map((f) => f.label)).toEqual([undefined, 'pothole', undefined]);
    expect(r.labels).toEqual([{ time: 0.2, label: 'pothole' }]);
    expect(r.durationS).toBeCloseTo(0.4);
  });

  it('keeps GPS and motion data through a save and reload', () => {
    const r = new RideRecorder();
    r.start();
    r.add(phoneFrame(1));
    const { frames, errors } = parseJsonl(r.toJsonl());
    expect(errors).toEqual([]);
    expect(frames[0].imu).toEqual([imu]);
    expect(frames[0].gps?.lat).toBeCloseTo(22.572646, 6);
    expect(frames[0].epochMs).toBe(1_800_000_000_000);
  });

  it('stops by itself at the frame cap', () => {
    const r = new RideRecorder();
    r.start();
    const f = emptyFrame();
    for (let i = 0; i < MAX_RECORDED_FRAMES; i++) r.add(f);
    expect(r.add(f)).toBe(false);
    expect(r.recording).toBe(false);
  });

  it('clear empties everything', () => {
    const r = new RideRecorder();
    r.start();
    r.mark('near_miss');
    r.add(phoneFrame(0));
    r.clear();
    expect(r.count).toBe(0);
    expect(r.labels).toEqual([]);
    expect(r.toJsonl()).toBe('');
  });
});

describe('parseFrame with phone fields', () => {
  it('still accepts frames that have none of them', () => {
    expect(parseFrame(JSON.parse(JSON.stringify(simulateFrame(10)))).ok).toBe(true);
  });

  it('rejects a bad imu sample and a bad gps block', () => {
    const bad = JSON.parse(JSON.stringify(phoneFrame(0)));
    bad.imu[0].v = 'x';
    expect(parseFrame(bad).ok).toBe(false);
    const badGps = JSON.parse(JSON.stringify(phoneFrame(0)));
    badGps.gps.accuracyM = null;
    expect(parseFrame(badGps).ok).toBe(false);
  });
});
