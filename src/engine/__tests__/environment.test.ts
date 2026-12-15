import { describe, expect, it } from 'vitest';
import { LOOP_SECONDS, simulate } from '../simulation';

describe('simulated environment', () => {
  it('never reports negative light, fog or rain', () => {
    for (let t = 0; t < LOOP_SECONDS; t += 0.25) {
      const env = simulate(t).environment;
      expect(env.ambientLight).toBeGreaterThanOrEqual(0);
      expect(env.fog).toBeGreaterThanOrEqual(0);
      expect(env.fog).toBeLessThanOrEqual(1);
      expect(env.rain).toBeGreaterThanOrEqual(0);
      expect(env.rain).toBeLessThanOrEqual(1);
    }
  });
});
