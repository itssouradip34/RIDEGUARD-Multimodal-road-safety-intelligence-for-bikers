import { describe, expect, it } from 'vitest';
import {
  CAR_TRACK,
  TRUCK_TRACK,
  buildRadarTargets,
  curveSafeSpeed,
  lateralAcceleration,
  lateralLimitFor,
  timeToCollision,
  trackState,
} from '../radar';

describe('timeToCollision', () => {
  it('matches the proposal example: 30 m gap at 30 km/h closing is about 3.6 s', () => {
    expect(timeToCollision(30, 30 / 3.6)).toBeCloseTo(3.6, 1);
  });
  it('12 m gap at 8.4 m/s closing is about 1.4 s', () => {
    expect(timeToCollision(12, 8.4)).toBeCloseTo(1.43, 2);
  });
  it('26 m gap at 3.2 m/s closing is about 8.1 s', () => {
    expect(timeToCollision(26, 3.2)).toBeCloseTo(8.125, 2);
  });
  it('returns null when the target is not closing', () => {
    expect(timeToCollision(1, 0.1)).toBeNull();
    expect(timeToCollision(10, -2)).toBeNull();
  });
});

describe('radar tracks', () => {
  it('the car reaches 12 m at 8.4 m/s, so the README example really occurs', () => {
    const s = trackState(CAR_TRACK, CAR_TRACK.t1)!;
    expect(s.gap).toBeCloseTo(12, 1);
    expect(s.closing).toBeCloseTo(8.4, 5);
  });

  it('the gap only shrinks while the target is closing', () => {
    for (const track of [CAR_TRACK, TRUCK_TRACK]) {
      let previous = Infinity;
      for (let t = track.t0; t <= track.t1; t += 0.5) {
        const s = trackState(track, t)!;
        expect(s.gap).toBeLessThanOrEqual(previous + 1e-9);
        expect(s.closing).toBeGreaterThanOrEqual(0);
        previous = s.gap;
      }
    }
  });

  it('range and closing speed agree with each other (gap change = closing speed)', () => {
    const dt = 0.01;
    for (const t of [2, 6, 10, 12]) {
      const a = trackState(CAR_TRACK, t)!;
      const b = trackState(CAR_TRACK, t + dt)!;
      expect((a.gap - b.gap) / dt).toBeCloseTo((a.closing + b.closing) / 2, 1);
    }
  });

  it('the truck stops closing and holds station', () => {
    const s = trackState(TRUCK_TRACK, TRUCK_TRACK.t1 + 2)!;
    expect(s.closing).toBe(0);
    expect(timeToCollision(s.gap, s.closing)).toBeNull();
  });

  it('targets are hidden outside their time window', () => {
    expect(trackState(CAR_TRACK, 20)).toBeNull();
    expect(buildRadarTargets(45, 30)).toHaveLength(0);
  });

  it('absolute speed is rider speed plus relative speed', () => {
    const [car] = buildRadarTargets(36, 13);
    expect(car.absoluteSpeed).toBeCloseTo(36 + 8.4 * 3.6, 3);
  });
});

describe('curve model', () => {
  it('a_c = v^2 / R', () => {
    expect(lateralAcceleration(36, 50)).toBeCloseTo(2, 5); // 10 m/s, R 50 m
  });
  it('guide speed inverts the lateral model', () => {
    const v = curveSafeSpeed(48, 3.0);
    expect(lateralAcceleration(v, 48)).toBeCloseTo(3.0, 5);
  });
  it('a wet road lowers the limit, fog alone does not', () => {
    expect(lateralLimitFor(0.4)).toBeLessThan(lateralLimitFor(0.05));
    expect(curveSafeSpeed(48, lateralLimitFor(0.4))).toBeCloseTo(36.1, 0);
  });
});
