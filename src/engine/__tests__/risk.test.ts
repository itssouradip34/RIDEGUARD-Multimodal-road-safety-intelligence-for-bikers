import { describe, expect, it } from 'vitest';
import { LOOP_SECONDS, simulate } from '../simulation';
import { ESCALATION, WEIGHTS, computeRisk, levelFromScore, urgencyFromTtc } from '../risk';
import type { Detection, Environment } from '../types';

const env: Environment = { riderSpeed: 45, fog: 0, ambientLight: 500, headPose: 'road', rain: 0 };

function detection(over: Partial<Detection>): Detection {
  return {
    id: 'x',
    kind: 'pedestrian',
    label: 'x',
    bearing: 0,
    distance: 10,
    closing: 10,
    ttc: 1,
    module: 5,
    severity: 0.95,
    probability: 0.6,
    confidence: 0.9,
    sources: ['camera'],
    detail: '',
    ...over,
  };
}

describe('risk weights and levels', () => {
  it('weights add up to 1', () => {
    const sum = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });
  it('level boundaries are 25 / 50 / 75', () => {
    expect([24.9, 25, 49.9, 50, 74.9, 75].map(levelFromScore)).toEqual([0, 1, 1, 2, 2, 3]);
  });
  it('urgency falls as time to collision grows', () => {
    expect(urgencyFromTtc(0.2)).toBe(1);
    expect(urgencyFromTtc(2)).toBeCloseTo(0.5, 5);
    expect(urgencyFromTtc(6)).toBeCloseTo(0.25, 5);
    expect(urgencyFromTtc(null)).toBeLessThan(urgencyFromTtc(6));
  });
});

describe('escalation to critical', () => {
  it('a severe, likely conflict inside 2 s is critical and says brake', () => {
    const r = computeRisk(detection({ ttc: 0.5 }), env);
    expect(r.escalated).toBe(true);
    expect(r.level).toBe(3);
    expect(r.score).toBeGreaterThanOrEqual(ESCALATION.floorScore);
    expect(r.warning).toContain('Brake now');
  });
  it('does not escalate when the conflict is far away', () => {
    const r = computeRisk(detection({ ttc: 6 }), env);
    expect(r.escalated).toBe(false);
    expect(r.level).toBeLessThan(3);
  });
  it('does not escalate a low-severity hazard even when it is close', () => {
    const r = computeRisk(detection({ kind: 'pothole', severity: 0.5, ttc: 0.8 }), env);
    expect(r.escalated).toBe(false);
  });
  it('does not escalate when the object is not closing', () => {
    const r = computeRisk(detection({ ttc: null }), env);
    expect(r.escalated).toBe(false);
  });
  it('never lowers a score that is already high', () => {
    const r = computeRisk(detection({ ttc: 0.3, probability: 1, severity: 1 }), env);
    expect(r.score).toBeGreaterThanOrEqual(ESCALATION.floorScore);
  });
});

describe('demo scenario', () => {
  const states = Array.from({ length: LOOP_SECONDS * 4 }, (_, i) => simulate(i / 4));

  it('reaches the critical level at least once', () => {
    expect(states.some((s) => s.topRisk?.level === 3)).toBe(true);
  });
  it('the child at the crossing becomes critical near the end of the school zone', () => {
    const ped = simulate(31).risks.find((r) => r.detection.id === 'ped-1');
    expect(ped?.level).toBe(3);
  });
  it('the rear car becomes critical as it closes to about 12 m', () => {
    const car = simulate(13).risks.find((r) => r.detection.id === 'radar-R1');
    expect(car?.detection.ttc).toBeCloseTo(1.43, 1);
    expect(car?.level).toBe(3);
  });
  it('the alert list is sorted by score', () => {
    for (const s of states) {
      for (let i = 1; i < s.risks.length; i++) {
        expect(s.risks[i - 1].score).toBeGreaterThanOrEqual(s.risks[i].score);
      }
    }
  });
  it('the night curve guide speed is lower on a wet road', () => {
    const curve = simulate(40).curve!;
    expect(curve.recommendedSpeed).toBeCloseTo(36.1, 0);
  });
});
