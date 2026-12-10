import { describe, expect, it } from 'vitest';
import { GATING, decideDelivery } from '../delivery';
import { computeRisk } from '../risk';
import { LOOP_SECONDS, simulate } from '../simulation';
import type { AlertLevel, Detection, Environment, HeadPose, RiskItem } from '../types';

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

/** A risk item forced to a given level, so the tests do not depend on scoring details. */
function itemAtLevel(level: AlertLevel): RiskItem {
  const base = computeRisk(detection({ ttc: 6, severity: 0.3, probability: 0.2 }), env);
  return { ...base, level };
}

const AWAY: HeadPose[] = ['left_mirror', 'right_mirror', 'down'];

describe('decideDelivery', () => {
  it('says nothing is active when there is no alert', () => {
    expect(decideDelivery(null, 'left_mirror', 2).mode).toBe('none');
  });

  it('uses audio + visual whenever the rider looks at the road', () => {
    for (const level of [0, 1, 2, 3] as AlertLevel[]) {
      const d = decideDelivery(itemAtLevel(level), 'road', 0);
      expect(d.mode).toBe('audio_visual');
      expect(d.holdLeftS).toBeNull();
    }
  });

  it('never delays a critical alert, for any pose or glance length', () => {
    for (const pose of AWAY) {
      for (const away of [0, 0.2, 1, 5, 30]) {
        const d = decideDelivery(itemAtLevel(3), pose, away);
        expect(d.mode).toBe('haptic_audio');
        expect(d.holdLeftS).toBeNull();
      }
    }
  });

  it('holds a warning briefly, then adds haptic', () => {
    const early = decideDelivery(itemAtLevel(2), 'left_mirror', 0.4);
    expect(early.mode).toBe('deferred');
    expect(early.holdLeftS).toBeCloseTo(GATING.warningHoldS - 0.4, 5);
    expect(decideDelivery(itemAtLevel(2), 'left_mirror', GATING.warningHoldS).mode).toBe('haptic_audio');
    expect(decideDelivery(itemAtLevel(2), 'down', 4).mode).toBe('haptic_audio');
  });

  it('holds caution and info alerts longer, then falls back to audio only', () => {
    for (const level of [0, 1] as AlertLevel[]) {
      const early = decideDelivery(itemAtLevel(level), 'right_mirror', 1.5);
      expect(early.mode).toBe('deferred');
      expect(early.holdLeftS).toBeCloseTo(GATING.lowHoldS - 1.5, 5);
      expect(decideDelivery(itemAtLevel(level), 'right_mirror', GATING.lowHoldS).mode).toBe('audio');
    }
  });

  it('holds are shorter for higher levels', () => {
    expect(GATING.warningHoldS).toBeLessThan(GATING.lowHoldS);
  });

  it('does not change the score or level of the alert', () => {
    const item = itemAtLevel(2);
    const before = { score: item.score, level: item.level };
    decideDelivery(item, 'left_mirror', 0.5);
    expect({ score: item.score, level: item.level }).toEqual(before);
  });
});

describe('gating in the demo loop', () => {
  it('matches the rule at every step of the 120 s loop', () => {
    let deferred = 0;
    let hapticWhileAway = 0;
    for (let t = 0; t < LOOP_SECONDS; t += 0.1) {
      const s = simulate(t);
      const away = s.environment.headPose !== 'road';
      if (!away) expect(s.lookAwayS).toBe(0);
      else expect(s.lookAwayS).toBeGreaterThanOrEqual(0);
      if (!s.topRisk) {
        expect(s.delivery.mode).toBe('none');
        continue;
      }
      if (!away) {
        expect(s.delivery.mode).toBe('audio_visual');
        continue;
      }
      if (s.topRisk.level === 3) expect(s.delivery.mode).toBe('haptic_audio');
      if (s.delivery.mode === 'deferred') deferred++;
      if (s.delivery.mode === 'haptic_audio') hapticWhileAway++;
    }
    // The feature must be visible in the demo, not only in unit tests.
    expect(deferred).toBeGreaterThan(0);
    expect(hapticWhileAway).toBeGreaterThan(0);
  });

  it('counts the glance time from the start of the window', () => {
    expect(simulate(25).lookAwayS).toBe(0);
    expect(simulate(26).lookAwayS).toBeCloseTo(0, 5);
    expect(simulate(27).lookAwayS).toBeCloseTo(1, 5);
    expect(simulate(27.5).lookAwayS).toBeCloseTo(1.5, 5);
    expect(simulate(28).lookAwayS).toBe(0);
  });

  it('holds the warning at the start of the first glance, then goes critical with haptic', () => {
    const start = simulate(26.1);
    expect(start.environment.headPose).toBe('left_mirror');
    expect(start.delivery.mode).toBe('deferred');
    const later = simulate(27.2);
    expect(later.topRisk?.level).toBe(3);
    expect(later.delivery.mode).toBe('haptic_audio');
  });
});
