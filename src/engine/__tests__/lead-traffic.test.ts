import { describe, expect, it } from 'vitest';
import { LOOP_SECONDS, simulate } from '../simulation';

const LEAD_IDS = ['lead-car', 'lead-bus', 'lead-bike'];

function lead(t: number, id: string) {
  return simulate(t).detections.find((d) => d.id === id);
}

describe('lead traffic ahead', () => {
  it('appears only in the cruise and open-road phases', () => {
    expect(lead(8, 'lead-car')).toBeDefined();
    expect(lead(100, 'lead-car')).toBeDefined();
    expect(lead(25, 'lead-car')).toBeUndefined(); // school zone
    expect(lead(60, 'lead-car')).toBeUndefined(); // truck overtake
    expect(lead(8, 'lead-bike')).toBeUndefined();
    expect(lead(100, 'lead-bike')).toBeDefined();
    expect(lead(100, 'lead-bus')).toBeUndefined();
  });

  it('stays informational: never above L1 and never the cause of a critical alert', () => {
    for (let t = 0; t < LOOP_SECONDS; t += 0.25) {
      const s = simulate(t);
      for (const r of s.risks) {
        if (LEAD_IDS.includes(r.detection.id)) {
          expect(r.level).toBeLessThanOrEqual(1);
          expect(r.escalated).toBe(false);
        }
      }
    }
  });

  it('is a camera-only track, since the radar looks backwards', () => {
    const car = lead(8, 'lead-car')!;
    expect(car.sources).toEqual(['camera']);
    expect(Math.abs(car.bearing)).toBeLessThan(30);
  });

  it('keeps the gap and the closing speed consistent', () => {
    const dt = 0.01;
    for (const t of [3, 8, 12, 95, 110]) {
      const a = lead(t - dt, 'lead-car')!;
      const b = lead(t + dt, 'lead-car')!;
      const mid = lead(t, 'lead-car')!;
      const gapRate = (b.distance - a.distance) / (2 * dt);
      expect(mid.closing).toBeCloseTo(-gapRate, 2);
    }
  });

  it('gives no time to collision when the gap is opening', () => {
    for (let t = 0; t < 16; t += 0.25) {
      const car = lead(t, 'lead-car')!;
      if (car.closing <= 0.1) expect(car.ttc).toBeNull();
      else expect(car.ttc).toBeCloseTo(car.distance / car.closing, 5);
    }
  });

  it('keeps detector confidence inside 0..1 for the whole loop', () => {
    for (let t = 0; t < LOOP_SECONDS; t += 0.25) {
      for (const d of simulate(t).detections) {
        if (LEAD_IDS.includes(d.id)) {
          expect(d.confidence).toBeGreaterThan(0);
          expect(d.confidence).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
