import { describe, expect, it } from 'vitest';
import { CRASH_PARAMS, crashStateAt, detectCrash, scenarioSamples } from '../crash';
import type { ImuSample } from '../crash';

const P = CRASH_PARAMS;

function detect(kind: 'crash' | 'pothole' | 'phone_drop', speed = 45, upTo = 30) {
  return detectCrash(scenarioSamples(kind, speed, upTo));
}

describe('detectCrash', () => {
  it('confirms the scripted crash shortly after the bike stops', () => {
    const at = detect('crash');
    expect(at).not.toBeNull();
    expect(at!).toBeGreaterThan(1.5);
    expect(at!).toBeLessThan(2.5);
  });

  it('does not trigger on a pothole spike (bike stays upright and moving)', () => {
    expect(detect('pothole')).toBeNull();
  });

  it('does not trigger on a dropped phone while the rider keeps moving', () => {
    expect(detect('phone_drop')).toBeNull();
  });

  it('does not trigger on a tilted, stationary bike with no impact (parked on its stand)', () => {
    const samples: ImuSample[] = Array.from({ length: 100 }, (_, i) => ({
      t: i * 0.1,
      accelG: 1,
      tiltDeg: 75,
      speedKmh: 0,
    }));
    expect(detectCrash(samples)).toBeNull();
  });

  it('does not trigger on an impact alone (bike stays upright)', () => {
    const samples: ImuSample[] = Array.from({ length: 50 }, (_, i) => ({
      t: i * 0.1,
      accelG: i < 2 ? 8 : 1,
      tiltDeg: 10,
      speedKmh: 0,
    }));
    expect(detectCrash(samples)).toBeNull();
  });

  it('needs the down-and-still condition to hold, not a single sample', () => {
    const samples: ImuSample[] = Array.from({ length: 50 }, (_, i) => ({
      t: i * 0.1,
      accelG: i === 0 ? 7 : 1,
      tiltDeg: i === 10 ? 80 : 10,
      speedKmh: i === 10 ? 0 : 40,
    }));
    expect(detectCrash(samples)).toBeNull();
  });

  it('ignores an old impact outside the time window', () => {
    const samples: ImuSample[] = Array.from({ length: 200 }, (_, i) => ({
      t: i * 0.1,
      accelG: i === 0 ? 7 : 1,
      // Bike only goes down and still after 10 s, far past the 3 s window.
      tiltDeg: i * 0.1 >= 10 ? 80 : 10,
      speedKmh: i * 0.1 >= 10 ? 0 : 40,
    }));
    expect(detectCrash(samples)).toBeNull();
  });
});

describe('crashStateAt', () => {
  const base = { preSpeedKmh: 45, cancelledAt: null, autoAlert: true };

  it('starts in the checking phase right after impact', () => {
    const s = crashStateAt({ ...base, elapsed: 0.5 });
    expect(s.phase).toBe('checking');
    expect(s.terminal).toBe(false);
    expect(s.detectedAt).toBeNull();
    expect(s.peakG).toBeGreaterThanOrEqual(P.impactG);
  });

  it('runs a countdown once the crash is confirmed', () => {
    const detectedAt = detect('crash')!;
    const s = crashStateAt({ ...base, elapsed: detectedAt + 5 });
    expect(s.phase).toBe('countdown');
    expect(s.secondsLeft).toBeCloseTo(P.countdownS - 5, 5);
    expect(s.terminal).toBe(false);
  });

  it('sends the alert when the countdown runs out', () => {
    const detectedAt = detect('crash')!;
    const s = crashStateAt({ ...base, elapsed: detectedAt + P.countdownS });
    expect(s.phase).toBe('alert_sent');
    expect(s.terminal).toBe(true);
  });

  it('stays cancelled after the rider cancels during the countdown', () => {
    const detectedAt = detect('crash')!;
    const cancelledAt = detectedAt + 6;
    const soon = crashStateAt({ ...base, elapsed: cancelledAt + 1, cancelledAt });
    const later = crashStateAt({ ...base, elapsed: detectedAt + P.countdownS + 30, cancelledAt });
    expect(soon.phase).toBe('cancelled');
    expect(later.phase).toBe('cancelled');
  });

  it('does not let a cancel that comes after the alert undo it', () => {
    const detectedAt = detect('crash')!;
    const s = crashStateAt({
      ...base,
      elapsed: detectedAt + P.countdownS + 5,
      cancelledAt: detectedAt + P.countdownS + 2,
    });
    expect(s.phase).toBe('alert_sent');
  });

  it('never sends an alert when auto-alert is switched off', () => {
    const detectedAt = detect('crash')!;
    const s = crashStateAt({ ...base, autoAlert: false, elapsed: detectedAt + P.countdownS + 60 });
    expect(s.phase).toBe('detected_no_alert');
    expect(s.terminal).toBe(true);
  });
});
