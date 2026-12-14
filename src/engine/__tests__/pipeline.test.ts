import { describe, expect, it } from 'vitest';
import { buildState } from '../pipeline';
import { LOOP_SECONDS, simulate, simulateFrame } from '../simulation';
import { parseJsonl } from '../sources/replaySource';
import { emptyFrame, parseFrame } from '../sources/sourceTypes';

describe('pipeline', () => {
  it('simulate() equals buildState(simulateFrame())', () => {
    for (let t = 0; t < LOOP_SECONDS; t += 7) {
      expect(simulate(t)).toEqual(buildState(simulateFrame(t)));
    }
  });

  it('an empty frame gives no alert', () => {
    const state = buildState(emptyFrame());
    expect(state.topRisk).toBeNull();
    expect(state.delivery.mode).toBe('none');
  });
});

describe('parseFrame', () => {
  it('accepts every scripted frame after a JSON round trip', () => {
    for (let t = 0; t < LOOP_SECONDS; t += 0.5) {
      const result = parseFrame(JSON.parse(JSON.stringify(simulateFrame(t))));
      expect(result.ok).toBe(true);
    }
  });

  it('rejects bad input with a clear reason', () => {
    expect(parseFrame(null)).toEqual({ ok: false, error: 'frame is not an object' });
    const bad = JSON.parse(JSON.stringify(simulateFrame(20)));
    bad.detections[0].kind = 'dragon';
    const result = parseFrame(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('kind');
    const noPose = JSON.parse(JSON.stringify(simulateFrame(20)));
    noPose.environment.headPose = 'up';
    expect(parseFrame(noPose).ok).toBe(false);
  });
});

describe('parseJsonl', () => {
  it('skips blank lines, reports bad lines and sorts by time', () => {
    const a = JSON.stringify(simulateFrame(10));
    const b = JSON.stringify(simulateFrame(5));
    const { frames, errors } = parseJsonl(`${a}\n\nnot json\n${b}\n`);
    expect(frames.map((f) => f.time)).toEqual([5, 10]);
    expect(errors).toEqual(['line 3: not valid JSON']);
  });
});
