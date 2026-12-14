import { decideDelivery } from './delivery';
import { computeRisk } from './risk';
import type { SensorFrame } from './sources/sourceTypes';
import type { SimState } from './types';

/**
 * Turns one sensor frame into the full dashboard state: risk per detection,
 * the sorted list, the top alert and how it is delivered. Every source (simulator,
 * replay, live) goes through this single function.
 */
export function buildState(frame: SensorFrame): SimState {
  const risks = frame.detections
    .map((d) => computeRisk(d, frame.environment))
    .sort((a, b) => b.score - a.score);
  const topRisk = risks[0] ?? null;

  return {
    time: frame.time,
    environment: frame.environment,
    detections: frame.detections,
    risks,
    topRisk,
    curve: frame.curve,
    phase: frame.phase,
    lookAwayS: frame.lookAwayS,
    delivery: decideDelivery(topRisk, frame.environment.headPose, frame.lookAwayS),
  };
}
